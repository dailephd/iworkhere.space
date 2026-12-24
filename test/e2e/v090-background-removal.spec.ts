import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, appendFile, readFile } from "node:fs/promises";
import path from "node:path";
import { crc32, inflateSync } from "node:zlib";
import type { BrowserContext, Page, Response, Route, TestInfo } from "@playwright/test";
import { expect, isolatedTest, test } from "./support/fixture";
import { waitForHydration } from "./support/hydration";

const toolPath = "/tool/background-remover";
const preparedWorkerUrl = "/vendor/background-removal-worker/0.11.0/worker.mjs";
const fixture = (name: string) => path.resolve("test/fixtures/background-removal", name);
const modelUrl = "/vendor/assets/u2netp/rembg-v0.0.0/u2netp.onnx";
const ortPath = "/vendor/npm/onnxruntime-web@1.31.1/dist";
const assets = new Map([
    [modelUrl, [4_574_861, "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8"]],
    [`${ortPath}/ort.wasm.min.mjs`, [53_725, "c21d9c326d453a4a61398270c804d5979e118540597cb0c07f7b3d64e6098234"]],
    [`${ortPath}/ort-wasm-simd-threaded.mjs`, [24_738, "30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3"]],
    [`${ortPath}/ort-wasm-simd-threaded.wasm`, [14_848_852, "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d"]],
] as const);
const vendor = (url: string) => /\/vendor\/(?:npm\/onnxruntime-web|assets\/u2netp)/.test(url);
const input = (page: Page) => page.getByLabel("Choose image", { exact: true });
const remove = (page: Page) => page.getByRole("button", { name: "Remove background", exact: true });
const downloadLink = (page: Page) => page.getByRole("link", { name: "Download PNG", exact: true });
const alert = (page: Page) => page.getByRole("alert").filter({ hasText: /(?:image|processing|browser|file)/i });
const hash = (value: Uint8Array) => createHash("sha256").update(value).digest("hex");

interface Raster {
    width: number;
    height: number;
    channels: number;
    data: Buffer;
}

function paeth(left: number, above: number, corner: number): number {
    const prediction = left + above - corner;
    const a = Math.abs(prediction - left);
    const b = Math.abs(prediction - above);
    const c = Math.abs(prediction - corner);
    if (a <= b && a <= c) return left;
    return b <= c ? above : corner;
}

// Independent PNG reader for admitted eight-bit non-interlaced source and mask fixtures.
// Output also requires the stricter straight-RGBA and chunk contract.
function decodePng(buffer: Buffer, output = false): Raster {
    assert.equal(buffer.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "PNG signature");
    if (output) assert.ok(buffer.length <= 50 * 1024 * 1024, "50 MiB ceiling");
    let cursor = 8;
    let width = 0;
    let height = 0;
    let channels = 0;
    let ended = false;
    const compressed: Buffer[] = [];
    while (cursor + 12 <= buffer.length) {
        const length = buffer.readUInt32BE(cursor);
        const end = cursor + 12 + length;
        assert.ok(end <= buffer.length, "complete PNG chunk");
        const type = buffer.toString("ascii", cursor + 4, cursor + 8);
        const data = buffer.subarray(cursor + 8, end - 4);
        assert.equal(crc32(buffer.subarray(cursor + 4, end - 4)), buffer.readUInt32BE(end - 4), `${type} CRC`);
        if (cursor === 8) assert.equal(type, "IHDR");
        if (type === "IHDR") {
            assert.equal(cursor, 8);
            assert.equal(length, 13);
            width = data.readUInt32BE(0);
            height = data.readUInt32BE(4);
            assert.ok(width > 0 && height > 0 && width * height <= 12_000_000);
            assert.deepEqual([data[8], ...data.subarray(10)], [8, 0, 0, 0]);
            channels = ({ 0: 1, 2: 3, 6: 4 } as Record<number, number>)[data[9]];
            assert.ok(channels);
            if (output) assert.equal(channels, 4, "RGBA8");
        } else if (type === "IDAT") {
            if (output) assert.ok(length > 0 && length <= 1024 * 1024, "bounded IDAT");
            compressed.push(data);
        } else if (type === "IEND") {
            assert.equal(length, 0);
            assert.equal(end, buffer.length, "no trailing PNG bytes");
            ended = true;
        } else if (output) {
            assert.fail(`Unexpected output chunk: ${type}`);
        }
        cursor = end;
    }
    assert.ok(ended && compressed.length);
    const stride = channels * width;
    const inflated = inflateSync(Buffer.concat(compressed), { maxOutputLength: height * (stride + 1) });
    assert.equal(inflated.length, height * (stride + 1));
    const data = Buffer.allocUnsafe(height * stride);
    for (let y = 0; y < height; y++) {
        const row = y * stride;
        const raw = y * (stride + 1);
        const filter = inflated[raw];
        assert.ok(filter <= 4);
        if (output) assert.equal(filter, 0, "exact encoder scanline filter");
        if (filter === 0) {
            inflated.copy(data, row, raw + 1, raw + 1 + stride);
            continue;
        }
        for (let x = 0; x < stride; x++) {
            const left = x >= channels ? data[row + x - channels] : 0;
            const above = y ? data[row + x - stride] : 0;
            const corner = x >= channels && y ? data[row + x - channels - stride] : 0;
            const predictors = [0, left, above, (left + above) >>> 1, paeth(left, above, corner)];
            data[row + x] = inflated[raw + x + 1] + predictors[filter];
        }
    }
    return { width, height, channels, data };
}

