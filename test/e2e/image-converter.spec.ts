import { videoFixture, videoFixtureColor } from "../../src/module/tool/image/imageMp4.testFixture";
import { tiffFixture } from "../../src/module/tool/image/imageTiff.testFixture";
import { TOOL_SLUG } from "../acceptance/inventory";
import { createHash } from "node:crypto";
import { mkdir, readFile, stat } from "node:fs/promises";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import path from "node:path";
import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { waitForHydration } from "./support/hydration";
import { composeGif, inspectGif } from "../../src/module/tool/image/imageGif";
import { apngFixture, expectedApngPixels, expectedVp8lPixels, vp8AnimationFixture, vp8lAnimationFixture } from "../../src/module/tool/image/imageAnimationInterchange.testFixture";

const syntheticSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -1 40 20"><rect x="-2" y="-1" width="20" height="20" fill="#f00"/><rect x="18" y="-1" width="20" height="10" fill="#00f"/></svg>';
const extendedMimes = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp", svg: "image/svg+xml", ico: "image/x-icon", bmp: "image/bmp" };
type ExtendedTestFormat = keyof typeof extendedMimes;

async function writeCancellationFixture(filename: string, width: number, height: number): Promise<string> {
    const pixels = Buffer.alloc(width * height * 4);
    let seed = 79297715;
    for (let index = 0; index < pixels.length; index += 4) {
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        pixels[index] = seed & 255;
        pixels[index + 1] = (seed >>> 8) & 255;
        pixels[index + 2] = (seed >>> 16) & 255;
        pixels[index + 3] = 255;
    }
    const { default: sharp } = await import("sharp");
    await mkdir(path.dirname(filename), { recursive: true });
    await sharp(pixels, { raw: { width, height, channels: 4 } }).png().toFile(filename);
    return filename;
}

