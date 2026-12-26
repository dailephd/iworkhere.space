import { TOOL_SLUG } from "../acceptance/inventory";
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { crc32 } from "node:zlib";
import path from "node:path";
import sharp from "sharp";
import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { waitForFileInput } from "./support/hydration";

const routeCap = 161820; // R6 pinned Chromium oracle: 115582 bytes at 300×150, 208059 bytes at 400×200.

async function advanceMode(page: Page, mode: "target" | "compare" | "batch") {
    await page.goto("/tool/image-compressor");
    await page.getByRole("combobox", { name: "Compression mode", exact: true }).selectOption(mode);
}

async function noisyPng(page: Page) {
    const base64 = await page.evaluate(async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 400; canvas.height = 200;
        const context = canvas.getContext("2d")!;
        const image = context.createImageData(400, 200);
        let seed = 123456789;
        for (let index = 0; index < image.data.length; index += 4) {
            seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
            image.data[index] = seed & 255;
            image.data[index + 1] = (seed >>> 8) & 255;
            image.data[index + 2] = (seed >>> 16) & 255;
            image.data[index + 3] = (index / 4) % 400 < 100 ? 0 : 255;
        }
        context.putImageData(image, 0, 0);
        const blob = await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), "image/png"));
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = "";
        for (const byte of bytes) binary += String.fromCharCode(byte);
        return btoa(binary);
    });
    const bytes = Buffer.from(base64, "base64");
    expect(bytes.length).toBe(208059);
    return bytes;
}

async function selectAdvancedStill(page: Page, bytes: Buffer) {
    const input = page.getByLabel("Choose image", { exact: true });
    await waitForFileInput(page, input);
    await input.setInputFiles({ name: "r6-synthetic-private.png", mimeType: "image/jpeg", buffer: bytes });
    await expect(page.getByText(/Source: 400 × 200 px/)).toBeVisible();
}

async function saveCompression(page: Page, action: Locator) {
    const [download] = await Promise.all([page.waitForEvent("download"), action.click()]);
    return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}

async function decodeCompressed(page: Page, bytes: Buffer, type: string) {
    return page.evaluate(async ({ data, type }) => {
        const binary = Uint8Array.from(atob(data), char => char.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([binary], { type }));
        const image = new Image();
        try {
            image.src = url;
            await image.decode();
            const canvas = document.createElement("canvas");
            canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
            const context = canvas.getContext("2d")!;
            context.drawImage(image, 0, 0);
            return { width: canvas.width, height: canvas.height, pixel: [...context.getImageData(20, 50, 1, 1).data] };
        } finally { image.removeAttribute("src"); URL.revokeObjectURL(url); }
    }, { data: bytes.toString("base64"), type });
}

function compressionZip(bytes: Buffer) {
    const end = bytes.length - 22;
    expect(bytes.readUInt32LE(end)).toBe(0x06054b50);
    const count = bytes.readUInt16LE(end + 10);
    let central = bytes.readUInt32LE(end + 16);
    const directory = central;
    let local = 0;
    const members = [];
    for (let index = 0; index < count; index++) {
        expect(bytes.readUInt32LE(central)).toBe(0x02014b50);
        expect(bytes.readUInt32LE(local)).toBe(0x04034b50);
        expect(bytes.readUInt32LE(central + 42)).toBe(local);
        expect(bytes.readUInt16LE(central + 10)).toBe(0);
        const nameLength = bytes.readUInt16LE(central + 28);
        const name = bytes.toString("utf8", central + 46, central + 46 + nameLength);
        expect(bytes.toString("utf8", local + 30, local + 30 + nameLength)).toBe(name);
        const start = local + 30 + nameLength;
        const content = bytes.subarray(start, start + bytes.readUInt32LE(central + 24));
        expect(crc32(content)).toBe(bytes.readUInt32LE(central + 16));
        members.push({ name, bytes: content });
        local = start + content.length;
        central += 46 + nameLength;
    }
    expect(central).toBe(end);
    expect(local).toBe(directory);
    return members;
}

function corruptPngData(source: Buffer): Buffer {
    const bytes = Buffer.from(source);
    for (let cursor = 8; cursor + 12 < bytes.length;) {
        const length = bytes.readUInt32BE(cursor);
        if (bytes.toString("ascii", cursor + 4, cursor + 8) === "IDAT") {
            bytes.fill(0, cursor + 8, cursor + 8 + length);
            bytes.writeUInt32BE(crc32(bytes.subarray(cursor + 4, cursor + 8 + length)), cursor + 8 + length);
            return bytes;
        }
        cursor += length + 12;
    }
    throw Error("Missing fixture data");
}

async function r11Png(page: Page, kind: "four" | "alpha" | "opaque", size = { width: 256, height: 256 }) {
    const fixture = await page.evaluate(async ({ kind, width, height }) => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d")!;
        const pixels = context.createImageData(width, height);
        const palette = [[0, 0, 0, 0], [240, 40, 12, 255], [12, 40, 240, 255], [24, 128, 232, 128]];
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const color = kind === "four" ? palette[((x >> 2) ^ (y >> 2) ^ ((x * y) >> 7)) & 3] :
                    kind === "opaque" ? [x, y, (11 * x + 17 * y) & 255, 255] : [x, (x + y) & 255, 230, y];
                pixels.data.set(color, 4 * (y * width + x));
            }
        }
        context.putImageData(pixels, 0, 0);
        const png = await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), "image/png"));
        const data = await png.arrayBuffer();
        const rgba = width === 256 && height === 256 ? context.getImageData(0, 0, width, height).data : null;
        canvas.width = canvas.height = 0;
        function base64(bytes: Uint8Array | Uint8ClampedArray) {
            let binary = "";
            for (const byte of bytes) binary += String.fromCharCode(byte);
            return btoa(binary);
        }
        return { png: base64(new Uint8Array(data)), rgba: rgba ? base64(rgba) : null };
    }, { kind, ...size });
    return { bytes: Buffer.from(fixture.png, "base64"), rgba: fixture.rgba ? Buffer.from(fixture.rgba, "base64") : null };
}

interface PngWorkerProbe {
    protocol: string;
    detached: boolean;
    bytes: number;
    sourceIntact: boolean;
    url: string;
    terminated: boolean;
}

