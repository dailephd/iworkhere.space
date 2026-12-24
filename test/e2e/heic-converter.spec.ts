import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";

const fixture = path.resolve("test/fixtures/images/heic-source.heic");
// Real CC0 HEIC, 8256 x 5504 = 45,441,024 pixels (provenance in test/fixtures/images/README.md).
const oversizedFixture = path.resolve("test/fixtures/images/heic-over-30mp.heic");

interface WorkerRecord { terminated: boolean; operation?: string; url: string; concurrent?: boolean }
interface Control {
    workers: WorkerRecord[];
    urls: { url: string; type: string; bytes: number }[];
    revoked: string[];
    hold: boolean;
    holdOperationAt?: number;
    held: number;
    release: () => void;
}
interface InstrumentedWindow extends Window { heicControl: Control }

async function instrument(page: Page) {
    await page.addInitScript(() => {
        const control: Control = { workers: [], urls: [], revoked: [], hold: false, held: 0, release: () => {} };
        const queued: (() => void)[] = [];
        control.release = () => { for (const deliver of queued.splice(0)) deliver(); };
        (window as unknown as InstrumentedWindow).heicControl = control;
        const NativeWorker = window.Worker;
        window.Worker = class extends NativeWorker {
            private record: WorkerRecord;
            private listener: ((this: Worker, event: MessageEvent) => unknown) | null = null;
            constructor(url: string | URL, options?: WorkerOptions) {
                super(url, options);
                this.record = { terminated: false, url: new URL(url.toString(), window.location.href).href,
                    concurrent: control.workers.some(worker => !worker.terminated) };
                control.workers.push(this.record);
            }
            set onmessage(listener: ((this: Worker, event: MessageEvent) => unknown) | null) {
                this.listener = listener;
                super.onmessage = listener ? event => {
                    const deliver = () => listener.call(this, event);
                    if (control.hold || control.workers.indexOf(this.record) === control.holdOperationAt) {
                        control.hold = false;
                        control.holdOperationAt = undefined;
                        control.held++;
                        queued.push(deliver);
                    }
                    else deliver();
                } : null;
            }
            get onmessage() { return this.listener; }
            postMessage(message: { operation?: string }, transfer: Transferable[] | StructuredSerializeOptions = []) {
                this.record.operation = message.operation;
                if (Array.isArray(transfer)) super.postMessage(message, transfer);
                else super.postMessage(message, transfer);
            }
            terminate() { this.record.terminated = true; super.terminate(); }
        };
        const create = URL.createObjectURL.bind(URL);
        const revoke = URL.revokeObjectURL.bind(URL);
        URL.createObjectURL = blob => {
            const url = create(blob);
            if (blob instanceof Blob && ["image/png", "image/jpeg", "image/webp", "application/zip"].includes(blob.type)) control.urls.push({ url, type: blob.type, bytes: blob.size });
            return url;
        };
        URL.revokeObjectURL = url => { control.revoked.push(url); revoke(url); };
    });
}

// A file chosen before hydration is dropped silently and no worker starts; Themes enables once hydrated.
async function waitForHydration(page: Page) { await expect(page.getByRole("button", { name: "Themes", exact: true })).toBeEnabled(); }
async function snapshot(page: Page) {
    return page.evaluate(() => {
        const control = (window as unknown as InstrumentedWindow).heicControl;
        return { workers: control.workers, urls: control.urls, revoked: control.revoked, held: control.held };
    });
}
async function select(page: Page, name?: string) {
    const count = (await snapshot(page)).workers.length;
    await page.getByLabel("Choose HEIC image").setInputFiles(name ? { name, mimeType: "image/heic", buffer: readFileSync(fixture) } : fixture);
    await expect.poll(async () => (await snapshot(page)).workers.length).toBe(count + 1);
    await expect.poll(async () => (await snapshot(page)).workers.at(-1)?.terminated).toBe(true);
    await expect(page.getByAltText("Selected HEIC source preview")).toBeVisible();
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Source HEIC image" })).toContainText("480 × 320");
}
async function decoded(page: Page, alt: string) {
    const url = await page.getByAltText(alt).getAttribute("src");
    return page.evaluate(async source => {
        const blob = await (await fetch(source!)).blob();
        const bitmap = await createImageBitmap(blob);
        const result = { type: blob.type, bytes: blob.size, width: bitmap.width, height: bitmap.height };
        bitmap.close();
        return result;
    }, url);
}

