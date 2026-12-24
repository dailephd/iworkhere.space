import { readFile } from "node:fs/promises";
import path from "node:path";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import type { Page, TestInfo } from "@playwright/test";
import { expect, test } from "./support/fixture";
import { waitForHydration } from "./support/hydration";

const fixture = (name: string) => path.resolve("test/fixtures/background-removal", name);
const workerPath = "/vendor/background-removal-worker/0.11.0/worker.mjs";
const modelPath = "/vendor/assets/u2netp/rembg-v0.0.0/u2netp.onnx";
const ort = "/vendor/npm/onnxruntime-web@1.31.1/dist/";
const assets = new Set([workerPath, modelPath, ...["ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"].map(name => ort + name)]);

interface Probe {
    workers: { path: string; ended: boolean }[];
    phases: string[];
    terminals: { width: number; height: number; rgba: number; mask: number; cleanup: boolean }[];
}

async function open(page: Page) {
    await page.addInitScript(() => {
        const probe: Probe = { workers: [], phases: [], terminals: [] };
        Object.assign(window, { cutoutProbe: probe });
        const NativeWorker = Worker;
        window.Worker = class extends NativeWorker {
            private record: Probe["workers"][number];
            constructor(url: string | URL, options?: WorkerOptions) {
                super(url, options);
                this.record = { path: new URL(url, location.href).pathname, ended: false };
                if (!this.record.path.includes("/background-removal-worker/")) return;
                probe.workers.push(this.record);
                this.addEventListener("message", ({ data }) => {
                    if (data.type === "phase") probe.phases.push(data.phase);
                    if (data.type === "editable-result") probe.terminals.push({
                        width: data.width, height: data.height, rgba: data.sourceRgba.byteLength,
                        mask: data.baseMask.byteLength, cleanup: data.cleanupAttested,
                    });
                });
            }
            terminate() { this.record.ended = true; super.terminate(); }
        };
    });
    await page.goto("/tool/background-remover");
    await waitForHydration(page);
    await page.getByRole("button", { name: "Advanced editor", exact: true }).click();
}

const probe = (page: Page) => page.evaluate(() => (window as unknown as { cutoutProbe: Probe }).cutoutProbe);

async function save(page: Page, info: TestInfo, label: string, name: string) {
    const pending = page.waitForEvent("download");
    await page.getByRole("link", { name: label, exact: true }).click();
    const download = await pending;
    const target = info.outputPath(name);
    await download.saveAs(target);
    expect(await download.failure()).toBeNull();
    return { bytes: await readFile(target), name: download.suggestedFilename() };
}

function png(bytes: Buffer) {
    expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(bytes.toString("ascii", 12, 16)).toBe("IHDR");
    const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
    expect([...bytes.subarray(24, 29)]).toEqual([8, 6, 0, 0, 0]);
    const idat: Buffer[] = [];
    let end = false;
    for (let i = 8; i + 12 <= bytes.length;) {
        const length = bytes.readUInt32BE(i);
        const dataEnd = i + 8 + length;
        const type = bytes.toString("ascii", i + 4, i + 8);
        expect(crc32(bytes.subarray(i + 4, dataEnd))).toBe(bytes.readUInt32BE(dataEnd));
        if (type === "IDAT") idat.push(bytes.subarray(i + 8, dataEnd));
        if (type === "IEND") end = dataEnd + 4 === bytes.length;
        i = dataEnd + 4;
    }
    expect(end).toBe(true);
    const stride = 4 * width + 1;
    const data = inflateSync(Buffer.concat(idat), { maxOutputLength: stride * height });
    expect(data.length).toBe(stride * height);
    expect(Array.from({ length: height }, (_, y) => data[y * stride]).every(filter => filter === 0)).toBe(true);
    return { width, height, pixel: (x: number, y: number) => [...data.subarray(y * stride + 1 + x * 4, y * stride + 5 + x * 4)] };
}

function members(bytes: Buffer) {
    const entries = [];
    let offset = 0;
    while (offset + 30 <= bytes.length && bytes.readUInt32LE(offset) === 0x04034b50) {
        expect(bytes.readUInt16LE(offset + 8)).toBe(0);
        const length = bytes.readUInt32LE(offset + 18);
        const nameLength = bytes.readUInt16LE(offset + 26);
        const name = bytes.toString("utf8", offset + 30, offset + 30 + nameLength);
        const start = offset + 30 + nameLength + bytes.readUInt16LE(offset + 28);
        const data = bytes.subarray(start, start + length);
        expect(crc32(data)).toBe(bytes.readUInt32LE(offset + 14));
        entries.push({ name, data });
        offset = start + length;
    }
    expect(bytes.readUInt32LE(offset)).toBe(0x02014b50);
    expect(bytes.readUInt16LE(bytes.length - 12)).toBe(entries.length);
    return entries;
}