async function probePngWorker(page: Page) {
    await page.addInitScript(() => {
        const pngProbe: PngWorkerProbe[] = [];
        const revokedPngProbe: string[] = [];
        const state = { pngProbe, revokedPngProbe, cancelPng: 0 };
        Object.assign(window, state);
        const revoke = URL.revokeObjectURL;
        URL.revokeObjectURL = url => { revokedPngProbe.push(url); revoke.call(URL, url); };
        const getImageData = CanvasRenderingContext2D.prototype.getImageData;
        const drawImage = CanvasRenderingContext2D.prototype.drawImage;
        const drawn = new WeakSet<CanvasRenderingContext2D>();
        let borrowed: Uint8ClampedArray | undefined;
        CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
            Reflect.apply(drawImage, this, args);
            drawn.add(this);
        };
        CanvasRenderingContext2D.prototype.getImageData = function (...args: Parameters<typeof getImageData>) {
            const result = getImageData.apply(this, args);
            if (drawn.has(this) && args[2] > 1 && result.data.length === args[2] * args[3] * 4) borrowed = result.data;
            return result;
        };
        const NativeWorker = Worker;
        window.Worker = class extends NativeWorker {
            private pngEntry?: PngWorkerProbe;
            constructor(private readonly asset: string | URL, options?: WorkerOptions) { super(asset, options); }
            postMessage(message: unknown, transfer?: Transferable[] | StructuredSerializeOptions) {
                const packet = message as { protocol?: string; rgba?: ArrayBuffer };
                const bytes = packet.rgba?.byteLength ?? 0;
                if (Array.isArray(transfer)) super.postMessage(message, transfer);
                else super.postMessage(message, transfer);
                if (packet.protocol !== "png-lossless-r13") return;
                this.pngEntry = { protocol: packet.protocol, url: String(this.asset), bytes, detached: packet.rgba?.byteLength === 0,
                    sourceIntact: borrowed?.byteLength === bytes, terminated: false };
                pngProbe.push(this.pngEntry);
                if (pngProbe.length === (window as unknown as typeof state).cancelPng) {
                    queueMicrotask(() => [...document.querySelectorAll("button")]
                        .find(button => button.textContent?.trim() === "Cancel")?.click());
                }
            }
            terminate() {
                if (this.pngEntry) this.pngEntry.terminated = true;
                super.terminate();
            }
        };
    });
}

async function checkR11Pixels(bytes: Buffer, rgba: Buffer | null) {
    expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const actual = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect(actual.info).toMatchObject({ width: 256, height: 256, channels: 4 });
    expect(actual.data.equals(rgba!)).toBe(true);
}

test("R13-P01/P02/P04 PNG target verifies exact normalized pixels and terminates real workers", async ({ page }, info) => {
    await probePngWorker(page);
    await advanceMode(page, "target");
    const inputs = await Promise.all([r11Png(page, "four"), r11Png(page, "alpha"), r11Png(page, "opaque")]);
    const input = page.getByLabel("Choose image", { exact: true });
    await waitForFileInput(page, input);
    const option = page.getByLabel("Try lossless PNG optimization");
    const target = page.getByRole("spinbutton", { name: "Maximum output bytes" });
    const action = page.getByRole("button", { name: "Find target size" });
    const output = page.getByRole("link", { name: "Download target result" });
    const probes = () => page.evaluate(() => (window as unknown as { pngProbe: PngWorkerProbe[] }).pngProbe);
    const storage = () => page.evaluate(() => ({ local: Object.entries(localStorage).filter(([key]) => key !== "analytic_event_count"),
        session: Object.entries(sessionStorage) }));
    const beforeStorage = await storage();
    const submitted: string[] = [];
    page.on("request", request => { if (request.method() !== "GET") submitted.push(new URL(request.url()).pathname); });
    const setSource = (buffer: Buffer) => input.setInputFiles({ name: "r11-witness.png", mimeType: "image/png", buffer });
    await setSource(inputs[0].bytes);
    await expect(option).toBeChecked();
    await expect(page.getByLabel("Allow smaller dimensions")).not.toBeChecked();
    await target.fill(String(inputs[0].bytes.length));
    await action.click();
    const native = await saveCompression(page, output);
    expect(await probes()).toEqual([]);
    expect(native.bytes.length).toBe(inputs[0].bytes.length);
    await checkR11Pixels(native.bytes, inputs[0].rgba);
    await expect(page.getByText(/Lossless PNG optimization preserved/)).toHaveCount(0);

    const facts = [];
    for (const [index, cap] of [6000, 11000, 2000].entries()) {
        const witness = inputs[index];
        if (index !== 0) await setSource(witness.bytes);
        await target.fill(String(cap));
        await action.click();
        const result = await saveCompression(page, output);
        await checkR11Pixels(result.bytes, witness.rgba);
        expect(result.bytes.length).toBeLessThanOrEqual(cap);
        await expect(page.getByText("Lossless PNG optimization preserved the normalized pixels.")).toBeVisible();
        facts.push({ sourceBytes: witness.bytes.length, outputBytes: result.bytes.length, cap,
            sourceSha256: createHash("sha256").update(witness.bytes).digest("hex"),
            outputSha256: createHash("sha256").update(result.bytes).digest("hex"),
            normalizedRgbaSha256: createHash("sha256").update(witness.rgba!).digest("hex") });
        if (index !== 0) continue;
        await target.fill(String(result.bytes.length));
        await action.click();
        expect((await saveCompression(page, output)).bytes).toEqual(result.bytes);
        for (const tooSmall of [5000, result.bytes.length - 1]) {
            await target.fill(String(tooSmall));
            await action.click();
            await expect(page.getByRole("alert").filter({ hasText: "Smallest verified attempt" }))
                .toContainText(String(result.bytes.length) + " bytes");
            await expect(output).toHaveCount(0);
        }
    }
    const lastOutputUrl = await output.getAttribute("href");
    await option.uncheck();
    await expect(output).toHaveCount(0);
    await action.click();
    await expect(page.getByRole("alert").filter({ hasText: "Smallest verified attempt" })).toBeVisible();
    const records = await probes();
    expect(records).toHaveLength(6);
    for (const record of records) {
        expect(record).toMatchObject({ bytes: 262144, detached: true, sourceIntact: true, terminated: true });
        expect(new URL(record.url).origin).toBe(new URL(page.url()).origin);
    }
    const revoked = await page.evaluate(() => (window as unknown as { revokedPngProbe: string[] }).revokedPngProbe);
    expect(revoked.filter(url => url === lastOutputUrl)).toHaveLength(1);
    expect(submitted).toEqual([]);
    expect(await storage()).toEqual(beforeStorage);
    await info.attach("r13-png-evidence", { body: JSON.stringify({ facts, records }), contentType: "application/json" });
});

