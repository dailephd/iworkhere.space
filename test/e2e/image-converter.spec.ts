import { readFile, stat } from "node:fs/promises";
import { crc32, deflateSync } from "node:zlib";
import path from "node:path";
import type { Locator, Page } from "@playwright/test";
import { test, expect } from "./support/fixture";

const syntheticSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -1 40 20"><rect x="-2" y="-1" width="20" height="20" fill="#f00"/><rect x="18" y="-1" width="20" height="10" fill="#00f"/></svg>';
const extendedMimes = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp", svg: "image/svg+xml", ico: "image/x-icon", bmp: "image/bmp" };
type ExtendedTestFormat = keyof typeof extendedMimes;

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
    await page.getByRole("button", { name: "Extended formats", exact: true }).click();
    const random = await page.evaluate(async () => {
        const canvas = document.createElement("canvas"); canvas.width = canvas.height = 512;
        const context = canvas.getContext("2d")!;
        const noise = context.createImageData(512, 512);
        let state = 91873313;
        for (let i = 0; i < noise.data.length; i += 4) {
            state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
            noise.data[i] = state & 255; noise.data[i + 1] = state >>> 8 & 255; noise.data[i + 2] = state >>> 16 & 255; noise.data[i + 3] = 255;
        }
        context.putImageData(noise, 0, 0);
        const blob = await new Promise<Blob>(resolve => canvas.toBlob(value => resolve(value!), "image/png"));
        return Array.from(new Uint8Array(await blob.arrayBuffer()));
    });
    const picker = page.getByLabel("Extended image file");
    await picker.setInputFiles({ name: "seeded.png", mimeType: "image/png", buffer: Buffer.from(random) });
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
    await expect(page.getByRole("heading", { level: 1, name: "JPG / PNG / WebP Converter", exact: true })).toBeVisible();
    await expect(page).toHaveTitle("JPG, PNG and WebP Converter - iworkhere");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/tool\/image-converter$/);
    await page.goto("/category/image");
    const links = page.getByRole("main").locator('a[href^="/tool/"]');
    await expect(links).toHaveCount(7);
    await expect(links).toContainText(["Image Resizer", "Image Compressor", "JPG / PNG / WebP Converter"]);
    await page.goto("/discover");
    await expect(page.getByRole("main").locator('a[href^="/tool/"]')).toHaveCount(45);
    await page.getByRole("main").getByRole("link", { name: /JPG \/ PNG \/ WebP Converter/ }).click();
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
    await expect(page.getByRole("img").and(page.locator(":not([data-example-asset])"))).toHaveCount(0);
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
    const input = page.getByLabel("Choose image"), alert = page.getByRole("main").getByRole("alert");
    await input.setInputFiles({ name: "wrong.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not an image") });
    await expect(alert).toContainText("not valid JPEG, PNG, or WebP image content");
    await input.setInputFiles({ name: "empty.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(0) });
    await expect(alert).toContainText("non-empty");
    await input.setInputFiles({ name: "corrupt.jpg", mimeType: "image/jpeg", buffer: Buffer.from([255, 216, 255, 0, 1]) });
    await expect(alert).toContainText("could not be decoded");
    await input.setInputFiles({ name: "large.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(26_214_401) });
    await expect(alert).toContainText("maximum file size is 25 MiB");
    await expect(page.getByRole("img").and(page.locator(":not([data-example-asset])"))).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Convert image", exact: true })).toBeDisabled();
    await selectSource(page); await convert(page);
});

test("actual signature overrides misleading filename and MIME", async ({ page }) => {
    await page.goto("/tool/image-converter");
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
    await page.getByRole("button", { name: "Extended formats", exact: true }).click();
    const picker = page.getByLabel("Extended image file");
    const input = await syntheticRaster(page, "png");
    const large = Buffer.from(await page.evaluate(async () => {
        const canvas = new OffscreenCanvas(1024, 512);
        const ctx = canvas.getContext("2d")!;
        const image = ctx.createImageData(canvas.width, canvas.height);
        let state = 79297715;
        for (let at = 0; at < image.data.length; at += 4) {
            state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
            image.data.set([state & 255, (state >>> 8) & 255, (state >>> 16) & 255, 255], at);
        }
        ctx.putImageData(image, 0, 0);
        return [...new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())];
    }));
    const select = page.getByLabel("Output format");
    await picker.setInputFiles({ name: "cancel-fixture.png", mimeType: "image/png", buffer: large });
    await select.selectOption("avif");
    const workerStarted = page.waitForEvent("worker");
    await page.getByRole("button", { name: "Convert image", exact: true }).click();
    await workerStarted;
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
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