function redBlueBackground() {
    const header = Buffer.from([0, 0, 0, 4, 0, 0, 0, 2, 8, 6, 0, 0, 0]);
    const row = Buffer.from([0, 255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 255, 255, 0, 0, 255, 255]);
    function chunk(type: string, data: Buffer) {
        const packet = Buffer.alloc(12 + data.length);
        packet.writeUInt32BE(data.length);
        packet.write(type, 4, "ascii");
        data.copy(packet, 8);
        packet.writeUInt32BE(crc32(packet.subarray(4, 8 + data.length)), 8 + data.length);
        return packet;
    }
    return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header),
        chunk("IDAT", deflateSync(Buffer.concat([row, row]))), chunk("IEND", Buffer.alloc(0))]);
}

test("editable inference, keyboard edit, undo and framing export reuse one actual model run", async ({ page, context }, info) => {
    test.setTimeout(180_000);
    const requests: { path: string; method: string; body: string | null; query: string }[] = [];
    context.on("request", request => {
        const url = new URL(request.url());
        requests.push({ path: url.pathname, query: url.search, method: request.method(), body: request.postData() });
    });
    await open(page);
    expect(requests.some(request => assets.has(request.path))).toBe(false);
    await page.getByLabel("Source images", { exact: true }).setInputFiles({
        name: "private-cutout-canary.png", mimeType: "image/png", buffer: await readFile(fixture("c01-isolated.png")),
    });
    await page.getByRole("button", { name: "Remove background / Edit mask" }).click();
    await expect(page.getByRole("group", { name: /Mask canvas/ })).toBeVisible({ timeout: 120_000 });
    await page.getByRole("button", { name: "Export PNG", exact: true }).click();
    const link = page.getByRole("link", { name: "Download PNG", exact: true });
    await expect(link).toBeVisible({ timeout: 30_000 });
    const automatic = png((await save(page, info, "Download PNG", "automatic.png")).bytes);
    const canvas = page.getByRole("group", { name: /Mask canvas/ });
    await page.getByLabel("Brush", { exact: true }).selectOption("restore-foreground");
    await page.getByLabel("Brush radius").fill("1");
    await canvas.press("ArrowRight");
    await canvas.press("Enter");
    await expect(link).toHaveCount(0);
    await page.getByRole("button", { name: "Export PNG", exact: true }).click();
    await expect(link).toBeVisible({ timeout: 30_000 });
    const foreground = png((await save(page, info, "Download PNG", "foreground.png")).bytes);
    expect(foreground.pixel(1, 0)[3]).toBe(255);
    expect(automatic.pixel(1, 0)[3]).toBeLessThan(255);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await page.getByRole("button", { name: "Overlay", exact: true }).click();
    await expect(page.getByRole("button", { name: "Overlay", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Feather", exact: true }).click();
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeEnabled();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await page.getByLabel("Background", { exact: true }).selectOption("solid");
    await page.getByLabel("Frame size").selectOption("box");
    await page.getByLabel("Width", { exact: true }).fill("100");
    await page.getByLabel("Height", { exact: true }).fill("100");
    await page.getByRole("button", { name: "Export PNG", exact: true }).click();
    await expect(link).toBeVisible({ timeout: 30_000 });
    const framed = png((await save(page, info, "Download PNG", "framed.png")).bytes);
    expect([framed.width, framed.height]).toEqual([100, 100]);
    expect(framed.pixel(0, 0)).toEqual([255, 255, 255, 255]);
    expect(framed.pixel(50, 50)).not.toEqual([255, 255, 255, 255]);
    await page.getByLabel("Background", { exact: true }).selectOption("image");
    await page.getByLabel("Background image", { exact: true }).setInputFiles({
        name: "private-background-canary.png", mimeType: "image/png", buffer: redBlueBackground(),
    });
    await page.getByLabel("Fit background").selectOption("contain");
    await page.getByRole("button", { name: "Export PNG", exact: true }).click();
    await expect(link).toBeVisible({ timeout: 30_000 });
    const contained = png((await save(page, info, "Download PNG", "contain.png")).bytes);
    expect(contained.pixel(0, 0)).toEqual([255, 255, 255, 255]);
    expect(contained.pixel(0, 30)).toEqual([255, 0, 0, 255]);
    expect(contained.pixel(99, 30)).toEqual([0, 0, 255, 255]);
    await page.getByLabel("Fit background").selectOption("cover");
    await page.getByRole("button", { name: "Export PNG", exact: true }).click();
    await expect(link).toBeVisible({ timeout: 30_000 });
    const covered = png((await save(page, info, "Download PNG", "cover.png")).bytes);
    expect(covered.pixel(0, 0)).toEqual([255, 0, 0, 255]);
    expect(covered.pixel(99, 0)).toEqual([0, 0, 255, 255]);
    await page.getByRole("button", { name: "Preview output 1", exact: true }).click();
    await expect(page.getByRole("img", { name: "Verified composition preview" })).toHaveAttribute("width", "100");
    const observed = await probe(page);
    expect(observed.workers).toEqual([{ path: workerPath, ended: true }]);
    expect(observed.phases).toEqual(["decode", "initialize", "infer", "mask"]);
    expect(observed.terminals).toEqual([{ width: automatic.width, height: automatic.height, rgba: automatic.width * automatic.height * 4,
        mask: automatic.width * automatic.height, cleanup: true }]);
    expect(new Set(requests.filter(request => request.path.startsWith("/vendor/")).map(request => request.path))).toEqual(assets);
    expect(requests.every(request => !/private-(cutout|background)-canary/.test(JSON.stringify(request)) && request.body === null)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
    await expect(page.getByRole("contentinfo")).toBeInViewport();
    await info.attach("editable-transfer", { body: JSON.stringify(observed), contentType: "application/json" });
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(link).toHaveCount(0);
});

test("automatic framed batch packages selected verified results from two different sources", async ({ page }, info) => {
    test.setTimeout(180_000);
    await open(page);
    await page.getByLabel("Batch framing").check();
    const input = page.getByLabel("Source images", { exact: true });
    await input.setInputFiles([
        { name: "café.png", mimeType: "image/png", buffer: await readFile(fixture("c01-isolated.png")) },
        { name: "no-subject.png", mimeType: "image/png", buffer: await readFile(fixture("c07-gray.png")) },
        { name: "café.png", mimeType: "image/png", buffer: await readFile(fixture("c02-complex-bg.png")) },
    ]);
    await page.getByLabel("Frame size").selectOption("box");
    await page.getByLabel("Width", { exact: true }).fill("96");
    await page.getByLabel("Height", { exact: true }).fill("80");
    await page.getByLabel("Background", { exact: true }).selectOption("solid");
    await page.getByRole("button", { name: "Process selected images" }).click();
    await expect(page.getByText("2 of 3 verified · partial")).toBeVisible({ timeout: 150_000 });
    const first = await save(page, info, "Download PNG 1", "first.png");
    const last = await save(page, info, "Download PNG 2", "last.png");
    expect(first.bytes.equals(last.bytes)).toBe(false);
    for (const item of [first, last]) {
        const raster = png(item.bytes);
        expect([raster.width, raster.height, raster.pixel(0, 0)]).toEqual([96, 80, [255, 255, 255, 255]]);
    }
    await expect(page.getByRole("button", { name: "Create ZIP" })).toBeDisabled();
    await page.getByLabel("Include result 1 in ZIP").check();
    await page.getByLabel("Include result 2 in ZIP").check();
    await page.getByRole("button", { name: "Create ZIP" }).click();
    await expect(page.getByRole("link", { name: "Download ZIP" })).toBeVisible({ timeout: 30_000 });
    const zip = await save(page, info, "Download ZIP", "batch.zip");
    expect(members(zip.bytes)).toEqual([
        { name: "café-background-removed.png", data: first.bytes },
        { name: "café-background-removed-2.png", data: last.bytes },
    ]);
    const observed = await probe(page);
    expect(observed.workers).toHaveLength(3);
    expect(observed.workers.every(worker => worker.ended)).toBe(true);
    expect(observed.terminals).toHaveLength(2);
});

test("paused batch exports one edited mask, skips one source and keeps the verified result on cancellation", async ({ page }) => {
    test.setTimeout(180_000);
    await open(page);
    await page.getByLabel("Batch framing").check();
    await page.getByLabel("Pause to edit each mask").check();
    await page.getByLabel("Source images", { exact: true }).setInputFiles([
        fixture("c01-isolated.png"), fixture("c02-complex-bg.png"), fixture("c05-multi.png"), fixture("c04s-strands.png"),
    ]);
    await page.getByRole("button", { name: "Process selected images" }).click();
    await expect(page.getByText("Editing c01-isolated.png")).toBeVisible({ timeout: 120_000 });
    await page.getByLabel("Brush", { exact: true }).selectOption("restore-foreground");
    await page.getByRole("group", { name: /Mask canvas/ }).press("Enter");
    await page.getByRole("button", { name: "Export PNG and next" }).click();
    await expect(page.getByText("Editing c02-complex-bg.png")).toBeVisible({ timeout: 120_000 });
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(page.getByText(/c02-complex-bg.png.*Skipped/)).toBeVisible();
    await expect(page.getByText("Editing c05-multi.png")).toBeVisible({ timeout: 120_000 });
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByText("1 of 4 verified · cancelled")).toBeVisible();
    await expect(page.getByRole("link", { name: "Download PNG 1", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Download PNG 2", exact: true })).toHaveCount(0);
    expect((await probe(page)).workers).toHaveLength(3);
});

test("12MP editable source, full feather patch, verified source-size export and reset", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop-chromium", "The 12 MP resource path is scoped to the desktop project");
    test.setTimeout(210_000);
    await open(page);
    await page.getByLabel("Source images", { exact: true }).setInputFiles(fixture("c09-4000x3000.png"));
    await page.getByRole("button", { name: "Remove background / Edit mask" }).click();
    await expect(page.getByRole("group", { name: /Mask canvas/ })).toBeVisible({ timeout: 120_000 });
    expect((await probe(page)).terminals).toEqual([{ width: 4000, height: 3000, rgba: 48_000_000, mask: 12_000_000, cleanup: true }]);
    await page.getByRole("button", { name: "Feather", exact: true }).click();
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeEnabled({ timeout: 30_000 });
    await page.getByRole("button", { name: "Feather", exact: true }).click();
    await expect(page.getByText("Earlier undo steps were discarded to stay within the undo limit.")).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Export PNG", exact: true }).click();
    await expect(page.getByRole("link", { name: "Download PNG", exact: true })).toBeVisible({ timeout: 90_000 });
    const result = png((await save(page, info, "Download PNG", "12mp.png")).bytes);
    expect([result.width, result.height]).toEqual([4000, 3000]);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.getByRole("group", { name: /Mask canvas/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Download PNG", exact: true })).toHaveCount(0);
    expect((await probe(page)).workers).toEqual([{ path: workerPath, ended: true }]);
});

test("zoomed pointer cancellation commits no patch and a subsequent dab maps to the source pixel", async ({ page }, info) => {
    test.setTimeout(150_000);
    await open(page);
    await page.getByLabel("Source images", { exact: true }).setInputFiles(fixture("c01-isolated.png"));
    await page.getByRole("button", { name: "Remove background / Edit mask" }).click();
    const editor = page.getByRole("group", { name: /Mask canvas/ });
    await expect(editor).toBeVisible({ timeout: 120_000 });
    await page.getByLabel("Brush", { exact: true }).selectOption("restore-foreground");
    await page.getByLabel("Brush radius").fill("1");
    await page.getByLabel("Zoom", { exact: true }).fill("2");
    const canvas = editor.locator("canvas");
    await canvas.evaluate(element => {
        const scroller = element.parentElement!.parentElement!;
        scroller.scrollIntoView({ block: "center" });
        scroller.scrollTo(0, 0);
    });
    const rect = (await canvas.boundingBox())!;
    const x = rect.x + 8.5 * rect.width / 640, y = rect.y + 8.5 * rect.height / 480;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 4, y + 4);
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
    const started = performance.now();
    await page.mouse.click(x, y);
    await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeEnabled();
    const twoFrameMs = await page.evaluate(() => new Promise<number>(resolve => {
        const start = performance.now();
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - start)));
    }));
    const responseMs = performance.now() - started;
    await page.getByRole("button", { name: "Export PNG", exact: true }).click();
    await expect(page.getByRole("link", { name: "Download PNG", exact: true })).toBeVisible({ timeout: 30_000 });
    const result = png((await save(page, info, "Download PNG", "pointer.png")).bytes);
    expect(result.pixel(8, 8)[3]).toBe(255);
    expect(result.pixel(12, 12)[3]).toBeLessThan(255);
    expect((await probe(page)).workers).toHaveLength(1);
    await info.attach("pointer-response", { body: JSON.stringify({ responseMs, twoFrameMs, sourcePixel: [8, 8] }), contentType: "application/json" });
});