test("R13-P04 PNG target batch archives only verified outputs and keeps completed work on cancellation", async ({ page }, info) => {
    await probePngWorker(page);
    await advanceMode(page, "batch");
    const four = await r11Png(page, "four");
    const alpha = await r11Png(page, "alpha");
    const opaque = await r11Png(page, "opaque");
    await page.getByRole("combobox", { name: "Batch operation" }).selectOption("target");
    await page.getByRole("combobox", { name: "Output format" }).selectOption("png");
    await expect(page.getByLabel("Try lossless PNG optimization")).toBeChecked();
    await page.getByRole("spinbutton", { name: "Maximum output bytes" }).fill("6000");
    const picker = page.getByLabel("Choose batch images", { exact: true });
    await waitForFileInput(page, picker);
    await picker.setInputFiles([four, alpha, opaque].map((fixture, i) =>
        ({ name: "r11-witness-" + (i + 1) + ".png", mimeType: "image/png", buffer: fixture.bytes })));
    const run = page.getByRole("button", { name: "Compress batch" });
    await run.click();
    const first = await saveCompression(page, page.getByRole("link", { name: "Download result 1" }));
    const third = await saveCompression(page, page.getByRole("link", { name: "Download result 3" }));
    await checkR11Pixels(first.bytes, four.rgba);
    await checkR11Pixels(third.bytes, opaque.rgba);
    await expect(page.getByRole("link", { name: "Download result 2" })).toHaveCount(0);
    await expect(page.getByRole("alert").filter({ hasText: "Smallest verified attempt" })).toBeVisible();
    await page.getByRole("checkbox", { name: /successful outputs only/i }).check();
    const zip = await saveCompression(page, page.getByRole("button", { name: "Download ZIP", exact: true }));
    expect(compressionZip(zip.bytes)).toEqual([first, third]);

    await page.evaluate(() => { (window as unknown as { cancelPng: number }).cancelPng = 4; });
    await run.click();
    await expect(page.getByText("Cancelled", { exact: true })).toHaveCount(2);
    expect((await saveCompression(page, page.getByRole("link", { name: "Download result 1" }))).bytes).toEqual(first.bytes);
    await expect(page.getByRole("link", { name: "Download result 3" })).toHaveCount(0);
    const records = await page.evaluate(() => (window as unknown as { pngProbe: PngWorkerProbe[] }).pngProbe);
    expect(records).toHaveLength(4);
    expect(records.every(record => record.detached && record.terminated)).toBe(true);
    const lastOutputUrl = await page.getByRole("link", { name: "Download result 1" }).getAttribute("href");
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.getByRole("link", { name: /^Download result \d+$/ })).toHaveCount(0);
    const revoked = await page.evaluate(() => (window as unknown as { revokedPngProbe: string[] }).revokedPngProbe);
    expect(revoked.filter(url => url === lastOutputUrl)).toHaveLength(1);
    await info.attach("r13-png-batch-evidence", { body: JSON.stringify({ records, zipBytes: zip.bytes.length,
        members: [first, third].map(member => ({ name: member.name, bytes: member.bytes.length, crc32: crc32(member.bytes) })) }),
    contentType: "application/json" });
});

test("R13-P04 Basic, JPEG and WebP targets, and Compare start no PNG optimizer", async ({ page }) => {
    await probePngWorker(page);
    await page.goto("/tool/image-compressor");
    const source = await r11Png(page, "four");
    const input = page.getByLabel("Choose image", { exact: true });
    await waitForFileInput(page, input);
    await input.setInputFiles({ name: "r11-witness.png", mimeType: "image/png", buffer: source.bytes });
    const option = page.getByLabel("Try lossless PNG optimization");
    await expect(option).toHaveCount(0);
    await page.getByRole("button", { name: "Compress image" }).click();
    await expect(page.getByRole("heading", { name: "No smaller file produced" })).toBeVisible();
    const mode = page.getByRole("combobox", { name: "Compression mode", exact: true });
    await mode.selectOption("target");
    const format = page.getByRole("combobox", { name: "Output format" });
    await page.getByRole("spinbutton", { name: "Maximum output bytes" }).fill("1");
    for (const value of ["jpeg", "webp"]) {
        await format.selectOption(value);
        await expect(option).toHaveCount(0);
        await page.getByRole("button", { name: "Find target size" }).click();
        await expect(page.getByRole("alert").filter({ hasText: "Smallest verified attempt" })).toBeVisible();
    }
    await mode.selectOption("compare");
    await expect(option).toHaveCount(0);
    await page.getByRole("button", { name: "Compare JPEG, WebP and AVIF" }).click();
    await expect(page.getByRole("link", { name: "Download AVIF" })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { pngProbe: PngWorkerProbe[] }).pngProbe)).toEqual([]);
});