function compareMask(actual: Raster, reference: Raster, labels?: Raster) {
    assert.deepEqual([actual.width, actual.height], [reference.width, reference.height]);
    if (labels) assert.deepEqual([labels.width, labels.height], [reference.width, reference.height]);
    let intersect = 0;
    let union = 0;
    const groups: Record<number, { expected: number; retained: number }> = {};
    for (let pixel = 0; pixel < actual.width * actual.height; pixel++) {
        const actualForeground = actual.data[pixel * 4 + 3] >= 128;
        const referenceForeground = reference.data[pixel * reference.channels] !== 0;
        if (actualForeground && referenceForeground) intersect++;
        if (actualForeground || referenceForeground) union++;
        const group = labels?.data[pixel * labels.channels];
        if (group) {
            const count = groups[group] ??= { expected: 0, retained: 0 };
            count.expected++;
            if (actualForeground) count.retained++;
        }
    }
    assert.ok(union > 0, "nonempty mask union");
    return { intersect, union, iou: intersect / union, groups };
}

interface BrowserProbe {
    created: Array<{ name: string; url: string; kind?: WorkerType }>;
    terminated: string[];
    packet: Array<{ type: string; phase?: string; cleanup?: boolean; at: number; heap?: number }>;
    urls: string[];
    revoked: string[];
    holdCancel: boolean;
    releaseCancel: () => void;
}

declare global {
    interface Window { backgroundProbe: BrowserProbe }
}

async function observe(page: Page) {
    await page.addInitScript(() => {
        const queue: Array<() => void> = [];
        const probe: BrowserProbe = {
            created: [], terminated: [], packet: [], urls: [], revoked: [], holdCancel: false,
            releaseCancel() { probe.holdCancel = false; for (const send of queue.splice(0)) send(); },
        };
        window.backgroundProbe = probe;
        const OriginalWorker = window.Worker;
        window.Worker = class extends OriginalWorker {
            private readonly key: string;
            constructor(url: string | URL, options?: WorkerOptions) {
                super(url, options);
                this.key = String(probe.created.length + 1);
                probe.created.push({ name: this.key, url: String(url), kind: options?.type });
                this.addEventListener("message", ({ data }) => {
                    if (!data || typeof data.type !== "string") return;
                    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
                    probe.packet.push({ type: data.type, phase: data.phase, cleanup: data.cleanupAttested, at: performance.now(), heap: memory?.usedJSHeapSize });
                });
            }
            postMessage(message: unknown, transfer?: Transferable[] | StructuredSerializeOptions) {
                const send = () => {
                    if (Array.isArray(transfer)) super.postMessage(message, transfer);
                    else super.postMessage(message, transfer);
                };
                if (typeof message === "object" && message !== null && "type" in message && message.type === "cancel" && probe.holdCancel) {
                    queue.push(send);
                } else {
                    send();
                }
            }
            terminate() {
                probe.terminated.push(this.key);
                super.terminate();
            }
        };
        const createUrl = URL.createObjectURL.bind(URL);
        const revokeUrl = URL.revokeObjectURL.bind(URL);
        URL.createObjectURL = value => {
            const url = createUrl(value);
            probe.urls.push(url);
            return url;
        };
        URL.revokeObjectURL = url => {
            probe.revoked.push(url);
            revokeUrl(url);
        };
    });
}

async function openTool(page: Page) {
    await page.goto(toolPath);
    await waitForHydration(page);
    await expect(page.getByRole("heading", { name: "Background Remover", level: 1 })).toBeVisible();
}

async function selectFile(page: Page, filename: string) {
    await input(page).setInputFiles(filename);
    await expect(page.getByRole("img", { name: "Source image preview" })).toBeVisible();
    await expect(remove(page)).toBeEnabled();
}

async function processPng(page: Page, info: TestInfo, filename: string): Promise<Raster> {
    const started = Date.now();
    await remove(page).click();
    await expect(downloadLink(page)).toBeVisible({ timeout: 125_000 });
    const [download] = await Promise.all([page.waitForEvent("download"), downloadLink(page).press("Enter")]);
    expect(download.suggestedFilename()).toBe(filename);
    expect(await download.failure()).toBeNull();
    const data = await readFile(await download.path());
    await info.attach("png-download", {
        body: JSON.stringify({ filename, bytes: data.length, sha256: hash(data), elapsedThroughDownloadMs: Date.now() - started }),
        contentType: "application/json",
    });
    if (filename === "c01-isolated-background-removed.png") {
        const corrupt = Buffer.from(data);
        corrupt[29] ^= 1;
        expect(() => decodePng(corrupt, true)).toThrow(/IHDR CRC/);
    }
    return decodePng(data, true);
}

async function reportWorker(page: Page, info: TestInfo) {
    const result = await page.evaluate(() => {
        const { created, terminated, packet } = window.backgroundProbe;
        return { created, terminated, packet, crossOriginIsolated };
    });
    expect(result.crossOriginIsolated).toBe(false);
    expect(result.created.map(worker => worker.name)).toEqual(result.terminated);
    const origin = new URL(page.url()).origin;
    expect(result.created.every(worker => new URL(worker.url, origin).origin === origin)).toBe(true);
    await info.attach("worker-timing-and-heap", { body: JSON.stringify(result, null, 2), contentType: "application/json" });
    return result;
}