function independentPng(size: number, color: readonly number[]) {
    const chunk = (type: string, content: Buffer) => {
        const bytes = Buffer.alloc(content.length + 12);
        bytes.writeUInt32BE(content.length);
        bytes.write(type, 4);
        content.copy(bytes, 8);
        bytes.writeUInt32BE(crc32(bytes.subarray(4, bytes.length - 4)), bytes.length - 4);
        return bytes;
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(size);
    header.writeUInt32BE(size, 4);
    header[8] = 8;
    header[9] = 6;
    const rows = Buffer.alloc((size * 4 + 1) * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        rows.set(color, y * (size * 4 + 1) + 1 + x * 4);
    }
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header),
        chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

function mixedIcon() {
    const payloads = [independentPng(16, [255, 0, 0, 255]), Buffer.from([40, 0, 0, 0]), independentPng(16, [0, 0, 255, 128])];
    const header = Buffer.alloc(6 + 16 * payloads.length);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(payloads.length, 4);
    let offset = header.length;
    for (const [index, payload] of payloads.entries()) {
        const at = 6 + 16 * index;
        header[at] = header[at + 1] = 16;
        header.writeUInt32LE(payload.length, at + 8);
        header.writeUInt32LE(offset, at + 12);
        offset += payload.length;
    }
    return Buffer.concat([header, ...payloads]);
}

function independentBmp(v4: boolean, topDown = false) {
    const offset = v4 ? 122 : 54;
    const bytes = Buffer.alloc(offset + 24);
    bytes.write("BM");
    bytes.writeUInt32LE(bytes.length, 2);
    bytes.writeUInt32LE(offset, 10);
    bytes.writeUInt32LE(offset - 14, 14);
    bytes.writeInt32LE(3, 18);
    bytes.writeInt32LE(topDown ? -2 : 2, 22);
    bytes.writeUInt16LE(1, 26);
    bytes.writeUInt16LE(v4 ? 32 : 24, 28);
    bytes.writeUInt32LE(v4 ? 3 : 0, 30);
    bytes.writeUInt32LE(24, 34);
    if (v4) [0xff0000, 0xff00, 0xff, 0xff000000, 0x73524742].forEach((value, i) => bytes.writeUInt32LE(value, 54 + i * 4));
    const top = v4 ? [0, 0, 255, 128, 0, 255, 0, 255, 255, 0, 0, 0] : [0, 0, 255, 0, 255, 0, 255, 0, 0, 0, 0, 0];
    const bottom = v4 ? [255, 255, 255, 255, 0, 0, 0, 255, 0, 255, 255, 255] : [255, 255, 255, 0, 0, 0, 0, 255, 255, 0, 0, 0];
    bytes.set(top, topDown ? offset : offset + 12);
    bytes.set(bottom, topDown ? offset + 12 : offset);
    return bytes;
}

async function syntheticRaster(page: Page, format: "jpeg" | "png" | "webp") {
    const data = await page.evaluate(async ({ mime }) => {
        const canvas = document.createElement("canvas");
        canvas.width = 128; canvas.height = 64;
        const context = canvas.getContext("2d")!;
        if (mime === "image/jpeg") { context.fillStyle = "white"; context.fillRect(0, 0, 128, 64); }
        context.fillStyle = "#f00"; context.fillRect(0, 0, 64, 64);
        context.fillStyle = "#00f"; context.fillRect(64, 0, 64, 32);
        context.fillStyle = "rgba(255,0,0,.5)"; context.fillRect(80, 48, 16, 16);
        const blob = await new Promise<Blob>(resolve => canvas.toBlob(value => resolve(value!), mime, 0.96));
        return Array.from(new Uint8Array(await blob.arrayBuffer()));
    }, { mime: extendedMimes[format] });
    return Buffer.from(data);
}

async function inspectDownloaded(page: Page, bytes: Buffer, mime: string, points: [number, number][], rendered?: [number, number]) {
    return page.evaluate(async ({ data, mime, points, rendered }) => {
        const blob = new Blob([Uint8Array.from(data)], { type: mime });
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d")!;
        if (rendered) {
            [canvas.width, canvas.height] = rendered;
            const url = URL.createObjectURL(blob);
            try {
                const image = new Image();
                image.src = url;
                await image.decode();
                context.drawImage(image, 0, 0, canvas.width, canvas.height);
            } finally { URL.revokeObjectURL(url); }
        } else {
            const bitmap = await createImageBitmap(blob);
            try {
                canvas.width = bitmap.width;
                canvas.height = bitmap.height;
                context.drawImage(bitmap, 0, 0);
            } finally { bitmap.close(); }
        }
        return { dimensions: [canvas.width, canvas.height],
            pixels: points.map(([x, y]) => Array.from(context.getImageData(x, y, 1, 1).data)) };
    }, { data: Array.from(bytes), mime, points, rendered });
}

const extendedPairs: readonly [ExtendedTestFormat, readonly ExtendedTestFormat[]][] = [
    ["jpeg", ["svg", "ico", "bmp"]], ["png", ["svg", "ico", "bmp"]], ["webp", ["ico", "bmp"]],
    ["svg", ["png", "jpeg", "webp", "ico"]], ["ico", ["png", "jpeg", "webp"]], ["bmp", ["jpeg", "png", "webp"]],
];

for (const [source, targets] of extendedPairs) for (const target of targets) {
    test("I08a extended " + source + " to " + target + " verifies actual download", async ({ page }, testInfo) => {
        const workers: string[] = [];
        page.on("worker", worker => workers.push(worker.url()));
        await page.goto("/tool/image-converter");
        await waitForHydration(page);
        await page.getByRole("button", { name: "Extended formats", exact: true }).focus();
        await page.keyboard.press("Enter");
        const bytes = source === "svg" ? Buffer.from(syntheticSvg) : source === "ico" ? mixedIcon() :
            source === "bmp" ? independentBmp(true, true) : await syntheticRaster(page, source);
        await page.getByLabel("Extended image file").setInputFiles({ name: "synthetic." + source, mimeType: extendedMimes[source], buffer: bytes });
        if (source === "ico") {
            await expect(page.getByText("1 unsupported ICO frame(s) excluded.")).toBeVisible();
            await expect(page.getByLabel("Output format")).toBeDisabled();
            await page.getByLabel("ICO frame").selectOption("ico-frame-2");
        }
        const output = page.getByLabel("Output format");
        await expect(output).toBeEnabled();
        await expect(output.locator("option[value=avif]")).toHaveCount(source === "jpeg" || source === "png" || source === "webp" ? 1 : 0);
        await output.selectOption(target);
        await expect(page.getByRole("img", { name: "Selected extended source preview" })).toBeVisible();
        expect(workers).toEqual([]);
        if (source === "svg" && target !== "ico") {
            await page.getByLabel("Output width").fill("80");
            await page.getByLabel("Output height").fill("80");
        }
        if (target === "ico") {
            for (const size of [48, 64, 128]) await page.getByRole("checkbox", { name: size + " px", exact: true }).uncheck();
        }
        if (target === "bmp" && source !== "jpeg") await page.getByLabel("BMP layout").selectOption("rgba32");
        await convert(page);
        const link = page.getByRole("link", { name: "Download converted image", exact: true });
        const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
        const emitted = await readFile((await download.path())!);
        const extension = target === "jpeg" ? "jpg" : target;
        expect(download.suggestedFilename()).toBe("synthetic" + (source === "ico" ? "-frame-3" : "") + "-converted." + extension);
        const facts: Record<string, unknown> = { emitted: emitted.length };
        if (target === "ico") {
            expect(emitted.readUInt16LE(2)).toBe(1);
            expect(emitted.readUInt16LE(4)).toBe(3);
            const reference = source === "jpeg" || source === "webp"
                ? await inspectDownloaded(page, bytes, extendedMimes[source], [[32, 12], [96, 12]]) : undefined;
            let cursor = 54;
            const frames = [];
            for (const [index, side] of [16, 32, 256].entries()) {
                const at = 6 + index * 16;
                expect(emitted[at]).toBe(side === 256 ? 0 : side);
                expect(emitted[at + 1]).toBe(emitted[at]);
                expect(emitted.readUInt32LE(at + 12)).toBe(cursor);
                const length = emitted.readUInt32LE(at + 8);
                const rendered = await inspectDownloaded(page, emitted.subarray(cursor, cursor + length), "image/png",
                    [[side / 4, Math.floor(side / 3)], [side * 3 / 4, Math.floor(side / 3)], [side / 2, 0],
                        [side / 2 - 1, side / 2 - 1], [side / 2, side / 2 - 1]]);
                expect(rendered.dimensions).toEqual([side, side]);
                if (source === "svg" || source === "png") {
                    expect(rendered.pixels[0]).toEqual([255, 0, 0, 255]);
                    expect(rendered.pixels[1]).toEqual([0, 0, 255, 255]);
                } else {
                    // These fixtures are encoded to JPEG or WebP before ICO processing.
                    const [[r, g1, b1, a1], [r2, g2, b, a2]] = rendered.pixels;
                    expect(r - Math.max(g1, b1)).toBeGreaterThan(200);
                    expect(b - Math.max(r2, g2)).toBeGreaterThan(200);
                    expect([a1, a2]).toEqual([255, 255]);
                    for (let i = 0; i < 2; i++) for (let channel = 0; channel < 3; channel++) {
                        expect(Math.abs(rendered.pixels[i][channel] - reference!.pixels[i][channel])).toBeLessThanOrEqual(4);
                    }
                }
                expect(rendered.pixels[2][3]).toBe(0);
                if (source === "svg") expect(rendered.pixels.slice(3)).toEqual([[255, 0, 0, 255], [0, 0, 255, 255]]);
                frames.push({ side, length, ...rendered });
                cursor += length;
            }
            expect(cursor).toBe(emitted.length);
            facts.frames = frames;
        } else if (target === "bmp") {
            expect(emitted.toString("ascii", 0, 2)).toBe("BM");
            expect(emitted.readUInt32LE(2)).toBe(emitted.length);
            const depth = source === "jpeg" ? 24 : 32;
            const offset = emitted.readUInt32LE(10);
            expect([emitted.readInt32LE(18), emitted.readInt32LE(22), emitted.readUInt16LE(28)]).toEqual([128, 64, depth]);
            const half = offset + (63 - 55) * (128 * depth / 8) + 85 * depth / 8;
            if (depth === 32) {
                expect(emitted.readUInt32LE(14)).toBe(108);
                expect([54, 58, 62, 66, 70].map(at => emitted.readUInt32LE(at))).toEqual([0xff0000, 0xff00, 0xff, 0xff000000, 0x73524742]);
                expect(emitted[half + 3]).toBe(128);
            }
            const actual = await inspectDownloaded(page, emitted, "image/bmp", [[10, 10], [100, 10], [85, 55]]);
            expect(actual.dimensions).toEqual([128, 64]);
            expect(actual.pixels[0][0]).toBeGreaterThan(220);
            expect(actual.pixels[1][2]).toBeGreaterThan(220);
            if (depth === 32) expect(actual.pixels[2][3]).toBe(128);
            facts.pixels = actual.pixels;
        } else if (target === "svg") {
            const markup = emitted.toString("utf8");
            expect(markup).toMatch(/viewBox="0 0 128 64"/);
            expect(markup).not.toMatch(/<image|data:|href=/);
            const paths = [...markup.matchAll(/<path\b/g)].length;
            expect(paths).toBeGreaterThan(0);
            expect(workers.length).toBeGreaterThan(0);
            const points: [number, number][] = [];
            for (let y = 2; y < 62; y++) for (let x = 2; x < 126; x++) points.push([x, y]);
            const actual = await inspectDownloaded(page, emitted, "image/svg+xml", points, [128, 64]);
            let interior = 0, correct = 0, background = 0, clear = 0;
            for (const [index, [x, y]] of points.entries()) {
                const [r, g, b, alpha] = actual.pixels[index];
                if (x < 62) { interior++; if (r > g + 60 && r > b + 60 && alpha > 220) correct++; }
                if (x >= 66 && y < 30) { interior++; if (b > r + 60 && b > g + 60 && alpha > 220) correct++; }
                // Exclude the two-pixel band around the intentional partial-alpha rectangle.
                if (source === "png" && x >= 66 && y >= 34 && !(x >= 78 && x < 98 && y >= 46)) {
                    background++;
                    if (alpha <= 16) clear++;
                }
            }
            expect(correct / interior).toBeGreaterThanOrEqual(0.95);
            if (source === "png") expect(clear / background).toBeGreaterThanOrEqual(0.95);
            Object.assign(facts, { paths, interior, correct, background, clear, workers });
        } else {
            if (target === "jpeg") expect(emitted.subarray(0, 2)).toEqual(Buffer.from([255, 216]));
            if (target === "png") expect(emitted.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
            if (target === "webp") expect(emitted.toString("ascii", 8, 12)).toBe("WEBP");
            const dims = source === "svg" ? [80, 80] : source === "ico" ? [16, 16] : [3, 2];
            const points: [number, number][] = source === "svg" ? [[10, 30], [60, 30], [60, 65], [10, 5]] :
                source === "ico" ? [[8, 8]] : [[0, 0], [1, 0], [2, 0]];
            const actual = await inspectDownloaded(page, emitted, extendedMimes[target], points);
            expect(actual.dimensions).toEqual(dims);
            if (source === "svg") {
                expect(actual.pixels[0][0]).toBeGreaterThan(220);
                expect(actual.pixels[1][2]).toBeGreaterThan(220);
                if (target === "jpeg") expect(actual.pixels[3].slice(0, 3).every(channel => channel > 235)).toBe(true);
                else expect(actual.pixels.slice(2).map(pixel => pixel[3])).toEqual([0, 0]);
            }
            if (source === "ico") {
                expect(actual.pixels[0][2]).toBeGreaterThan(220);
                expect(actual.pixels[0][3]).toBe(target === "jpeg" ? 255 : 128);
            }
            if (source === "bmp" && target !== "jpeg") expect(actual.pixels.map(pixel => pixel[3])).toEqual([128, 255, 0]);
            Object.assign(facts, actual);
        }
        testInfo.annotations.push({ type: "independent-download-facts", description: JSON.stringify(facts) });
    });
}

test("I08a extended setting and mode changes revoke URLs and reject external SVG references", async ({ page }) => {
    const unexpected: string[] = [];
    page.on("request", request => { if (request.url().includes("r7-resource.invalid")) unexpected.push(request.url()); });
    await page.addInitScript(() => {
        const revoke = URL.revokeObjectURL.bind(URL);
        const tracked = Object.assign(window, { r7Revoked: [] as string[] });
        URL.revokeObjectURL = value => { tracked.r7Revoked.push(value); revoke(value); };
    });
    await page.goto("/tool/image-converter");
    await waitForHydration(page);
    await page.getByRole("button", { name: "Extended formats", exact: true }).click();
    const picker = page.getByLabel("Extended image file");
    await picker.setInputFiles({ name: "bounded.svg", mimeType: "image/svg+xml",
        buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><image href="https://r7-resource.invalid/a.png"/></svg>') });
    await expect(page.getByRole("alert").filter({ hasText: "This source could not be opened" })).toBeVisible();
    expect(unexpected).toEqual([]);
    await picker.setInputFiles({ name: "local.svg", mimeType: "image/svg+xml", buffer: Buffer.from(syntheticSvg) });
    await expect(page.getByRole("img", { name: "Selected extended source preview" })).toBeVisible();
    await page.getByLabel("Output width").fill("80");
    await page.getByLabel("Output height").fill("40");
    await convert(page);
    const link = page.getByRole("link", { name: "Download converted image", exact: true });
    await expectFixedFooterKeepsActionsReachable(page, [link]);
    const href = await link.getAttribute("href");
    await page.getByLabel("Output width").fill("81");
    await expect(link).toHaveCount(0);
    const revoked = await page.evaluate(() => (window as typeof window & { r7Revoked?: string[] }).r7Revoked ?? []);
    expect(revoked.filter(value => value === href)).toHaveLength(1);
    await page.getByRole("button", { name: "Basic conversion", exact: true }).click();
    await expect(page.getByLabel("Choose image")).toBeVisible();
});

test("I08a extended cancel terminates its actual trace worker and allows a fresh conversion", async ({ page }, testInfo) => {
    await page.addInitScript(() => {
        const NativeWorker = window.Worker;
        const traced = Object.assign(window, { r7Started: 0, r7Stopped: 0 });
        window.Worker = class extends NativeWorker {
            constructor(url: string | URL, options?: WorkerOptions) {
                super(url, options);
                traced.r7Started++;
            }
            terminate() {
                traced.r7Stopped++;
                super.terminate();
            }
        };
    });
    await page.goto("/tool/image-converter");
    await waitForHydration(page);
    await page.getByRole("button", { name: "Extended formats", exact: true }).click();
    const picker = page.getByLabel("Extended image file");
    await picker.setInputFiles(await writeCancellationFixture(testInfo.outputPath("trace-source.png"), 512, 512));
    await expect(page.getByRole("img", { name: "Selected extended source preview" })).toBeVisible();
    await page.getByLabel("Output format").selectOption("svg");
    await page.getByLabel("Color count").fill("64");
    const bootstrap = page.waitForEvent("worker");
    await page.getByRole("button", { name: "Convert image", exact: true }).click();
    const worker = await bootstrap;
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByText("Conversion cancelled.", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download converted image", exact: true })).toHaveCount(0);
    const counters = await page.evaluate(() => {
        const traced = window as typeof window & { r7Started?: number; r7Stopped?: number };
        return [traced.r7Started, traced.r7Stopped];
    });
    expect(counters).toEqual([1, 1]);
    await picker.setInputFiles({ name: "fresh.png", mimeType: "image/png", buffer: await syntheticRaster(page, "png") });
    await expect(page.getByRole("img", { name: "Selected extended source preview" })).toBeVisible();
    await page.getByLabel("Output format").selectOption("svg");
    await convert(page);
    testInfo.annotations.push({ type: "trace-cancellation", description: JSON.stringify({ counters, worker: worker.url() }) });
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

const fixturePath = (extension: string) => path.resolve(extension === "alpha-webp"
    ? "test/fixtures/images/converter-transparent.webp" : `test/fixtures/images/compressor-source.${extension}`);

async function selectSource(page: Page, extension = "jpg") {
    await waitForHydration(page);
    await page.getByLabel("Choose image").setInputFiles(fixturePath(extension));
    await expect(page.getByText(/Source: 240 × 180 px/)).toBeVisible();
    await expect(page.getByRole("img", { name: "Selected source image preview" })).toBeVisible();
}

async function convert(page: Page) {
    await page.getByRole("button", { name: "Convert image", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Converted image ready" })).toBeVisible();
}

async function inspectResult(page: Page) {
    const url = await page.getByRole("img", { name: "Converted image preview" }).getAttribute("src");
    return page.evaluate(async url => {
        const blob = await (await fetch(url!)).blob();
        const bitmap = await createImageBitmap(blob);
        try {
            const canvas = document.createElement("canvas"); canvas.width = bitmap.width; canvas.height = bitmap.height;
            const context = canvas.getContext("2d")!; context.drawImage(bitmap, 0, 0);
            return { width: bitmap.width, height: bitmap.height, mime: blob.type, bytes: blob.size, pixel: [...context.getImageData(2, 2, 1, 1).data] };
        } finally { bitmap.close(); }
    }, url);
}

test("Converter registry, SEO, category and discovery", async ({ page }) => {
    expect((await page.goto("/tool/image-converter"))?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: "Image Converter", exact: true })).toBeVisible();
    await expect(page).toHaveTitle("Image Converter - iworkhere");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/tool\/image-converter$/);
    await page.goto("/category/image");
    const links = page.getByRole("main").locator('a[href^="/tool/"]');
    await expect(links).toHaveCount(7);
    await expect(links).toContainText(["Image Resizer", "Image Compressor", "Image Converter"]);
    await page.goto("/discover");
    await expect(page.getByRole("main").locator('a[href^="/tool/"]')).toHaveCount(TOOL_SLUG.length);
    await page.getByRole("main").getByRole("link", { name: /^Image Converter / }).click();
    await expect(page).toHaveURL(/\/tool\/image-converter$/);
});

const pair = [
    { source: "jpg", sourceFormat: "jpeg", target: "png", extension: "png" },
    { source: "jpg", sourceFormat: "jpeg", target: "webp", extension: "webp" },
    { source: "png", sourceFormat: "png", target: "jpeg", extension: "jpg" },
    { source: "png", sourceFormat: "png", target: "webp", extension: "webp" },
    { source: "alpha-webp", sourceFormat: "webp", target: "jpeg", extension: "jpg" },
    { source: "alpha-webp", sourceFormat: "webp", target: "png", extension: "png" },
];
for (const { source, sourceFormat, target, extension } of pair) {
    test(`${sourceFormat} to ${target}: native MIME, dimensions, transparency and download`, async ({ page }, testInfo) => {
        await page.goto("/tool/image-converter"); await selectSource(page, source);
        const output = page.getByLabel("Output format", { exact: true });
        expect(await output.locator("option").evaluateAll(option => option.map(element => (element as HTMLOptionElement).value)))
            .toEqual(["jpeg", "png", "webp"].filter(format => format !== sourceFormat));
        await expect(output).toHaveValue(sourceFormat === "jpeg" ? "png" : "jpeg");
        await output.selectOption(target);
        if (target === "png") await expect(page.getByLabel("Quality", { exact: true })).toHaveCount(0);
        else {
            await expect(page.getByLabel("Quality", { exact: true })).toHaveValue("90");
            await page.getByLabel("Quality", { exact: true }).fill("60");
        }
        await convert(page);
        const result = await inspectResult(page);
        expect(result).toMatchObject({ width: 240, height: 180, mime: `image/${target}` });
        expect(result.bytes).toBeGreaterThan(0);
        if (sourceFormat !== "jpeg") {
            if (target === "jpeg") {
                expect(result.pixel.slice(0, 3).every(channel => channel >= 240)).toBe(true);
                expect(result.pixel[3]).toBe(255);
            } else expect(result.pixel[3]).toBe(0);
        }
        const region = page.getByRole("region", { name: "Converted image ready" });
        await expect(region).toContainText("240 × 180 px");
        await expect(region).toContainText(`(${(await stat(fixturePath(source))).size} bytes)`);
        await expect(region).toContainText(`(${result.bytes} bytes)`);
        const downloading = page.waitForEvent("download");
        await page.getByRole("link", { name: "Download converted image" }).click();
        const download = await downloading;
        const basename = source === "alpha-webp" ? "converter-transparent" : "compressor-source";
        expect(download.suggestedFilename()).toBe(`${basename}-converted.${extension}`);
        const destination = testInfo.outputPath(`converted.${extension}`); await download.saveAs(destination);
        expect((await stat(destination)).size).toBe(result.bytes);
        const downloaded = await readFile(destination);
        const decoded = await page.evaluate(async ({ bytes, mime }) => {
            const blob = new Blob([new Uint8Array(bytes)], { type: mime }); const bitmap = await createImageBitmap(blob);
            try { return { width: bitmap.width, height: bitmap.height }; } finally { bitmap.close(); }
        }, { bytes: [...downloaded], mime: result.mime });
        expect(decoded).toEqual({ width: 240, height: 180 });
        await testInfo.attach("conversion-pair", { body: JSON.stringify({ sourceFormat, target, quality: target === "png" ? null : 60, ...result, filename: download.suggestedFilename(), downloadedDecoded: decoded }), contentType: "application/json" });
    });
}

async function instrumentUrls(page: Page) {
    await page.addInitScript(() => {
        const log = { created: [] as string[], revoked: [] as string[] };
        Object.assign(window, { converterUrls: log });
        const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
        URL.createObjectURL = blob => { const url = create(blob); log.created.push(url); return url; };
        URL.revokeObjectURL = url => { log.revoked.push(url); revoke(url); };
    });
}
const urls = (page: Page) => page.evaluate(() => (window as unknown as { converterUrls: { created: string[]; revoked: string[] } }).converterUrls);

test("format, quality, repetition, replacement, Reset and unmount revoke URLs", async ({ page }, testInfo) => {
    await instrumentUrls(page); await page.goto("/tool/image-converter"); await selectSource(page); await convert(page);
    const first = await urls(page); expect(first.created).toHaveLength(2);
    await page.getByLabel("Output format", { exact: true }).selectOption("webp");
    await expect(page.getByRole("link", { name: "Download converted image" })).toHaveCount(0);
    expect((await urls(page)).revoked).toEqual([first.created[1]]);
    await page.getByLabel("Quality", { exact: true }).fill("60"); await convert(page);
    const second = await urls(page);
    await page.getByLabel("Quality", { exact: true }).fill("75");
    await expect(page.getByRole("link", { name: "Download converted image" })).toHaveCount(0);
    expect((await urls(page)).revoked).toContain(second.created[2]);
    await page.getByLabel("Output format", { exact: true }).selectOption("png");
    await page.getByLabel("Output format", { exact: true }).selectOption("webp");
    await expect(page.getByLabel("Quality", { exact: true })).toHaveValue("75");
    await convert(page); await convert(page);
    await selectSource(page, "png");
    await expect(page.getByLabel("Output format", { exact: true })).toHaveValue("jpeg");
    await expect(page.getByLabel("Quality", { exact: true })).toHaveValue("90");
    const replaced = await urls(page);
    expect(replaced.revoked.slice().sort()).toEqual(replaced.created.slice(0, -1).sort());
    await convert(page); await page.getByRole("button", { name: "Reset", exact: true }).click();
    const reset = await urls(page); expect(reset.revoked.slice().sort()).toEqual(reset.created.slice().sort());
    await expect(page.getByLabel("Choose image")).toHaveValue("");
    await expect(page.getByRole("region", { name: "Image preview and result" }).getByRole("img")).toHaveCount(0);
    await selectSource(page); await convert(page);
    // Below 1024px the primary links are inside the Menu.
    if ((page.viewportSize()?.width ?? 1280) < 1024) await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "All tools", exact: true }).click();
    await expect(page).toHaveURL(/\/discover$/);
    await expect.poll(async () => { const log = await urls(page); return log.revoked.length === log.created.length; }).toBe(true);
    const log = await urls(page); expect(log.revoked.slice().sort()).toEqual(log.created.slice().sort());
    await testInfo.attach("object-url-lifecycle", { body: JSON.stringify(log), contentType: "application/json" });
});

test("unsupported, empty, corrupt and oversized inputs fail recoverably", async ({ page }) => {
    await page.goto("/tool/image-converter");
    await waitForHydration(page);
    const input = page.getByLabel("Choose image"), alert = page.getByRole("main").getByRole("alert");
    await input.setInputFiles({ name: "wrong.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not an image") });
    await expect(alert).toContainText("not valid JPEG, PNG, or WebP image content");
    await input.setInputFiles({ name: "empty.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(0) });
    await expect(alert).toContainText("non-empty");
    await input.setInputFiles({ name: "corrupt.jpg", mimeType: "image/jpeg", buffer: Buffer.from([255, 216, 255, 0, 1]) });
    await expect(alert).toContainText("could not be decoded");
    await input.setInputFiles({ name: "large.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(26_214_401) });
    await expect(alert).toContainText("maximum file size is 25 MiB");
    await expect(page.getByRole("region", { name: "Image preview and result" }).getByRole("img")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Convert image", exact: true })).toBeDisabled();
    await selectSource(page); await convert(page);
});

test("actual signature overrides misleading filename and MIME", async ({ page }) => {
    await page.goto("/tool/image-converter");
    await waitForHydration(page);
    await page.getByLabel("Choose image").setInputFiles({ name: "graphic.final.webp", mimeType: "image/webp", buffer: await readFile(fixturePath("jpg")) });
    await expect(page.getByText(/Source: 240 × 180 px/)).toBeVisible();
    await expect(page.getByLabel("Output format", { exact: true })).toHaveValue("png");
    await convert(page); expect((await inspectResult(page)).mime).toBe("image/png");
    await expect(page.getByRole("link", { name: "Download converted image" })).toHaveAttribute("download", "graphic.final-converted.png");
});

for (const failure of ["context", "encoding", "mime"] as const) {
    test(`canvas ${failure} failure is recoverable and has no download`, async ({ page }) => {
        await page.goto("/tool/image-converter"); await selectSource(page, "png");
        await page.evaluate(kind => {
            if (kind === "context") HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
            else HTMLCanvasElement.prototype.toBlob = callback => callback(kind === "mime" ? new Blob(["fallback"], { type: "image/png" }) : null);
        }, failure);
        await page.getByRole("button", { name: "Convert image", exact: true }).click();
        await expect(page.getByRole("main").getByRole("alert")).toContainText(failure === "context" ? "could not create the canvas" : "could not produce a valid");
        await expect(page.getByRole("link", { name: "Download converted image" })).toHaveCount(0);
        await expect(page.getByRole("img", { name: "Converted image preview" })).toHaveCount(0);
        await expect(page.getByRole("button", { name: "Reset", exact: true })).toBeVisible();
    });
}

test("completed workflow preserves document flow, an ordinary-flow footer that hides no action, and contained previews", async ({ page }, testInfo) => {
    await page.goto("/tool/image-converter"); await selectSource(page, "png");
    await page.getByLabel("Quality", { exact: true }).focus();
    await page.getByLabel("Quality", { exact: true }).press("ArrowLeft");
    await expect(page.getByLabel("Quality", { exact: true })).toHaveValue("85");
    await convert(page);
    await expect(page.getByRole("img", { name: "Converted image preview" })).toBeVisible();
    const layout = await page.getByRole("region", { name: "Source image" }).evaluate(source => {
        const root = source.parentElement!, main = source.closest("main")!;
        return { height: document.documentElement.scrollHeight, viewport: innerHeight, width: document.documentElement.scrollWidth, viewportWidth: innerWidth,
            documentOwner: document.scrollingElement === document.documentElement,
            mainOverflow: getComputedStyle(main).overflowY, workspaceOverflow: getComputedStyle(root).overflowY,
            previewsFit: [...root.querySelectorAll("img")].every(image => image.getBoundingClientRect().width <= root.clientWidth) };
    });
    expect(layout.width).toBeLessThanOrEqual(layout.viewportWidth);
    expect(layout.documentOwner).toBe(true); expect(layout.previewsFit).toBe(true);
    await expectFixedFooterKeepsActionsReachable(page, [page.getByRole("link", { name: "Download converted image" })]);
    expect(["auto", "scroll", "hidden"]).not.toContain(layout.mainOverflow);
    expect(["auto", "scroll", "hidden"]).not.toContain(layout.workspaceOverflow);
    if (testInfo.project.name === "mobile-chromium") expect(layout.height, "Actual completed mobile state must naturally overflow").toBeGreaterThan(layout.viewport);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    if (layout.height > layout.viewport) await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expect(page.getByRole("contentinfo")).toBeInViewport();
    const scrollY = await page.evaluate(() => window.scrollY);
    await testInfo.attach("completed-layout-scroll", { body: JSON.stringify({ ...layout, scrollY, footerInViewport: true }), contentType: "application/json" });
});

test("Reset and replacement reject a pending encode and close its stale bitmap", async ({ page }, testInfo) => {
    await page.addInitScript(() => {
        const native = window.createImageBitmap.bind(window);
        const control = { hold: false, pending: false, closed: false, release: () => {} };
        Object.assign(window, { converterDecode: control });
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
    await page.goto("/tool/image-converter"); await selectSource(page);
    await page.evaluate(() => { (window as unknown as { converterDecode: { hold: boolean } }).converterDecode.hold = true; });
    await page.getByRole("button", { name: "Convert image", exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { converterDecode: { pending: boolean } }).converterDecode.pending)).toBe(true);
    const countBefore = await page.evaluate(() => JSON.parse(localStorage.getItem("analytic_event_count") ?? "{}").tool_execution_succeeded ?? 0);
    await page.getByRole("button", { name: "Reset", exact: true }).click(); await selectSource(page, "png");
    await page.evaluate(() => { (window as unknown as { converterDecode: { release: () => void } }).converterDecode.release(); });
    await expect.poll(() => page.evaluate(() => (window as unknown as { converterDecode: { closed: boolean } }).converterDecode.closed)).toBe(true);
    await expect(page.getByText("compressor-source.png", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download converted image" })).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("analytic_event_count") ?? "{}").tool_execution_succeeded ?? 0)).toBe(countBefore);
    await convert(page);
    await testInfo.attach("stale-operation", { body: JSON.stringify({ staleBitmapClosed: true, newerSelectionPreserved: true, staleResultAdopted: false }), contentType: "application/json" });
});


test("file information stays outside URL, storage and application network requests", async ({ page }, testInfo) => {
    const marker = "PRIVATE_CONVERTER_FILENAME_MARKER";
    const requests: { url: string; body: string | null }[] = [];
    page.on("request", request => requests.push({ url: request.url(), body: request.postData() }));
    await page.goto("/tool/image-converter");
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("analytic_event_count") ?? "{}").tool_opened ?? 0)).toBe(1);
    const storageBefore = await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
    await page.getByLabel("Choose image").setInputFiles({ name: `${marker}.jpg`, mimeType: "image/jpeg", buffer: await readFile(fixturePath("jpg")) });
    await expect(page.getByText(/Source: 240 × 180 px/)).toBeVisible(); await convert(page);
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

// Synthetic 64×32 quadrants encoded independently by sharp 0.35.5/libheif 1.23.5.
// Top-left red/255, top-right green/128, bottom-left blue/0, bottom-right white/255.
const independentAvif = Buffer.from("AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAAXBtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAADRpbG9jAAAAAERAAAIAAQAAAAABlAABAAAAAAAAAE8AAgAAAAAB4wABAAAAAAAAACcAAAA4aWluZgAAAAAAAgAAABVpbmZlAgAAAAABAABhdjAxAAAAABVpbmZlAgAAAAACAABhdjAxAAAAAA5waXRtAAAAAAABAAAAr2lwcnAAAACKaXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAEAAAAAgAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQAcAAAAAA5waXhpAAAAAAEIAAAAOGF1eEMAAAAAdXJuOm1wZWc6bXBlZ0I6Y2ljcDpzeXN0ZW1zOmF1eGlsaWFyeTphbHBoYQAAAAAdaXBtYQAAAAAAAAACAAEDgQIDAAIEhAIFhgAAABppcmVmAAAAAAAAAA5hdXhsAAIAAQABAAAAfm1kYXQSAAoJOBU/+0gIaDSAMkARAiNSgADyAADuIS4sJ98YNCKOsmNOS8mpbmP+51/rjuYa3pYts6TfoXm1ZKinLEA1zVDYmxLTMvJEDiFDkjLAEgAKBhgVP/sKgDIbEMAAAQDpRjkan9IMTn2hTU6tPQ4f7eCLlN8o", "base64");

for (const format of ["jpeg", "png", "webp"] as const) {
    test("I08b AVIF to " + format + " uses verified native decode", async ({ page }, info) => {
        const wasm: string[] = [];
        page.on("request", request => { if (request.url().includes("avif_enc")) wasm.push(request.url()); });
        await page.goto("/tool/image-converter");
        await expect(page.getByLabel("Choose image")).not.toHaveAttribute("accept", /avif/);
        await waitForHydration(page);
        await page.getByRole("button", { name: "Extended formats", exact: true }).click();
        const picker = page.getByLabel("Extended image file");
        await picker.setInputFiles({ name: "misleading.png", mimeType: "image/png", buffer: independentAvif });
        const select = page.getByLabel("Output format");
        await expect(select).toHaveValue("png");
        await expect(select.locator("option")).toHaveText(["PNG", "JPEG", "WebP"]);
        const preview = page.getByRole("img", { name: "Selected extended source preview" });
        await expect(preview).toBeVisible();
        await expect.poll(() => preview.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])).toEqual([64, 32]);
        await select.selectOption(format);
        await convert(page);
        const link = page.getByRole("link", { name: "Download converted image", exact: true });
        const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
        expect(download.suggestedFilename()).toBe("misleading-converted." + (format === "jpeg" ? "jpg" : format));
        const bytes = await readFile((await download.path())!);
        const actual = await inspectDownloaded(page, bytes, extendedMimes[format], [[16, 8], [48, 8], [16, 24], [48, 24]]);
        expect(actual.dimensions).toEqual([64, 32]);
        expect(actual.pixels[0][0]).toBeGreaterThanOrEqual(247);
        if (format === "jpeg") {
            expect(actual.pixels[2].slice(0, 3).every(channel => channel >= 247)).toBe(true);
            expect(actual.pixels.map(pixel => pixel[3])).toEqual([255, 255, 255, 255]);
            await page.getByLabel("Opaque background").fill("#663399");
            await expect(link).toHaveCount(0);
            await convert(page);
            const [chosen] = await Promise.all([page.waitForEvent("download"), link.click()]);
            const custom = await inspectDownloaded(page, await readFile((await chosen.path())!), "image/jpeg", [[16, 24]]);
            custom.pixels[0].slice(0, 3).forEach((channel, i) => expect(Math.abs(channel - [102, 51, 153][i])).toBeLessThanOrEqual(8));
        } else {
            expect(Math.abs(actual.pixels[1][3] - 128)).toBeLessThanOrEqual(2);
            expect(actual.pixels[2][3]).toBe(0);
        }
        expect(wasm).toEqual([]);
        info.annotations.push({ type: "avif-readback", description: JSON.stringify({ bytes: bytes.length, ...actual }) });
    });

    test("I08b " + format + " to AVIF loads the pinned encoder only during conversion", async ({ page }, info) => {
        const requests: string[] = [];
        const privateDataRequests: string[] = [];
        page.on("request", request => {
            requests.push(request.url());
            if (request.postData()?.includes("local-only-fixture")) privateDataRequests.push(request.url());
        });
        await page.goto("/tool/image-converter");
        const route = page.url();
        await waitForHydration(page);
        await page.getByRole("button", { name: "Extended formats", exact: true }).click();
        const picker = page.getByLabel("Extended image file");
        await picker.setInputFiles({ name: "local-only-fixture.bmp", mimeType: "image/bmp", buffer: await syntheticRaster(page, format) });
        await expect(page.getByRole("img", { name: "Selected extended source preview" })).toBeVisible();
        const select = page.getByLabel("Output format");
        await expect(select.locator("option").last()).toHaveText("AVIF");
        expect(requests.filter(url => url.includes("avif_enc"))).toEqual([]);
        await select.selectOption("avif");
        await expect(page.getByLabel("Quality")).toHaveValue("90");
        await expect(page.getByLabel("Opaque background")).toHaveCount(0);
        const wasmResponse = page.waitForResponse(response => /\/avif_enc\.[\w.-]+\.wasm$/.test(response.url()));
        const worker = page.waitForEvent("worker");
        await convert(page);
        const response = await wasmResponse;
        expect(response.ok()).toBe(true);
        expect(new URL(response.url()).origin).toBe(new URL(page.url()).origin);
        const runningWorker = await worker;
        expect(new URL(runningWorker.url()).origin).toBe(new URL(page.url()).origin);
        const link = page.getByRole("link", { name: "Download converted image", exact: true });
        const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
        expect(download.suggestedFilename()).toBe("local-only-fixture-converted.avif");
        const bytes = await readFile((await download.path())!);
        expect(bytes.toString("ascii", 4, 12)).toBe("ftypavif");
        const actual = await inspectDownloaded(page, bytes, "image/avif", [[20, 20], [100, 16], [88, 56], [114, 50]]);
        expect(actual.dimensions).toEqual([128, 64]);
        expect(actual.pixels[0][0]).toBeGreaterThanOrEqual(243);
        expect(actual.pixels[1][2]).toBeGreaterThanOrEqual(243);
        if (format === "jpeg") expect(actual.pixels[3][3]).toBe(255);
        else {
            expect(Math.abs(actual.pixels[2][3] - 128)).toBeLessThanOrEqual(3);
            expect(actual.pixels[3][3]).toBe(0);
        }
        await page.getByLabel("Quality").fill("100");
        await expect(link).toHaveCount(0);
        if (format === "png") await convert(page);
        expect(requests.some(url => url.includes("local-only-fixture") || /avif_enc_mt|avif_dec/.test(url))).toBe(false);
        expect(privateDataRequests).toEqual([]);
        expect(page.url()).toBe(route);
        expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain("local-only-fixture");
        info.annotations.push({ type: "avif-readback", description: JSON.stringify({ bytes: bytes.length, ...actual, asset: new URL(response.url()).pathname }) });
    });
}

test("I08b refuses AVIF sequence, transforms and unqualified item types", async ({ page }) => {
    await page.goto("/tool/image-converter");
    await waitForHydration(page);
    await page.getByRole("button", { name: "Extended formats", exact: true }).click();
    for (const [find, replace] of [["mif1", "avis"], ["pixi", "irot"], ["pixi", "imir"], ["auxl", "thmb"]]) {
        const bytes = Buffer.from(independentAvif);
        bytes.write(replace, bytes.indexOf(find));
        await page.getByLabel("Extended image file").setInputFiles({ name: find + ".avif", mimeType: "image/avif", buffer: bytes });
        await expect(page.getByRole("main").getByRole("alert")).toContainText("supported still image");
        await expect(page.getByRole("img", { name: "Selected extended source preview" })).toHaveCount(0);
        await expect(page.getByRole("link", { name: "Download converted image" })).toHaveCount(0);
    }
});

test("I08b cancels the active AVIF worker and releases URLs on reset and exit", async ({ page }, info) => {
    await instrumentUrls(page);
    await page.addInitScript(() => {
        const NativeWorker = window.Worker;
        const state = Object.assign(window, { avifStarted: 0, avifStopped: 0 });
        window.Worker = class extends NativeWorker {
            constructor(url: string | URL, options?: WorkerOptions) {
                super(url, options);
                state.avifStarted++;
            }
            terminate() {
                state.avifStopped++;
                super.terminate();
            }
        };
    });
    await page.goto("/tool/image-converter");
    await waitForHydration(page);
    await page.getByRole("button", { name: "Extended formats", exact: true }).click();
    const picker = page.getByLabel("Extended image file");
    const input = await syntheticRaster(page, "png");
    const select = page.getByLabel("Output format");
    const fixture = await writeCancellationFixture(info.outputPath("avif-source.png"), 1024, 512);
    await picker.setInputFiles(fixture);
    await expect(page.getByRole("img", { name: "Selected extended source preview" })).toBeVisible();
    await select.selectOption("avif");
    const workerStarted = page.waitForEvent("worker");
    await page.getByRole("button", { name: "Convert image", exact: true }).click();
    const worker = await workerStarted;
    const workerClosed = worker.waitForEvent("close");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await workerClosed;
    await expect(page.getByText("Conversion cancelled.", { exact: true })).toBeVisible();
    const link = page.getByRole("link", { name: "Download converted image", exact: true });
    await expect(link).toHaveCount(0);
    const counts = async () => page.evaluate(() => {
        const observed = window as typeof window & { avifStarted: number; avifStopped: number };
        return [observed.avifStarted, observed.avifStopped];
    });
    expect(await counts()).toEqual([1, 1]);
    await picker.setInputFiles({ name: "fresh.png", mimeType: "image/png", buffer: input });
    await select.selectOption("avif");
    await convert(page);
    expect(await counts()).toEqual([2, 2]);
    const first = await link.getAttribute("href");
    await expectFixedFooterKeepsActionsReachable(page, [link]);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(link).toHaveCount(0);
    expect((await urls(page)).revoked).toContain(first);
    await picker.setInputFiles({ name: "retry.png", mimeType: "image/png", buffer: input });
    await select.selectOption("avif");
    await convert(page);
    const second = await link.getAttribute("href");
    await page.getByRole("button", { name: "Basic conversion", exact: true }).click();
    await expect(link).toHaveCount(0);
    const released = await urls(page);
    expect(released.revoked).toContain(second);
    expect(released.revoked.slice().sort()).toEqual(released.created.slice().sort());
    expect(await counts()).toEqual([3, 3]);
    info.annotations.push({ type: "avif-lifecycle", description: "Three workers terminated, cancelled generation produced no result, reset and exit revoked prior downloads." });
});

const gifWitness = Buffer.from("R0lGODlhAwABAIEAAAkIB/8AAAD/AAAA/yH/C05FVFNDQVBFMi4wAwECAAAh+QQBAQAAACwAAAAAAgABAAACAgxRACH5BAwHAAAALAEAAAABAAEAAAICVAEAIfkECQAAAAAsAgAAAAEAAQAAAgJcAQAh+QQEDQAAACwBAAAAAQABAAACAkwBADs=", "base64");
const gifRed = [255, 0, 0, 255], gifGreen = [0, 255, 0, 255], gifBlue = [0, 0, 255, 255], gifClear = [0, 0, 0, 0];
const gifExpected = [
    [gifRed, gifClear, gifClear].flat(), [gifRed, gifGreen, gifClear].flat(),
    [gifRed, gifClear, gifBlue].flat(), [gifRed, gifRed, gifClear].flat(),
];

async function animationInput(page: Page) {
    await instrumentUrls(page);
    await page.goto("/tool/image-converter");
    await waitForHydration(page);
    await page.getByRole("button", { name: "Animation", exact: true }).click();
    return page.getByLabel("Animation file (GIF, APNG or WebP)");
}

async function admittedGif(page: Page, input: Locator, name = "gif-private-witness.jpg") {
    await input.setInputFiles({ name, mimeType: "image/jpeg", buffer: gifWitness });
    await expect(page.getByRole("img", { name: "Composited frame 1" })).toBeVisible();
}

async function gifDownload(page: Page, name: "PNG" | "ZIP") {
    const pending = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download " + name, exact: true }).click();
    const download = await pending;
    return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}

async function newGifInput(page: Page, target: "static" | "animated") {
    await animationInput(page);
    await page.getByLabel("Animation operation").selectOption(target);
    return page.getByLabel(target === "static" ? "Still image" : "Ordered still images", { exact: true });
}

const gifStill = (name: string, rgba: readonly number[], size = 8) =>
    ({ name, mimeType: "image/png", buffer: independentPng(size, rgba) });

async function exportedGif(page: Page, target: "static" | "animated", delays: number[], repeat: number | null, firstPixel: number[][]) {
    const pending = page.waitForEvent("download");
    const link = page.getByRole("link", { name: "Download GIF", exact: true });
    await expect(link).toBeVisible({ timeout: 20_000 });
    const address = await link.getAttribute("href");
    const metadata = await page.evaluate(async url => {
        const blob = await (await fetch(url!)).blob();
        return { type: blob.type, size: blob.size };
    }, address);
    await link.click();
    const download = await pending;
    const bytes = await readFile(await download.path());
    expect(download.suggestedFilename()).toMatch(new RegExp(`-${target}\\.gif$`));
    expect(metadata).toEqual({ type: "image/gif", size: bytes.length });
    expect(bytes.subarray(0, 6).toString("ascii")).toBe("GIF89a");
    const data = inspectGif(bytes, "gif-output");
    expect(data.frames.map(frame => frame.delay)).toEqual(delays);
    expect(data.loop).toBe(repeat);
    const rendered = [...composeGif(bytes, data, 0, data.frames.length - 1)];
    expect(rendered.map(frame => [...frame.data.slice(0, 4)])).toEqual(firstPixel);
    await test.info().attach(`verified-${target}.gif`, { body: bytes, contentType: "image/gif" });
    return { bytes, data, rendered };
}

async function gifEditorEvidence(page: Page, appearance: string, scenario: string) {
    await expect(page.getByRole("region", { name: "Frame preview" }).getByRole("img")).toBeVisible();
    const layout = await page.getByRole("region", { name: "Animation source" }).evaluate(source => {
        const grid = source.parentElement!;
        const rect = (element: Element) => {
            const { x, y, width, height } = element.getBoundingClientRect();
            return { x, y, width, height };
        };
        const preview = grid.querySelector(".tool-preview")!;
        const image = preview.querySelector("img")!;
        const timeline = grid.querySelector("[aria-label='Output frame order']");
        const footer = document.querySelector("footer")!;
        return { width: innerWidth, height: innerHeight, overflow: document.documentElement.scrollWidth,
            grid: rect(grid), source: rect(source), preview: rect(preview), image: rect(image),
            settings: rect(grid.querySelector("form")!), timeline: timeline && rect(timeline),
            result: grid.querySelector(".tool-result") ? rect(grid.querySelector(".tool-result")!) : null,
            gap: getComputedStyle(grid).gap, fit: getComputedStyle(image).objectFit,
            background: getComputedStyle(source).backgroundColor, radius: getComputedStyle(source).borderRadius,
            palette: document.documentElement.dataset.palette, theme: document.documentElement.dataset.theme,
            scrollOwner: document.scrollingElement?.tagName, footer: getComputedStyle(footer).position,
            controls: [...grid.querySelectorAll("input, select, button, a[download]")].map(control => ({
                ...rect(control), className: control.className, checkbox: control.matches("input[type=checkbox]"), range: control.matches("input[type=range]"),
            })) };
    });
    expect(layout).toMatchObject({ overflow: layout.width, gap: "16px", fit: "contain", scrollOwner: "HTML", footer: "static" });
    if (layout.width === 1440) {
        expect([layout.grid.width, layout.source.width, layout.preview.width]).toEqual([1280, 320, 944]);
        expect(layout.preview.x - layout.source.x - layout.source.width).toBe(16);
        expect(layout.settings.x).toBe(layout.source.x);
    } else {
        expect(layout.source.y).toBeLessThan(layout.preview.y);
        expect(layout.timeline?.y ?? layout.preview.y).toBeLessThan(layout.settings.y);
        if (layout.result) expect(layout.settings.y).toBeLessThan(layout.result.y);
    }
    if (layout.timeline) {
        expect(layout.timeline.y).toBeGreaterThanOrEqual(layout.preview.y + layout.preview.height);
        expect(layout.timeline.width).toBeLessThanOrEqual(layout.preview.width);
    }
    expect(layout.image.width).toBeLessThan(layout.preview.width);
    expect(layout.image.height).toBeLessThan(layout.preview.height);
    for (const control of layout.controls) {
        expect(control.x).toBeGreaterThanOrEqual(layout.grid.x);
        expect(control.x + control.width).toBeLessThanOrEqual(layout.grid.x + layout.grid.width + 1);
        const appearance = control.range ? /block w-full accent-accent/ :
            control.checkbox ? /accent-accent/ : /tool-(file-input|control|action-primary|action-secondary)/;
        expect(control.className).toMatch(appearance);
    }
    const root = process.env.B2_EVIDENCE_DIR;
    if (root) {
        const name = `converter-${layout.width}x${layout.height}-${appearance}-${scenario}`;
        const { writeFile } = await import("node:fs/promises");
        await mkdir(root, { recursive: true });
        await writeFile(path.join(root, name + ".json"), JSON.stringify(layout, null, 2), { flag: "wx" });
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        await writeFile(path.join(root, name + ".png"), await page.screenshot({ fullPage: true, animations: "disabled" }), { flag: "wx" });
        await test.info().attach(name, { body: JSON.stringify(layout), contentType: "application/json" });
    }
    return layout;
}

async function gifEditorViewport(page: Page, mobile: boolean, theme: "light" | "dark", palette = "original") {
    await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    await page.addInitScript(({ theme, palette }) => {
        localStorage.setItem("theme", JSON.stringify(theme));
        localStorage.setItem("palette", JSON.stringify(palette));
    }, { theme, palette });
}

interface AnimationWorkerPacket {
    type: string;
    id?: number;
    sourceId?: string;
    revision?: number;
    sessionId?: string;
    operation?: string;
    format?: string;
    purpose?: string;
    width?: number;
    height?: number;
    frames?: number;
    bytes?: number;
    ordinal?: number;
}

interface AnimationWorkerObservation {
    url: string;
    request: AnimationWorkerPacket[];
    response: AnimationWorkerPacket[];
    terminated: boolean;
}

async function observeAnimationWorker(page: Page) {
    const nativeWorker = new Map<string, number>();
    page.on("worker", worker => nativeWorker.set(worker.url(), (nativeWorker.get(worker.url()) ?? 0) + 1));
    await page.addInitScript(() => {
        const observations: AnimationWorkerObservation[] = [];
        Object.defineProperty(window, "__animationWorkerWitness", { value: observations });
        type Message = Omit<AnimationWorkerPacket, "bytes"> & {
            bytes?: ArrayBuffer;
            file?: Blob;
            sequence?: { frames: unknown[] };
            inventory?: { width: number; height: number; format: string; frames: unknown[] };
            rgba?: ArrayBuffer;
        };
        function summarize(data: Message): AnimationWorkerPacket {
            return {
                type: data.type, id: data.id, sourceId: data.sourceId, revision: data.revision, sessionId: data.sessionId,
                operation: data.operation, format: data.format ?? data.inventory?.format, purpose: data.purpose,
                width: data.width ?? data.inventory?.width, height: data.height ?? data.inventory?.height,
                frames: data.inventory?.frames.length ?? data.sequence?.frames.length,
                bytes: data.file?.size ?? (data.bytes instanceof ArrayBuffer ? data.bytes.byteLength : data.rgba?.byteLength),
                ordinal: data.ordinal,
            };
        }
        window.Worker = new Proxy(window.Worker, {
            construct(target, args, newTarget) {
                const worker: Worker = Reflect.construct(target, args, newTarget);
                const seen: AnimationWorkerObservation = {
                    url: new URL(String(args[0]), location.href).href, request: [], response: [], terminated: false,
                };
                observations.push(seen);
                const post = worker.postMessage.bind(worker);
                const terminate = worker.terminate.bind(worker);
                worker.postMessage = (data, options) => {
                    if (typeof data?.type === "string") seen.request.push(summarize(data));
                    post(data, Array.isArray(options) ? { transfer: options } : options);
                };
                worker.addEventListener("message", event => {
                    if (event.isTrusted && typeof event.data?.type === "string") seen.response.push(summarize(event.data));
                });
                worker.terminate = () => { seen.terminated = true; terminate(); };
                return worker;
            },
        });
    });
    return {
        nativeWorker,
        read: () => page.evaluate(() => (window as unknown as {
            __animationWorkerWitness: AnimationWorkerObservation[];
        }).__animationWorkerWitness),
    };
}

function expectWorkerReply(seen: AnimationWorkerObservation, ...responses: Partial<AnimationWorkerPacket>[]) {
    const { id, sourceId, revision, sessionId, operation } = seen.request[0];
    expect(sourceId).toBeTruthy();
    expect(seen.response).toHaveLength(responses.length);
    for (const [index, response] of responses.entries()) {
        expect(seen.response[index]).toMatchObject({ id, sourceId, revision, sessionId, operation, ...response });
    }
}

async function expectAnimationWorkerDelivery(page: Page, nativeWorker: Map<string, number>, observed: AnimationWorkerObservation[]) {
    const origin = new URL(page.url()).origin;
    const assets = new Map<string, string>();
    for (const seen of observed) {
        expect(nativeWorker.get(seen.url) ?? 0).toBeGreaterThanOrEqual(observed.filter(item => item.url === seen.url).length);
        const entry = new URL(seen.url);
        expect(entry.origin).toBe(origin);
        const params = new URLSearchParams(entry.hash.slice(1)).get("params");
        const dependency: unknown = params === null ? [] : JSON.parse(params)[0];
        expect(Array.isArray(dependency)).toBe(true);
        if (!Array.isArray(dependency)) throw new Error("Invalid worker dependency list");
        if (params !== null) expect(dependency.length).toBeGreaterThan(0);
        for (const file of [entry.pathname + entry.search, ...dependency]) {
            expect(typeof file).toBe("string");
            const asset = new URL(file, origin);
            expect(asset.origin).toBe(origin);
            expect(asset.pathname).toMatch(/^\/_next\/static\//);
            if (assets.has(asset.href)) continue;
            const response = await page.request.get(asset.href, { maxRedirects: 0 });
            expect(response.status(), asset.pathname).toBe(200);
            expect(response.headers()["content-type"], asset.pathname).toMatch(/javascript/i);
            const bytes = await response.body();
            expect(bytes.length, asset.pathname).toBeGreaterThan(0);
            assets.set(asset.href, createHash("sha256").update(bytes).digest("hex"));
        }
    }
    await test.info().attach("operation-worker-evidence", {
        contentType: "application/json", body: JSON.stringify({ observed, assets: Object.fromEntries(assets) }),
    });
}

for (const theme of ["light", "dark"] as const) {
    test("I08d creates an animated GIF from ordered still images" + ` (${theme})`, async ({ page }, info) => {
        await gifEditorViewport(page, info.project.name.includes("mobile"), theme);
        const witness = await observeAnimationWorker(page);
        const input = await newGifInput(page, "animated");
        await input.setInputFiles([gifStill("red.png", gifRed), gifStill("green.png", gifGreen), gifStill("blue.png", gifBlue)]);
        await expect(page.getByRole("region", { name: "Frame timeline" }).locator("img")).toHaveCount(3);
        await expect(page.getByRole("img", { name: "Output frame 1" })).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        const timeline = page.getByRole("region", { name: "Frame timeline" });
        const green = timeline.getByRole("button", { name: "Select frame 2, 100 ms" });
        await green.focus();
        await green.press("Enter");
        await expect(green).toHaveAttribute("aria-pressed", "true");
        const move = timeline.getByRole("button", { name: "Move up frame 2" });
        await move.focus();
        await move.press("Space");
        await expect(timeline.getByRole("button", { name: "Select frame 1, 100 ms" })).toHaveAttribute("aria-pressed", "true");
        await timeline.getByRole("button", { name: "Select frame 3, 100 ms" }).click();
        await timeline.getByRole("button", { name: "Remove frame 3" }).click();
        await expect(timeline.getByRole("button", { name: /^Select frame/ })).toHaveCount(2);
        await expect(page.getByRole("list", { name: "Source inventory" }).getByRole("listitem")).toHaveCount(3);
        await page.getByLabel("Frame 2 delay (ms)").fill("430");
        await page.getByLabel("Loop playback").selectOption("finite");
        await page.getByLabel("Total plays").fill("2");
        await page.getByRole("button", { name: "Play", exact: true }).click();
        await page.getByRole("button", { name: "Pause", exact: true }).click();
        await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
        await page.getByRole("button", { name: "Previous frame", exact: true }).click();
        await expect(page.getByRole("img", { name: "Output frame 1" })).toBeVisible();
        await gifEditorEvidence(page, theme, "timeline");
        await page.getByRole("button", { name: "Play", exact: true }).click();
        await expect(page.getByText("Playback complete · 2 plays")).toBeVisible();
        await page.evaluate(() => {
            const region = document.querySelector(".tool-preview")!;
            const observer = new MutationObserver(() => {
                if (region.querySelector('img[alt="Output frame 1"]')) {
                    document.documentElement.dataset.gifRestarted = "true";
                    observer.disconnect();
                }
            });
            observer.observe(region, { childList: true, subtree: true, attributes: true, attributeFilter: ["alt"] });
        });
        await page.getByRole("button", { name: "Restart playback" }).click();
        await expect(page.locator("html")).toHaveAttribute("data-gif-restarted", "true");
        await page.getByRole("button", { name: "Export animated GIF" }).click();
        const result = await exportedGif(page, "animated", [10, 43], 1, [gifGreen, gifRed]);
        expect([result.data.width, result.data.height]).toEqual([8, 8]);
        const observed = (await witness.read()).filter(({ request: [start] }) =>
            start?.type === "verify" && start.operation === "verify" || start?.type === "start" && start.frames !== undefined);
        expect(observed).toHaveLength(2);
        const [encoder, verifier] = observed;
        expect(encoder.request[0]).toMatchObject({ type: "start", frames: 2 });
        expect(encoder.request.map(request => request.type)).toEqual(["start", "frame", "frame"]);
        expectWorkerReply(encoder, { type: "ready" }, { type: "accepted", ordinal: 0 },
            { type: "encoded", ordinal: 1, bytes: result.bytes.length });
        expect(verifier.request).toEqual([expect.objectContaining({ type: "verify", operation: "verify", bytes: result.bytes.length })]);
        expectWorkerReply(verifier, { type: "verified" });
        expect(observed.every(worker => worker.terminated)).toBe(true);
        await expectAnimationWorkerDelivery(page, witness.nativeWorker, observed);
        await expect(page.getByRole("img", { name: "Verified GIF output" })).toHaveCount(0);
        await page.getByRole("button", { name: "Preview exported GIF" }).click();
        await expect(page.getByRole("img", { name: "Verified GIF output" })).toBeVisible();
        await gifEditorEvidence(page, theme, "animated-download");
        await page.locator("footer").scrollIntoViewIfNeeded();
        await expect(page.locator("footer")).toBeInViewport();
        await page.getByRole("button", { name: "Reset", exact: true }).click();
        await expect(page.getByRole("link", { name: "Download GIF" })).toHaveCount(0);
        const lifecycle = await urls(page);
        expect(lifecycle.revoked.slice().sort()).toEqual(lifecycle.created.slice().sort());
    });
}

test("I08d creates and downloads a one-frame static GIF", async ({ page }, info) => {
    await gifEditorViewport(page, info.project.name.includes("mobile"), "light", "mineral");
    const input = await newGifInput(page, "static");
    await input.setInputFiles(gifStill("threshold.png", [225, 100, 55, 127]));
    await expect(page.getByRole("img", { name: "Output frame 1" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Frame timeline" })).toHaveCount(0);
    await expect(page.getByLabel(/delay \(ms\)/)).toHaveCount(0);
    await expect(page.getByLabel("Loop playback")).toHaveCount(0);
    await page.getByRole("button", { name: "Export static GIF" }).click();
    await exportedGif(page, "static", [0], null, [gifClear]);
    await expect(page.getByText("Binary transparency changed the alpha of 64 pixels.")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-palette", "mineral");
    const layout = await gifEditorEvidence(page, "mineral-light", "static-download");
    expect(layout.radius).not.toBe("0px");
    const { default: sharp } = await import("sharp");
    const gradient = Buffer.from(Array.from({ length: 625 }, (_, i) =>
        [i & 255, (i >> 8) * 100, (i * 17) & 255, 255]).flat());
    const png = await sharp(gradient, { raw: { width: 25, height: 25, channels: 4 } }).png().toBuffer();
    await input.setInputFiles({ name: "many-colors.png", mimeType: "image/png", buffer: png });
    await expect(page.getByRole("link", { name: "Download GIF" })).toHaveCount(0);
    await page.getByRole("button", { name: "Export static GIF" }).click();
    await expect(page.getByText(/Palette quantization changed \d+ opaque pixels/)).toBeVisible();
    const address = await page.getByRole("link", { name: "Download GIF" }).getAttribute("href");
    const bytes = Buffer.from(await page.evaluate(async url => [...new Uint8Array(await (await fetch(url!)).arrayBuffer())], address));
    const facts = inspectGif(bytes, "gif-output");
    expect(facts.frames).toHaveLength(1);
    expect(facts.frames[0].colors).toBe(256);
    expect(Buffer.from([...composeGif(bytes, facts, 0, 0)][0].data)).not.toEqual(gradient);
});

test("I08d edits an existing GIF and preserves original pixels, delays and loop information", async ({ page }, info) => {
    await gifEditorViewport(page, info.project.name.includes("mobile"), "dark", "oxblood");
    const witness = await observeAnimationWorker(page);
    await newGifInput(page, "animated");
    await page.getByLabel("Animation to edit (GIF, APNG or WebP)").setInputFiles({ name: "source.gif", mimeType: "image/gif", buffer: gifWitness });
    await expect(page.getByLabel("Total plays")).toHaveValue("3");
    await expect(page.getByText(/Preview displays each frame for at least 100 ms/)).toBeVisible();
    const timeline = page.getByRole("region", { name: "Frame timeline" });
    await expect(timeline.locator("img")).toHaveCount(4);
    await timeline.getByRole("button", { name: "Select frame 3, 0 ms" }).click();
    await timeline.getByRole("button", { name: "Move up frame 3" }).click();
    await page.getByLabel("Loop playback").selectOption("infinite");
    await page.getByRole("button", { name: "Export animated GIF" }).click();
    const result = await exportedGif(page, "animated", [1, 0, 7, 13], 0, [gifRed, gifRed, gifRed, gifRed]);
    expect(result.rendered.map(({ data }) => [...data])).toEqual([gifExpected[0], gifExpected[2], gifExpected[1], gifExpected[3]]);
    await expect(page.locator("html")).toHaveAttribute("data-palette", "oxblood");
    await gifEditorEvidence(page, "oxblood-dark", "edited-gif");
    await page.getByLabel("Animation operation").selectOption("inspect");
    await admittedGif(page, page.getByLabel("Animation file (GIF, APNG or WebP)"), "source.gif");
    await page.getByLabel("Displayed frame", { exact: true }).selectOption("1");
    await expect(page.getByRole("img", { name: "Composited frame 2" })).toBeVisible();
    await page.getByRole("button", { name: "Export PNG" }).click();
    await expectGifPng((await gifDownload(page, "PNG")).bytes, gifExpected[1]);
    await page.getByRole("button", { name: "Edit this GIF" }).click();
    await expect(page.getByLabel("Animation operation")).toHaveValue("animated");
    await expect(page.getByRole("list", { name: "Source inventory" }).getByText(/source.gif/)).toBeVisible();
    await page.getByLabel("Loop playback").selectOption("single");
    await expect(page.getByRole("region", { name: "Frame timeline" }).locator("img")).toHaveCount(4);
    const priorWorkers = (await witness.read()).length;
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.getByText("Playback complete · 1 play")).toBeVisible();
    await expect(page.getByRole("img", { name: "Output frame 4" })).toBeVisible();
    const playbackWorker = async () => (await witness.read()).slice(priorWorkers).filter(({ request: [start] }) =>
        start?.type === "start" && start.operation === "sequence" && start.bytes === gifWitness.length);
    await expect.poll(async () => (await playbackWorker()).map(worker => worker.terminated)).toEqual([true]);
    const [playback] = await playbackWorker();
    expect(playback.request.map(request => request.type)).toEqual(["start", "next", "next", "next"]);
    expectWorkerReply(playback, ...[0, 1, 2, 3].map(ordinal =>
        ({ type: "frame", ordinal, width: 3, height: 1, bytes: 12 })));
    await expectAnimationWorkerDelivery(page, witness.nativeWorker, [playback]);
});

test("I08d rejects mismatched, animated and excessive sources and accepts JPEG and still WebP", async ({ page }) => {
    const input = await newGifInput(page, "animated");
    const alert = page.getByRole("main").getByRole("alert");
    const exportButton = page.getByRole("button", { name: "Export animated GIF" });
    await input.setInputFiles([gifStill("first.png", gifRed), gifStill("different.png", gifBlue, 9)]);
    await expect(alert).toContainText("different dimensions");
    await expect(exportButton).toBeDisabled();
    await input.setInputFiles(Array.from({ length: 21 }, (_, i) => gifStill(`frame-${i}.png`, gifRed)));
    await expect(alert).toContainText("exceeds the animation source limits");
    await input.setInputFiles([{ name: "huge.png", mimeType: "image/png", buffer: Buffer.alloc(25 * 1024 * 1024) }, gifStill("second.png", gifRed)]);
    await expect(alert).toContainText("exceeds the animation source limits");
    const frame = gifStill("still.png", gifBlue);
    const animationControl = Buffer.alloc(20);
    animationControl.writeUInt32BE(8, 0);
    animationControl.write("acTL", 4);
    animationControl.writeUInt32BE(2, 8);
    animationControl.writeUInt32BE(crc32(animationControl.subarray(4, 16)), 16);
    await input.setInputFiles([frame, { ...frame, name: "animation.png",
        buffer: Buffer.concat([frame.buffer.subarray(0, 33), animationControl, frame.buffer.subarray(33)]) }]);
    await expect(alert).toContainText("use the animation input");
    const { default: sharp } = await import("sharp");
    const animatedWebp = await sharp(gifWitness, { animated: true }).webp({ lossless: true }).toBuffer();
    expect((await sharp(animatedWebp, { animated: true }).metadata()).pages).toBeGreaterThan(1);
    await input.setInputFiles([frame, { name: "animated.webp", mimeType: "image/webp", buffer: animatedWebp }]);
    await expect(alert).toContainText("use the animation input");

    const jpeg = await sharp(independentPng(8, [72, 72, 72, 255])).jpeg().toBuffer();
    const webp = await sharp(frame.buffer).webp({ lossless: true }).toBuffer();
    await input.setInputFiles([{ name: "first.jpg", mimeType: "image/jpeg", buffer: jpeg },
        { name: "second.webp", mimeType: "image/webp", buffer: webp }]);
    await expect(page.getByRole("region", { name: "Frame timeline" }).locator("img")).toHaveCount(2);
    await exportButton.click();
    await exportedGif(page, "animated", [10, 10], null, [[72, 72, 72, 255], gifBlue]);
});

test("B3 crops composited GIF frames by focal position and plays the transformed sequence", async ({ page }, info) => {
    await gifEditorViewport(page, info.project.name.includes("mobile"), "dark", "oxblood");
    await newGifInput(page, "animated");
    await page.getByLabel("Animation to edit (GIF, APNG or WebP)").setInputFiles({ name: "focal.gif", mimeType: "image/gif", buffer: gifWitness });
    const geometry = page.getByLabel("Transformation mode");
    await geometry.selectOption("crop");
    await page.getByLabel("Width (px)").fill("1");
    await page.getByLabel("Height (px)").fill("1");
    await page.getByLabel("Preview representation").selectOption("transformed");
    await page.getByLabel("Focal X (%)").fill("0");
    const preview = page.getByRole("img", { name: "Output frame 1" });
    await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
    await page.getByLabel("Maximum colors").selectOption("16");
    await page.getByRole("button", { name: "Export animated GIF" }).click();
    await exportedGif(page, "animated", [1, 7, 0, 13], 2, [gifRed, gifRed, gifRed, gifRed]);
    await page.getByLabel("Focal X (%)").fill("100");
    await expect(page.getByRole("link", { name: "Download GIF" })).toHaveCount(0);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.getByText("Playback complete · 3 plays")).toBeVisible();
    await page.getByRole("button", { name: "Export animated GIF" }).click();
    const right = await exportedGif(page, "animated", [1, 7, 0, 13], 2, [gifClear, gifClear, gifBlue, gifClear]);
    expect([right.data.width, right.data.height]).toEqual([1, 1]);
    await page.getByRole("button", { name: "Select frame 3, 0 ms" }).click();
    await gifEditorEvidence(page, "oxblood-dark", "focal-right");
    await geometry.selectOption("resize");
    await page.getByLabel("Width (px)").fill("6");
    await expect(page.getByLabel("Height (px)")).toHaveValue("2");
    await page.getByLabel("Prevent upscaling").check();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("requires upscaling");
    await page.getByLabel("Prevent upscaling").uncheck();
    await page.getByLabel("Preview representation").selectOption("transformed");
    await page.getByRole("button", { name: "Export animated GIF" }).click();
    const resized = await exportedGif(page, "animated", [1, 7, 0, 13], 2, [gifRed, gifRed, gifRed, gifRed]);
    expect([resized.data.width, resized.data.height]).toEqual([6, 2]);
    // The first source pixel fills the left side and the final source pixel
    // on frame three is blue. Interior boundary samples depend on resampling.
    expect([...resized.rendered[2].data.slice(20, 24)]).toEqual(gifBlue);
});

test("B3 normalizes mixed still dimensions with transparent and solid padding", async ({ page }, info) => {
    await gifEditorViewport(page, info.project.name.includes("mobile"), "light", "mineral");
    const { default: sharp } = await import("sharp");
    const solid = async (name: string, width: number, height: number, rgba: number[]) => ({
        name, mimeType: "image/png", buffer: await sharp(Buffer.from(Array.from({ length: width * height }, () => rgba).flat()),
            { raw: { width, height, channels: 4 } }).png().toBuffer(),
    });
    const input = await newGifInput(page, "animated");
    await input.setInputFiles([await solid("wide.png", 4, 2, gifRed), await solid("tall.png", 2, 4, gifBlue)]);
    await expect(page.getByRole("list", { name: "Source inventory" })).toContainText("4 × 2 px");
    const submit = page.getByRole("button", { name: "Export animated GIF" });
    await expect(submit).toBeDisabled();
    await page.getByLabel("Transformation mode").selectOption("fit");
    await page.getByLabel("Width (px)").fill("4");
    await page.getByLabel("Height (px)").fill("4");
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Fit produces different output dimensions");
    await page.getByLabel("Transformation mode").selectOption("pad");
    await page.getByLabel("Preview representation").selectOption("transformed");
    await submit.click();
    const transparent = await exportedGif(page, "animated", [10, 10], null, [gifClear, gifClear]);
    const oracle = (padding: number[]) => [
        Array.from({ length: 16 }, (_, i) => i >= 4 && i < 12 ? gifRed : padding).flat(),
        Array.from({ length: 16 }, (_, i) => i % 4 === 1 || i % 4 === 2 ? gifBlue : padding).flat(),
    ];
    expect(transparent.rendered.map(item => [...item.data])).toEqual(oracle(gifClear));

    await page.evaluate(() => {
        const send = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (packet, transfer) {
            if (packet?.type === "frame" && packet.frame?.ordinal === 1) {
                document.documentElement.dataset.heldGeometry = "true";
                Worker.prototype.postMessage = send;
                return;
            }
            send.call(this, packet, Array.isArray(transfer) ? { transfer } : transfer);
        };
    });
    await submit.click();
    await expect(page.locator("html")).toHaveAttribute("data-held-geometry", "true");
    await page.getByLabel("Padding fill").selectOption("solid");
    await page.getByLabel("Padding color").fill("#12ab34");
    await page.getByLabel("Maximum colors").selectOption("32");
    await expect(page.getByRole("link", { name: "Download GIF" })).toHaveCount(0);
    await page.evaluate(() => {
        const send = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (packet, transfer) {
            const options = Array.isArray(transfer) ? { transfer } : transfer;
            if (packet?.type === "verify") {
                Worker.prototype.postMessage = send;
                void (packet.file as File).arrayBuffer().then(buffer => {
                    const bytes = new Uint8Array(buffer);
                    const offset = bytes.findIndex((byte, i) => byte === 18 && bytes[i + 1] === 171 && bytes[i + 2] === 52);
                    if (offset !== -1) bytes[offset] = 19;
                    send.call(this, { ...packet, file: new File([bytes], "bad-padding.gif", { type: "image/gif" }) }, options);
                });
                return;
            }
            send.call(this, packet, options);
        };
    });
    await submit.click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("could not be created and verified");
    await expect(page.getByRole("link", { name: "Download GIF" })).toHaveCount(0);
    await submit.click();
    const green = [18, 171, 52, 255];
    const padded = await exportedGif(page, "animated", [10, 10], null, [green, green]);
    expect(padded.rendered.map(item => [...item.data])).toEqual(oracle(green));
    await gifEditorEvidence(page, "mineral-light", "mixed-pad");
    await page.getByRole("link", { name: "Download GIF" }).scrollIntoViewIfNeeded();
    await expect(page.getByRole("link", { name: "Download GIF" })).toBeInViewport();
});

test("B3 exports a resized static GIF with the selected palette and measured loss", async ({ page }) => {
    const input = await newGifInput(page, "static");
    const { default: sharp } = await import("sharp");
    const raster = Buffer.from(Array.from({ length: 256 }, (_, i) => [i, i, 255 - i, 255]).flat());
    const png = await sharp(raster, { raw: { width: 16, height: 16, channels: 4 } }).png().toBuffer();
    await input.setInputFiles({ name: "gradient.png", mimeType: "image/png", buffer: png });
    await page.getByLabel("Transformation mode").selectOption("resize");
    await page.getByLabel("Width (px)").fill("8");
    await expect(page.getByLabel("Height (px)")).toHaveValue("8");
    await page.getByLabel("Maximum colors").selectOption("16");
    await page.getByRole("button", { name: "Export static GIF" }).click();
    const link = page.getByRole("link", { name: "Download GIF" });
    await expect(link).toBeVisible();
    const pending = page.waitForEvent("download");
    await link.click();
    const bytes = await readFile(await (await pending).path());
    const data = inspectGif(bytes, "gif-output");
    expect([data.width, data.height, data.frames.length, data.loop]).toEqual([8, 8, 1, null]);
    expect(data.frames[0].delay).toBe(0);
    expect(data.frames[0].colors).toBe(16);
    await expect(page.getByText(/Palette quantization changed \d+ opaque pixels/)).toBeVisible();
    await input.setInputFiles(gifStill("partial-alpha.png", [255, 0, 0, 127]));
    await page.getByLabel("Transformation mode").selectOption("pad");
    await page.getByLabel("Width (px)").fill("10");
    await page.getByLabel("Height (px)").fill("10");
    await page.getByLabel("Prevent upscaling").check();
    await page.getByLabel("Padding fill").selectOption("solid");
    await page.getByRole("button", { name: "Export static GIF" }).click();
    const white = [255, 255, 255, 255];
    const padded = await exportedGif(page, "static", [0], null, [white]);
    expect([...padded.rendered[0].data]).toEqual(Array.from({ length: 100 }, (_, i) =>
        i < 10 || i >= 90 || i % 10 === 0 || i % 10 === 9 ? white : gifClear).flat());
    await expect(page.getByText("Binary transparency changed the alpha of 64 pixels.")).toBeVisible();
});

test("B3 verifies a near-limit cumulative transformed sequence at full canvas dimensions", async ({ page }, info) => {
    const input = await newGifInput(page, "animated");
    const source = Array.from({ length: 15 }, (_, ordinal) => gifStill(`large-${ordinal + 1}.png`, ordinal % 2 ? gifRed : gifBlue));
    await input.setInputFiles(source);
    await page.getByLabel("Transformation mode").selectOption("resize");
    await page.getByLabel("Preserve aspect ratio").uncheck();
    await page.getByLabel("Width (px)").fill("1920");
    await page.getByLabel("Height (px)").fill("1080");
    await expect(page.getByRole("main").getByRole("alert")).toContainText("30,000,000 pixels");
    const submit = page.getByRole("button", { name: "Export animated GIF" });
    await expect(submit).toBeDisabled();
    const timeline = page.getByRole("region", { name: "Frame timeline" });
    await timeline.getByRole("button", { name: "Remove frame 1" }).click();
    await expect(page.getByText(/Resize stretches frames/)).toBeVisible();
    await page.getByLabel("Maximum colors").selectOption("16");
    await expect(submit).toBeEnabled();
    await submit.click();
    const link = page.getByRole("link", { name: "Download GIF" });
    await expect(link).toBeVisible({ timeout: 30_000 });
    const pending = page.waitForEvent("download");
    await link.click();
    const bytes = await readFile(await (await pending).path());
    const data = inspectGif(bytes, "gif-output");
    expect([data.width, data.height, data.frames.length]).toEqual([1920, 1080, 14]);
    for (const { ordinal, data: pixels } of composeGif(bytes, data, 0, 13)) {
        expect([...pixels.slice(0, 4)]).toEqual(ordinal % 2 ? gifBlue : gifRed);
        expect([...pixels.slice(-4)]).toEqual(ordinal % 2 ? gifBlue : gifRed);
    }
    await info.attach("transformed-resource-witness", { contentType: "application/json",
        body: JSON.stringify({ frames: 14, transformedPixels: 29_030_400, bytes: bytes.length }) });
});

test("I08d paginates thumbnails and revokes stale URLs after editing, replacement and mode exit", async ({ page }) => {
    const input = await newGifInput(page, "animated");
    const timeline = page.getByRole("region", { name: "Frame timeline" });
    await input.setInputFiles(Array.from({ length: 13 }, (_, i) => gifStill(`still-${i}.png`, [i, 1, 2, 255])));
    await expect(timeline.locator("img")).toHaveCount(12);
    const old = await timeline.locator("img").evaluateAll(nodes => nodes.map(node => (node as HTMLImageElement).src));
    await timeline.getByRole("button", { name: "Next thumbnails" }).click();
    await expect(timeline.locator("img")).toHaveCount(1);
    expect((await urls(page)).revoked).toEqual(expect.arrayContaining(old));
    const last = timeline.getByRole("button", { name: "Select frame 13, 100 ms" });
    await last.focus();
    await last.press("Enter");
    await expect(page.getByRole("img", { name: "Output frame 13" })).toBeVisible();
    const thumb = await timeline.locator("img").getAttribute("src");
    await page.getByLabel("Frame 13 delay (ms)").fill("330");
    await expect(timeline.getByRole("button", { name: "Select frame 13, 330 ms" })).toHaveAttribute("aria-pressed", "true");
    await expect(timeline.locator("img")).toHaveCount(1);
    expect((await urls(page)).revoked).toContain(thumb);
    await input.setInputFiles([gifStill("red.png", gifRed), gifStill("green.png", gifGreen)]);
    await expect(timeline.locator("img")).toHaveCount(2);
    await expect(page.getByRole("img", { name: "Output frame 1" })).toBeVisible();
    await page.getByRole("button", { name: "Basic conversion", exact: true }).click();
    await expect(timeline).toHaveCount(0);
    const lifecycle = await urls(page);
    expect(lifecycle.revoked.slice().sort()).toEqual(lifecycle.created.slice().sort());
});

test("I08d cancels the live encoder and suppresses stale responses and corrupted GIF output", async ({ page }) => {
    const input = await newGifInput(page, "animated");
    await input.setInputFiles([gifStill("red.png", gifRed), gifStill("blue.png", gifBlue)]);
    await expect(page.getByRole("region", { name: "Frame timeline" }).locator("img")).toHaveCount(2);
    const submit = page.getByRole("button", { name: "Export animated GIF" });
    await page.evaluate(() => {
        const native = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (packet, transfer) {
            if (packet?.type === "frame" && packet.frame?.ordinal === 1) {
                document.documentElement.dataset.gifEncoderHeld = "true";
                Worker.prototype.postMessage = native;
                return;
            }
            native.call(this, packet, Array.isArray(transfer) ? { transfer } : transfer);
        };
    });
    await submit.click();
    await expect(page.locator("html")).toHaveAttribute("data-gif-encoder-held", "true");
    const cancel = page.getByRole("button", { name: "Cancel", exact: true });
    await expect(cancel).toBeInViewport();
    await cancel.click();
    await expect(page.getByText("Processing cancelled.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Download GIF" })).toHaveCount(0);
    const alert = page.getByRole("main").getByRole("alert");
    await page.evaluate(() => {
        const native = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (packet, transfer) {
            if (packet?.type === "frame" && packet.frame?.ordinal === 1) {
                Worker.prototype.postMessage = native;
                const listener = this.onmessage;
                this.onmessage = event => listener?.call(this, new MessageEvent("message", {
                    data: { ...event.data, revision: event.data.revision - 1 },
                }));
            }
            native.call(this, packet, Array.isArray(transfer) ? { transfer } : transfer);
        };
    });
    await submit.click();
    await expect(alert).toContainText("could not be created and verified");
    await expect(page.getByRole("link", { name: "Download GIF" })).toHaveCount(0);
    await page.evaluate(() => {
        const native = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (packet, transfer) {
            const options = Array.isArray(transfer) ? { transfer } : transfer;
            if (packet?.type === "verify") {
                Worker.prototype.postMessage = native;
                void (packet.file as File).arrayBuffer().then(buffer => {
                    const bytes = new Uint8Array(buffer);
                    const offset = bytes.findIndex((byte, index) => byte === 0x21 && bytes[index + 1] === 0xf9);
                    bytes[offset + 4]++;
                    native.call(this, { ...packet, file: new File([bytes], "tampered.gif", { type: "image/gif" }) }, options);
                });
                return;
            }
            native.call(this, packet, options);
        };
    });
    await submit.click();
    await expect(alert).toContainText("could not be created and verified");
    await expect(page.getByRole("link", { name: "Download GIF" })).toHaveCount(0);
    await submit.click();
    await exportedGif(page, "animated", [10, 10], null, [gifRed, gifBlue]);
});

test("I08d stops encoding high-entropy GIF output at the 25 MiB budget", async ({ page }) => {
    test.setTimeout(120_000);
    const { default: sharp } = await import("sharp");
    const pixels = Buffer.alloc(1920 * 1080);
    let state = 53157;
    for (let i = 0; i < pixels.length; i++) {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        pixels[i] = state & 255;
    }
    const jpeg = await sharp(pixels, { raw: { width: 1920, height: 1080, channels: 1 } }).toColourspace("b-w").jpeg({ quality: 44 }).toBuffer();
    const input = await newGifInput(page, "animated");
    expect(jpeg.length * 14).toBeLessThanOrEqual(25 * 1024 * 1024);
    await input.setInputFiles(Array.from({ length: 14 }, (_, index) => ({ name: `noise-${index + 1}.jpg`, mimeType: "image/jpeg", buffer: jpeg })));
    await expect(page.getByRole("img", { name: "Output frame 1" })).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "Export animated GIF" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("exceeds the 25 MiB output limit", { timeout: 90_000 });
    await expect(page.getByRole("link", { name: "Download GIF" })).toHaveCount(0);
});

async function expectGifPng(bytes: Buffer, rgba: number[]) {
    const { default: sharp } = await import("sharp");
    expect(bytes.subarray(0, 8)).toEqual(Buffer.of(137, 80, 78, 71, 13, 10, 26, 10));
    const decoded = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([decoded.info.width, decoded.info.height, decoded.info.channels]).toEqual([3, 1, 4]);
    expect([...decoded.data]).toEqual(rgba);
}

function gifZipMembers(bytes: Buffer) {
    const trailer = bytes.length - 22;
    expect(bytes.readUInt32LE(trailer)).toBe(0x06054b50);
    const centralStart = bytes.readUInt32LE(trailer + 16);
    let cursor = centralStart;
    let offset = 0;
    const members = [];
    for (let index = 0; index < bytes.readUInt16LE(trailer + 10); index++) {
        expect(bytes.readUInt32LE(cursor)).toBe(0x02014b50);
        expect(bytes.readUInt32LE(cursor + 42)).toBe(offset);
        expect(bytes.readUInt32LE(offset)).toBe(0x04034b50);
        expect(bytes.readUInt16LE(offset + 8)).toBe(0);
        const length = bytes.readUInt32LE(offset + 22);
        const nameLength = bytes.readUInt16LE(offset + 26);
        const name = bytes.toString("utf8", offset + 30, offset + 30 + nameLength);
        expect(bytes.toString("utf8", cursor + 46, cursor + 46 + nameLength)).toBe(name);
        const start = offset + 30 + nameLength;
        const member = bytes.subarray(start, start + length);
        expect(crc32(member)).toBe(bytes.readUInt32LE(offset + 14));
        expect(crc32(member)).toBe(bytes.readUInt32LE(cursor + 16));
        expect(member.length).toBe(bytes.readUInt32LE(cursor + 24));
        members.push({ name, member });
        offset = start + length;
        cursor += 46 + nameLength;
    }
    expect(offset).toBe(centralStart);
    expect(cursor).toBe(trailer);
    return members;
}

async function animationEvidence(page: Page, theme: string, state: string, exactLayout: boolean) {
    const root = process.env.B1_EVIDENCE_DIR;
    const source = page.getByRole("region", { name: "Animation source" });
    const preview = page.getByRole("region", { name: "Frame preview" });
    const settings = page.getByRole("form", { name: "Frame export settings" });
    const layout = await source.evaluate(element => {
        const parent = element.closest(".grid")!;
        const preview = parent.querySelector(".tool-preview")!;
        const settings = parent.querySelector("form")!;
        const rect = (node: Element) => {
            const { x, y, width, height } = node.getBoundingClientRect();
            return { x, y, width, height };
        };
        const controls = [...parent.querySelectorAll("input, select, button, a[download]")].map(control => ({
            rect: rect(control), kind: control.tagName, role: control.className, radius: getComputedStyle(control).borderRadius,
        }));
        const image = preview.querySelector("img");
        const heading = document.querySelector("h1")!;
        const footer = document.querySelector("footer")!;
        return {
            width: innerWidth, height: innerHeight, overflow: document.documentElement.scrollWidth,
            workspace: rect(parent), source: rect(element), preview: rect(preview), settings: rect(settings),
            result: parent.querySelector(".tool-result") ? rect(parent.querySelector(".tool-result")!) : null,
            gap: getComputedStyle(parent).gap, headingSize: getComputedStyle(heading).fontSize,
            headingWeight: getComputedStyle(heading).fontWeight, sourceBackground: getComputedStyle(element).backgroundColor,
            surfaceRadius: getComputedStyle(element).borderRadius,
            controls, previewImage: image ? { rect: rect(image), fit: getComputedStyle(image).objectFit } : null,
            theme: document.documentElement.dataset.theme, palette: document.documentElement.dataset.palette,
            scrollOwner: document.scrollingElement?.tagName, footerPosition: getComputedStyle(footer).position,
        };
    });
    expect(layout).toMatchObject({ overflow: layout.width, gap: "16px", scrollOwner: "HTML", footerPosition: "static" });
    await expect(source).toBeVisible();
    await expect(preview).toBeVisible();
    await expect(settings).toBeVisible();
    if (layout.width >= 1024) {
        expect(layout.source.width).toBe(320);
        expect(layout.preview.x - layout.source.x - layout.source.width).toBe(16);
        expect(layout.settings.x).toBe(layout.source.x);
        if (exactLayout) expect([layout.workspace.width, layout.preview.width, layout.headingSize, layout.headingWeight]).toEqual([1280, 944, "40px", "750"]);
    } else {
        expect(layout.source.y).toBeLessThan(layout.preview.y);
        expect(layout.preview.y).toBeLessThan(layout.settings.y);
        if (layout.result) expect(layout.settings.y).toBeLessThan(layout.result.y);
        if (exactLayout) expect([layout.workspace.x, layout.workspace.width, layout.headingSize, layout.headingWeight]).toEqual([20, 350, "28px", "750"]);
    }
    for (const control of layout.controls) {
        expect(control.rect.x).toBeGreaterThanOrEqual(layout.workspace.x);
        expect(control.rect.x + control.rect.width).toBeLessThanOrEqual(layout.workspace.x + layout.workspace.width + 1);
        if (control.kind === "SELECT" && exactLayout) expect(control.rect.height).toBe(44);
    }
    if (layout.previewImage) {
        expect(layout.previewImage.fit).toBe("contain");
        expect(layout.previewImage.rect.width).toBeLessThan(layout.preview.width);
        expect(layout.previewImage.rect.height).toBeLessThan(layout.preview.height);
    }
    if (root) {
        await mkdir(root, { recursive: true });
        const stem = `converter-${layout.width >= 1024 ? "desktop" : "mobile"}-${theme}-${state}`;
        await test.info().attach(stem, { body: JSON.stringify(layout, null, 2), contentType: "application/json" });
        const { writeFile } = await import("node:fs/promises");
        await writeFile(path.join(root, stem + ".json"), JSON.stringify(layout, null, 2), { flag: "wx" });
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        const screenshot = await page.screenshot({ fullPage: true, animations: "disabled" });
        await writeFile(path.join(root, stem + ".png"), screenshot, { flag: "wx" });
    }
    return layout;
}

async function holdGifPngEncode(page: Page) {
    await page.evaluate(() => {
        const native = HTMLCanvasElement.prototype.toBlob;
        HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
            HTMLCanvasElement.prototype.toBlob = native;
            native.call(this, blob => document.addEventListener("release-gif-encode", () => callback(blob), { once: true }), ...args);
            this.dataset.gifEncodeHeld = "true";
            document.documentElement.dataset.gifEncodeHeld = "true";
        };
    });
}

for (const theme of ["light", "dark"] as const) {
    test("I08c animated GIF uses a worker and downloads verified ordered PNG frames" + ` (${theme})`, async ({ page }, info) => {
        await page.setViewportSize(info.project.name.includes("mobile") ? { width: 390, height: 844 } : { width: 1440, height: 900 });
        await page.addInitScript(mode => {
            localStorage.setItem("palette", JSON.stringify("original"));
            localStorage.setItem("theme", JSON.stringify(mode));
            // Observe the native reply before the application terminates its inspection worker.
            window.Worker = new Proxy(window.Worker, {
                construct(target, args, newTarget) {
                    const worker: Worker = Reflect.construct(target, args, newTarget);
                    worker.addEventListener("message", ({ data }) => {
                        if (data.operation === "inspect" && data.type === "inventory" &&
                            data.inventory.width === 3 && data.inventory.height === 1 &&
                            data.inventory.frames.length === 4) {
                            document.documentElement.dataset.gifInspectionWorker = String(args[0]);
                        }
                    });
                    return worker;
                },
            });
        }, theme);
        const api: string[] = [];
        const workers: string[] = [];
        page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/")) api.push(request.postData() ?? request.url()); });
        page.on("worker", worker => workers.push(worker.url()));
        const input = await animationInput(page);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await animationEvidence(page, theme, "idle", true);
        await input.setInputFiles({ name: "invalid.gif", mimeType: "image/gif", buffer: Buffer.from("wrong signature") });
        await expect(page.getByRole("main").getByRole("alert")).toContainText("Choose an animated GIF, APNG or animated WebP file.");
        await animationEvidence(page, theme, "invalid", true);
        await admittedGif(page, input);
        await expect(page.getByRole("region", { name: "Animation source" }).getByText("210 ms per cycle", { exact: true })).toBeVisible();
        await expect(page.getByRole("region", { name: "Frame preview" }).getByText("3 total plays", { exact: true })).toBeVisible();
        await animationEvidence(page, theme, "admitted", true);
        await page.getByLabel("Displayed frame", { exact: true }).selectOption("2");
        const preview = page.getByRole("img", { name: "Composited frame 3" });
        await expect(preview).toBeVisible();
        const previewUrl = await preview.getAttribute("src");
        const previewBytes = await page.evaluate(async url => [...new Uint8Array(await (await fetch(url!)).arrayBuffer())], previewUrl);
        await expectGifPng(Buffer.from(previewBytes), gifExpected[2]);
        await expect(page.getByText("Frame 3 of 4 · 3 × 1 px · 0 ms")).toBeVisible();
        await animationEvidence(page, theme, "selected", true);

        await holdGifPngEncode(page);
        await page.getByRole("button", { name: "Export PNG" }).click();
        await expect(page.locator("html")).toHaveAttribute("data-gif-encode-held", "true");
        await expect(page.getByRole("button", { name: "Cancel", exact: true })).toBeInViewport();
        await animationEvidence(page, theme, "exporting", true);
        await page.evaluate(() => document.dispatchEvent(new Event("release-gif-encode")));
        await expect(page.getByRole("link", { name: "Download PNG" })).toBeVisible();
        const png = await gifDownload(page, "PNG");
        expect(png.name).toBe("gif-private-witness-frame-0003.png");
        await expectGifPng(png.bytes, gifExpected[2]);
        await animationEvidence(page, theme, "png", true);

        await page.getByLabel("Export selection").selectOption("zip");
        await page.getByLabel("First frame").fill("4");
        await page.getByLabel("Last frame").fill("2");
        await expect(page.getByRole("main").getByRole("alert")).toContainText("in order");
        await expect(page.getByRole("button", { name: "Export ZIP" })).toBeDisabled();
        await page.getByLabel("First frame").fill("2");
        await page.getByLabel("Last frame").fill("4");
        await page.getByRole("button", { name: "Export ZIP" }).click();
        const zip = await gifDownload(page, "ZIP");
        expect(zip.name).toBe("gif-private-witness-frames-0002-0004.zip");
        const members = gifZipMembers(zip.bytes);
        expect(members.map(member => member.name)).toEqual([2, 3, 4].map(frame => "gif-private-witness-frame-000" + frame + ".png"));
        for (const [index, member] of members.entries()) await expectGifPng(member.member, gifExpected[index + 1]);
        await animationEvidence(page, theme, "zip", true);
        await expectFixedFooterKeepsActionsReachable(page, [page.getByRole("link", { name: "Download ZIP" })]);
        const origin = new URL(page.url()).origin;
        const entry = new URL((await page.locator("html").getAttribute("data-gif-inspection-worker")) ?? "", origin);
        expect(workers).toContain(entry.href);
        expect(entry.origin).toBe(origin);
        expect(entry.pathname).toMatch(/^\/_next\/static\//);
        const params = new URLSearchParams(entry.hash.slice(1)).get("params");
        const dependencies: unknown = params === null ? [] : JSON.parse(params)[0];
        expect(Array.isArray(dependencies)).toBe(true);
        if (!Array.isArray(dependencies)) throw new Error("Invalid worker dependency list");
        if (params !== null) expect(dependencies.length).toBeGreaterThan(0);
        for (const file of [entry.pathname + entry.search, ...dependencies]) {
            expect(typeof file).toBe("string");
            const asset = new URL(file, origin);
            expect(asset.origin).toBe(origin);
            expect(asset.pathname).toMatch(/^\/_next\/static\//);
            const response = await page.request.get(asset.href, { maxRedirects: 0 });
            expect(response.status(), asset.pathname).toBe(200);
            expect(response.headers()["content-type"], asset.pathname).toMatch(/javascript/i);
            expect((await response.body()).length, asset.pathname).toBeGreaterThan(0);
        }
        expect(api.join(" ")).not.toContain("gif-private-witness");
        expect(page.url()).not.toContain("gif-private-witness");
        expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("gif-private-witness");
        await page.getByRole("button", { name: "Reset", exact: true }).click();
        await expect(page.getByRole("link", { name: "Download ZIP" })).toHaveCount(0);
        expect((await urls(page)).revoked).toContain(previewUrl);
        await page.getByRole("button", { name: "Extended formats", exact: true }).click();
        await expect(page.getByLabel("Extended image file")).toBeVisible();
        await page.getByRole("button", { name: "Basic conversion", exact: true }).click();
        await expect(page.getByLabel("Choose image")).toBeVisible();
    });
}

test("I08c rejects corrupt or visibly wrong PNG and cancels stale work on replacement or mode exit", async ({ page }) => {
    const input = await animationInput(page);
    await admittedGif(page, input);
    const button = page.getByRole("button", { name: "Export PNG" });
    for (const fault of ["corrupt", "wrong"] as const) {
        await page.evaluate(kind => {
            const native = HTMLCanvasElement.prototype.toBlob;
            HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
                HTMLCanvasElement.prototype.toBlob = native;
                if (kind === "corrupt") {
                    callback(new Blob([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 1)], { type: "image/png" }));
                } else {
                    const ctx = this.getContext("2d")!;
                    ctx.fillStyle = "#0f0";
                    ctx.fillRect(0, 0, this.width, this.height);
                    native.call(this, callback, ...args);
                }
            };
        }, fault);
        await button.click();
        await expect(page.getByRole("main").getByRole("alert")).toContainText("could not be created and verified");
        await expect(page.getByRole("link", { name: "Download PNG" })).toHaveCount(0);
    }
    await holdGifPngEncode(page);
    await button.click();
    await expect(page.locator("html")).toHaveAttribute("data-gif-encode-held", "true");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.evaluate(() => document.dispatchEvent(new Event("release-gif-encode")));
    await expect(page.getByRole("link", { name: "Download PNG" })).toHaveCount(0);
    await admittedGif(page, input, "replacement.gif");
    await button.click();
    await expect(page.getByRole("link", { name: "Download PNG" })).toHaveAttribute("download", "replacement-frame-0001.png");
    const oldResult = await page.getByRole("link", { name: "Download PNG" }).getAttribute("href");
    await page.getByRole("button", { name: "Basic conversion", exact: true }).click();
    await expect(page.getByLabel("Choose image")).toBeVisible();
    expect((await urls(page)).revoked).toContain(oldResult);
});

test("I08c Animation retains the shared surfaces with Mineral and Oxblood", async ({ page }, info) => {
    await page.setViewportSize(info.project.name.includes("mobile") ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    const colors = [];
    for (const palette of ["mineral", "oxblood"] as const) {
        await page.addInitScript(next => {
            localStorage.setItem("palette", JSON.stringify(next));
            localStorage.setItem("theme", JSON.stringify("light"));
        }, palette);
        const input = await animationInput(page);
        await expect(page.locator("html")).toHaveAttribute("data-palette", palette);
        await admittedGif(page, input);
        const layout = await animationEvidence(page, palette, "selected", false);
        colors.push(layout.sourceBackground);
        await expect(page.getByRole("button", { name: "Reset", exact: true })).toBeEnabled();
    }
    expect(colors[0]).not.toBe(colors[1]);
});

test("I08c near-budget canvas streams display frames and verifies a complete ZIP", async ({ page, browser }, info) => {
    const small = Buffer.from("R0lGODlhAgAEAIEAAAkIB/8AAAD/AAAA/yH5BAAAAAAALAEAAQABAAMAQAIDDEcVACwAAAAAAQABAAACAlQBADs=", "base64");
    const header = Buffer.from(small.subarray(0, 25));
    header.writeUInt16LE(1920, 6);
    header.writeUInt16LE(1080, 8);
    const interlaced = Buffer.from(small.subarray(25, 49));
    interlaced[3] = 12;
    const patch = small.subarray(49, -1);
    const frames = Array.from({ length: 14 }, (_, index) => index % 2 ? patch : interlaced);
    const large = Buffer.concat([header, ...frames, Buffer.of(59)]);
    const picker = await animationInput(page);
    await picker.setInputFiles({ name: "near-budget.gif", mimeType: "image/gif", buffer: large });
    await expect(page.getByRole("img", { name: "Composited frame 1" })).toBeVisible();
    await expect(page.getByText("1920 × 1080 px · 14 frames", { exact: true })).toBeVisible();
    await page.getByLabel("Export selection").selectOption("zip");
    await page.getByRole("button", { name: "Export ZIP" }).click();
    const zip = await gifDownload(page, "ZIP");
    const members = gifZipMembers(zip.bytes);
    expect(members.map(({ name }) => name)).toEqual(frames.map((_, index) =>
        "near-budget-frame-" + String(index + 1).padStart(4, "0") + ".png",
    ));
    const { default: sharp } = await import("sharp");
    for (const { member } of [members[0], members[13]]) {
        const metadata = await sharp(member).metadata();
        expect([metadata.format, metadata.width, metadata.height]).toEqual(["png", 1920, 1080]);
    }
    await info.attach("animation-buffer-accounting", { body: JSON.stringify({
        canvasPixels: 1920 * 1080, displayedPixels: 1920 * 1080 * 14, rgbaCanvasBytes: 1920 * 1080 * 4,
        sourceBytes: large.length, zipBytes: zip.bytes.length, pngMemberBytes: members.map(({ member }) => member.length),
    }), contentType: "application/json" });
    if (process.platform === "win32" && process.env.B1_EVIDENCE_DIR) {
        const session = await browser.newBrowserCDPSession();
        try {
            const { processInfo } = await session.send("SystemInfo.getProcessInfo");
            const { execFileSync } = await import("node:child_process");
            const ids = processInfo.map(process => process.id).filter(id => Number.isSafeInteger(id) && id > 0);
            if (ids.length) {
                const measurement = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
                    `Get-Process -Id ${ids.join(",")} -ErrorAction SilentlyContinue | Select-Object Id,ProcessName,WorkingSet64,PeakWorkingSet64 | ConvertTo-Json -Compress`,
                ], { windowsHide: true, encoding: "utf8" });
                await info.attach("chromium-process-working-set", { body: measurement, contentType: "application/json" });
            }
        } finally {
            await session.detach();
        }
    }
    const exceeded = Buffer.concat([header, ...frames, patch, Buffer.of(59)]);
    await picker.setInputFiles({ name: "over-budget.gif", mimeType: "image/gif", buffer: exceeded });
    await expect(page.getByRole("main").getByRole("alert")).toContainText("30 million displayed pixels");
    await expect(page.getByRole("link", { name: "Download ZIP" })).toHaveCount(0);
});

const interchangeSources = {
    gif: { name: "work.gif", mimeType: "image/gif", buffer: gifWitness, pixels: gifExpected, plays: 3, width: 3 },
    apng: { name: "poster.apng", mimeType: "image/apng", buffer: apngFixture({ poster: true }), pixels: expectedApngPixels, plays: 2, width: 3 },
    webp: { name: "offset.webp", mimeType: "image/webp", buffer: vp8lAnimationFixture, pixels: expectedVp8lPixels, plays: 0, width: 4 },
};

type B4Format = keyof typeof interchangeSources;
const b4Name = { gif: "GIF", apng: "APNG", webp: "animated WebP" };
const expectedDelay = {
    "gif-apng": [[1, 100], [7, 100], [0, 1], [13, 100]],
    "gif-webp": [10, 70, 0, 130],
    "apng-gif": [33, 0, 7, 7],
    "apng-webp": [333, 0, 70, 70],
    "webp-gif": [1, 1, 3, 0],
    "webp-apng": [[13, 1000], [7, 1000], [27, 1000], [3, 1000]],
};

async function readAnimationPixels(page: Page, bytes: Buffer, type: string, count: number, animated: boolean) {
    return page.evaluate(async ({ bytes, type, count, animated }) => {
        const decoder = new ImageDecoder({ data: new Uint8Array(bytes), type, preferAnimation: animated });
        try {
            await decoder.tracks.ready;
            const track = decoder.tracks.selectedTrack;
            if (!track || track.frameCount !== count || track.animated !== animated) throw new Error("Unexpected native track");
            const frames = [];
            for (let frameIndex = 0; frameIndex < count; frameIndex++) {
                const { image, complete } = await decoder.decode({ frameIndex });
                try {
                    if (!complete) throw new Error("Partial decoded frame");
                    const pixels = new Uint8Array(image.displayWidth * image.displayHeight * 4);
                    await image.copyTo(pixels, { format: "RGBA", colorSpace: "srgb" });
                    for (let i = 0; i < pixels.length; i += 4) if (!pixels[i + 3]) pixels.fill(0, i, i + 3);
                    frames.push({ width: image.displayWidth, height: image.displayHeight, pixels: [...pixels] });
                } finally { image.close(); }
            }
            return frames;
        } finally { decoder.close(); }
    }, { bytes: [...bytes], type, count, animated });
}

function independentApngReadback(bytes: Buffer) {
    const signature = Buffer.from("89504e470d0a1a0a", "hex");
    expect(bytes.subarray(0, 8)).toEqual(signature);
    const delays: number[][] = [];
    const frames: Buffer[][] = [];
    let width = 0, height = 0, plays = -1, seq = 0, frameCount = 0, ended = false;
    for (let at = 8; at < bytes.length;) {
        const size = bytes.readUInt32BE(at);
        const tag = bytes.toString("ascii", at + 4, at + 8);
        const data = bytes.subarray(at + 8, at + 8 + size);
        at += size + 12;
        expect(at).toBeLessThanOrEqual(bytes.length);
        expect(bytes.readUInt32BE(at - 4)).toBe(crc32(bytes.subarray(at - size - 8, at - 4)));
        if (tag === "IHDR") {
            width = data.readUInt32BE(0); height = data.readUInt32BE(4);
            expect([...data.subarray(8)]).toEqual([8, 6, 0, 0, 0]);
        } else if (tag === "acTL") {
            frameCount = data.readUInt32BE(0); plays = data.readUInt32BE(4);
        } else if (tag === "fcTL") {
            expect(data.readUInt32BE(0)).toBe(seq++);
            expect([data.readUInt32BE(4), data.readUInt32BE(8), data.readUInt32BE(12), data.readUInt32BE(16), data[24], data[25]])
                .toEqual([width, height, 0, 0, 0, 0]);
            delays.push([data.readUInt16BE(20), data.readUInt16BE(22)]);
            frames.push([]);
        } else if (tag === "fdAT") {
            expect(data.readUInt32BE(0)).toBe(seq++);
            expect(frames.length).toBeGreaterThan(1);
            frames.at(-1)!.push(data.subarray(4));
        } else if (tag === "IDAT") {
            expect(frames.length).toBe(1);
            frames[0].push(data);
        } else if (tag === "IEND") {
            expect(at).toBe(bytes.length);
            ended = true;
        }
    }
    expect(ended).toBe(true);
    expect(frames).toHaveLength(frameCount);
    const pixels = frames.map(parts => {
        const data = inflateSync(Buffer.concat(parts));
        expect(data.length).toBe(height * (1 + width * 4));
        const rgba = [];
        for (let y = 0; y < height; y++) {
            const start = y * (1 + width * 4);
            expect(data[start]).toBe(0);
            rgba.push(...data.subarray(start + 1, start + 1 + width * 4));
        }
        for (let i = 0; i < rgba.length; i += 4) if (!rgba[i + 3]) rgba.fill(0, i, i + 3);
        return rgba;
    });
    return { width, height, plays, delays, pixels };
}

function independentWebpReadback(bytes: Buffer) {
    expect(bytes.toString("ascii", 0, 4)).toBe("RIFF");
    expect(bytes.readUInt32LE(4)).toBe(bytes.length - 8);
    expect(bytes.toString("ascii", 8, 12)).toBe("WEBP");
    const delays: number[] = [];
    const stills: Buffer[] = [];
    let width = 0, height = 0, plays = -1;
    for (let at = 12; at < bytes.length;) {
        const tag = bytes.toString("ascii", at, at + 4);
        const size = bytes.readUInt32LE(at + 4);
        const data = bytes.subarray(at + 8, at + 8 + size);
        at += 8 + size + size % 2;
        expect(at).toBeLessThanOrEqual(bytes.length);
        if (size % 2) expect(bytes[at - 1]).toBe(0);
        if (tag === "VP8X") {
            expect(data[0] & 2).toBe(2);
            width = data.readUIntLE(4, 3) + 1;
            height = data.readUIntLE(7, 3) + 1;
        } else if (tag === "ANIM") {
            expect(data.readUInt32LE(0)).toBe(0);
            plays = data.readUInt16LE(4);
        } else {
            expect(tag).toBe("ANMF");
            expect([data.readUIntLE(0, 3), data.readUIntLE(3, 3), data.readUIntLE(6, 3) + 1, data.readUIntLE(9, 3) + 1, data[15]])
                .toEqual([0, 0, width, height, 2]);
            delays.push(data.readUIntLE(12, 3));
            const chunks = data.subarray(16);
            const extended = chunks.toString("ascii", 0, 4) === "ALPH";
            const riff = Buffer.alloc(extended ? 30 : 12);
            riff.write("RIFF");
            riff.writeUInt32LE(riff.length + chunks.length - 8, 4);
            riff.write("WEBP", 8);
            if (extended) {
                riff.write("VP8X", 12);
                riff.writeUInt32LE(10, 16);
                riff[20] = 16;
                riff.writeUIntLE(width - 1, 24, 3);
                riff.writeUIntLE(height - 1, 27, 3);
            }
            stills.push(Buffer.concat([riff, chunks]));
        }
    }
    return { width, height, plays, delays, stills };
}

async function verifyB4Download(page: Page, format: B4Format, width: number, height: number, plays: number,
    delays: readonly (number | number[])[], expectedPixels: number[][]) {
    const link = page.getByRole("link", { name: "Download " + b4Name[format], exact: true });
    await expect(link).toBeVisible({ timeout: 20_000 });
    const mime = "image/" + format;
    const metadata = await page.evaluate(async url => {
        const blob = await (await fetch(url!)).blob();
        return { type: blob.type, size: blob.size };
    }, await link.getAttribute("href"));
    const pending = page.waitForEvent("download");
    await link.click();
    const download = await pending;
    expect(download.suggestedFilename()).toMatch(new RegExp("\\." + format + "$"));
    const bytes = await readFile(await download.path());
    expect(metadata).toEqual({ type: mime, size: bytes.length });
    await test.info().attach("B4 verified " + format, { body: bytes, contentType: mime });
    if (format === "gif") {
        const gif = inspectGif(bytes, "gif-output");
        expect([gif.width, gif.height, gif.loop]).toEqual([width, height, plays === 0 ? 0 : plays === 1 ? null : plays - 1]);
        expect(gif.frames.map(frame => frame.delay)).toEqual(delays);
        const frames = [...composeGif(bytes, gif, 0, gif.frames.length - 1)];
        expect(frames.map(frame => [...frame.data])).toEqual(expectedPixels.map(frame => frame.map((value, index) => {
            const alpha = frame[index - index % 4 + 3];
            return alpha < 128 ? 0 : index % 4 === 3 ? 255 : value;
        })));
    } else if (format === "apng") {
        expect(independentApngReadback(bytes)).toEqual({ width, height, plays, delays, pixels: expectedPixels });
        const native = await readAnimationPixels(page, bytes, "image/png", delays.length, true);
        expect(native.map(frame => frame.pixels)).toEqual(expectedPixels);
    } else {
        const { stills, ...facts } = independentWebpReadback(bytes);
        expect(facts).toEqual({ width, height, plays, delays });
        const independent = [];
        for (const still of stills) {
            independent.push(await page.evaluate(async data => {
                const bitmap = await createImageBitmap(new Blob([Uint8Array.from(data)], { type: "image/webp" }));
                try {
                    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
                    const context = canvas.getContext("2d")!;
                    context.drawImage(bitmap, 0, 0);
                    const rgba = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
                    return { width: bitmap.width, height: bitmap.height, pixels: [...rgba] };
                } finally { bitmap.close(); }
            }, [...still]));
        }
        expect(await readAnimationPixels(page, bytes, mime, delays.length, true)).toEqual(independent);
        expect(independent.map(frame => frame.pixels.filter((_, index) => index % 4 === 3))).toEqual(
            expectedPixels.map(frame => frame.filter((_, index) => index % 4 === 3)));
    }
    return bytes;
}

for (const direction of Object.keys(expectedDelay) as (keyof typeof expectedDelay)[]) {
    test(`B4 T59 ${direction} publishes an independently verified download`, async ({ page }) => {
        await newGifInput(page, "animated");
        const [source, target] = direction.split("-") as [B4Format, B4Format];
        const { buffer, name, mimeType, width, plays, pixels } = interchangeSources[source];
        await page.getByLabel("Animation output format").selectOption(target);
        await page.getByLabel("Animation to edit (GIF, APNG or WebP)").setInputFiles({ buffer, name, mimeType });
        await expect(page.getByRole("img", { name: "Output frame 1" })).toBeVisible();
        const submit = page.getByRole("button", { name: target === "gif" ? "Export animated GIF" : "Export " + b4Name[target], exact: true });
        const warning = page.getByRole("checkbox", { name: "Accept timing changes for this export" });
        if (direction === "apng-gif" || direction === "apng-webp" || direction === "webp-gif") {
            await expect(submit).toBeDisabled();
            await expect(page.getByText(/Maximum frame delay change/)).toBeVisible();
            await warning.check();
        } else await expect(warning).toHaveCount(0);
        await submit.click();
        await verifyB4Download(page, target, width, 1, plays, expectedDelay[direction], pixels);
    });
}

for (const format of ["apng", "webp"] as const) {
    test(`B4 T60 ordered stills to ${format} retain repeats, alpha and edited delay`, async ({ page }) => {
        const file = await newGifInput(page, "animated");
        const size = 4;
        const half = [0, 0, 255, 128];
        await page.getByLabel("Animation output format").selectOption(format);
        await file.setInputFiles([gifStill("first.png", gifRed, size), gifStill("second.png", half, size), gifStill("third.png", half, size)]);
        await expect(page.getByRole("img", { name: "Output frame 1" })).toBeVisible();
        await expect(page.getByLabel("Maximum colors", { exact: true })).toHaveCount(0);
        const firstDelay = page.getByLabel("Frame 1 delay (ms)");
        await firstDelay.fill("17");
        if (format === "webp") await page.getByRole("slider", { name: "Quality", exact: true }).fill("85");
        const submit = page.getByRole("button", { name: "Export " + b4Name[format], exact: true });
        await submit.click();
        const pixels = [gifRed, half, half].map(color => Array.from({ length: size * size }, () => color).flat());
        await verifyB4Download(page, format, size, size, 1, format === "apng" ? [[17, 1000], [1, 10], [1, 10]] : [17, 100, 100], pixels);
    });
}

for (const format of ["apng", "webp"] as const) {
    test(`B4 T63 ${format} preserves original frame numbering and ordered PNG ZIP pixels`, async ({ page }) => {
        const api: string[] = [];
        const witness = await observeAnimationWorker(page);
        page.on("request", request => { if (new URL(request.url()).pathname.startsWith("/api/")) api.push(request.postData() ?? request.url()); });
        const input = await animationInput(page);
        const { buffer, mimeType, pixels } = interchangeSources[format];
        const name = "private-animation-b4." + format;
        await input.setInputFiles({ buffer, name, mimeType });
        await expect(page.getByRole("img", { name: "Composited frame 1" })).toBeVisible();
        if (format === "apng") await expect(page.getByText("The separate PNG poster is outside the frame list.")).toBeVisible();
        await page.getByLabel("Displayed frame").selectOption("1");
        await expect(page.getByRole("img", { name: "Composited frame 2" })).toBeVisible();
        await page.getByRole("button", { name: "Export PNG", exact: true }).click();
        const png = await gifDownload(page, "PNG");
        expect(png.name).toMatch(/-frame-0002\.png$/);
        expect((await readAnimationPixels(page, png.bytes, "image/png", 1, false))[0].pixels).toEqual(pixels[1]);
        await page.getByLabel("Export selection").selectOption("zip");
        await page.getByLabel("First frame").fill("1");
        await page.getByLabel("Last frame").fill("4");
        await page.getByRole("button", { name: "Export ZIP", exact: true }).click();
        const zip = await gifDownload(page, "ZIP");
        const members = gifZipMembers(zip.bytes);
        expect(members.map(member => member.name)).toEqual(pixels.map((_, index) => name.split(".")[0] + `-frame-000${index + 1}.png`));
        for (const [index, { member }] of members.entries()) {
            expect((await readAnimationPixels(page, member, "image/png", 1, false))[0].pixels).toEqual(pixels[index]);
        }
        const observed = (await witness.read()).filter(({ request: [open] }) =>
            open?.type === "open" && open.purpose === "admit" && open.format === format);
        expect(observed).toHaveLength(1);
        const [admission] = observed;
        expect(admission.request.map(request => request.type)).toEqual(["open", "close"]);
        expect(admission.request[0]).toMatchObject({ bytes: buffer.length });
        expect(admission.request[1]).toMatchObject({
            sourceId: admission.request[0].sourceId, sessionId: admission.request[0].sessionId,
        });
        expectWorkerReply(admission, { type: "ready", format, frames: pixels.length });
        await expectAnimationWorkerDelivery(page, witness.nativeWorker, observed);
        expect(api.join(" ")).not.toContain(name);
        expect(page.url()).not.toContain(name);
        expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(name);
    });
}

test("B4 T52 VP8 with and without ALPH is admitted with native displayed pixels", async ({ page }) => {
    const input = await animationInput(page);
    await input.setInputFiles({ name: "vp8-alpha.dat", mimeType: "application/octet-stream", buffer: vp8AnimationFixture });
    await expect(page.getByRole("img", { name: "Composited frame 1" })).toBeVisible();
    await page.getByLabel("Displayed frame").selectOption("1");
    await expect(page.getByRole("img", { name: "Composited frame 2" })).toBeVisible();
    await page.getByRole("button", { name: "Export PNG", exact: true }).click();
    const png = await gifDownload(page, "PNG");
    expect((await readAnimationPixels(page, png.bytes, "image/png", 1, false))[0].pixels).toEqual(
        [0, 1, 255, 255, 0, 34, 161, 128, 0, 0, 0, 0, 1, 255, 2, 255]);
});

test("B4 T56 blocks loop overflow and rechecks timing acknowledgment after a revision change", async ({ page }) => {
    const input = await animationInput(page);
    await input.setInputFiles({ name: "many-plays.apng", mimeType: "image/apng", buffer: apngFixture({ plays: 65_537 }) });
    await page.getByRole("button", { name: "Edit this APNG" }).click();
    const format = page.getByLabel("Animation output format");
    await expect(page.getByText(/up to 65,536 total plays/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Export animated GIF" })).toBeDisabled();
    await format.selectOption("webp");
    await expect(page.getByText(/up to 65,535 total plays/)).toBeVisible();
    const action = page.getByRole("button", { name: "Export animated WebP" });
    await expect(action).toBeDisabled();
    await page.getByLabel("Total plays").fill("2");
    const acknowledge = page.getByRole("checkbox", { name: "Accept timing changes for this export" });
    await acknowledge.check();
    await expect(action).toBeEnabled();
    await page.getByRole("button", { name: "Move down frame 1" }).click();
    await expect(acknowledge).not.toBeChecked();
    await expect(action).toBeDisabled();
    await format.selectOption("apng");
    await expect(page.getByRole("button", { name: "Export APNG" })).toBeEnabled();
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.getByLabel("Animation output format")).toHaveValue("gif");
    await expect(page.getByRole("region", { name: "Frame timeline" })).toHaveCount(0);
});

test("B4 T54 T64 T66 checks native runtime feedback, cancellation and mismatched worker identity", async ({ page }) => {
    const input = await animationInput(page);
    const source = { name: "poster.apng", mimeType: "image/apng", buffer: apngFixture({ poster: true }) };
    await page.evaluate(() => {
        const native = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (packet, options) {
            if (packet?.type === "open" && packet.format === "apng") {
                Worker.prototype.postMessage = native;
                this.onmessage?.call(this, new MessageEvent("message", { data: { ...packet, type: "failure", code: "runtime-unavailable" } }));
                return;
            }
            native.call(this, packet, Array.isArray(options) ? { transfer: options } : options);
        };
    });
    await input.setInputFiles(source);
    await expect(page.getByRole("main").getByRole("alert")).toContainText("worker ImageDecoder support");
    for (const action of ["hold", "mismatch"] as const) {
        await page.evaluate(mode => {
            const native = Worker.prototype.postMessage;
            Worker.prototype.postMessage = function (packet, options) {
                if (packet?.type === "open" && packet.format === "apng") {
                    Worker.prototype.postMessage = native;
                    if (mode === "hold") {
                        document.documentElement.dataset.nativeHeld = "true";
                        return;
                    }
                    const listener = this.onmessage;
                    this.onmessage = event => listener?.call(this,
                        new MessageEvent("message", { data: { ...event.data, sourceId: "previous-source" } }));
                }
                native.call(this, packet, Array.isArray(options) ? { transfer: options } : options);
            };
        }, action);
        await input.setInputFiles({ ...source, name: action + ".apng" });
        if (action === "hold") {
            await expect(page.locator("html")).toHaveAttribute("data-native-held", "true");
            await page.getByRole("button", { name: "Cancel", exact: true }).click();
            await expect(page.getByText("Processing cancelled.")).toBeVisible();
        } else await expect(page.getByRole("main").getByRole("alert")).toContainText("could not be read");
        await expect(page.getByRole("link", { name: "Download PNG", exact: true })).toHaveCount(0);
    }
    await input.setInputFiles({ name: "replacement.webp", mimeType: "image/webp", buffer: vp8lAnimationFixture });
    await expect(page.getByRole("img", { name: "Composited frame 1" })).toBeVisible();
    await page.getByRole("button", { name: "Basic conversion", exact: true }).click();
    await expect(page.getByRole("img", { name: "Composited frame 1" })).toHaveCount(0);
});

test("B4 T66 refuses changed emitted timing in an actual APNG download path", async ({ page }) => {
    const input = await newGifInput(page, "animated");
    await page.getByLabel("Animation output format").selectOption("apng");
    await input.setInputFiles([gifStill("red.png", gifRed), gifStill("blue.png", gifBlue)]);
    await expect(page.getByRole("img", { name: "Output frame 1" })).toBeVisible();
    // Replace bytes sent for verification with a valid same-size APNG whose first encoded delay is different.
    await page.evaluate(() => {
        const native = Worker.prototype.postMessage;
        const table = Uint32Array.from({ length: 256 }, (_, crc) => {
            for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
            return crc;
        });
        Worker.prototype.postMessage = function (packet, options) {
            const transfer = Array.isArray(options) ? { transfer: options } : options;
            if (packet?.type === "open" && packet.file?.type === "image/apng") {
                Worker.prototype.postMessage = native;
                void (packet.file as Blob).arrayBuffer().then(buffer => {
                    const bytes = new Uint8Array(buffer);
                    const view = new DataView(buffer);
                    for (let at = 8; at + 12 <= bytes.length;) {
                        const length = view.getUint32(at);
                        if (String.fromCharCode(...bytes.subarray(at + 4, at + 8)) === "fcTL") {
                            bytes[at + 29]++;
                            let crc = 0xffffffff;
                            for (const value of bytes.subarray(at + 4, at + 8 + length)) crc = table[(crc ^ value) & 255] ^ (crc >>> 8);
                            view.setUint32(at + 8 + length, (crc ^ 0xffffffff) >>> 0);
                            break;
                        }
                        at += length + 12;
                    }
                    native.call(this, { ...packet, file: new Blob([bytes], { type: "image/apng" }) }, transfer);
                });
                return;
            }
            native.call(this, packet, transfer);
        };
    });
    await page.getByRole("button", { name: "Export APNG", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("could not be created and verified");
    await expect(page.getByRole("link", { name: "Download APNG" })).toHaveCount(0);
});

for (const [theme, palette, sourceFormat] of [
    ["light", "original", "apng"], ["dark", "original", "webp"], ["light", "mineral", "webp"], ["dark", "oxblood", "apng"],
] as const) {
    test(`B4 T61 T62 T67 ${theme} ${palette} playback, geometry and layout`, async ({ page }, info) => {
        const mobile = info.project.name === "mobile-chromium";
        await gifEditorViewport(page, mobile, theme, palette);
        const input = await animationInput(page);
        const { buffer, name, mimeType } = interchangeSources[sourceFormat];
        await input.setInputFiles({ buffer, name, mimeType });
        await page.getByRole("button", { name: "Edit this " + b4Name[sourceFormat] }).click();
        await page.getByLabel("Animation output format").selectOption(sourceFormat);
        const timeline = page.getByRole("region", { name: "Frame timeline" });
        await expect(timeline.getByRole("button", { name: /Select frame/ })).toHaveCount(4);
        await page.getByLabel("Loop playback").selectOption("single");
        await page.getByLabel("Transformation mode").selectOption("pad");
        await page.getByLabel("Width (px)").fill("12");
        await page.getByLabel("Height (px)").fill("10");
        await page.getByLabel("Preview representation").selectOption("transformed");
        await expect(page.getByText("Planned output 12 × 10 px")).toBeVisible();
        await page.getByRole("button", { name: "Play", exact: true }).click();
        await expect(page.getByText("Playback complete · 1 play")).toBeVisible();
        const layout = await gifEditorEvidence(page, theme + "-" + palette, "B4-" + sourceFormat);
        expect(layout).toMatchObject({ theme, palette });
        if (mobile) expect([layout.grid.x, layout.grid.width]).toEqual([20, 350]);
        await page.getByRole("button", { name: "Export " + b4Name[sourceFormat], exact: true }).click();
        const link = page.getByRole("link", { name: "Download " + b4Name[sourceFormat], exact: true });
        await expect(link).toBeVisible();
        await expectFixedFooterKeepsActionsReachable(page, [link]);
        const download = page.waitForEvent("download");
        await link.click();
        const bytes = await readFile(await (await download).path());
        const { width, height, plays } = sourceFormat === "apng" ? independentApngReadback(bytes) : independentWebpReadback(bytes);
        expect([width, height, plays]).toEqual([12, 10, 1]);
    });
}

test("B4 T64 streams APNG at 29 million displayed pixels and records browser memory", async ({ page, browser }, info) => {
    test.slow();
    const input = await newGifInput(page, "animated");
    const source = Array.from({ length: 15 }, (_, ordinal) => gifStill(`memory-${ordinal + 1}.png`, ordinal % 2 ? gifRed : gifBlue));
    await page.getByLabel("Animation output format").selectOption("apng");
    await input.setInputFiles(source);
    await page.getByLabel("Transformation mode").selectOption("resize");
    await page.getByLabel("Preserve aspect ratio").uncheck();
    await page.getByLabel("Width (px)").fill("1920");
    await page.getByLabel("Height (px)").fill("1080");
    const action = page.getByRole("button", { name: "Export APNG", exact: true });
    await expect(action).toBeDisabled();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("30,000,000 pixels");
    await page.getByRole("button", { name: "Remove frame 1" }).click();
    await expect(action).toBeEnabled();
    const samples: { stage: string; process: unknown }[] = [];
    const session = await browser.newBrowserCDPSession();
    async function sample(stage: string) {
        if (process.platform !== "win32") return;
        const { processInfo } = await session.send("SystemInfo.getProcessInfo");
        const ids = processInfo.map(item => item.id).filter(id => Number.isSafeInteger(id) && id > 0);
        const { execFileSync } = await import("node:child_process");
        const result = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
            `Get-Process -Id ${ids.join(",")} -ErrorAction SilentlyContinue | Select-Object Id,ProcessName,WorkingSet64,PeakWorkingSet64,PrivateMemorySize64 | ConvertTo-Json -Compress`],
        { windowsHide: true, encoding: "utf8" });
        const windows = JSON.parse(result) as { Id: number }[];
        samples.push({ stage, process: windows.map(item => ({ ...item, type: processInfo.find(info => info.id === item.Id)?.type })) });
    }
    try {
        await sample("before-encode");
        await action.click();
        await expect(page.getByText(/Encoded \d+ of 14 frames/)).toBeVisible();
        await sample("encoding");
        const link = page.getByRole("link", { name: "Download APNG", exact: true });
        await expect(link).toBeVisible({ timeout: 60_000 });
        await sample("verified");
        const pending = page.waitForEvent("download");
        await link.click();
        const bytes = await readFile(await (await pending).path());
        expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1920, 1080]);
        expect(bytes.readUInt32BE(bytes.indexOf("acTL") + 4)).toBe(14);
        await info.attach("B4-browser-memory", { body: JSON.stringify({ samples, actualOutputBytes: bytes.length,
            cumulativeDisplayedPixels: 1920 * 1080 * 14, canvasRgbaBytes: 1920 * 1080 * 4 }), contentType: "application/json" });
    } finally {
        await session.detach();
    }
});

for (const target of ["gif", "apng"] as const) {
    test(`B4 T59 VP8 with ALPH to ${target} verifies colors, alpha and finite plays`, async ({ page }) => {
        await newGifInput(page, "animated");
        await page.getByLabel("Animation output format").selectOption(target);
        await page.getByLabel("Animation to edit (GIF, APNG or WebP)").setInputFiles({
            name: "lossy-alpha.webp", mimeType: "image/webp", buffer: vp8AnimationFixture,
        });
        await expect(page.getByRole("img", { name: "Output frame 1" })).toBeVisible();
        const pixels = [
            Array.from({ length: 4 }, () => [255, 1, 0, 255]).flat(),
            [0, 1, 255, 255, 0, 34, 161, 128, 0, 0, 0, 0, 1, 255, 2, 255],
        ];
        if (target === "gif") await page.getByRole("checkbox", { name: "Accept timing changes for this export" }).check();
        await page.getByRole("button", { name: target === "gif" ? "Export animated GIF" : "Export APNG", exact: true }).click();
        await verifyB4Download(page, target, 4, 1, 2, target === "gif" ? [2, 0] : [[17, 1000], [0, 1]], pixels);
    });
}

async function tiffDownload(page: Page, name: string): Promise<Buffer> {
    const link = page.getByRole("link", { name: "Download " + name, exact: true });
    await expect(link).toBeVisible();
    const pending = page.waitForEvent("download");
    await link.click();
    const download = await pending;
    expect(download.suggestedFilename()).toBe(name);
    return readFile(await download.path());
}

const tiffRgba = Buffer.from(Array.from({ length: 32 * 24 }, (_, index) =>
    index % 32 < 16 ? [230, 20, 40, 128] : [20, 210, 40, 0]).flat());
const tiffGray = Buffer.from([12, 30, 49, 180, 240, 255]);
const tiffColorPage = { width: 32, height: 24, channels: 4, compression: 8, predictor: 2, stripRows: 10, samples: tiffRgba } as const;
const tiffGrayPage = { width: 3, height: 2, color: 0, channels: 1, compression: 32773,
    orientation: 6, samples: tiffGray, stripRows: 1 } as const;

test("B5 T81 T83 T86 extracts independently verified TIFF pages and ordered ZIP", async ({ page }) => {
    await page.goto("/tool/image-converter");
    await waitForHydration(page);
    await page.getByRole("button", { name: "Multipage images", exact: true }).click();
    const input = page.getByLabel("TIFF file");
    const { default: sharp } = await import("sharp");
    const pixels = async (bytes: Buffer) => sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

    await input.setInputFiles({ name: "single.tif", mimeType: "image/tiff", buffer: tiffFixture([tiffColorPage]) });
    await expect(page.getByText("1 page", { exact: true })).toBeVisible();
    await expect(page.getByRole("img", { name: "TIFF page 1 preview" })).toBeVisible();
    await page.getByRole("button", { name: "Extract selected pages" }).click();
    const png = await tiffDownload(page, "single-page-0001.png");
    expect((await pixels(png)).data).toEqual(tiffRgba);

    await input.setInputFiles({ name: "document.tiff", mimeType: "image/tiff", buffer: tiffFixture([tiffColorPage, tiffGrayPage], false) });
    await expect(page.getByText("2 pages", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Select all" }).click();
    await page.getByRole("button", { name: "Preview page 2" }).click();
    const preview = page.getByRole("img", { name: "TIFF page 2 preview" });
    const previewBytes = await preview.evaluate(async image => [...new Uint8Array(await (await fetch((image as HTMLImageElement).src)).arrayBuffer())]);
    const gray = await pixels(Buffer.from(previewBytes));
    const expectedGray = [75, 243, 15, 225, 0, 206].flatMap(value => [value, value, value, 255]);
    expect([gray.info.width, gray.info.height]).toEqual([2, 3]);
    expect([...gray.data]).toEqual(expectedGray);
    await page.getByRole("button", { name: "Move page 2 up" }).click();
    await expect(page.getByRole("list", { name: "Export page order" }).getByRole("listitem").first()).toContainText("1. Page 2");
    await page.getByRole("button", { name: "Export ordered ZIP" }).click();
    const zip = await tiffDownload(page, "document-pages.zip");
    const members = gifZipMembers(zip);
    expect(members.map(member => member.name)).toEqual(["document-page-0002.png", "document-page-0001.png"]);
    expect([...(await pixels(members[0].member)).data]).toEqual(expectedGray);
    expect((await pixels(members[1].member)).data).toEqual(tiffRgba);
    expect(await tiffDownload(page, members[0].name)).toEqual(members[0].member);
    await test.info().attach("B5 reordered archive", { body: zip, contentType: "application/zip" });
    expect(new URL(page.url()).search).toBe("");
});

test("B5 T82 T88 downloads native JPEG with a chosen background and WebP with alpha", async ({ page }) => {
    await page.goto("/tool/image-converter");
    await waitForHydration(page);
    await page.getByRole("button", { name: "Multipage images", exact: true }).click();
    await page.getByLabel("TIFF file").setInputFiles({ name: "alpha.tif", mimeType: "image/tiff", buffer: tiffFixture([tiffColorPage]) });
    await expect(page.getByRole("img", { name: "TIFF page 1 preview" })).toBeVisible();
    const { default: sharp } = await import("sharp");
    const settings = page.getByLabel("Output format");
    await settings.selectOption("jpeg");
    await page.getByLabel("JPEG background").fill("#194bc8");
    await page.getByRole("button", { name: "Extract selected pages" }).click();
    const jpg = await tiffDownload(page, "alpha-page-0001.jpg");
    const jpegMeta = await sharp(jpg).metadata();
    expect([jpegMeta.format, jpegMeta.width, jpegMeta.height, jpegMeta.hasAlpha]).toEqual(["jpeg", 32, 24, false]);
    const jpeg = await sharp(jpg).raw().toBuffer();
    const colorAt = (bytes: Buffer, column: number, stride: number) => [...bytes.subarray((32 * 12 + column) * stride, (32 * 12 + column + 1) * stride)];
    colorAt(jpeg, 26, 3).forEach((channel, index) => expect(Math.abs(channel - [25, 75, 200][index])).toBeLessThan(8));
    colorAt(jpeg, 6, 3).forEach((channel, index) => expect(Math.abs(channel - [128, 47, 120][index])).toBeLessThan(8));
    await settings.selectOption("webp");
    await page.getByRole("button", { name: "Extract selected pages" }).click();
    const webp = await tiffDownload(page, "alpha-page-0001.webp");
    const webpMeta = await sharp(webp).metadata();
    expect([webpMeta.format, webpMeta.width, webpMeta.height, webpMeta.hasAlpha]).toEqual(["webp", 32, 24, true]);
    const native = await sharp(webp).raw().toBuffer();
    const partiallyTransparent = colorAt(native, 6, 4);
    partiallyTransparent.slice(0, 3).forEach((channel, index) => expect(Math.abs(channel - [230, 20, 40][index])).toBeLessThan(18));
    expect(partiallyTransparent[3]).toBe(128);
    expect(colorAt(native, 26, 4)[3]).toBe(0);
    await page.getByRole("button", { name: "Basic conversion", exact: true }).click();
    await page.getByRole("button", { name: "Extended formats", exact: true }).click();
    await page.getByRole("button", { name: "Animation", exact: true }).click();
    await page.getByRole("button", { name: "Multipage images", exact: true }).click();
    await expect(page.getByRole("link", { name: /^Download alpha/ })).toHaveCount(0);
});

test("B5 T84 T85 rejects unsupported and malformed TIFF, cancels page work and retires replaced URLs", async ({ page }) => {
    await page.addInitScript(() => {
        const revoke = URL.revokeObjectURL.bind(URL);
        const dataset = () => document.documentElement.dataset;
        URL.revokeObjectURL = url => { dataset().revokedTiffUrls = (dataset().revokedTiffUrls ?? "") + " " + url; revoke(url); };
    });
    await page.goto("/tool/image-converter");
    await waitForHydration(page);
    await page.getByRole("button", { name: "Multipage images", exact: true }).click();
    const input = page.getByLabel("TIFF file");
    const setTiff = (buffer: Buffer) => input.setInputFiles({ name: "check.tiff", mimeType: "image/tiff", buffer });
    const alert = page.getByRole("main").getByRole("alert");
    await setTiff(tiffFixture([{ ...tiffGrayPage, compression: 32946 }]));
    await expect(alert).toContainText("unsupported compression");
    await setTiff(tiffFixture([tiffGrayPage]).subarray(0, -1));
    await expect(alert).toContainText("strip layout is invalid");
    const oversized = Buffer.alloc(25 * 1024 * 1024 + 1);
    await setTiff(oversized);
    await expect(alert).toContainText("at most 25 MiB");
    const largePage = { width: 3300, height: 3000, channels: 4, compression: 8, samples: new Uint8Array(39_600_000) } as const;
    await setTiff(tiffFixture([largePage, largePage]));
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByRole("main").getByRole("status")).toHaveText("Cancelled.");
    await setTiff(tiffFixture([tiffGrayPage]));
    const old = page.getByRole("img", { name: "TIFF page 1 preview" });
    await expect(old).toBeVisible();
    const address = await old.getAttribute("src");
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(old).toHaveCount(0);
    expect((await page.locator("html").getAttribute("data-revoked-tiff-urls"))?.split(" ")).toContain(address);
    await expect(input).toHaveValue("");
});

for (const [theme, palette] of [["light", "original"], ["dark", "original"], ["light", "mineral"], ["dark", "oxblood"]] as const) {
    test(`B5 T87 TIFF layout and thumbnail groups ${theme} ${palette}`, async ({ page }, info) => {
        const mobile = info.project.name.includes("mobile");
        await gifEditorViewport(page, mobile, theme, palette);
        await page.goto("/tool/image-converter");
        await waitForHydration(page);
        await page.getByRole("button", { name: "Multipage images", exact: true }).click();
        await page.getByLabel("TIFF file").setInputFiles({ name: "layout.tif", mimeType: "image/tiff",
            buffer: tiffFixture(Array.from({ length: 13 }, () => tiffGrayPage)) });
        await expect(page.getByRole("img", { name: "TIFF page 1 preview" })).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expect(page.locator("html")).toHaveAttribute("data-palette", palette);
        const source = page.getByRole("region", { name: "Multipage images" });
        const preview = page.getByRole("region", { name: "Page preview" });
        const selector = page.getByRole("region", { name: "TIFF pages" });
        const settings = page.getByRole("region", { name: "Page export settings" });
        const [left, right, list, controls] = await Promise.all([source.boundingBox(), preview.boundingBox(), selector.boundingBox(), settings.boundingBox()]);
        expect(left && right && list && controls).toBeTruthy();
        if (mobile) {
            expect(right!.y).toBeGreaterThan(left!.y);
            expect(list!.y).toBeGreaterThan(right!.y);
            expect(controls!.y).toBeGreaterThan(list!.y);
            expect(right!.width).toBeLessThanOrEqual(390);
        } else {
            expect(left!.width).toBe(320);
            expect(right!.x - left!.x - left!.width).toBe(16);
            if (palette === "original") expect(right!.width).toBe(944);
        }
        await expect(selector.getByRole("checkbox")).toHaveCount(12);
        await selector.getByRole("button", { name: "Next pages" }).click();
        await expect(selector.getByRole("checkbox")).toHaveCount(1);
        await selector.getByRole("button", { name: "Previous pages" }).click();
        await expect(selector.getByRole("checkbox")).toHaveCount(12);
        await expect(selector.locator("img")).toHaveCount(12);
        await expect(page.getByRole("contentinfo")).toBeVisible();
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        const shot = await page.screenshot({ fullPage: true, animations: "disabled" });
        await info.attach("B5 TIFF " + theme + " " + palette, { body: shot, contentType: "image/png" });
    });
}
test("B5 T84 measures a near-limit multipage TIFF through ordered export", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/tool/image-converter");
    await waitForHydration(page);
    await page.getByRole("button", { name: "Multipage images", exact: true }).click();
    const width = 3300;
    const height = 3000;
    const pages = [17, 123, 231].map(value => ({
        width, height, color: 1, channels: 1, compression: 8, stripRows: 200, samples: new Uint8Array(width * height).fill(value),
    } as const));
    await page.getByLabel("TIFF file").setInputFiles({ name: "near-limit.tif", mimeType: "image/tiff", buffer: tiffFixture(pages) });
    await expect(page.getByRole("img", { name: "TIFF page 1 preview" })).toBeVisible({ timeout: 35_000 });
    await page.getByRole("button", { name: "Select all" }).click();
    await page.getByRole("button", { name: "Export ordered ZIP" }).click();
    await expect(page.getByRole("link", { name: "Download near-limit-pages.zip" })).toBeVisible({ timeout: 50_000 });
    const zip = await tiffDownload(page, "near-limit-pages.zip");
    const members = gifZipMembers(zip);
    const { default: sharp } = await import("sharp");
    for (const [index, value] of [17, 123, 231].entries()) {
        expect(members[index].name).toBe("near-limit-page-000" + (index + 1) + ".png");
        const image = sharp(members[index].member);
        const meta = await image.metadata();
        expect([meta.width, meta.height]).toEqual([width, height]);
        const trim = await image.extract({ left: width - 1, top: height - 1, width: 1, height: 1 }).raw().toBuffer();
        expect([...trim]).toEqual([value, value, value, 255]);
    }
    await test.info().attach("B5 accounting", { contentType: "application/json", body: JSON.stringify({
        documentPixels: width * height * 3, maximumPageRgbaBytes: width * height * 4,
        maximumStripBytes: width * 200, sourceBytes: tiffFixture(pages).length, archiveBytes: zip.length,
    }) });
});


async function tiffCreationInput(page: Page, operation: "single-page" | "multipage") {
    await page.goto("/tool/image-converter");
    await waitForHydration(page);
    await page.getByRole("button", { name: "Multipage images", exact: true }).click();
    await page.getByRole("button", { name: "Create " + operation + " TIFF", exact: true }).click();
    return page.getByLabel("Add images");
}

async function createdTiffDownload(page: Page, name: string) {
    const link = page.getByRole("link", { name: "Download TIFF", exact: true });
    await expect(link).toBeVisible();
    const pending = page.waitForEvent("download");
    await link.click();
    const download = await pending;
    expect(download.suggestedFilename()).toBe(name);
    return readFile(await download.path());
}

async function independentTiffPage(bytes: Buffer, ordinal: number) {
    const { default: sharp } = await import("sharp");
    return sharp(bytes, { page: ordinal }).toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
}

function tiffDirectoryFacts(bytes: Buffer) {
    const facts = [];
    expect([...bytes.subarray(0, 4)]).toEqual([73, 73, 42, 0]);
    for (let offset = bytes.readUInt32LE(4); offset;) {
        expect(facts.length).toBeLessThan(20);
        const count = bytes.readUInt16LE(offset);
        const tags = new Map<number, number>();
        for (let index = 0; index < count; index++) {
            const entry = offset + 2 + index * 12;
            const type = bytes.readUInt16LE(entry + 2);
            if (bytes.readUInt32LE(entry + 4) === 1 && type !== 5) {
                tags.set(bytes.readUInt16LE(entry), type === 3 ? bytes.readUInt16LE(entry + 8) : bytes.readUInt32LE(entry + 8));
            }
        }
        facts.push([256, 257, 259, 262, 277, 317, 338].map(tag => tags.get(tag)));
        offset = bytes.readUInt32LE(offset + 2 + count * 12);
    }
    return facts;
}

const b6Gray = independentPng(7, [91, 91, 91, 255]);
const b6Transparent = independentPng(9, [255, 0, 255, 128]);

async function holdTiffSourceDecode(page: Page, filename: string, call = 1) {
    const gate = await page.evaluateHandle(({ filename, call }) => {
        const original = window.createImageBitmap;
        const entered = Promise.withResolvers<void>();
        const resume = Promise.withResolvers<void>();
        let remaining = call;
        window.createImageBitmap = ((...args: Parameters<typeof createImageBitmap>) => {
            const source = args[0];
            if (!(source instanceof File) || source.name !== filename || --remaining !== 0) {
                return Reflect.apply(original, window, args) as Promise<ImageBitmap>;
            }
            window.createImageBitmap = original;
            entered.resolve();
            return resume.promise.then(() => Reflect.apply(original, window, args) as Promise<ImageBitmap>);
        }) as typeof createImageBitmap;
        return { entered: entered.promise, release: resume.resolve };
    }, { filename, call });
    return {
        entered: () => gate.evaluate(pending => pending.entered),
        release: async () => {
            await gate.evaluate(pending => pending.release());
            await gate.dispose();
        },
    };
}

test("TIFF-R01 R02 retains pending admission across compression and downloads the latest TIFF", async ({ page }, info) => {
    const input = await tiffCreationInput(page, "single-page");
    const compression = page.getByLabel("Compression");
    const create = page.getByRole("button", { name: "Create TIFF", exact: true });
    const gate = await holdTiffSourceDecode(page, "pending.png");
    await input.setInputFiles({ name: "pending.png", mimeType: "image/png", buffer: b6Transparent });
    await gate.entered();
    await expect(page.getByRole("status")).toContainText("Checking still images");
    await expect(create).toBeDisabled();
    await compression.selectOption("8");
    const progress = await page.getByRole("status").textContent();
    await gate.release();

    await expect(page.getByRole("list", { name: "TIFF creation page order" }).getByRole("listitem")).toHaveCount(1);
    expect(progress).toContain("Checking still images");
    await expect(compression).toHaveValue("8");
    await expect(create).toBeEnabled();
    await create.click();
    const bytes = await createdTiffDownload(page, "pending-converted.tiff");
    expect(tiffDirectoryFacts(bytes)).toEqual([[9, 9, 8, 2, 4, 2, 2]]);
    const decoded = await independentTiffPage(bytes, 0);
    expect([decoded.info.width, decoded.info.height]).toEqual([9, 9]);
    expect(decoded.data).toEqual(b6NormalizedSamples(9, [255, 0, 255, 128]));
    await info.attach("pending-converted.tiff", { body: bytes, contentType: "image/tiff" });
});

test("TIFF-R03 R04 keeps the latest compression and ordered sources across initial and appended admission", async ({ page }) => {
    const input = await tiffCreationInput(page, "multipage");
    const compression = page.getByLabel("Compression");
    const order = page.getByRole("list", { name: "TIFF creation page order" }).getByRole("listitem");
    const images = ["first.png", "second.png", "third.png", "fourth.png"].map(name => ({
        name, mimeType: "image/png", buffer: b6Gray,
    }));
    const first = await holdTiffSourceDecode(page, "second.png");
    await input.setInputFiles(images.slice(0, 2));
    await first.entered();
    for (const setting of ["8", "1", "8"]) await compression.selectOption(setting);
    await first.release();
    await expect(order).toHaveText([/first\.png/, /second\.png/]);
    await expect(compression).toHaveValue("8");

    const appended = await holdTiffSourceDecode(page, "fourth.png");
    await input.setInputFiles(images.slice(2));
    await appended.entered();
    for (const setting of ["1", "8", "1"]) await compression.selectOption(setting);
    await expect(order).toHaveText([/first\.png/, /second\.png/]);
    await expect(page.getByRole("status")).toContainText("Checking still images");
    await appended.release();
    await expect(order).toHaveText([/first\.png/, /second\.png/, /third\.png/, /fourth\.png/]);
    await expect(compression).toHaveValue("1");
    await expect(page.getByRole("button", { name: "Create TIFF", exact: true })).toBeEnabled();
});

test("TIFF-R05 keeps in-flight source previews and thumbnails across compression edits", async ({ page }) => {
    const input = await tiffCreationInput(page, "single-page");
    const compression = page.getByLabel("Compression");
    const preview = page.getByRole("img", { name: "Source page 1 preview" });
    const thumbnail = page.getByRole("button", { name: "Preview page 1" }).locator("img");
    const heldPreview = await holdTiffSourceDecode(page, "preview.png", 2);
    await input.setInputFiles({ name: "preview.png", mimeType: "image/png", buffer: b6Transparent });
    await heldPreview.entered();
    await compression.selectOption("8");
    const heldThumbnail = await holdTiffSourceDecode(page, "preview.png");
    await heldPreview.release();
    await heldThumbnail.entered();
    await expect(preview).toBeVisible();
    const previewUrl = await preview.getAttribute("src");
    await compression.selectOption("1");
    await expect(page.getByRole("status")).toContainText("Preparing thumbnails");
    await heldThumbnail.release();
    await expect(thumbnail).toBeVisible();
    await expect(preview).toHaveAttribute("src", previewUrl!);
    await expect(page.getByText("1 page", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Create TIFF", exact: true })).toBeEnabled();
});

test("TIFF-R07 discards pending admission after cancellation, reset, operation change and mode exit", async ({ page }) => {
    const input = await tiffCreationInput(page, "single-page");
    const create = page.getByRole("button", { name: "Create TIFF", exact: true });
    const order = page.getByRole("list", { name: "TIFF creation page order" }).getByRole("listitem");
    for (const action of ["Cancel", "Reset", "Inspect / extract TIFF", "Basic conversion"]) {
        const gate = await holdTiffSourceDecode(page, "obsolete.png");
        await input.setInputFiles({ name: "obsolete.png", mimeType: "image/png", buffer: b6Gray });
        await gate.entered();
        await page.getByRole("button", { name: action, exact: true }).click();
        await gate.release();
        if (action === "Basic conversion") await page.getByRole("button", { name: "Multipage images", exact: true }).click();
        if (action === "Basic conversion" || action === "Inspect / extract TIFF") {
            await page.getByRole("button", { name: "Create single-page TIFF", exact: true }).click();
        }
        await input.setInputFiles({ name: "current.png", mimeType: "image/png", buffer: b6Transparent });
        await expect(order).toHaveText([/current\.png/]);
        await expect(create).toBeEnabled();
        await expect(page.getByRole("link", { name: "Download TIFF", exact: true })).toHaveCount(0);
        await page.getByRole("button", { name: "Reset", exact: true }).click();
    }
});

test("B6 T105 creates single-page TIFF downloads from JPEG and transparent PNG", async ({ page }, info) => {
    const input = await tiffCreationInput(page, "single-page");
    const { default: sharp } = await import("sharp");
    const jpg = await sharp({ create: { width: 21, height: 13, channels: 3, background: "#e61937" } }).jpeg().toBuffer();
    await input.setInputFiles({ name: "camera.jpg", mimeType: "image/jpeg", buffer: jpg });
    await page.getByRole("button", { name: "Create TIFF", exact: true }).click();
    const raw = await createdTiffDownload(page, "camera-converted.tiff");
    expect(tiffDirectoryFacts(raw)).toEqual([[21, 13, 1, 2, 3, 1, undefined]]);
    const decoded = await independentTiffPage(raw, 0);
    expect(decoded.info.width).toBe(21);
    expect(decoded.info.height).toBe(13);
    const independentJpeg = await sharp(jpg).ensureAlpha().raw().toBuffer();
    for (const [index, value] of decoded.data.entries()) {
        // Chromium and libjpeg can round JPEG color conversion differently.
        expect(Math.abs(value - independentJpeg[index])).toBeLessThanOrEqual(index % 4 === 3 ? 0 : 2);
    }
    await expect(page.getByRole("img", { name: "Verified TIFF page 1 preview" })).toBeVisible();
    await info.attach("camera-converted.tiff", { body: raw, contentType: "image/tiff" });

    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await input.setInputFiles({ name: "semi.png", mimeType: "image/png", buffer: b6Transparent });
    await page.getByLabel("Compression").selectOption("8");
    await page.getByRole("button", { name: "Create TIFF", exact: true }).click();
    const alpha = await createdTiffDownload(page, "semi-converted.tiff");
    expect(tiffDirectoryFacts(alpha)).toEqual([[9, 9, 8, 2, 4, 2, 2]]);
    expect((await independentTiffPage(alpha, 0)).data).toEqual(b6NormalizedSamples(9, [255, 0, 255, 128]));
    await info.attach("semi-converted.tiff", { body: alpha, contentType: "image/tiff" });
});

function b6NormalizedSamples(side: number, pixel: readonly number[]) {
    const result = Buffer.alloc(side * side * 4);
    for (let offset = 0; offset < result.length; offset += 4) result.set(pixel, offset);
    return result;
}

test("B6 T105 downloads reordered mixed TIFF and reopens it for exact PNG extraction", async ({ page }, info) => {
    const input = await tiffCreationInput(page, "multipage");
    const { default: sharp } = await import("sharp");
    const webp = await sharp({ create: { width: 23, height: 11, channels: 3, background: "#ff0000" } }).webp({ lossless: true }).toBuffer();
    await input.setInputFiles({ name: "gray.png", mimeType: "image/png", buffer: b6Gray });
    await expect(page.getByText("Select 2 to 20 images for multipage TIFF.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Create TIFF", exact: true })).toBeDisabled();
    await input.setInputFiles([
        { name: "red.webp", mimeType: "image/webp", buffer: webp },
        { name: "alpha.png", mimeType: "image/png", buffer: b6Transparent },
        { name: "discard.png", mimeType: "image/png", buffer: b6Gray },
    ]);
    const list = page.getByRole("list", { name: "TIFF creation page order" });
    await expect(list.getByRole("listitem")).toHaveCount(4);
    await list.getByRole("button", { name: "Move page 3 up" }).click();
    await list.getByRole("button", { name: "Move page 2 up" }).click();
    await list.getByRole("button", { name: "Preview page 3" }).click();
    await expect(page.getByRole("img", { name: "Source page 3 preview" })).toBeVisible();
    await list.getByRole("button", { name: "Remove page 4" }).click();
    await expect(list.getByRole("listitem").first()).toContainText("alpha.png");
    await expect(list.getByRole("listitem").nth(1)).toContainText("gray.png");
    await expect(list.getByRole("listitem").last()).toContainText("red.webp");
    await page.getByLabel("Compression").selectOption("8");
    await page.getByRole("button", { name: "Create TIFF", exact: true }).click();
    const bytes = await createdTiffDownload(page, "images-multipage.tiff");
    expect(tiffDirectoryFacts(bytes)).toEqual([[9, 9, 8, 2, 4, 2, 2], [7, 7, 8, 1, 1, 2, undefined], [23, 11, 8, 2, 3, 2, undefined]]);
    await expect(page.getByRole("img", { name: "Verified TIFF page 3 preview" })).toBeVisible();
    const expected = [b6NormalizedSamples(9, [255, 0, 255, 128]), b6NormalizedSamples(7, [91, 91, 91, 255]),
        Buffer.alloc(23 * 11 * 4).fill(Buffer.from([255, 0, 0, 255]))];
    for (const [index, samples] of expected.entries()) expect((await independentTiffPage(bytes, index)).data).toEqual(samples);
    await info.attach("images-multipage.tiff", { body: bytes, contentType: "image/tiff" });

    await page.getByRole("button", { name: "Inspect / extract TIFF", exact: true }).click();
    await expect(page.getByRole("link", { name: "Download TIFF", exact: true })).toHaveCount(0);
    await page.getByLabel("TIFF file").setInputFiles({ name: "images-multipage.tiff", mimeType: "image/tiff", buffer: bytes });
    await page.getByRole("button", { name: "Select all", exact: true }).click();
    await page.getByRole("button", { name: "Extract selected pages", exact: true }).click();
    const { default: pngReader } = await import("sharp");
    for (const [index, samples] of expected.entries()) {
        const filename = "images-multipage-page-000" + (index + 1) + ".png";
        const png = await tiffDownload(page, filename);
        expect(await pngReader(png).ensureAlpha().raw().toBuffer()).toEqual(samples);
        await info.attach(filename, { body: png, contentType: "image/png" });
    }
});

test("B6 T90 T91 T102 rejects animated sources, invalid page counts and combined source bytes", async ({ page }) => {
    const input = await tiffCreationInput(page, "single-page");
    const still = { name: "gray.png", mimeType: "image/png", buffer: b6Gray };
    for (const animated of [
        { name: "animated.png", mimeType: "image/png", buffer: apngFixture() },
        { name: "animated.webp", mimeType: "image/webp", buffer: vp8lAnimationFixture },
    ]) {
        await input.setInputFiles(animated);
        await expect(page.getByRole("main").getByRole("alert")).toContainText("Choose still JPEG, PNG or WebP");
    }
    await input.setInputFiles([{ ...still, name: "one.png" }, { ...still, name: "two.png" }]);
    await expect(page.getByText("Select exactly one image for single-page TIFF.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Create TIFF", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await input.setInputFiles({ ...still, buffer: Buffer.alloc(25 * 1024 * 1024 + 1) });
    await expect(page.getByRole("main").getByRole("alert")).toContainText("25 MiB combined");
});

for (const [theme, palette] of [["light", "original"], ["dark", "original"], ["light", "mineral"], ["dark", "oxblood"]] as const) {
    test(`B6 T106 TIFF creation layout ${theme} ${palette}`, async ({ page }, info) => {
        const mobile = info.project.name.includes("mobile");
        await gifEditorViewport(page, mobile, theme, palette);
        const input = await tiffCreationInput(page, "multipage");
        await input.setInputFiles([{ name: "gray.png", mimeType: "image/png", buffer: b6Gray },
            { name: "alpha.png", mimeType: "image/png", buffer: b6Transparent }]);
        await expect(page.getByRole("img", { name: "Source page 1 preview" })).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expect(page.locator("html")).toHaveAttribute("data-palette", palette);
        const source = page.getByRole("region", { name: "Image sources" });
        const preview = page.getByRole("region", { name: "Page preview" });
        const order = page.getByRole("region", { name: "Page order" });
        const settings = page.getByRole("region", { name: "TIFF output settings" });
        const [left, right, list, controls] = await Promise.all([source.boundingBox(), preview.boundingBox(), order.boundingBox(), settings.boundingBox()]);
        expect(left && right && list && controls).toBeTruthy();
        if (mobile) {
            expect(right!.y).toBeGreaterThan(left!.y);
            expect(list!.y).toBeGreaterThan(right!.y);
            expect(controls!.y).toBeGreaterThan(list!.y);
        } else {
            expect(left!.width).toBe(320);
            expect(right!.x - left!.x - left!.width).toBe(16);
            if (palette === "original") expect(right!.width).toBe(944);
        }
        expect(await page.getByTestId("tiff-workspace").evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
        await page.getByRole("button", { name: "Create TIFF", exact: true }).click();
        const download = page.getByRole("link", { name: "Download TIFF", exact: true });
        await download.scrollIntoViewIfNeeded();
        await expect(download).toBeInViewport();
        const pressed = page.getByRole("button", { name: "Create multipage TIFF", exact: true });
        await expect(pressed).toHaveAttribute("aria-pressed", "true");
        expect(await pressed.evaluate(node => getComputedStyle(node).outlineWidth)).toBe("2px");
        const actualPreview = page.getByRole("img", { name: "Verified TIFF page 1 preview" });
        expect((await actualPreview.boundingBox())?.height).toBe(128);
        const footer = page.getByRole("contentinfo");
        await footer.scrollIntoViewIfNeeded();
        await expect(footer).toBeInViewport();
        const reset = page.getByRole("button", { name: "Reset", exact: true });
        await reset.scrollIntoViewIfNeeded();
        await expect(reset).toBeInViewport();
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        const shot = await page.screenshot({ fullPage: true, animations: "disabled" });
        await info.attach("B6 TIFF " + theme + " " + palette, { body: shot, contentType: "image/png" });
    });
}



test("B6 T101 fails closed when emitted TIFF metadata, order, or exact samples are altered", async ({ page }) => {
    const input = await tiffCreationInput(page, "multipage");
    const red = independentPng(9, [239, 0, 0, 255]);
    const hidden = independentPng(9, [91, 79, 191, 0]);
    const invalidGray = tiffFixture([{ width: 9, height: 9, channels: 3,
        samples: Buffer.alloc(9 * 9 * 3, 91), compression: 1 },
    { width: 9, height: 9, channels: 4, samples: b6NormalizedSamples(9, [255, 0, 255, 128]), compression: 1 }]);
    const create = page.getByRole("button", { name: "Create TIFF", exact: true });
    for (const defect of ["ifd-offset", "missing-page", "page-order", "classification", "partial-alpha", "hidden-rgb", "predictor",
        "compression", "strip-length", "alpha-tag", "wrong-length", "stale"] as const) {
        await page.getByRole("button", { name: "Reset", exact: true }).click();
        const first = defect === "classification" ? independentPng(9, [91, 91, 91, 255]) : red;
        await input.setInputFiles([{ name: "first.png", mimeType: "image/png", buffer: first },
            { name: "second.png", mimeType: "image/png", buffer: defect === "hidden-rgb" ? hidden : b6Transparent }]);
        await expect(create).toBeEnabled();
        if (defect === "predictor") await page.getByLabel("Compression").selectOption("8");
        await page.evaluate(({ defect, replacement }) => {
            const native = Worker.prototype.postMessage;
            Worker.prototype.postMessage = function (packet, options) {
                const transfer = Array.isArray(options) ? { transfer: options } : options;
                if (packet?.type === "page" && packet.page?.ordinal === 1) {
                    Worker.prototype.postMessage = native;
                    const listener = this.onmessage;
                    this.onmessage = event => {
                        const response = event.data;
                        if (response.type !== "encoded") { listener?.call(this, event); return; }
                        void (response.blob as Blob).arrayBuffer().then(buffer => {
                            const view = new DataView(buffer);
                            const first = view.getUint32(4, true);
                            const nextField = (ifd: number) => ifd + 2 + view.getUint16(ifd, true) * 12;
                            const second = view.getUint32(nextField(first), true);
                            const tag = (ifd: number, wanted: number) => {
                                for (let at = ifd + 2; at < nextField(ifd); at += 12) {
                                    if (view.getUint16(at, true) === wanted) return at + 8;
                                }
                                throw new Error("Missing TIFF tag " + wanted);
                            };
                            if (defect === "ifd-offset") view.setUint32(4, first + 1, true);
                            if (defect === "missing-page") view.setUint32(nextField(first), 0, true);
                            if (defect === "page-order") {
                                view.setUint32(4, second, true);
                                view.setUint32(nextField(second), first, true);
                                view.setUint32(nextField(first), 0, true);
                            }
                            if (defect === "partial-alpha" || defect === "hidden-rgb") {
                                const offset = view.getUint32(tag(second, 273), true) + (defect === "partial-alpha" ? 3 : 0);
                                view.setUint8(offset, view.getUint8(offset) ^ 1);
                            }
                            if (defect === "predictor") view.setUint16(tag(second, 317), 1, true);
                            if (defect === "compression") view.setUint16(tag(second, 259), 8, true);
                            if (defect === "strip-length") view.setUint32(tag(second, 279), 1, true);
                            if (defect === "alpha-tag") view.setUint16(tag(second, 338), 1, true);
                            const blob = new Blob([defect === "classification" ? Uint8Array.from(replacement) : buffer], { type: "image/tiff" });
                            listener?.call(this, new MessageEvent("message", { data: { ...response, blob,
                                byteLength: defect === "wrong-length" ? blob.size + 1 : blob.size,
                                revision: defect === "stale" ? response.revision - 1 : response.revision } }));
                        });
                    };
                }
                native.call(this, packet, transfer);
            };
        }, { defect, replacement: defect === "classification" ? [...invalidGray] : [] });
        await create.click();
        await expect(page.getByRole("main").getByRole("alert")).toContainText("could not be verified");
        await expect(page.getByRole("link", { name: "Download TIFF", exact: true })).toHaveCount(0);
    }
});

test("B6 T103 T104 terminates held work and retires downloads when edits, Reset and mode changes invalidate work", async ({ page }) => {
    const input = await tiffCreationInput(page, "single-page");
    const source = { name: "held.png", mimeType: "image/png", buffer: b6Transparent };
    await page.evaluate(() => {
        const revoke = URL.revokeObjectURL.bind(URL);
        URL.revokeObjectURL = url => {
            const data = document.documentElement.dataset;
            data.b6Revoked = (data.b6Revoked ?? "") + " " + url;
            revoke(url);
        };
    });
    const create = page.getByRole("button", { name: "Create TIFF", exact: true });
    const link = page.getByRole("link", { name: "Download TIFF", exact: true });
    for (const action of ["Cancel", "compression", "replace", "Reset", "Basic conversion"] as const) {
        await input.setInputFiles(source);
        await expect(create).toBeEnabled();
        await page.evaluate(mode => {
            const native = Worker.prototype.postMessage;
            Worker.prototype.postMessage = function (packet, options) {
                if (packet?.type === "start" && "compression" in (packet.sequence ?? {})) {
                    Worker.prototype.postMessage = native;
                    document.documentElement.dataset.b6Held = mode;
                    const original = this.terminate.bind(this);
                    this.terminate = () => {
                        document.documentElement.dataset.b6Terminated = mode;
                        original();
                    };
                    return;
                }
                native.call(this, packet, Array.isArray(options) ? { transfer: options } : options);
            };
        }, action);
        await create.click();
        await expect(page.locator("html")).toHaveAttribute("data-b6-held", action);
        if (action === "compression") await page.getByLabel("Compression").selectOption("8");
        else if (action === "replace") await input.setInputFiles({ ...source, name: "replacement.png" });
        else await page.getByRole("button", { name: action, exact: true }).click();
        await expect(page.locator("html")).toHaveAttribute("data-b6-terminated", action);
        await expect(link).toHaveCount(0);
        if (action === "Basic conversion") {
            await page.getByRole("button", { name: "Multipage images", exact: true }).click();
            await page.getByRole("button", { name: "Create single-page TIFF", exact: true }).click();
        } else if (action !== "Reset") {
            if (action === "replace") await expect(page.getByRole("list", { name: "TIFF creation page order" }).getByRole("listitem")).toHaveCount(2);
            await page.getByRole("button", { name: "Reset", exact: true }).click();
        }
    }
    await input.setInputFiles(source);
    await create.click();
    await expect(link).toBeVisible();
    const url = await link.getAttribute("href");
    await page.getByLabel("Compression").selectOption("8");
    await expect(link).toHaveCount(0);
    expect((await page.locator("html").getAttribute("data-b6-revoked"))?.split(" ")).toContain(url);
    await page.evaluate(() => {
        const native = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (packet, options) {
            if (packet?.operation === "inspect" && packet.file?.name === "output.tiff") {
                Worker.prototype.postMessage = native;
                document.documentElement.dataset.b6Held = "readback";
                const terminate = this.terminate.bind(this);
                this.terminate = () => {
                    document.documentElement.dataset.b6Terminated = "readback";
                    terminate();
                };
                return;
            }
            native.call(this, packet, Array.isArray(options) ? { transfer: options } : options);
        };
    });
    await create.click();
    await expect(page.locator("html")).toHaveAttribute("data-b6-held", "readback");
    await page.getByLabel("Compression").selectOption("1");
    await expect(page.locator("html")).toHaveAttribute("data-b6-terminated", "readback");
    await expect(link).toHaveCount(0);

    // TIFF-R06: after invalidating an obsolete generation, publish only the latest settings.
    await create.click();
    const latest = await createdTiffDownload(page, "held-converted.tiff");
    expect(tiffDirectoryFacts(latest)).toEqual([[9, 9, 1, 2, 4, 1, 2]]);
    expect((await independentTiffPage(latest, 0)).data).toEqual(b6NormalizedSamples(9, [255, 0, 255, 128]));

    await page.getByLabel("Compression").selectOption("8");
    await page.evaluate(() => {
        const native = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (packet, options) {
            if (packet?.type === "start" && packet.sequence?.compression === 8) {
                Worker.prototype.postMessage = native;
                this.onmessage?.call(this, new MessageEvent("message", { data: {
                    id: packet.id, revision: packet.revision, sourceId: packet.sourceId, type: "failed", code: "runtime-unavailable",
                } }));
                return;
            }
            native.call(this, packet, Array.isArray(options) ? { transfer: options } : options);
        };
    });
    await create.click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("try Uncompressed");
    await expect(page.getByLabel("Compression")).toHaveValue("8");
    await expect(link).toHaveCount(0);
});

test("B6 T102 exercises near-limit TIFF output and refuses excessive high-entropy TIFF", async ({ page }, info) => {
    test.setTimeout(120_000);
    const input = await tiffCreationInput(page, "single-page");
    const { default: sharp } = await import("sharp");
    const width = 2850, height = 2250;
    const near = await sharp({ create: { width, height, channels: 4, background: { r: 255, g: 0, b: 255, alpha: 0.5 } } }).png().toBuffer();
    const started = new Date().toISOString();
    await input.setInputFiles({ name: "near.png", mimeType: "image/png", buffer: near });
    await page.getByRole("button", { name: "Create TIFF", exact: true }).click();
    await expect(page.getByRole("link", { name: "Download TIFF", exact: true })).toBeVisible({ timeout: 45_000 });
    const bytes = await createdTiffDownload(page, "near-converted.tiff");
    expect(bytes.length).toBeGreaterThan(24 * 1024 * 1024);
    expect(bytes.length).toBeLessThan(25 * 1024 * 1024);
    expect(tiffDirectoryFacts(bytes)).toEqual([[width, height, 1, 2, 4, 1, 2]]);
    const { data } = await independentTiffPage(bytes, 0);
    expect([...data.subarray(data.length - 4)]).toEqual([255, 0, 255, 128]);
    await info.attach("B6 resource accounting", { contentType: "application/json", body: JSON.stringify({
        started, finished: new Date().toISOString(), sourceBytes: near.length, retainedOutput: bytes.length,
        currentNormalizedRasterBytes: width * height * 4, maximumPackedStrip: width * 4 * Math.floor(65536 / (width * 4)),
    }) });
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    const w = 3500, h = 2600;
    const pixels = Buffer.alloc(w * h * 3);
    let state = 259657;
    for (let at = 0; at < pixels.length; at++) {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        pixels[at] = state & 255;
    }
    const highEntropy = await sharp(pixels, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
    expect(highEntropy.length).toBeLessThan(25 * 1024 * 1024);
    await input.setInputFiles({ name: "noise.jpg", mimeType: "image/jpeg", buffer: highEntropy });
    await page.getByRole("button", { name: "Create TIFF", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("TIFF would exceed 25 MiB", { timeout: 45_000 });
    await expect(page.getByRole("link", { name: "Download TIFF", exact: true })).toHaveCount(0);
});


async function videoClipInput(page: Page) {
    await animationInput(page);
    await page.getByLabel("Animation operation").selectOption("video");
    return page.getByLabel("MP4 video");
}

test("B7 reports unavailable native AVC without preparing, downloading or requesting a fallback", async ({ page }, info) => {
    const errors: string[] = [];
    const requested: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("request", request => requested.push(request.url()));
    const input = await videoClipInput(page);
    await page.evaluate(() => {
        const post = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (packet, options) {
            const send = () => post.call(this, packet, Array.isArray(options) ? { transfer: options } : options);
            if (packet?.type === "inspect" && packet.file?.type === "video/mp4" && packet.sessionId) {
                Worker.prototype.postMessage = post;
                document.addEventListener("release-avc-inspection", send, { once: true });
                document.documentElement.dataset.avcInspectionHeld = "true";
            } else send();
        };
    });
    const pending = page.waitForEvent("worker");
    await input.setInputFiles({ name: "avc-capability.mp4", mimeType: "video/mp4", buffer: videoFixture("cfr") });
    const worker = await pending;
    await expect(page.locator("html")).toHaveAttribute("data-avc-inspection-held", "true");
    const simulated = await worker.evaluate(() => {
        if (typeof VideoDecoder !== "function") return false;
        VideoDecoder.isConfigSupported = async config => ({ supported: false, config });
        return true;
    });
    const closed = new Promise<void>(resolve => worker.once("close", () => resolve()));
    await page.evaluate(() => document.dispatchEvent(new Event("release-avc-inspection")));
    await expect(page.getByRole("main").getByRole("alert")).toContainText("needs native H.264 decoding in a WebCodecs worker");
    await closed;
    await expect(page.getByRole("button", { name: "Prepare clip" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Download GIF" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(requested.filter(url => !url.startsWith("blob:")).every(url => new URL(url).origin === new URL(page.url()).origin)).toBe(true);
    await info.attach("AVC unsupported capability", { contentType: "application/json", body: JSON.stringify({
        browser: await page.evaluate(() => navigator.userAgent), platform: process.platform, arch: process.arch,
        worker: worker.url(), state: simulated ? "forced-negative-native-config-probe" : "native-api-absent",
    }) });
});

const b7ClipCase = [
    { id: "cfr", start: "0.15", end: "0.47", pictures: [1, 2, 2, 3, 3, 4, 4], delays: [5, 5, 5, 5, 5, 5, 2], theme: "light", palette: "original" },
    { id: "vfr", start: "0.15", end: "0.38", pictures: [1, 1, 1, 3, 3], delays: [5, 5, 5, 5, 3], theme: "dark", palette: "original" },
    { id: "reordered-edit-audio", start: "0.73", end: "1.19", pictures: [7, 7, 8, 8, 9, 9, 10, 10, 11, 11],
        delays: [5, 5, 5, 5, 5, 5, 5, 5, 5, 1], theme: "light", palette: "mineral" },
    { id: "reordered-edit-audio", start: "0.73", end: "0.94", pictures: [7, 7, 8, 8, 9],
        delays: [5, 5, 5, 5, 1], theme: "dark", palette: "oxblood" },
] as const;

for (const fixture of b7ClipCase) {
    test(`B7 T113 T124 T126 T127 downloads the sampled MP4 clip ${fixture.id} ${fixture.palette} ${fixture.theme}`, async ({ page }, info) => {
        const mobile = info.project.name.includes("mobile");
        await gifEditorViewport(page, mobile, fixture.theme, fixture.palette);
        const input = await videoClipInput(page);
        await input.setInputFiles({ name: "local-video.mp4", mimeType: "video/mp4", buffer: videoFixture(fixture.id) });
        await expect(page.getByText("1.2 seconds · 64 × 48 px")).toBeVisible();
        await expect(page.getByRole("region", { name: "Frame timeline" })).toHaveCount(0);
        await page.getByLabel("Clip start (seconds)").fill(fixture.start);
        await page.getByLabel("Clip end (seconds)").fill(fixture.end);
        await page.getByLabel("Sampling FPS").selectOption("20");
        await expect(page.getByText(`Estimated output · ${fixture.pictures.length} frames`)).toBeVisible();
        await page.getByRole("button", { name: "Prepare clip" }).click();
        const preview = page.getByRole("region", { name: "Sampled clip preview" });
        const timeline = page.getByRole("region", { name: "Frame timeline" });
        await expect(timeline.getByRole("button", { name: /^Select frame/ })).toHaveCount(fixture.pictures.length);
        await expect(preview.getByRole("img", { name: "Output frame 1" })).toBeVisible();
        await expect(preview.getByText(/output positions repeat an earlier source picture/)).toBeVisible();
        await expect(page.getByLabel("Loop playback")).toHaveValue("infinite");
        await page.getByLabel("Loop playback").selectOption("single");
        await page.getByRole("button", { name: "Play", exact: true }).click();
        await expect(preview.getByRole("status")).toHaveText("Playback complete · 1 play");
        await page.getByLabel("Loop playback").selectOption("finite");
        await page.getByLabel("Total plays").fill("3");
        await page.getByLabel("Transformation mode").selectOption("resize");
        await page.getByLabel("Width (px)").fill("32");
        await expect(page.getByLabel("Height (px)")).toHaveValue("24");
        await page.getByLabel("Preview representation").selectOption("transformed");
        await expect(preview.getByRole("img", { name: /^Output frame/ })).toHaveJSProperty("naturalWidth", 32);
        await page.getByLabel("Maximum colors").selectOption("16");
        const source = page.getByRole("region", { name: "Animation source" });
        const [left, right] = await Promise.all([source.boundingBox(), preview.boundingBox()]);
        expect(left && right).toBeTruthy();
        if (mobile) {
            expect(left!.width).toBe(350);
            expect(left!.x).toBe(20);
            expect(right!.y).toBeGreaterThan(left!.y);
            expect((await timeline.boundingBox())!.y).toBeGreaterThan(right!.y);
        } else {
            expect(left!.width).toBe(320);
            expect(right!.x - left!.x - left!.width).toBe(16);
            if (fixture.palette === "original") expect(right!.width).toBe(944);
        }
        await expect(page.locator("html")).toHaveAttribute("data-theme", fixture.theme);
        await expect(page.locator("html")).toHaveAttribute("data-palette", fixture.palette);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await page.getByRole("button", { name: "Export GIF", exact: true }).click();
        const link = page.getByRole("link", { name: "Download GIF", exact: true });
        await link.scrollIntoViewIfNeeded();
        await expect(link).toBeInViewport();
        const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
        const bytes = await readFile(await download.path());
        const facts = inspectGif(bytes, "gif-output");
        expect({ width: facts.width, height: facts.height }).toEqual({ width: 32, height: 24 });
        expect(facts.frames.map(frame => frame.delay)).toEqual(fixture.delays);
        expect(facts.frames.reduce((total, frame) => total + frame.delay, 0) * 10)
            .toBe(Math.round((Number(fixture.end) - Number(fixture.start)) * 1000));
        expect(facts.loop).toBe(2);
        expect(facts.frames.every(frame => frame.colors <= 16)).toBe(true);
        for (const { ordinal, data } of composeGif(bytes, facts, 0, facts.frames.length - 1)) {
            const color = videoFixtureColor[fixture.pictures[ordinal] % videoFixtureColor.length];
            let mismatched = 0;
            for (let p = 0; p < data.length; p += 4) {
                if (data[p + 3] !== 255 || color.some((value, channel) => Math.abs(value - data[p + channel]) > 24)) mismatched++;
            }
            expect(mismatched, "composited pixel mismatches for GIF frame " + ordinal).toBe(0);
        }
        await info.attach("AVC positive native output", { contentType: "application/json", body: JSON.stringify({
            browser: await page.evaluate(() => navigator.userAgent), platform: process.platform, arch: process.arch,
            fixture: fixture.id, start: fixture.start, end: fixture.end, fps: 20,
            state: "native-decode-and-output-verified", sha256: createHash("sha256").update(bytes).digest("hex"),
            width: facts.width, height: facts.height, loop: facts.loop, delays: facts.frames.map(frame => frame.delay),
        }) });
        const verified = page.getByRole("img", { name: "Verified GIF output" });
        await expect(verified).toBeVisible();
        await expect(timeline.locator("img")).toHaveCount(fixture.pictures.length);
        expect((await verified.boundingBox())!.width).toBeLessThanOrEqual(right!.width);
        await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
        await info.attach("B7 sampled-clip workspace", { body: await page.screenshot({ fullPage: true, animations: "disabled" }), contentType: "image/png" });

        const old = await link.getAttribute("href");
        await timeline.getByRole("button", { name: /^Select frame 1,/ }).click();
        await page.getByLabel("Frame 1 delay (ms)").fill("120");
        await expect(preview.getByText(/Frame edits changed/)).toBeVisible();
        await expect(link).toHaveCount(0);
        expect((await urls(page)).revoked).toContain(old);
    });
}

test("B7 T121 T125 rejects invalid clips and video, cancels preparation and export, replaces and resets", async ({ page }) => {
    const input = await videoClipInput(page);
    const long = videoFixture("long-preroll");
    await input.setInputFiles({ name: "long-local.mp4", mimeType: "video/mp4", buffer: long });
    await expect(page.getByText("10 seconds · 1280 × 720 px")).toBeVisible();
    const start = page.getByLabel("Clip start (seconds)");
    const end = page.getByLabel("Clip end (seconds)");
    const prepare = page.getByRole("button", { name: "Prepare clip" });
    const exportGif = page.getByRole("button", { name: "Export GIF", exact: true });
    await start.fill("9.00");
    await end.fill("9.50");
    await expect(page.getByRole("alert").filter({ hasText: "too much video decoding" })).toBeVisible();
    await expect(prepare).toBeDisabled();
    await end.fill("8.00");
    await expect(page.getByRole("alert").filter({ hasText: "end after the start" })).toBeVisible();
    await start.fill("0");
    await end.fill("3");
    await page.evaluate(() => {
        const prepare = Array.from(document.querySelectorAll("button")).find(button => button.textContent === "Prepare clip")!;
        prepare.click();
    });
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByText("Processing cancelled.")).toBeVisible();
    await expect(exportGif).toBeDisabled();
    await prepare.click();
    await expect(exportGif).toBeEnabled();
    await exportGif.click();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByText("Processing cancelled.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Download GIF" })).toHaveCount(0);
    const unsupported = videoFixture("vfr");
    unsupported.write("hvc1", unsupported.indexOf("avc1", unsupported.indexOf("stsd")));
    await input.setInputFiles({ name: "unsupported.mp4", mimeType: "video/mp4", buffer: unsupported });
    await expect(page.getByRole("alert").filter({ hasText: "progressive SDR H.264" })).toBeVisible();
    await input.setInputFiles({ name: "replacement.mp4", mimeType: "video/mp4", buffer: videoFixture("vfr") });
    await expect(page.getByText("1.2 seconds · 64 × 48 px")).toBeVisible();
    await expect(exportGif).toBeDisabled();
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.getByLabel("Clip start (seconds)")).toHaveCount(0);
    await page.getByLabel("Animation operation").selectOption("inspect");
    await expect(page.getByLabel("Animation file (GIF, APNG or WebP)")).toBeVisible();
});



test("B7 T121 renders and downloads a near-limit 720p clip", async ({ page }, info) => {
    const input = await videoClipInput(page);
    await input.setInputFiles({ name: "local-720p.mp4", mimeType: "video/mp4", buffer: videoFixture("memory-720p") });
    await expect(page.getByText("9 seconds · 1280 × 720 px")).toBeVisible();
    await page.getByLabel("Clip end (seconds)").fill("6.41");
    await expect(page.getByRole("alert").filter({ hasText: "30 million sampled pixels" })).toBeVisible();
    await page.getByLabel("Clip end (seconds)").fill("6.40");
    await expect(page.getByText("Estimated output · 32 frames")).toBeVisible();
    await page.getByRole("button", { name: "Prepare clip" }).click();
    await expect(page.getByRole("img", { name: "Output frame 1" })).toBeVisible();
    await expect(page.getByText("Selected clip · 6.4 seconds · 32 sampled frames")).toBeVisible();
    await page.getByRole("button", { name: "Export GIF", exact: true }).click();
    const link = page.getByRole("link", { name: "Download GIF", exact: true });
    const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
    const bytes = await readFile(await download.path());
    const facts = inspectGif(bytes, "gif-output");
    expect({ width: facts.width, height: facts.height, delays: facts.frames.map(frame => frame.delay), loop: facts.loop })
        .toEqual({ width: 1280, height: 720, delays: Array.from({ length: 32 }, () => 20), loop: 0 });
    expect(bytes.byteLength).toBeLessThanOrEqual(25 * 1024 * 1024);
    await info.attach("B7 720p clip evidence", { body: JSON.stringify({ frames: 32, sampledPixels: 32 * 1280 * 720, bytes: bytes.length }),
        contentType: "application/json" });
});

async function holdModeWorker(page: Page, work: "gif" | "geometry" | "apng" | "webp" | "tiff" | "mp4") {
    await page.evaluate(kind => {
        const post = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (packet, options) {
            const match = {
                gif: packet?.type === "start" && packet.operation === "inspect",
                geometry: packet?.type === "start" && packet.operation === "sequence",
                tiff: packet?.operation === "decode",
                mp4: packet?.type === "decode" && Boolean(packet.plan),
                apng: packet?.type === "open" && packet.purpose === "verify" && packet.format === "apng",
                webp: packet?.type === "open" && packet.purpose === "verify" && packet.format === "webp",
            };
            if (!match[kind]) {
                post.call(this, packet, Array.isArray(options) ? { transfer: options } : options);
                return;
            }
            Worker.prototype.postMessage = post;
            document.documentElement.dataset.modeWorkHeld = kind;
            const terminate = this.terminate.bind(this);
            this.terminate = () => {
                document.documentElement.dataset.modeWorkTerminated = kind;
                terminate();
            };
        };
    }, work);
}

for (const work of ["gif", "geometry", "apng", "webp", "tiff", "mp4"] as const) {
    test("B8 mode handoff retires active " + work + " work", async ({ page }) => {
        const mode = (name: string) => page.getByRole("button", { name, exact: true });
        const html = page.locator("html");
        let nextMode = "Multipage images";
        if (work === "gif") {
            const input = await animationInput(page);
            await holdModeWorker(page, work);
            await input.setInputFiles({ name: "handoff.gif", mimeType: "image/gif", buffer: gifWitness });
        } else if (work === "geometry") {
            await newGifInput(page, "animated");
            await page.getByLabel("Animation to edit (GIF, APNG or WebP)").setInputFiles({
                name: "geometry.gif", mimeType: "image/gif", buffer: gifWitness,
            });
            await page.getByLabel("Transformation mode").selectOption("crop");
            await page.getByLabel("Width (px)").fill("1");
            await page.getByLabel("Height (px)").fill("1");
            await holdModeWorker(page, work);
            await page.getByLabel("Preview representation").selectOption("transformed");
        } else if (work === "mp4") {
            const input = await videoClipInput(page);
            await input.setInputFiles({ name: "handoff.mp4", mimeType: "video/mp4", buffer: videoFixture("vfr") });
            await holdModeWorker(page, work);
            await mode("Prepare clip").click();
            nextMode = "Extended formats";
        } else if (work === "tiff") {
            await animationInput(page);
            await mode("Multipage images").click();
            await holdModeWorker(page, work);
            await page.getByLabel("TIFF file").setInputFiles({
                name: "handoff.tiff", mimeType: "image/tiff", buffer: tiffFixture([tiffGrayPage]),
            });
            nextMode = "Animation";
        } else {
            const input = await newGifInput(page, "animated");
            await page.getByLabel("Animation output format").selectOption(work);
            await input.setInputFiles([gifStill("red.png", gifRed), gifStill("blue.png", gifBlue)]);
            await holdModeWorker(page, work);
            await mode(work === "apng" ? "Export APNG" : "Export animated WebP").click();
        }
        await expect(html).toHaveAttribute("data-mode-work-held", work);
        await mode(nextMode).click();
        await expect(html).toHaveAttribute("data-mode-work-terminated", work);
        await expect(page.locator("[data-tool-ui]").getByRole("link", { name: /^Download/ })).toHaveCount(0);
        await mode("Basic conversion").click();
        await selectSource(page);
        await convert(page);
        await expect(page.getByRole("link", { name: "Download converted image", exact: true })).toBeVisible();
    });
}

test("B8 mode handoff retires transformed playback previews and clears the old timeline", async ({ page }) => {
    const input = await newGifInput(page, "animated");
    await input.setInputFiles([gifStill("red.png", gifRed), gifStill("blue.png", gifBlue)]);
    await page.getByLabel("Loop playback").selectOption("infinite");
    await page.getByLabel("Transformation mode").selectOption("crop");
    await page.getByLabel("Width (px)").fill("4");
    await page.getByLabel("Height (px)").fill("4");
    await page.getByLabel("Preview representation").selectOption("transformed");
    await expect(page.getByRole("img", { name: "Output frame 1" })).toBeVisible();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    const before = await urls(page);
    const live = before.created.filter(url => !before.revoked.includes(url));
    expect(live.length).toBeGreaterThan(0);
    await page.getByRole("button", { name: "Extended formats", exact: true }).click();
    await expect.poll(async () => {
        const revoked = new Set((await urls(page)).revoked);
        return live.every(url => revoked.has(url));
    }, {
        message: "all former animation previews are revoked",
    }).toBe(true);
    await page.getByRole("button", { name: "Animation", exact: true }).click();
    await expect(page.getByRole("region", { name: "Frame timeline" })).toHaveCount(0);
});