test("R13-P05 measures a large real PNG at locked dimensions and closes the worker", async ({ page }, info) => {
    const size = { width: 6000, height: 5000 };
    await probePngWorker(page);
    await advanceMode(page, "target");
    const source = await r11Png(page, "four", size);
    const input = page.getByLabel("Choose image", { exact: true });
    await waitForFileInput(page, input);
    await input.setInputFiles({ name: "r13-large.png", mimeType: "image/png", buffer: source.bytes });
    const cap = page.getByRole("spinbutton", { name: "Maximum output bytes" });
    const run = page.getByRole("button", { name: "Find target size" });
    const output = page.getByRole("link", { name: "Download target result" });
    await cap.fill(String(source.bytes.length - 1));
    const start = performance.now();
    await run.click();
    const result = await saveCompression(page, output);
    const elapsedMs = Math.round(performance.now() - start);
    expect(result.bytes.length).toBeLessThan(source.bytes.length);
    const actual = await sharp(result.bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const expected = await sharp(source.bytes).ensureAlpha().raw().toBuffer();
    expect(actual.info).toMatchObject({ ...size, channels: 4 });
    expect(actual.data.equals(expected)).toBe(true);
    const records = await page.evaluate(() => (window as unknown as { pngProbe: PngWorkerProbe[] }).pngProbe);
    expect(records).toEqual([expect.objectContaining({ bytes: 120_000_000, detached: true, sourceIntact: true, terminated: true })]);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(output).toHaveCount(0);
    await info.attach("r13-png-resource", { body: JSON.stringify({ ...size, sourceBytes: source.bytes.length,
        outputBytes: result.bytes.length, elapsedMs, rgbaBytes: actual.data.byteLength, records }), contentType: "application/json" });
});

test("I10-T02 verified byte target keeps dimensions locked until smaller dimensions are allowed", async ({ page }, info) => {
    await advanceMode(page, "target");
    const original = await noisyPng(page);
    await selectAdvancedStill(page, original);
    const target = page.getByRole("spinbutton", { name: "Maximum output bytes" });
    const action = page.getByRole("button", { name: "Find target size" });
    const output = page.getByRole("link", { name: "Download target result" });
    await expect(target).toHaveValue("");
    await expect(page.getByRole("combobox", { name: "Output format" })).toHaveValue("png");
    await expect(page.getByLabel("Allow smaller dimensions")).not.toBeChecked();
    await target.fill(String(original.length));
    await action.press("Enter");
    const full = await saveCompression(page, output);
    expect(full.name).toBe("r6-synthetic-private-compressed.png");
    expect(full.bytes.length).toBe(original.length);
    expect(await decodeCompressed(page, full.bytes, "image/png")).toMatchObject({ width: 400, height: 200 });

    await page.getByLabel("Try lossless PNG optimization").uncheck();
    await target.fill(String(routeCap));
    await action.click();
    await expect(page.getByRole("alert").filter({ hasText: "Smallest verified attempt" })).toContainText("208059 bytes at 400 × 200");
    await expect(output).toHaveCount(0);
    await page.getByLabel("Allow smaller dimensions").check();
    await action.click();
    const resized = await saveCompression(page, output);
    expect(resized.bytes.length).toBe(115582);
    expect(resized.bytes.length).toBeLessThanOrEqual(routeCap);
    expect(await decodeCompressed(page, resized.bytes, "image/png")).toMatchObject({ width: 300, height: 150 });

    await page.getByLabel("Allow smaller dimensions").uncheck();
    await page.getByRole("combobox", { name: "Output format" }).selectOption("webp");
    await page.getByRole("spinbutton", { name: "Minimum quality" }).fill("90");
    await target.fill("1");
    await page.evaluate(() => {
        const toBlob = HTMLCanvasElement.prototype.toBlob;
        const calls: unknown[] = [];
        Object.assign(window, { targetEncodes: calls });
        HTMLCanvasElement.prototype.toBlob = function (callback, mime, quality) {
            calls.push([this.width, this.height, mime, quality]);
            return toBlob.call(this, callback, mime, quality);
        };
    });
    await action.click();
    await expect(page.getByRole("alert").filter({ hasText: "No verified output met the target" })).toBeVisible();
    await expect(output).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { targetEncodes: unknown[] }).targetEncodes)).toEqual(
        [[400, 200, "image/webp", 1], [400, 200, "image/webp", 0.95], [400, 200, "image/webp", 0.9]]);
    info.annotations.push({ type: "measured-target", description: "exact 208059 bytes at 400×200; cap 161820 yielded 115582 bytes at 300×150; WebP 1 byte impossible with floor 90" });
});