async function expectNoResult(page: Page) {
    await expect(downloadLink(page)).toHaveCount(0);
    await expect(page.getByRole("img", { name: "Image with background removed" })).toHaveCount(0);
}

async function navigateToImageCategory(page: Page) {
    const desktop = page.getByRole("button", { name: "Categories", exact: true });
    const menu = page.getByRole("button", { name: "Menu", exact: true });
    await (await desktop.isVisible() ? desktop : menu).click();
    await page.locator("[data-category-nav-list]").getByRole("link", { name: "Image Tools", exact: true }).click();
    await expect(page).toHaveURL(/\/category\/image$/);
}

test.use({ serviceWorkers: "block" });

test("C-R2 file picker paints the shared input role and keeps focus and validation", async ({ page }) => {
    await observe(page);
    await openTool(page);
    const picker = input(page);
    const appearance = page.getByRole("dialog", { name: "Appearance settings" });
    for (const [palette, mode, theme] of [
        ["Violet & Graphite", "Light", "light"],
        ["Violet & Graphite", "Dark", "dark"],
        ["One Dark", null, "onedark"],
    ] as const) {
        await page.getByRole("button", { name: "Themes", exact: true }).click();
        await expect(appearance).toBeVisible();
        await appearance.getByRole("radio", { name: palette, exact: palette === "One Dark" }).check();
        if (mode) await appearance.getByRole("radio", { name: mode, exact: true }).check();
        await page.keyboard.press("Escape");
        await expect(appearance).toBeHidden();
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        const color = await picker.evaluate(element => {
            const probe = document.createElement("span");
            probe.style.backgroundColor = "var(--input-bg)";
            element.parentElement!.append(probe);
            const result = {
                actual: getComputedStyle(element).backgroundColor,
                expected: getComputedStyle(probe).backgroundColor,
            };
            probe.remove();
            return result;
        });
        expect(color.actual, theme).toBe(color.expected);
        await picker.focus();
        await expect(picker).toBeFocused();
        await expect(picker).toHaveAccessibleDescription(/Up to 25 MiB, 12 megapixels, and 8,192 pixels/);
    }
    await picker.setInputFiles(fixture("c08-empty.png"));
    await expect(alert(page)).toHaveText("Choose a non-empty JPEG, PNG or WebP within the file limit.");
    await expect(remove(page)).toBeDisabled();
    await selectFile(page, fixture("c01-isolated.png"));
    await expect(alert(page)).toHaveCount(0);
    expect(await page.evaluate(() => window.backgroundProbe.created)).toEqual([]);
});

test("C-E2E01 native lazy worker, exact served assets and C01 known answer", async ({ page, context }, info) => {
    test.setTimeout(155_000);
    await observe(page);
    const requested: string[] = [];
    const responses: Response[] = [];
    const workerRequests: string[] = [];
    const runtimePath = (url: string) => new URL(url).pathname;
    context.on("request", request => {
        const url = request.url();
        if (vendor(url)) requested.push(url);
        if (runtimePath(url) === preparedWorkerUrl || /turbopack-worker/.test(url)) workerRequests.push(url);
    });
    context.on("response", response => {
        if (vendor(response.url()) || runtimePath(response.url()) === preparedWorkerUrl) responses.push(response);
    });
    for (const route of ["/", "/category/image", "/tool/image-resizer"]) {
        expect((await page.goto(route))?.ok()).toBe(true);
    }
    await openTool(page);
    await selectFile(page, fixture("c01-isolated.png"));
    expect(requested).toEqual([]);
    expect(workerRequests).toEqual([]);
    expect(await page.evaluate(() => window.backgroundProbe.created)).toEqual([]);
    const raster = await processPng(page, info, "c01-isolated-background-removed.png");
    const metrics = compareMask(raster, decodePng(await readFile(fixture("c01-isolated.ref.png"))));
    expect(metrics.iou).toBeGreaterThanOrEqual(0.98);
    await info.attach("C01-mask", { body: JSON.stringify(metrics), contentType: "application/json" });
    const worker = await reportWorker(page, info);
    expect(worker.created).toHaveLength(1);
    expect(worker.packet.map(packet => packet.phase).filter(Boolean)).toEqual(["decode", "initialize", "infer", "encode"]);
    expect(worker.packet.at(-1)).toMatchObject({ type: "result", cleanup: true });
    const origin = new URL(page.url()).origin;
    expect(worker.created[0]).toMatchObject({ url: preparedWorkerUrl, kind: "module" });
    expect(workerRequests).toEqual([origin + preparedWorkerUrl]);
    const workerResponse = responses.find(response => response.url() === origin + preparedWorkerUrl);
    expect(workerResponse?.ok(), "actual prepared worker response").toBe(true);
    const handler = await workerResponse!.headerValue("content-security-policy");
    expect(handler).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(handler).not.toContain("'unsafe-eval'");
    const workerContentType = await workerResponse!.headerValue("content-type");
    expect(workerContentType).toMatch(/^(application|text)\/javascript\b/);
    const workerCache = await workerResponse!.headerValue("cache-control");
    expect(workerCache).not.toMatch(/immutable/i);
    const workerBytes = await workerResponse!.body();
    expect(hash(workerBytes)).toBe("82bf1d150ab5a4d19a11b2886c0be9d139a33c3435614fe46c3733e526054546");
    expect(workerBytes.length).toBe(36_014);
    await info.attach("prepared-worker-response", { body: JSON.stringify({
        url: workerResponse!.url(), bytes: workerBytes.length, sha256: hash(workerBytes),
        contentType: workerContentType, cacheControl: workerCache, csp: handler,
    }), contentType: "application/json" });
    expect(new Set(requested)).toEqual(new Set([...assets.keys()].map(value => origin + value)));
    const inventory = [];
    for (const [asset, [bytes, sha256]] of assets) {
        const response = responses.find(item => item.url() === origin + asset);
        expect(response, asset).toBeDefined();
        expect(response?.ok(), asset).toBe(true);
        const data = await response!.body();
        expect(data.length, asset).toBe(bytes);
        expect(hash(data), asset).toBe(sha256);
        if (asset.endsWith(".wasm")) expect(await response!.headerValue("content-type")).toMatch(/^application\/wasm\b/);
        inventory.push({ asset, bytes, sha256, milliseconds: response!.request().timing().responseEnd });
    }
    await info.attach("actual-served-C-assets", { body: JSON.stringify(inventory, null, 2), contentType: "application/json" });
});