interface ImageHeader { type: string; width: number; height: number }
// Independent container reader: judges the downloaded bytes without the browser decoder or application code.
function imageHeader(bytes: Buffer): ImageHeader | null {
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (png.every((value, index) => bytes[index] === value) && bytes.toString("ascii", 12, 16) === "IHDR") {
        return { type: "image/png", width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
    }
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
    let offset = 2;
    while (offset + 9 < bytes.length && bytes[offset] === 0xff) {
        const marker = bytes[offset + 1];
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
            return { type: "image/jpeg", width: bytes.readUInt16BE(offset + 7), height: bytes.readUInt16BE(offset + 5) };
        }
        offset += 2 + bytes.readUInt16BE(offset + 2);
    }
    return null;
}

async function sourcePreviewBase64(page: Page): Promise<string> {
    const url = await page.getByAltText("Selected HEIC source preview").getAttribute("src");
    return page.evaluate(async source => {
        const buffer = new Uint8Array(await (await fetch(source!)).arrayBuffer());
        let binary = "";
        for (const value of buffer) binary += String.fromCharCode(value);
        return btoa(binary);
    }, url);
}

async function expectDownloadedOutput(page: Page, savedPath: string, target: "jpeg" | "png" | "webp", sourcePreview: string, linkName = "Download converted image") {
    const bytes = readFileSync(savedPath);
    expect(bytes.length).toBeGreaterThan(0);
    if (target === "webp") {
        expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
        expect(bytes.toString("ascii", 8, 12)).toBe("WEBP");
        expect(bytes.readUInt32LE(4) + 8).toBe(bytes.length);
    } else expect(imageHeader(bytes)).toEqual({ type: `image/${target}`, width: 480, height: 320 });
    const link = await page.getByRole("link", { name: linkName, exact: true }).getAttribute("href");
    const served = await page.evaluate(async href => { const blob = await (await fetch(href!)).blob(); return { type: blob.type, bytes: blob.size }; }, link);
    expect(served).toEqual({ type: `image/${target}`, bytes: bytes.length });
    const comparison = await page.evaluate(async ({ base64, mime, sourceBase64 }) => {
        const raster = async (blob: Blob) => {
            const bitmap = await createImageBitmap(blob);
            const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
            const context = canvas.getContext("2d")!;
            context.drawImage(bitmap, 0, 0);
            const result = { width: bitmap.width, height: bitmap.height, data: context.getImageData(0, 0, bitmap.width, bitmap.height).data };
            bitmap.close();
            return result;
        };
        const output = await raster(new Blob([Uint8Array.from(atob(base64), character => character.charCodeAt(0))], { type: mime }));
        const reference = await raster(new Blob([Uint8Array.from(atob(sourceBase64), character => character.charCodeAt(0))], { type: "image/png" }));
        const at = (image: typeof output, x: number, y: number) => { const index = (y * image.width + x) * 4; return [image.data[index], image.data[index + 1], image.data[index + 2], image.data[index + 3]]; };
        let direct = 0, mirrored = 0, samples = 0;
        const colors = new Set<string>();
        for (let y = 0; y < output.height; y += 5) {
            for (let x = 0; x < output.width; x += 5) {
                const pixel = at(output, x, y), same = at(reference, x, y), flipped = at(reference, output.width - 1 - x, y);
                for (let channel = 0; channel < 3; channel++) { direct += Math.abs(pixel[channel] - same[channel]); mirrored += Math.abs(pixel[channel] - flipped[channel]); }
                colors.add(pixel.slice(0, 3).map(value => value >> 5).join(","));
                samples += 3;
            }
        }
        return { output: { width: output.width, height: output.height }, reference: { width: reference.width, height: reference.height },
            meanDirect: direct / samples, meanMirrored: mirrored / samples, colorBucket: colors.size, alpha: at(output, 240, 160)[3] };
    }, { base64: bytes.toString("base64"), mime: `image/${target}`, sourceBase64: sourcePreview });
    expect(comparison.output).toEqual({ width: 480, height: 320 });
    expect(comparison.reference).toEqual({ width: 480, height: 320 });
    expect(comparison.alpha).toBe(255);
    // Several distinct colors prove a non-blank picture; a mirrored copy of the asymmetric source must be a clearly worse match.
    expect(comparison.colorBucket).toBeGreaterThan(3);
    expect(comparison.meanDirect).toBeLessThan(target === "png" ? 1.5 : 16);
    expect(comparison.meanMirrored).toBeGreaterThan(comparison.meanDirect + 5);
    return comparison;
}