test("I10-T03 compares JPEG, WebP and AVIF with actual signatures, dimensions and alpha", async ({ page }, info) => {
    await advanceMode(page, "compare");
    await selectAdvancedStill(page, await noisyPng(page));
    await expect(page.getByRole("spinbutton", { name: "Nominal quality" })).toHaveValue("80");
    await expect(page.getByText(/WebP and AVIF support transparency/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Compare JPEG, WebP and AVIF" })).toBeEnabled();
    await page.getByRole("button", { name: "Compare JPEG, WebP and AVIF" }).press("Enter");
    const jpeg = await saveCompression(page, page.getByRole("link", { name: "Download JPEG" }));
    const webp = await saveCompression(page, page.getByRole("link", { name: "Download WebP" }));
    const avif = await saveCompression(page, page.getByRole("link", { name: "Download AVIF" }));
    expect(avif.name).toMatch(/-compressed\.avif$/);
    expect(avif.bytes.toString("ascii", 4, 12)).toBe("ftypavif");
    expect(await decodeCompressed(page, avif.bytes, "image/avif")).toEqual({ width: 400, height: 200, pixel: [0, 0, 0, 0] });
    await expect(page.getByText("AVIF \u00b7 400 \u00d7 200 px \u00b7 " + avif.bytes.length + " bytes")).toBeVisible();
    expect(jpeg.bytes.subarray(0, 2)).toEqual(Buffer.of(255, 216));
    expect(webp.bytes.toString("ascii", 8, 12)).toBe("WEBP");
    const jpegRead = await decodeCompressed(page, jpeg.bytes, "image/jpeg");
    const webpRead = await decodeCompressed(page, webp.bytes, "image/webp");
    expect(jpegRead).toMatchObject({ width: 400, height: 200 });
    expect(jpegRead.pixel.slice(0, 3).every(channel => channel >= 247)).toBe(true);
    expect(jpegRead.pixel[3]).toBe(255);
    expect(webpRead).toMatchObject({ width: 400, height: 200 });
    expect(webpRead.pixel[3]).toBe(0);
    info.annotations.push({ type: "comparison-bytes", description: "JPEG " + jpeg.bytes.length + "; WebP " + webp.bytes.length + "; AVIF " + avif.bytes.length });
});

test("I10-T04 batches duplicate names and a corrupt image, then verifies successful-only ZIP contents", async ({ page }, info) => {
    await advanceMode(page, "batch");
    const source = await noisyPng(page);
    const input = page.getByLabel("Choose batch images");
    await input.setInputFiles([
        { name: "same.png", mimeType: "image/png", buffer: source },
        { name: "broken.png", mimeType: "image/png", buffer: corruptPngData(source) },
        { name: "same.png", mimeType: "image/png", buffer: source },
    ]);
    await page.getByRole("combobox", { name: "Output format" }).selectOption("jpeg");
    await page.getByRole("button", { name: "Compress batch" }).click();
    await expect(page.getByRole("status").filter({ hasText: "2 of 3 outputs ready" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download result 2" })).toHaveCount(0);
    const first = await saveCompression(page, page.getByRole("link", { name: "Download result 1" }));
    const third = await saveCompression(page, page.getByRole("link", { name: "Download result 3" }));
    expect([first.name, third.name]).toEqual(["same-compressed.jpg", "same-compressed-2.jpg"]);
    expect(first.bytes.length).toBeLessThan(source.length);
    const zipButton = page.getByRole("button", { name: "Download ZIP", exact: true });
    await expect(zipButton).toBeDisabled();
    await page.getByLabel(/Download successful outputs only/).check();
    const zip = await saveCompression(page, zipButton);
    expect(zip.name).toBe("compressed-images.zip");
    expect(compressionZip(zip.bytes)).toEqual([first, third]);
    info.annotations.push({ type: "archive-bytes", description: zip.bytes.length + " with members " + first.bytes.length + ", " + third.bytes.length });

    await page.getByRole("combobox", { name: "Batch operation" }).selectOption("target");
    await page.getByRole("spinbutton", { name: "Maximum output bytes" }).fill("1");
    await page.getByRole("button", { name: "Compress batch" }).click();
    await expect(page.getByRole("status").filter({ hasText: "0 of 3 outputs ready" })).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "Smallest verified attempt" })).toHaveCount(2);
    await expect(page.getByRole("link", { name: /^Download result \d+$/ })).toHaveCount(0);
});

test("I10-T04/T05 cancellation keeps completed images and aborts a ZIP without exposing a stale download", async ({ page }) => {
    await advanceMode(page, "batch");
    const source = await noisyPng(page);
    await page.getByLabel("Choose batch images").setInputFiles([
        { name: "one.png", mimeType: "image/png", buffer: source },
        { name: "two.png", mimeType: "image/png", buffer: source },
    ]);
    await page.getByRole("combobox", { name: "Output format" }).selectOption("jpeg");
    await page.evaluate(() => {
        const actual = HTMLCanvasElement.prototype.toBlob;
        let encodes = 0;
        HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
            if (++encodes !== 2) return actual.call(this, callback, ...args);
            return actual.call(this, blob => Object.assign(window, { releaseR6Encode: () => callback(blob) }), ...args);
        };
    });
    await page.getByRole("button", { name: "Compress batch" }).click();
    await page.waitForFunction(() => "releaseR6Encode" in window);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.evaluate(() => (window as unknown as { releaseR6Encode(): void }).releaseR6Encode());
    await expect(page.getByRole("status").filter({ hasText: "Cancelled. 1 of 2 outputs ready" })).toBeVisible();
    await page.getByLabel(/Download successful outputs only/).check();
    await page.evaluate(() => {
        const actual = SubtleCrypto.prototype.digest;
        SubtleCrypto.prototype.digest = async function (...args) {
            const digest = await actual.apply(this, args);
            return new Promise(resolve => Object.assign(window, { releaseR6Digest: () => resolve(digest) }));
        };
    });
    const zip = page.getByRole("button", { name: "Download ZIP", exact: true });
    await zip.click();
    await page.waitForFunction(() => "releaseR6Digest" in window);
    await page.getByRole("button", { name: "Cancel ZIP", exact: true }).click();
    await page.evaluate(() => (window as unknown as { releaseR6Digest(): void }).releaseR6Digest());
    await expect(zip).toBeEnabled();
    await expect(page.getByRole("link", { name: "Download ZIP", exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Download result 1" })).toBeVisible();
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.getByRole("link", { name: "Download result 1" })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

/** The ordinary-flow footer follows the content and leaves natural scrolling and processed actions intact. */
async function expectFixedFooterKeepsActionsReachable(page: Page, actions: Locator[]) {
    const hrefs = async () => Promise.all(actions.map(action => action.getAttribute("href")));
    const before = await hrefs();
    expect(before.every(href => !!href)).toBe(true);
    {
        const state = "always-open";
        const layout = await page.evaluate(() => {
            const element = document.querySelector("footer")!, main = document.querySelector("main")!;
            return { position: getComputedStyle(element).position,
                scrollOwner: document.scrollingElement?.tagName, mainOverflow: getComputedStyle(main).overflowY, horizontalOverflow: document.documentElement.scrollWidth > innerWidth };
        });
        expect(layout, `${state} footer layout`).toEqual({ position: "static", scrollOwner: "HTML", mainOverflow: "visible", horizontalOverflow: false });
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        const end = await page.evaluate(() => ({ mainBottom: document.querySelector("main")!.getBoundingClientRect().bottom, footerTop: document.querySelector("footer")!.getBoundingClientRect().top }));
        expect(end.mainBottom, `${state}: the last content can be brought above the footer`).toBeLessThanOrEqual(end.footerTop + 1);
        for (const action of actions) {
            await action.evaluate(element => element.scrollIntoView({ block: "nearest" }));
            await expect(action).toBeInViewport();
            const reachable = await action.evaluate(element => {
                const box = element.getBoundingClientRect(), footerBox = document.querySelector("footer")!.getBoundingClientRect();
                const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
                return { notBeneathFooter: box.bottom <= footerBox.top + 1, receivesPointer: !!hit && element.contains(hit) };
            });
            expect(reachable, `${state}: the action is not obstructed by the footer`).toEqual({ notBeneathFooter: true, receivesPointer: true });
        }
    }
    expect(await hrefs(), "The footer leaves the processed result untouched").toEqual(before);
}

// The tool's own previews only: the page's worked-example section legitimately shows its sample images (marked data-example-asset).
const toolImage = (page: Page) => page.getByRole("img").and(page.locator(":not([data-example-asset])"));
const fixturePath = (extension: string) => path.resolve(`test/fixtures/images/compressor-source.${extension}`);
async function selectSource(page: Page, extension = "jpg") {
    await page.getByLabel("Choose image").setInputFiles(fixturePath(extension));
    await expect(page.getByText(/Source: 240 × 180 px/)).toBeVisible();
    await expect(page.getByRole("img", { name: "Selected source image preview" })).toBeVisible();
}
async function compress(page: Page) {
    await page.getByRole("button", { name: "Compress image", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Compressed image ready" })).toBeVisible();
}
async function inspectResult(page: Page) {
    const url = await page.getByRole("img", { name: "Compressed image preview" }).getAttribute("src");
    return page.evaluate(async url => {
        const blob = await (await fetch(url!)).blob(); const bitmap = await createImageBitmap(blob);
        try {
            const canvas = document.createElement("canvas"); canvas.width = bitmap.width; canvas.height = bitmap.height;
            const context = canvas.getContext("2d")!; context.drawImage(bitmap, 0, 0);
            return { width: bitmap.width, height: bitmap.height, mime: blob.type, bytes: blob.size, alpha: context.getImageData(2, 2, 1, 1).data[3] };
        } finally { bitmap.close(); }
    }, url);
}
async function instrumentUrls(page: Page) {
    await page.addInitScript(() => {
        const log = { created: [] as string[], revoked: [] as string[] };
        Object.assign(window, { compressorUrls: log });
        const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
        URL.createObjectURL = blob => { const url = create(blob); log.created.push(url); return url; };
        URL.revokeObjectURL = url => { log.revoked.push(url); revoke(url); };
    });
}
const urls = (page: Page) => page.evaluate(() => (window as unknown as { compressorUrls: { created: string[]; revoked: string[] } }).compressorUrls);

test("Compressor route, image category and discovery use the existing registry", async ({ page }) => {
    expect((await page.goto("/tool/image-compressor"))?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Image Compressor", exact: true, level: 1 })).toBeVisible();
    await expect(page.getByLabel("Choose image")).toBeVisible();
    await page.goto("/category/image");
    const links = page.getByRole("main").locator('a[href^="/tool/"]');
    await expect(links).toHaveCount(7);
    await expect(links).toContainText(["Image Resizer", "Image Compressor", "Image Converter"]);
    await page.goto("/discover");
    await expect(page.getByRole("main").locator('a[href^="/tool/"]')).toHaveCount(TOOL_SLUG.length);
    await page.getByRole("main").getByRole("link", { name: /Image Compressor/ }).click();
    await expect(page).toHaveURL(/\/tool\/image-compressor$/);
});

for (const [extension, mime] of [["jpg", "image/jpeg"], ["png", "image/png"], ["webp", "image/webp"]]) {
    test(`${extension} native encoding reduces actual bytes and preserves dimensions`, async ({ page }, testInfo) => {
        await page.goto("/tool/image-compressor"); await selectSource(page, extension);
        if (extension === "png") {
            await expect(page.getByLabel("Quality", { exact: true })).toHaveCount(0);
            await expect(page.getByText("PNG uses lossless browser re-encoding. Some PNG files may not become smaller.")).toBeVisible();
        } else {
            await expect(page.getByLabel("Quality", { exact: true })).toHaveValue("80");
            await page.getByLabel("Quality", { exact: true }).fill("60");
        }
        await compress(page);
        const result = await inspectResult(page), sourceBytes = (await stat(fixturePath(extension))).size;
        expect(result).toMatchObject({ width: 240, height: 180, mime, alpha: extension === "png" ? 0 : 255 });
        expect(result.bytes).toBeGreaterThan(0); expect(result.bytes).toBeLessThan(sourceBytes);
        const saved = sourceBytes - result.bytes, percent = saved / sourceBytes * 100;
        const region = page.getByRole("region", { name: "Compressed image ready" });
        await expect(region).toContainText(`(${sourceBytes} bytes)`);
        await expect(region).toContainText(`(${result.bytes} bytes)`);
        await expect(region).toContainText(`${saved} bytes saved (${percent.toFixed(1)}% reduction)`);
        const downloadPromise = page.waitForEvent("download");
        await page.getByRole("link", { name: "Download compressed image" }).click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toBe(`compressor-source-compressed.${extension}`);
        const destination = testInfo.outputPath(`download.${extension}`); await download.saveAs(destination);
        expect((await stat(destination)).size).toBe(result.bytes);
        await testInfo.attach("actual-compression", { body: JSON.stringify({ sourceBytes, ...result, saved, percent, filename: download.suggestedFilename() }), contentType: "application/json" });
    });
}

test("equal or larger native PNG encoding has no result URL or download", async ({ page }, testInfo) => {
    await instrumentUrls(page); await page.goto("/tool/image-compressor");
    const file = path.resolve("test/fixtures/images/resizer-source.png");
    await page.getByLabel("Choose image").setInputFiles(file);
    await expect(page.getByText(/Source: 80 × 60 px/)).toBeVisible();
    await page.getByRole("button", { name: "Compress image", exact: true }).click();
    await expect(page.getByRole("heading", { name: "No smaller file produced" })).toBeVisible();
    await expect(page.getByText("Candidate encoded size")).toBeVisible();
    await expect(page.getByRole("region", { name: "No smaller file produced" })).toContainText("did not produce a smaller file");
    await expect(page.getByRole("link", { name: "Download compressed image" })).toHaveCount(0);
    await expect(page.getByRole("img", { name: "Compressed image preview" })).toHaveCount(0);
    expect((await urls(page)).created).toHaveLength(1);
    await testInfo.attach("no-reduction", { body: JSON.stringify({ sourceBytes: (await stat(file)).size, text: await page.getByRole("region", { name: "No smaller file produced" }).innerText(), urls: await urls(page) }), contentType: "application/json" });
    await selectSource(page); await compress(page);
});

test("Quality, repetition, replacement, Reset and unmount release owned URLs", async ({ page }, testInfo) => {
    await instrumentUrls(page); await page.goto("/tool/image-compressor"); await selectSource(page); await compress(page);
    const first = await urls(page); expect(first.created).toHaveLength(2);
    await page.getByLabel("Quality", { exact: true }).fill("60");
    await expect(page.getByRole("link", { name: "Download compressed image" })).toHaveCount(0);
    expect((await urls(page)).revoked).toEqual([first.created[1]]);
    await compress(page); await compress(page);
    expect((await urls(page)).revoked).toContain((await urls(page)).created[2]);
    await selectSource(page, "webp");
    await expect(page.getByLabel("Quality", { exact: true })).toHaveValue("80");
    expect((await urls(page)).revoked.slice().sort()).toEqual((await urls(page)).created.slice(0, 4).sort());
    await compress(page); await page.getByRole("button", { name: "Reset", exact: true }).click();
    expect((await urls(page)).revoked.slice().sort()).toEqual((await urls(page)).created.slice().sort());
    await expect(page.getByLabel("Choose image")).toHaveValue("");
    await expect(toolImage(page)).toHaveCount(0);
    await selectSource(page); await expect(page.getByLabel("Quality", { exact: true })).toHaveValue("80"); await compress(page);
    // Below 1024px the primary links are inside the Menu.
    if ((page.viewportSize()?.width ?? 1280) < 1024) await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "All tools", exact: true }).click();
    await expect(page).toHaveURL(/\/discover$/);
    await expect.poll(async () => (await urls(page)).revoked.length).toBe(8);
    const log = await urls(page); expect(log.revoked.slice().sort()).toEqual(log.created.slice().sort());
    await testInfo.attach("object-url-lifecycle", { body: JSON.stringify(log), contentType: "application/json" });
});

test("Reset and replacement reject a pending encode and close its stale bitmap", async ({ page }, testInfo) => {
    await page.addInitScript(() => {
        const native = window.createImageBitmap.bind(window);
        const control = { hold: false, pending: false, closed: false, release: () => {} };
        Object.assign(window, { compressorDecode: control });
        window.createImageBitmap = ((...args: Parameters<typeof createImageBitmap>) => {
            const operation = native(...args);
            if (!control.hold) return operation;
            control.hold = false;
            return operation.then(bitmap => new Promise<ImageBitmap>(resolve => {
                const close = bitmap.close.bind(bitmap); bitmap.close = () => { control.closed = true; close(); };
                control.pending = true; control.release = () => resolve(bitmap);
            }));
        }) as typeof createImageBitmap;
    });
    await page.goto("/tool/image-compressor"); await selectSource(page);
    await page.evaluate(() => { (window as unknown as { compressorDecode: { hold: boolean } }).compressorDecode.hold = true; });
    await page.getByRole("button", { name: "Compress image", exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { compressorDecode: { pending: boolean } }).compressorDecode.pending)).toBe(true);
    await page.getByRole("button", { name: "Reset", exact: true }).click(); await selectSource(page, "png");
    await page.evaluate(() => { (window as unknown as { compressorDecode: { release: () => void } }).compressorDecode.release(); });
    await expect.poll(() => page.evaluate(() => (window as unknown as { compressorDecode: { closed: boolean } }).compressorDecode.closed)).toBe(true);
    await expect(page.getByText("compressor-source.png", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download compressed image" })).toHaveCount(0);
    await testInfo.attach("stale-operation", { body: JSON.stringify({ staleBitmapClosed: true, newerSelectionPreserved: true, staleResultAdopted: false }), contentType: "application/json" });
});

test("unsupported, empty and corrupt files fail recoverably", async ({ page }) => {
    await page.goto("/tool/image-compressor");
    const input = page.getByLabel("Choose image"), alert = page.getByRole("main").getByRole("alert");
    await input.setInputFiles({ name: "wrong.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not an image") });
    await expect(alert).toContainText("not valid JPEG, PNG, or WebP image content");
    await input.setInputFiles({ name: "empty.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(0) });
    await expect(alert).toContainText("non-empty");
    await input.setInputFiles({ name: "corrupt.jpg", mimeType: "image/jpeg", buffer: Buffer.from([255, 216, 255, 0, 1]) });
    await expect(alert).toContainText("could not be decoded");
    await expect(toolImage(page)).toHaveCount(0);
    await selectSource(page); await compress(page);
});

test("oversized source is rejected before decode", async ({ page }) => {
    await page.goto("/tool/image-compressor");
    await page.getByLabel("Choose image").setInputFiles({ name: "large.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(26_214_401) });
    await expect(page.getByRole("main").getByRole("alert")).toContainText("maximum file size is 25 MiB");
    await expect(toolImage(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Compress image", exact: true })).toBeDisabled();
});

test("actual signature overrides misleading filename and MIME", async ({ page }) => {
    await page.goto("/tool/image-compressor");
    await page.getByLabel("Choose image").setInputFiles({ name: "wrong.png", mimeType: "image/webp", buffer: await readFile(fixturePath("jpg")) });
    await expect(page.getByText(/Source: 240 × 180 px/)).toBeVisible(); await compress(page);
    expect((await inspectResult(page)).mime).toBe("image/jpeg");
    await expect(page.getByRole("link", { name: "Download compressed image" })).toHaveAttribute("download", "wrong-compressed.jpg");
});

for (const failure of ["context", "encoding", "mime"] as const) {
    test(`canvas ${failure} failure stays recoverable without a result`, async ({ page }) => {
        await page.goto("/tool/image-compressor"); await selectSource(page);
        await page.evaluate(kind => {
            if (kind === "context") HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
            else HTMLCanvasElement.prototype.toBlob = callback => callback(kind === "mime" ? new Blob(["wrong"], { type: "image/png" }) : null);
        }, failure);
        await page.getByRole("button", { name: "Compress image", exact: true }).click();
        await expect(page.getByRole("main").getByRole("alert")).toContainText(failure === "context" ? "could not create the canvas" : "could not encode");
        await expect(page.getByRole("link", { name: "Download compressed image" })).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Reset", exact: true })).toBeVisible();
    });
}

test("file information stays outside URL, storage and application network requests", async ({ page }, testInfo) => {
    const marker = "PRIVATE_COMPRESSOR_FILENAME_MARKER";
    const requests: { url: string; body: string | null }[] = [];
    page.on("request", request => requests.push({ url: request.url(), body: request.postData() }));
    await page.goto("/tool/image-compressor");
    // Wait for the existing mount event before taking the privacy baseline.
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("analytic_event_count") ?? "{}").tool_opened)).toBe(1);
    const storageBefore = await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
    await page.getByLabel("Choose image").setInputFiles({ name: `${marker}.jpg`, mimeType: "image/jpeg", buffer: await readFile(fixturePath("jpg")) });
    await expect(page.getByText(/Source: 240 × 180 px/)).toBeVisible(); await compress(page);
    expect(page.url()).not.toContain(marker); expect(new URL(page.url()).search).toBe("");
    expect(requests.every(request => !request.url.includes(marker) && !request.body?.includes(marker))).toBe(true);
    const api = requests.filter(request => new URL(request.url).pathname.startsWith("/api/"));
    expect(api.every(request => !/image\/jpeg|blob:|240.?180|107911/.test(request.body ?? ""))).toBe(true);
    expect(requests.filter(request => request.body && new URL(request.url).pathname !== "/api/log")).toEqual([]);
    const storageAfter = await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
    // The existing local analytics provider persists event counts, never event properties.
    const counter = JSON.parse(storageBefore.local.analytic_event_count ?? "{}");
    const expectedCounter = { ...counter };
    for (const event of ["tool_interacted", "tool_execution_attempted", "tool_execution_succeeded"]) {
        expectedCounter[event] = (expectedCounter[event] ?? 0) + 1;
    }
    expect(storageAfter).toEqual({ ...storageBefore, local: { ...storageBefore.local, analytic_event_count: JSON.stringify(expectedCounter) } });
    expect(JSON.stringify(storageAfter)).not.toContain(marker);
    await testInfo.attach("privacy", { body: JSON.stringify({ url: page.url(), requests, noUpload: true, onlyMetadataFreeEventCounterChanged: true }), contentType: "application/json" });
});

test("controls, previews and metrics fit the workspace with natural scrolling", async ({ page }, testInfo) => {
    await page.goto("/tool/image-compressor"); await selectSource(page);
    await page.getByLabel("Quality", { exact: true }).focus(); await page.getByLabel("Quality", { exact: true }).press("ArrowLeft");
    await expect(page.getByLabel("Quality", { exact: true })).toHaveValue("75"); await compress(page);
    const layout = await page.evaluate(() => {
        const main = document.querySelector("main")!;
        return { horizontalOverflow: document.documentElement.scrollWidth > innerWidth, scrollOwner: document.scrollingElement?.tagName,
            mainOverflow: getComputedStyle(main).overflowY,
            previewsFit: [...document.querySelectorAll("main img")].every(image => image.getBoundingClientRect().width <= main.clientWidth) };
    });
    expect(layout).toEqual({ horizontalOverflow: false, scrollOwner: "HTML", mainOverflow: "visible", previewsFit: true });
    await expectFixedFooterKeepsActionsReachable(page, [page.getByRole("link", { name: "Download compressed image" })]);
    await page.getByRole("link", { name: "Download compressed image" }).scrollIntoViewIfNeeded();
    await expect(page.getByRole("link", { name: "Download compressed image" })).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await expect(page.getByRole("contentinfo")).toBeInViewport();
    await testInfo.attach("responsive-compressor", { body: JSON.stringify(layout), contentType: "application/json" });
});

test("I10c keeps both native downloads when AVIF worker is unavailable", async ({ page }) => {
    await page.addInitScript(() => { Object.defineProperty(window, "Worker", { value: undefined }); });
    await advanceMode(page, "compare");
    await selectAdvancedStill(page, await noisyPng(page));
    await page.getByRole("button", { name: "Compare JPEG, WebP and AVIF" }).click();
    await expect(page.getByText("AVIF is unavailable in this browser.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Download JPEG" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download WebP" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download AVIF" })).toHaveCount(0);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.getByText("AVIF is unavailable in this browser.")).toHaveCount(0);
});

test("I10c keeps a larger verified AVIF individually downloadable", async ({ page }, info) => {
    await advanceMode(page, "compare");
    const source = Buffer.from(await page.evaluate(async () => {
        const canvas = new OffscreenCanvas(16, 16);
        canvas.getContext("2d")!.fillRect(0, 0, 16, 16);
        return [...new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())];
    }));
    const input = page.getByLabel("Choose image", { exact: true });
    await waitForFileInput(page, input);
    await input.setInputFiles({ name: "small-comparison.png", mimeType: "image/png", buffer: source });
    await page.getByRole("button", { name: "Compare JPEG, WebP and AVIF" }).click();
    const avifLink = page.getByRole("link", { name: "Download AVIF" });
    const avif = await saveCompression(page, avifLink);
    expect(avif.bytes.length).toBeGreaterThan(source.length);
    expect(avif.bytes.toString("ascii", 4, 12)).toBe("ftypavif");
    await expect(page.getByText("Savings: " + (source.length - avif.bytes.length) + " bytes. Source: " + source.length + " bytes.")).toBeVisible();
    await expectFixedFooterKeepsActionsReachable(page, [avifLink]);
    info.annotations.push({ type: "larger-comparison", description: JSON.stringify({ source: source.length, avif: avif.bytes.length }) });
});

test("I10c cancelling the AVIF comparison retains completed JPEG and WebP outputs", async ({ page }) => {
    await page.addInitScript(() => {
        const NativeWorker = window.Worker;
        const lifecycle = Object.assign(window, { comparisonWorkerTerminated: 0 });
        window.Worker = class extends NativeWorker {
            terminate() {
                lifecycle.comparisonWorkerTerminated++;
                super.terminate();
            }
        };
    });
    await advanceMode(page, "compare");
    await selectAdvancedStill(page, await noisyPng(page));
    const worker = page.waitForEvent("worker");
    await page.getByRole("button", { name: "Compare JPEG, WebP and AVIF" }).click();
    await worker;
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Cancelled." })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download JPEG" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download WebP" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download AVIF" })).toHaveCount(0);
    expect(await page.evaluate(() => (window as typeof window & { comparisonWorkerTerminated: number })
        .comparisonWorkerTerminated)).toBe(1);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.getByRole("link", { name: "Download JPEG" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Download WebP" })).toHaveCount(0);
});