isolatedTest("C-R2 module resource failure terminates without engine startup or downloadable output", async ({ page, context }, info) => {
    await observe(page);
    const engines: string[] = [];
    context.on("request", request => { if (vendor(request.url())) engines.push(request.url()); });
    await openTool(page);
    await context.route(url => url.pathname === preparedWorkerUrl, route => route.fulfill({ status: 404, body: "" }));
    await selectFile(page, fixture("c01-isolated.png"));
    await remove(page).click();
    await expect(alert(page)).toHaveText("Processing was stopped. Reload this page before trying again.");
    await expectNoResult(page);
    const worker = await reportWorker(page, info);
    expect(worker.created).toEqual([{ name: "1", url: preparedWorkerUrl, kind: "module" }]);
    expect(worker.packet).toEqual([]);
    expect(engines).toEqual([]);
});

for (const { source, labels, minimum } of [
    { source: "c02-complex-bg", labels: false, minimum: 0.98 },
    { source: "c05-multi", labels: true, minimum: 0.98 },
    { source: "c04s-strands", labels: true, minimum: null },
]) {
    test(`C-E2E05 independent mask and labeled regions for ${source}`, async ({ page }, info) => {
        test.setTimeout(150_000);
        await observe(page);
        await openTool(page);
        await selectFile(page, fixture(`${source}.png`));
        const output = await processPng(page, info, `${source}-background-removed.png`);
        const reference = decodePng(await readFile(fixture(`${source}.ref.png`)));
        const regions = labels ? decodePng(await readFile(fixture(`${source}.label.png`))) : undefined;
        const metrics = compareMask(output, reference, regions);
        await info.attach(`${source}-mask-and-group-counts`, { body: JSON.stringify(metrics), contentType: "application/json" });
        if (minimum !== null) expect(metrics.iou).toBeGreaterThanOrEqual(minimum);
        if (source === "c05-multi") expect(Object.values(metrics.groups)).toHaveLength(3);
        if (source === "c04s-strands") {
            expect(Object.values(metrics.groups).map(group => group.expected).sort((a, b) => a - b)).toEqual([7_641, 34_664]);
            await expect(page.getByText(/Fine detail such as hair may be lost/)).toBeVisible();
        }
        await reportWorker(page, info);
    });
}