function expectApplicationWorkerUrls(page: Page, workers: WorkerRecord[]) {
    const applicationOrigin = new URL(page.url()).origin;
    expect(workers.map(worker => new URL(worker.url).origin)).toEqual(workers.map(() => applicationOrigin));
}

function readStoredMembers(bytes: Buffer) {
    const members: { name: string; bytes: Buffer }[] = [];
    let offset = 0;
    while (offset + 30 <= bytes.length && bytes.readUInt32LE(offset) === 0x04034b50) {
        expect(bytes.readUInt16LE(offset + 8)).toBe(0);
        const nameLength = bytes.readUInt16LE(offset + 26);
        const extraLength = bytes.readUInt16LE(offset + 28);
        const size = bytes.readUInt32LE(offset + 18);
        const start = offset + 30 + nameLength + extraLength;
        members.push({ name: bytes.toString("utf8", offset + 30, offset + 30 + nameLength), bytes: bytes.subarray(start, start + size) });
        offset = start + size;
    }
    expect(bytes.readUInt32LE(offset)).toBe(0x02014b50);
    expect(bytes.readUInt32LE(bytes.length - 22)).toBe(0x06054b50);
    expect(bytes.readUInt16LE(bytes.length - 12)).toBe(members.length);
    return members;
}

test("HEIC batch verifies WebP downloads and ordered ZIP members across a corrupt source", async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await instrument(page);
    const initialRequests = new Set<string>();
    const recordInitialRequest = (request: { url(): string }) => { initialRequests.add(request.url()); };
    page.on("request", recordInitialRequest);
    await page.goto("/tool/heic-converter");
    await waitForHydration(page);
    expect((await snapshot(page)).workers).toHaveLength(0);
    page.off("request", recordInitialRequest);
    await select(page);
    const reference = await sourcePreviewBase64(page);
    await page.getByRole("button", { name: "Batch conversion" }).click();
    const photo = { name: "café.heic", mimeType: "image/heic", buffer: readFileSync(fixture) };
    await page.getByLabel("Choose HEIC or HEIF photos").setInputFiles([
        photo, { name: "broken.heic", mimeType: "image/heic", buffer: Buffer.from("broken") }, photo,
    ]);
    await page.getByLabel("Output format").selectOption("webp");
    await page.getByRole("button", { name: "Convert selected photos" }).click();
    await expect(page.getByText("2 completed · 1 failed · 0 cancelled")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("link", { name: "Download photo 2" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Download ZIP" })).toHaveCount(0);
    const save = async (label: string, basename: string) => {
        const pending = page.waitForEvent("download");
        await page.getByRole("link", { name: label, exact: true }).click();
        const download = await pending;
        const output = testInfo.outputPath(basename);
        await download.saveAs(output);
        expect(await download.failure()).toBeNull();
        return { output, name: download.suggestedFilename() };
    };
    const first = await save("Download photo 1", "first.webp");
    const last = await save("Download photo 3", "last.webp");
    expect(first.name).toBe("café-converted.webp");
    expect(last.name).toBe(first.name);
    for (const [ordinal, item] of [[1, first], [3, last]] as const) {
        const comparison = await expectDownloadedOutput(page, item.output, "webp", reference, `Download photo ${ordinal}`);
        await testInfo.attach(`webp-photo-${ordinal}-comparison`, { body: JSON.stringify(comparison), contentType: "application/json" });
    }
    await page.evaluate(() => {
        const control = (window as unknown as InstrumentedWindow).heicControl;
        const digest = crypto.subtle.digest.bind(crypto.subtle);
        const originalRelease = control.release;
        crypto.subtle.digest = async (algorithm, data) => {
            crypto.subtle.digest = digest;
            control.held += 1;
            await new Promise<void>(resolve => {
                control.release = () => { originalRelease(); resolve(); };
            });
            return digest(algorithm, data);
        };
    });
    await page.getByRole("button", { name: "Create ZIP" }).click();
    await expect.poll(async () => (await snapshot(page)).held).toBe(1);
    await page.getByRole("button", { name: "Cancel ZIP creation" }).click();
    await page.evaluate(() => (window as unknown as InstrumentedWindow).heicControl.release());
    await expect(page.getByRole("link", { name: "Download ZIP" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Download photo [13]/ })).toHaveCount(2);
    await page.getByRole("button", { name: "Create ZIP" }).click();
    const zip = await save("Download ZIP", "batch.zip");
    expect(zip.name).toBe("heic-photos.zip");
    expect(readStoredMembers(readFileSync(zip.output))).toEqual([
        { name: first.name, bytes: readFileSync(first.output) },
        { name: "café-converted-2.webp", bytes: readFileSync(last.output) },
    ]);
    const workers = (await snapshot(page)).workers;
    expect(workers.map(worker => worker.operation)).toEqual(["inspect", "inspect", "convert-photo", "inspect", "inspect", "convert-photo"]);
    expect(workers.every(worker => worker.terminated && !worker.concurrent)).toBe(true);
    expect(workers.every(worker => !initialRequests.has(worker.url))).toBe(true);
    expectApplicationWorkerUrls(page, workers);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
    await expect(page.getByRole("contentinfo")).toBeInViewport();
    const advancedUrls = (await snapshot(page)).urls.filter(url => url.type !== "image/png");
    expect(advancedUrls).toHaveLength(3);
    await page.getByLabel("Output format").selectOption("png");
    await expect(page.getByRole("link", { name: /Download photo|Download ZIP/ })).toHaveCount(0);
    const { revoked } = await snapshot(page);
    for (const { url } of advancedUrls) expect(revoked.filter(value => value === url)).toHaveLength(1);
    await page.getByRole("button", { name: "Single image" }).click();
    await expect(page.getByAltText("Selected HEIC source preview")).toBeVisible();
});

test("HEIC batch cancellation keeps prior verified work and discards a gated real reply", async ({ page }) => {
    test.setTimeout(90_000);
    await instrument(page);
    await page.goto("/tool/heic-converter");
    await waitForHydration(page);
    await page.getByRole("button", { name: "Batch conversion" }).click();
    const photo = { name: "repeat.heic", mimeType: "image/heic", buffer: readFileSync(fixture) };
    await page.getByLabel("Choose HEIC or HEIF photos").setInputFiles([photo, photo, photo]);
    await page.evaluate(() => { (window as unknown as InstrumentedWindow).heicControl.holdOperationAt = 2; });
    await page.getByRole("button", { name: "Convert selected photos" }).click();
    await expect.poll(async () => (await snapshot(page)).held, { timeout: 30_000 }).toBe(1);
    await page.getByRole("button", { name: "Cancel conversion" }).click();
    await expect(page.getByText("1 completed · 0 failed · 2 cancelled")).toBeVisible();
    await page.evaluate(() => (window as unknown as InstrumentedWindow).heicControl.release());
    await expect(page.getByRole("link", { name: "Download photo 1" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Download photo [23]/ })).toHaveCount(0);
    const previous = await snapshot(page);
    expect(previous.workers.map(worker => worker.operation)).toEqual(["inspect", "convert-photo", "inspect"]);
    expect(previous.workers.every(worker => worker.terminated && !worker.concurrent)).toBe(true);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.getByRole("link", { name: "Download photo 1" })).toHaveCount(0);
    const { revoked } = await snapshot(page);
    expect(previous.urls).toHaveLength(1);
    expect(revoked.filter(url => url === previous.urls[0].url)).toHaveLength(1);
});

test("HEIC batch accepts one photo and refuses downloads when all photos fail", async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await instrument(page);
    await page.goto("/tool/heic-converter");
    await waitForHydration(page);
    await page.getByRole("button", { name: "Batch conversion" }).click();
    const picker = page.getByLabel("Choose HEIC or HEIF photos");
    await picker.setInputFiles({ name: "CON.photo.heic", mimeType: "image/heic", buffer: readFileSync(fixture) });
    await page.getByLabel("Output format").selectOption("png");
    await page.getByRole("button", { name: "Convert selected photos" }).click();
    await expect(page.getByText("1 completed · 0 failed · 0 cancelled")).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Create ZIP" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Could not create a verified ZIP");
    await expect(page.getByRole("link", { name: "Download ZIP" })).toHaveCount(0);
    const pending = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download photo 1" }).click();
    const output = testInfo.outputPath("single.png");
    await (await pending).saveAs(output);
    expect(imageHeader(readFileSync(output))).toEqual({ type: "image/png", width: 480, height: 320 });
    await picker.setInputFiles({ name: "empty.heic", mimeType: "image/heic", buffer: Buffer.alloc(0) });
    await page.getByRole("button", { name: "Convert selected photos" }).click();
    await expect(page.getByText("0 completed · 1 failed · 0 cancelled")).toBeVisible();
    await expect(page.getByRole("link", { name: /Download photo|Download ZIP/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Create ZIP" })).toHaveCount(0);
});

test.describe("HEIC converter", () => {
    test.setTimeout(90_000);
    for (const target of ["jpeg", "png"] as const) {
        test(`real ${target} inspection, conversion, download and containment`, async ({ page }, testInfo) => {
            await instrument(page);
            await page.goto("/tool/heic-converter"); await waitForHydration(page);
            expect((await snapshot(page)).workers).toHaveLength(0);
            await select(page);
            expect(await decoded(page, "Selected HEIC source preview")).toMatchObject({ type: "image/png", width: 480, height: 320 });
            const inspected = (await snapshot(page)).workers;
            expect(inspected).toMatchObject([{ operation: "inspect", terminated: true }]);
            expectApplicationWorkerUrls(page, inspected);
            await page.getByLabel("Output format").selectOption(target);
            if (target === "jpeg") await page.getByLabel("Quality", { exact: true }).fill("60");
            else await expect(page.getByLabel("Quality", { exact: true })).toHaveCount(0);
            const sourcePreview = await sourcePreviewBase64(page);
            await page.getByRole("button", { name: "Convert image", exact: true }).click();
            await expect(page.getByRole("heading", { name: "Converted image ready" })).toBeVisible();
            const output = await decoded(page, "Converted image preview");
            expect(output).toMatchObject({ type: `image/${target}`, width: 480, height: 320 });
            expect(output.bytes).toBeGreaterThan(0);
            const downloadPromise = page.waitForEvent("download");
            await page.getByRole("link", { name: "Download converted image" }).click();
            const download = await downloadPromise;
            expect(download.suggestedFilename()).toBe(`heic-source-converted.${target === "jpeg" ? "jpg" : "png"}`);
            const savedPath = testInfo.outputPath(download.suggestedFilename());
            await download.saveAs(savedPath);
            expect(await download.failure()).toBeNull();
            const downloaded = await expectDownloadedOutput(page, savedPath, target, sourcePreview);
            await testInfo.attach("downloaded-output-comparison", { body: JSON.stringify(downloaded), contentType: "application/json" });
            const workers = (await snapshot(page)).workers;
            expect(workers).toMatchObject([
                { operation: "inspect", terminated: true }, { operation: "convert", terminated: true },
            ]);
            expectApplicationWorkerUrls(page, workers);
            expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
            const layout = await page.evaluate(() => {
                const workspace = document.querySelector('[aria-label="Image preview and result"]')!;
                const box = workspace.getBoundingClientRect();
                const images = [...workspace.querySelectorAll("img")].map(image => image.getBoundingClientRect());
                return {
                    previewsContained: images.every(image => image.left >= box.left && image.right <= box.right),
                    documentOwnsScroll: document.scrollingElement === document.documentElement,
                    clippedAncestor: [...document.querySelectorAll("main, main section")].some(element =>
                        ["hidden", "auto", "scroll"].includes(getComputedStyle(element).overflowY) && element.scrollHeight > element.clientHeight),
                };
            });
            expect(layout).toEqual({ previewsContained: true, documentOwnsScroll: true, clippedAncestor: false });
            await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
            await expect(page.getByRole("contentinfo")).toBeVisible();
            await testInfo.attach("real-output", { body: JSON.stringify({ output, workers: (await snapshot(page)).workers }), contentType: "application/json" });
        });
    }

    test("size precheck prevents worker creation", async ({ page }) => {
        await instrument(page);
        await page.goto("/tool/heic-converter"); await waitForHydration(page);
        await page.getByLabel("Choose HEIC image").setInputFiles({ name: "oversize.heic", mimeType: "image/heic", buffer: Buffer.alloc(26_214_401) });
        await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
        expect((await snapshot(page)).workers).toHaveLength(0);
        await page.getByLabel("Choose HEIC image").setInputFiles({ name: "empty.heic", mimeType: "image/heic", buffer: Buffer.alloc(0) });
        await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
        expect((await snapshot(page)).workers).toHaveLength(0);
    });

    test("real over-30 MP HEIC is rejected with the tool-owned message and produces no output", async ({ page }) => {
        test.setTimeout(120_000);
        await instrument(page);
        await page.goto("/tool/heic-converter"); await waitForHydration(page);
        await page.getByLabel("Choose HEIC image").setInputFiles(oversizedFixture);
        const alert = page.getByRole("main").getByRole("alert");
        await expect(alert).toHaveText("This HEIC image is 8256 × 5504 px (45,441,024 pixels). The maximum is 30,000,000 pixels (30 MP). Choose a smaller HEIC or HEIF image.", { timeout: 60_000 });
        await expect.poll(async () => (await snapshot(page)).workers.at(-1)?.terminated).toBe(true);
        const rejected = await snapshot(page);
        expect(rejected.workers).toHaveLength(1);
        expect(rejected.urls, "no PNG/JPEG result or preview URL exists for the rejected source").toEqual([]);

        // No tool-owned result or preview; the example panel's own download links are marked data-example-asset and are not counted.
        await expect(page.getByRole("heading", { name: "Converted image ready" })).toHaveCount(0);
        await expect(page.getByRole("link", { name: "Download converted image", exact: true })).toHaveCount(0);
        await expect(page.getByRole("main").locator("a[download]:not([data-example-asset])")).toHaveCount(0);
        await expect(page.getByAltText("Converted image preview")).toHaveCount(0);
        await expect(page.getByAltText("Selected HEIC source preview")).toHaveCount(0);

        // The rejected source cannot be converted: the control is disabled, and a forced submit starts no worker and yields no result.
        await expect(page.getByRole("button", { name: "Convert image", exact: true })).toBeDisabled();
        await page.locator("form[aria-labelledby=heic-controls-title]").evaluate(form => (form as HTMLFormElement).requestSubmit());
        await expect(alert).toHaveCount(1);
        const afterSubmit = await snapshot(page);
        expect(afterSubmit.workers).toHaveLength(1);
        expect(afterSubmit.urls).toEqual([]);
        await expect(page.getByRole("heading", { name: "Converted image ready" })).toHaveCount(0);
    });

    test("content detection rejects fake HEIC and accepts misleading metadata", async ({ page }) => {
        await instrument(page);
        await page.goto("/tool/heic-converter"); await waitForHydration(page);
        await page.getByLabel("Choose HEIC image").setInputFiles({ name: "fake.heic", mimeType: "image/heic", buffer: readFileSync("test/fixtures/images/compressor-source.jpg") });
        await expect(page.getByRole("main").getByRole("alert")).toHaveText("This file is not valid HEIC or HEIF content. Choose a HEIC or HEIF image.");
        await expect(page.getByAltText("Selected HEIC source preview")).toHaveCount(0);
        expect((await snapshot(page)).workers[0].terminated).toBe(true);
        await page.getByLabel("Choose HEIC image").setInputFiles({ name: "misleading.jpg", mimeType: "image/jpeg", buffer: readFileSync(fixture) });
        await expect(page.getByAltText("Selected HEIC source preview")).toBeVisible();
        expect(await decoded(page, "Selected HEIC source preview")).toMatchObject({ width: 480, height: 320 });
    });

    for (const action of ["reset", "replace", "navigate"] as const) {
        test(`pending inspection ${action} terminates worker and ignores late response`, async ({ page }) => {
            await instrument(page);
            await page.goto("/tool/heic-converter"); await waitForHydration(page);
            await page.evaluate(() => { (window as unknown as InstrumentedWindow).heicControl.hold = true; });
            await page.getByLabel("Choose HEIC image").setInputFiles(fixture);
            await expect.poll(async () => (await snapshot(page)).held).toBe(1);
            await expect(page.getByText("Reading HEIC…", { exact: true })).toBeVisible();
            if (action === "reset") await page.getByRole("button", { name: "Reset", exact: true }).click();
            if (action === "replace") await page.getByLabel("Choose HEIC image").setInputFiles({ name: "empty.heic", mimeType: "image/heic", buffer: Buffer.alloc(0) });
            if (action === "navigate") { if ((page.viewportSize()?.width ?? 1280) < 1024) await page.getByRole("button", { name: "Menu", exact: true }).click(); await page.getByRole("link", { name: "All tools", exact: true }).first().click(); await expect(page).toHaveURL(/\/discover$/); await expect(page.getByLabel("Choose HEIC image")).toHaveCount(0); }
            expect((await snapshot(page)).workers[0].terminated).toBe(true);
            await page.evaluate(() => { (window as unknown as InstrumentedWindow).heicControl.release(); });
            await expect(page.getByAltText("Selected HEIC source preview")).toHaveCount(0);
            if (action !== "replace") await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
            await expect(page.getByRole("heading", { name: "Converted image ready" })).toHaveCount(0);
        });
    }

    test("result and preview URL ownership survives changes, Reset and unmount", async ({ page }) => {
        await instrument(page);
        await page.goto("/tool/heic-converter"); await waitForHydration(page);
        await select(page);
        await page.getByRole("button", { name: "Convert image", exact: true }).click();
        await expect(page.getByAltText("Converted image preview")).toBeVisible();
        const first = await snapshot(page);
        await page.getByLabel("Quality", { exact: true }).fill("60");
        await expect(page.getByAltText("Converted image preview")).toHaveCount(0);
        expect((await snapshot(page)).revoked).toContain(first.urls[1].url);
        await page.getByRole("button", { name: "Convert image", exact: true }).click();
        await expect(page.getByAltText("Converted image preview")).toBeVisible();
        await page.getByLabel("Output format").selectOption("png");
        expect((await snapshot(page)).revoked).toContain((await snapshot(page)).urls[2].url);
        await page.getByRole("button", { name: "Reset", exact: true }).click();
        let state = await snapshot(page);
        expect(state.urls.every(item => state.revoked.includes(item.url))).toBe(true);
        await select(page);
        await page.getByRole("button", { name: "Convert image", exact: true }).click();
        await expect(page.getByAltText("Converted image preview")).toBeVisible();
        const replacedResult = await page.getByAltText("Converted image preview").getAttribute("src");
        await page.getByRole("button", { name: "Convert image", exact: true }).click();
        await expect.poll(async () => page.getByAltText("Converted image preview").getAttribute("src")).not.toBe(replacedResult);
        expect((await snapshot(page)).revoked).toContain(replacedResult);
        const beforeReplacement = await snapshot(page);
        await select(page, "replacement.heic");
        state = await snapshot(page);
        expect(beforeReplacement.urls.every(item => state.revoked.includes(item.url))).toBe(true);
        await page.getByRole("button", { name: "Convert image", exact: true }).click();
        await expect(page.getByAltText("Converted image preview")).toBeVisible();
        // Below 1024px the primary links are inside the Menu.
        if ((page.viewportSize()?.width ?? 1280) < 1024) await page.getByRole("button", { name: "Menu", exact: true }).click();
        await page.getByRole("link", { name: "All tools", exact: true }).first().click();
        await expect(page.getByLabel("Choose HEIC image")).toHaveCount(0);
        state = await snapshot(page);
        expect(state.urls.every(item => state.revoked.includes(item.url))).toBe(true);
    });

    test("cancelled conversion cannot adopt late output or emit execution telemetry", async ({ page }) => {
        await instrument(page);
        await page.goto("/tool/heic-converter"); await waitForHydration(page);
        await select(page);
        const count = await page.evaluate(() => JSON.parse(localStorage.getItem("analytic_event_count") ?? "{}").tool_execution_succeeded ?? 0);
        await page.evaluate(() => { (window as unknown as InstrumentedWindow).heicControl.hold = true; });
        await page.getByRole("button", { name: "Convert image", exact: true }).click();
        await expect.poll(async () => (await snapshot(page)).held).toBe(1);
        await expect(page.getByRole("button", { name: "Converting\u2026", exact: true })).toBeVisible();
        await page.getByRole("button", { name: "Reset", exact: true }).click();
        expect((await snapshot(page)).workers.every(worker => worker.terminated)).toBe(true);
        await page.evaluate(() => { (window as unknown as InstrumentedWindow).heicControl.release(); });
        await expect(page.getByAltText("Converted image preview")).toHaveCount(0);
        await expect(page.getByAltText("Selected HEIC source preview")).toHaveCount(0);
        expect(await page.evaluate(() => JSON.parse(localStorage.getItem("analytic_event_count") ?? "{}").tool_execution_succeeded ?? 0)).toBe(count);
        await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
    });

    test("settings are guarded during conversion and invalidate results without alerts", async ({ page }) => {
        await instrument(page);
        await page.goto("/tool/heic-converter"); await waitForHydration(page);
        await select(page);
        await page.evaluate(() => { (window as unknown as InstrumentedWindow).heicControl.hold = true; });
        await page.getByRole("button", { name: "Convert image", exact: true }).click();
        await expect.poll(async () => (await snapshot(page)).held).toBe(1);
        await expect(page.getByLabel("Quality", { exact: true })).toBeDisabled();
        await expect(page.getByLabel("Output format", { exact: true })).toBeDisabled();
        await page.evaluate(() => { (window as unknown as InstrumentedWindow).heicControl.release(); });
        await expect(page.getByAltText("Converted image preview")).toBeVisible();
        const resultUrl = await page.getByAltText("Converted image preview").getAttribute("src");
        await page.getByLabel("Quality", { exact: true }).fill("60");
        await expect(page.getByAltText("Converted image preview")).toHaveCount(0);
        expect((await snapshot(page)).revoked).toContain(resultUrl);
        await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
    });

    test("processing stays local and private filename never enters requests", async ({ page }) => {
        await instrument(page);
        const marker = "PRIVATE_HEIC_MARKER_731";
        const requests: { url: string; body: string; method: string }[] = [];
        page.on("request", request => requests.push({ url: request.url(), body: request.postData() ?? "", method: request.method() }));
        await page.goto("/tool/heic-converter"); await waitForHydration(page);
        await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("analytic_event_count") ?? "{}").tool_opened ?? 0)).toBe(1);
        const storageBefore = await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
        await page.getByLabel("Choose HEIC image").setInputFiles({ name: `${marker}.heic`, mimeType: "image/heic", buffer: readFileSync(fixture) });
        await expect(page.getByAltText("Selected HEIC source preview")).toBeVisible();
        await page.getByRole("button", { name: "Convert image", exact: true }).click();
        await expect(page.getByAltText("Converted image preview")).toBeVisible();
        expect(page.url()).not.toContain(marker);
        expect(JSON.stringify(requests)).not.toContain(marker);
        const applicationOrigin = new URL(page.url()).origin;
        expect(requests.filter(request => !request.url.startsWith("blob:") && new URL(request.url).origin !== applicationOrigin)).toEqual([]);
        expect(requests.filter(request => request.method === "POST").every(request => request.url.endsWith("/api/log") && !request.body.includes("image/heic") && !request.body.includes("480"))).toBe(true);
        const counter = JSON.parse(storageBefore.local.analytic_event_count ?? "{}");
        const expectedCounter = { ...counter };
        for (const event of ["tool_interacted", "tool_execution_attempted", "tool_execution_succeeded"]) {
            expectedCounter[event] = (expectedCounter[event] ?? 0) + 1;
        }
        const storageAfter = await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
        expect(storageAfter).toEqual({ ...storageBefore, local: { ...storageBefore.local, analytic_event_count: JSON.stringify(expectedCounter) } });
        expect(JSON.stringify(storageAfter)).not.toContain(marker);
    });
});