test("C-E2E03 transparent PNG preserves source canvas RGB and never raises alpha", async ({ page }, info) => {
    test.setTimeout(150_000);
    await observe(page);
    await openTool(page);
    const filename = "c06-transparent.png";
    await selectFile(page, fixture(filename));
    const { data: reference, width, height } = decodePng(await readFile(fixture(filename)));
    const sourceOracle = await page.getByRole("img", { name: "Source image preview" }).evaluate(async (image: HTMLImageElement) => {
        const source = await (await fetch(image.src)).blob();
        const bitmap = await createImageBitmap(source, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
        try {
            const surface = new OffscreenCanvas(bitmap.width, bitmap.height);
            const context = surface.getContext("2d", { willReadFrequently: true })!;
            context.drawImage(bitmap, 0, 0);
            const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
            const rgb = data.filter((_, index) => index % 4 !== 3);
            return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", rgb)), b => b.toString(16).padStart(2, "0")).join("");
        } finally { bitmap.close(); }
    });
    const output = await processPng(page, info, "c06-transparent-background-removed.png");
    expect([output.width, output.height]).toEqual([width, height]);
    expect(hash(output.data.filter((_, index) => index % 4 !== 3))).toBe(sourceOracle);
    let raised = 0;
    let transparent = 0;
    let semi = 0;
    for (let index = 3; index < output.data.length; index += 4) {
        if (output.data[index] > reference[index]) raised++;
        if (output.data[index] === 0) transparent++;
        if (output.data[index] > 0 && output.data[index] < 255) semi++;
    }
    expect(raised).toBe(0);
    expect(transparent).toBeGreaterThan(0);
    expect(semi).toBeGreaterThan(0);
    const resultUrl = await downloadLink(page).getAttribute("href");
    await selectFile(page, fixture("translucent-low-alpha.png"));
    await expectNoResult(page);
    expect(await page.evaluate(url => !!url && window.backgroundProbe.revoked.includes(url), resultUrl)).toBe(true);
    const sourceUrl = await page.getByRole("img", { name: "Source image preview" }).getAttribute("src");
    await page.getByRole("button", { name: "Reset", exact: true }).press("Enter");
    expect(await page.evaluate(url => !!url && window.backgroundProbe.revoked.includes(url), sourceUrl)).toBe(true);
    await expect(remove(page)).toBeDisabled();
    await reportWorker(page, info);
});

test("C-E2E02 authentic JPEG orientation and WebP decode, and invalid sources never start an engine", async ({ page, context }) => {
    await observe(page);
    const requests: string[] = [];
    context.on("request", request => { if (vendor(request.url())) requests.push(request.url()); });
    await openTool(page);
    for (const [name, dimensions] of [
        ["jpeg-orientation-6.jpg", "2 × 3 px"], ["opaque.webp", "4 × 3 px"], ["c09-4000x3000.png", "4000 × 3000 px"],
    ]) {
        await selectFile(page, fixture(name));
        await expect(page.getByText(dimensions, { exact: false })).toBeVisible();
    }
    for (const name of ["c08-empty.png", "c08-png-signature-junk.png", "c08-random.bin", "c08-truncated.jpg", "c09-6000x5000.png"]) {
        await input(page).setInputFiles(fixture(name));
        await expect(alert(page)).toBeVisible();
        await expect(remove(page)).toBeDisabled();
        await expectNoResult(page);
    }
    await input(page).setInputFiles({ name: "above-byte-boundary.png", mimeType: "image/png", buffer: Buffer.alloc(25 * 1024 * 1024 + 1) });
    await expect(alert(page)).toContainText("Choose a non-empty JPEG, PNG or WebP within the file limit.");
    await expect(remove(page)).toBeDisabled();
    await expect(page.getByRole("img", { name: "Source image preview" })).toHaveCount(0);
    expect(requests).toEqual([]);
    expect(await page.evaluate(() => window.backgroundProbe.created)).toEqual([]);
});

test("C-I04 desktop near-ceiling real operation releases its worker", async ({ page }, info) => {
    test.setTimeout(160_000);
    await observe(page);
    await openTool(page);
    await selectFile(page, fixture("c09-4000x3000.png"));
    const output = await processPng(page, info, "c09-4000x3000-background-removed.png");
    expect([output.width, output.height]).toEqual([4000, 3000]);
    const worker = await reportWorker(page, info);
    expect(worker.created).toHaveLength(1);
    expect(worker.packet.at(-1)).toMatchObject({ type: "result", cleanup: true });
});

test("C-I04 production desktop process resource envelope", async ({ page, context, browser }, info) => {
    const directory = process.env.BACKGROUND_R4_RESOURCE_DIR;
    test.skip(!directory, "Requires the dedicated Windows OS sampler");
    test.setTimeout(210_000);
    const marker = (event: string, detail?: unknown) => appendFile(path.join(directory!, "events.jsonl"),
        JSON.stringify({ event, wallMs: Date.now(), detail }) + "\n");

    await observe(page);
    const requested: string[] = [];
    context.on("request", request => {
        if (vendor(request.url()) || new URL(request.url()).pathname === preparedWorkerUrl) requested.push(request.url());
    });
    const closed: string[] = [];
    page.on("worker", worker => worker.on("close", () => closed.push(worker.url())));
    await openTool(page);
    await marker("browser-hydrated");
    await expect.poll(async () => access(path.join(directory!, "sampler-ready")).then(() => true, () => false),
        { timeout: 30_000 }).toBe(true);
    await marker("baseline-start", { browserVersion: browser.version() });
    await new Promise(resolve => setTimeout(resolve, 11_000));
    expect(requested).toEqual([]);
    expect(await page.evaluate(() => window.backgroundProbe.created)).toHaveLength(0);
    await marker("input-start");

    const filename = "c09-4000x3000.png";
    const source = decodePng(await readFile(fixture(filename)));
    await selectFile(page, fixture(filename));
    const sourceUrl = await page.getByRole("img", { name: "Source image preview" }).getAttribute("src");
    await marker("operation-start");
    const operationStarted = Date.now();
    const output = await processPng(page, info, "c09-4000x3000-background-removed.png");
    expect(Date.now() - operationStarted).toBeLessThanOrEqual(120_000);
    await marker("download-complete");
    expect([source.width, source.height, output.width, output.height]).toEqual([4000, 3000, 4000, 3000]);
    let raised = 0;
    let reduced = 0;
    for (let pixel = 0; pixel < source.width * source.height; pixel++) {
        const original = source.channels === 4 ? source.data[pixel * 4 + 3] : 255;
        const alpha = output.data[pixel * 4 + 3];
        if (alpha > original) raised++;
        if (alpha < original) reduced++;
    }
    expect(raised).toBe(0);
    expect(reduced).toBeGreaterThan(0);
    const workers = await reportWorker(page, info);
    expect(workers.created).toHaveLength(1);
    expect(workers.packet.map(packet => packet.phase).filter(Boolean)).toEqual(["decode", "initialize", "infer", "encode"]);
    expect(workers.packet.at(-1)).toMatchObject({ type: "result", cleanup: true });
    await expect.poll(() => closed.filter(url => new URL(url).pathname === preparedWorkerUrl)).toHaveLength(1);
    const resultUrl = await downloadLink(page).getAttribute("href");
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expectNoResult(page);
    await expect(remove(page)).toBeDisabled();
    expect(await page.evaluate(() => window.backgroundProbe.revoked)).toEqual(expect.arrayContaining([sourceUrl, resultUrl]));
    expect(new Set(requested.map(url => new URL(url).pathname))).toEqual(new Set([preparedWorkerUrl, ...assets.keys()]));
    await marker("cleanup-complete", { closed, raised, reduced });
    await new Promise(resolve => setTimeout(resolve, 61_000));
    await expectNoResult(page);
    expect(await page.evaluate(() => window.backgroundProbe.created)).toHaveLength(1);
    await marker("settled-end");
    await appendFile(path.join(directory!, "sampler-stop"), "");
    await expect.poll(async () => (await readFile(path.join(directory!, "samples.jsonl"), "utf8")).trimEnd().split("\n").at(-1),
        { timeout: 5_000 }).toContain('"event":"observer-stopped"');
});

test("C-E2E06 uniform black, gray and white use the real no-object path", async ({ page }, info) => {
    test.setTimeout(160_000);
    await observe(page);
    await openTool(page);
    for (const shade of ["black", "gray", "white"]) {
        await selectFile(page, fixture(`c07-${shade}.png`));
        await remove(page).click();
        await expect(page.getByRole("status").filter({ hasText: "No clear subject was found." })).toBeVisible({ timeout: 125_000 });
        await expect(alert(page)).toHaveCount(0);
        await expectNoResult(page);
    }
    const worker = await reportWorker(page, info);
    expect(worker.created).toHaveLength(3);
    expect(worker.packet.filter(packet => packet.type === "no-object")).toHaveLength(3);
});

for (const [parameter, checksum, filename] of [
    ["B3_C_LOW_CONTRAST_FIXTURE", "b8cd4c51c53163aaf237d06270696f202cb7630d55882c2cbf7ecfbee3c52f0f", "c-r1-low-contrast.png"],
    ["B3_C_PHOTO_FIXTURE", "4efa76df3662c193dc16d745f5c64e18b59426993d8cd1708e1fe432794695a7", "curly-hair-and-freckles-man.jpg"],
] as const) {
    test(`C-E2E05 admitted fixture ${filename}`, async ({ page }, info) => {
        test.setTimeout(160_000);
        const file = process.env[parameter] ?? fixture(`qualification/${filename}`);
        expect(path.basename(file)).toBe(filename);
        expect(hash(await readFile(file))).toBe(checksum);
        await observe(page);
        await openTool(page);
        let admitted = file;
        if (parameter === "B3_C_PHOTO_FIXTURE") {
            await input(page).setInputFiles(file);
            await expect(alert(page)).toHaveText("This image could not be decoded within the size limits. Try a smaller supported image.");
            await expect(remove(page)).toBeDisabled();
            await expectNoResult(page);
            expect(await page.evaluate(() => window.backgroundProbe.created)).toHaveLength(0);
            admitted = process.env.B3_C_PHOTO_WITHIN_LIMIT ?? fixture("qualification/curly-hair-and-freckles-man-within-limit.jpg");
            expect(hash(await readFile(admitted))).toBe("aa29255da40f41549e29cb89cac1fe8e1182d3668b5ab0c21fdfc58b3e6da49d");
        }
        await selectFile(page, admitted);
        const expected = await page.getByRole("img", { name: "Source image preview" }).evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight]);
        const raster = await processPng(page, info, path.basename(admitted).replace(/\.(png|jpg)$/, "-background-removed.png"));
        expect([raster.width, raster.height]).toEqual(expected);
        expect(raster.data.some((sample, index) => index % 4 === 3 && sample > 0)).toBe(true);
        expect(raster.data.some((sample, index) => index % 4 === 3 && sample === 0)).toBe(true);
        if (parameter === "B3_C_LOW_CONTRAST_FIXTURE") {
            const reference = await readFile(path.join(path.dirname(file), "c-r1-low-contrast.ref.png"));
            expect(hash(reference)).toBe("b79003c86450701d404c6d20965928e78492c99653fb9434bec4d92d68d05225");
            const metrics = compareMask(raster, decodePng(reference));
            await info.attach("low-contrast-reference-metrics", { body: JSON.stringify(metrics), contentType: "application/json" });
        }
        await expect(page.getByText(/edges may look soft/)).toBeVisible();
        await reportWorker(page, info);
    });
}

async function holdFirstModelRequest(context: BrowserContext) {
    const requested = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const origin = new URL(context.pages()[0].url()).origin;
    let first = true;
    await context.route(url => url.origin === origin && url.pathname === modelUrl, async route => {
        if (first) {
            first = false;
            requested.resolve();
            await release.promise;
        }
        await route.fallback();
    });
    return { requested: requested.promise, release: release.resolve };
}

test("C-E2E04 actual worker attests cancellation before replacement can run", async ({ page, context }, info) => {
    test.setTimeout(155_000);
    await observe(page);
    await openTool(page);
    const hold = await holdFirstModelRequest(context);
    await page.evaluate(() => { window.backgroundProbe.holdCancel = true; });
    try {
        await selectFile(page, fixture("c01-isolated.png"));
        await remove(page).click();
        await hold.requested;
        await expect(page.getByRole("progressbar")).toBeVisible();
        await page.getByRole("button", { name: "Cancel", exact: true }).press("Enter");
        await expect(page.getByRole("status").filter({ hasText: "Finishing the previous operation" })).toBeVisible();
        await expectNoResult(page);
        const replacement = "c05-multi.png";
        await input(page).setInputFiles(fixture(replacement));
        await expect(page.getByText(replacement, { exact: true })).toBeVisible();
        await expect(remove(page)).toBeDisabled();
        expect(await page.evaluate(() => window.backgroundProbe.created.length)).toBe(1);
        await page.evaluate(() => window.backgroundProbe.releaseCancel());
        await expect(remove(page)).toBeEnabled({ timeout: 12_000 });
        const first = await reportWorker(page, info);
        expect(first.packet.at(-1)).toMatchObject({ type: "drained", cleanup: true });
        await expectNoResult(page);
        hold.release();
        const result = await processPng(page, info, "c05-multi-background-removed.png");
        expect(compareMask(result, decodePng(await readFile(fixture("c05-multi.ref.png")))).iou).toBeGreaterThanOrEqual(0.98);
        expect((await reportWorker(page, info)).created).toHaveLength(2);
    } finally {
        hold.release();
    }
});

test("C-E2E04 lost cancellation attestation requires a fresh document beyond Reset and route remount", async ({ page, context }, info) => {
    test.setTimeout(155_000);
    await observe(page);
    await openTool(page);
    const hold = await holdFirstModelRequest(context);
    await page.evaluate(() => { window.backgroundProbe.holdCancel = true; });
    const documentMarker = await page.evaluate(() => performance.timeOrigin);
    try {
        await selectFile(page, fixture("c01-isolated.png"));
        await remove(page).click();
        await hold.requested;
        await page.getByRole("button", { name: "Cancel", exact: true }).click();
        await expect(page.getByRole("status").filter({ hasText: "Finishing the previous operation" })).toBeVisible();
        await expect(alert(page)).toHaveText("Processing was stopped. Reload this page before trying again.", { timeout: 13_000 });
        const worker = await reportWorker(page, info);
        expect(worker.created).toHaveLength(1);
        expect(worker.packet.some(packet => packet.cleanup)).toBe(false);
        await page.getByRole("button", { name: "Reset", exact: true }).click();
        await expect(alert(page)).toContainText("Reload this page");
        await expectNoResult(page);
        await navigateToImageCategory(page);
        await page.locator('main a[href="/tool/background-remover"]').click();
        await waitForHydration(page);
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentMarker);
        await expect(page.getByRole("main").getByRole("alert")).toHaveText("Processing was stopped. Reload this page before trying again.");
        await expect(remove(page)).toBeDisabled();
        await expectNoResult(page);
    } finally {
        hold.release();
    }
    await page.reload();
    await waitForHydration(page);
    expect(await page.evaluate(() => performance.timeOrigin)).not.toBe(documentMarker);
    await selectFile(page, fixture("c01-isolated.png"));
    await processPng(page, info, "c01-isolated-background-removed.png");
    expect((await reportWorker(page, info)).created).toHaveLength(1);
});

isolatedTest("C-E2E07 missing and altered exact runtime assets fail closed, then genuine operation recovers", async ({ page, context }, info) => {
    isolatedTest.setTimeout(160_000);
    await observe(page);
    const requested: string[] = [];
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    context.on("request", request => { if (vendor(request.url())) requested.push(request.url()); });
    await openTool(page);
    const origin = new URL(page.url()).origin;
    await selectFile(page, fixture("c01-isolated.png"));
    for (const target of assets.keys()) {
        const address = origin + target;
        const missing = (route: Route) => route.fulfill({ status: 404, body: "" });
        // The WASM loader can retry the same pinned URL via ArrayBuffer instantiation.
        await context.route(address, missing);
        try {
            await remove(page).click();
            await expect(alert(page)).toHaveText(/^(?:Required processing files couldn’t load\. Reload and try again\.|Background removal couldn’t start in this browser\. Reload and try again, or use a supported browser\.|The processing engine couldn’t be initialized\. Reload and try again\.)$/, { timeout: 125_000 });
            await expectNoResult(page);
        } finally {
            await context.unroute(address, missing);
        }
    }
    const beforeCorruption = requested.length;
    await context.route(origin + modelUrl, async route => {
        const response = await route.fetch({ maxRedirects: 0 });
        const bytes = await response.body();
        expect(hash(bytes)).toBe(assets.get(modelUrl)?.[1]);
        bytes[bytes.length - 1] ^= 1;
        await route.fulfill({ status: 200, contentType: "application/octet-stream", body: bytes });
    }, { times: 1 });
    await remove(page).click();
    await expect(alert(page)).toHaveText("Required processing files couldn’t load. Reload and try again.", { timeout: 125_000 });
    await expectNoResult(page);
    expect(requested.slice(beforeCorruption).some(url => url.endsWith(".wasm"))).toBe(false);
    await processPng(page, info, "c01-isolated-background-removed.png");
    await expect(alert(page)).toHaveCount(0);
    expect(new Set(requested)).toEqual(new Set([...assets.keys()].map(asset => origin + asset)));
    expect(errors).toEqual([]);
    expect((await reportWorker(page, info)).created).toHaveLength(6);
});

isolatedTest("C-E2E07 interrupted native model response fails closed and recovers", async ({ page, context }, info) => {
    const fixtureUrl = process.env.BACKGROUND_R3_BODY_FIXTURE;
    isolatedTest.skip(!fixtureUrl, "Requires the isolated same-origin partial-body fixture");
    isolatedTest.setTimeout(160_000);
    await observe(page);
    const requested: string[] = [];
    const interrupted: string[] = [];
    const pageErrors: string[] = [];
    context.on("request", request => { if (vendor(request.url())) requested.push(request.url()); });
    context.on("requestfailed", request => { if (request.url().endsWith(modelUrl)) interrupted.push(request.failure()?.errorText ?? ""); });
    page.on("pageerror", error => pageErrors.push(error.message));
    await openTool(page);
    const origin = new URL(page.url()).origin;
    const control = new URL(fixtureUrl!);
    expect(control.origin).toBe(origin);
    await selectFile(page, fixture("c01-isolated.png"));
    expect((await page.request.post(new URL("arm", control).href)).ok()).toBe(true);
    const started = Date.now();
    await remove(page).click();
    await expect(alert(page)).toHaveText("Required processing files couldn’t load. Reload and try again.", { timeout: 125_000 });
    const elapsedMs = Date.now() - started;
    const delivery = await (await page.request.post(new URL("result", control).href)).json();
    expect(delivery).toMatchObject({ path: modelUrl, status: 200, declaredBytes: 4_574_861, deliveredBytes: 4096, closed: true });
    await expect.poll(() => interrupted).toEqual(["net::ERR_CONTENT_LENGTH_MISMATCH"]);
    await expectNoResult(page);
    const first = await reportWorker(page, info);
    expect(first.created).toHaveLength(1);
    expect(first.packet.some(packet => packet.phase === "initialize")).toBe(true);
    expect(first.packet.some(packet => packet.phase === "infer" || packet.type === "result")).toBe(false);
    expect(new Set(requested)).toEqual(new Set([origin + modelUrl, origin + ortPath + "/ort.wasm.min.mjs"]));

    const recovered = await processPng(page, info, "c01-isolated-background-removed.png");
    const metrics = compareMask(recovered, decodePng(await readFile(fixture("c01-isolated.ref.png"))));
    expect(metrics.iou).toBeGreaterThanOrEqual(0.98);
    await expect(alert(page)).toHaveCount(0);
    expect(new Set(requested)).toEqual(new Set([...assets.keys()].map(asset => origin + asset)));
    expect(pageErrors).toEqual([]);
    const workers = await reportWorker(page, info);
    expect(workers.created).toHaveLength(2);
    expect(workers.packet.at(-1)).toMatchObject({ type: "result", cleanup: true });
    await info.attach("interrupted-model-response", { body: JSON.stringify({ delivery, elapsedMs, interrupted, metrics }), contentType: "application/json" });
});

test("C-E2E08 synthetic filename stays local through responsive keyboard download, reset and route exit", async ({ page, context }, info) => {
    test.setTimeout(150_000);
    await observe(page);
    const requests: { url: string; data: string }[] = [];
    const consoleText: string[] = [];
    const canary = "BG_LOCAL_PRIVATE_168d7a3";
    const filename = `${canary} <source>.png`;
    const bytes = await readFile(fixture("c01-isolated.png"));
    context.on("request", request => requests.push({ url: request.url(), data: request.postData() ?? "" }));
    page.on("console", message => consoleText.push(message.text()));
    await openTool(page);
    await expect(input(page)).toHaveAccessibleName("Choose image");
    await expect(input(page)).toHaveAccessibleDescription(/Up to 25 MiB, 12 megapixels, and 8,192 pixels/);
    await input(page).setInputFiles({ name: filename, mimeType: "image/png", buffer: bytes });
    await expect(page.getByText(filename, { exact: true })).toBeVisible();
    await expect(page.getByRole("img", { name: "Source image preview" })).toBeVisible();
    await remove(page).focus();
    await expect(remove(page)).toBeFocused();
    await remove(page).press("Enter");
    const link = downloadLink(page);
    await expect(link).toBeVisible({ timeout: 125_000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.locator('script[src*="adsbygoogle.js"], ins.adsbygoogle')).toHaveCount(0);
    const [download] = await Promise.all([page.waitForEvent("download"), link.press("Enter")]);
    expect((await readFile(await download.path())).length).toBeGreaterThan(0);
    const storageAndLocation = await page.evaluate(() => JSON.stringify({
        url: location.href, local: { ...localStorage }, session: { ...sessionStorage }, cookie: document.cookie,
    }));
    const composed = JSON.stringify({ requests, consoleText, storageAndLocation });
    expect(composed).not.toContain(canary);
    expect(composed).not.toContain(bytes.toString("base64"));
    const liveUrls = await page.evaluate(() => window.backgroundProbe.urls.slice());
    expect(liveUrls).toHaveLength(2);
    await navigateToImageCategory(page);
    await expect.poll(() => page.evaluate(urls => urls.every(url => window.backgroundProbe.revoked.includes(url)), liveUrls)).toBe(true);
    await reportWorker(page, info);
});
