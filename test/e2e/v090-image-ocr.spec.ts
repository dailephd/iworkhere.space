import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Page, TestInfo } from "@playwright/test";
import { expect, isolatedTest, test } from "./support/fixture";
import { waitForHydration } from "./support/hydration";
import { scoreOcrText } from "../../src/module/tool/image/imageOcr";
import reference from "../fixtures/image-ocr/reference.json";
import manifest from "../fixtures/image-ocr/manifest.json";

const tool = "/tool/image-to-text";
const workerPath = "/vendor/npm/tesseract.js@6.0.1/dist/worker.min.js";
const corePath = "/vendor/npm/tesseract.js-core@6.1.2/tesseract-core-simd-lstm.wasm.js";
const dataPath = "/vendor/assets/tessdata_fast/4.1.0/eng.traineddata";
const asset = [
    { path: workerPath, bytes: 111162, sha256: "38645599043239c0eb6db08a6504a92dcdc292200535f3e9339cd77c4443b842" },
    { path: corePath, bytes: 3954569, sha256: "9d7c43fb206dc9f48475228b46bf35f888fa9e6259da2e67d5a75c77049f2dc7" },
    { path: dataPath, bytes: 4113088, sha256: "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2" },
];
const fixtureDir = path.resolve("test/fixtures/image-ocr");
const picker = (page: Page) => page.getByLabel("Choose image", { exact: true });
const run = (page: Page) => page.getByRole("button", { name: "Recognize text", exact: true });
const cancel = (page: Page) => page.getByRole("button", { name: "Cancel", exact: true });
const reset = (page: Page) => page.getByRole("button", { name: "Reset", exact: true });
const output = (page: Page) => page.locator("[data-tool-ui] pre");
const alert = (page: Page) => page.locator("[data-tool-ui]").getByRole("alert");
const download = (page: Page) => page.getByRole("link", { name: "Download TXT", exact: true });
const copy = (page: Page) => page.getByRole("button", { name: "Copy", exact: true });
type FixtureId = (typeof manifest.file)[number]["id"];

interface WorkerPacket {
    action?: string;
    payload?: { image?: Uint8Array; options?: { rotateAuto?: boolean; logging?: boolean; cacheMethod?: string; gzip?: boolean }; langs?: string; oem?: number };
}

interface WorkerObservation {
    type: WorkerType;
    action: string[];
    termination: number;
    startMs: number;
    finishMs?: number;
    rawEnglish?: boolean;
    quiet?: boolean;
    oem?: number;
    rotate?: boolean;
    transfer?: number;
    pngSize?: number[];
    pixels?: number[];
    capturedResult?: boolean;
}

interface OcrObservation {
    worker: WorkerObservation[];
    holdResult: boolean;
    capturePixels: boolean;
    policy: string[];
    revoked: string[];
    clipboardWrite: string[];
}

interface OcrWindow extends Window {
    ocrObservation: OcrObservation;
}

async function instrument(page: Page) {
    await page.addInitScript(ocrWorker => {
        const host = window as unknown as OcrWindow;
        if (host.ocrObservation) return;
        const state: OcrObservation = { worker: [], holdResult: false, capturePixels: false, policy: [], revoked: [], clipboardWrite: [] };
        host.ocrObservation = state;
        document.addEventListener("securitypolicyviolation", event => state.policy.push(event.violatedDirective));
        const revoke = URL.revokeObjectURL;
        URL.revokeObjectURL = url => {
            revoke.call(URL, url);
            state.revoked.push(url);
        };
        const NativeWorker = window.Worker;
        window.Worker = class extends NativeWorker {
            private readonly observation: WorkerObservation | undefined;

            constructor(url: string | URL, option?: WorkerOptions) {
                super(url, option);
                if (new URL(url, location.href).pathname === ocrWorker) {
                    const entry: WorkerObservation = { type: option?.type ?? "classic", action: [], termination: 0, startMs: performance.now() };
                    this.observation = entry;
                    state.worker.push(entry);
                    this.addEventListener("message", (event: MessageEvent<{ action?: string; status?: string }>) => {
                        if (state.holdResult && event.data?.action === "recognize" && event.data.status === "resolve") {
                            entry.capturedResult = true;
                            event.stopImmediatePropagation();
                        }
                    });
                }
            }

            postMessage(message: WorkerPacket, transfer?: Transferable[] | StructuredSerializeOptions) {
                const entry = this.observation;
                if (entry && message.action) {
                    entry.action.push(message.action);
                    const data = message.payload;
                    if (message.action === "load") entry.quiet = data?.options?.logging === false;
                    if (message.action === "loadLanguage") entry.rawEnglish = data?.langs === "eng" && data?.options?.cacheMethod === "none" && data?.options?.gzip === false;
                    if (message.action === "initialize") entry.oem = data?.oem;
                    if (message.action === "recognize" && data?.image && data.image.length >= 24) {
                        const view = new DataView(data.image.buffer, data.image.byteOffset, data.image.byteLength);
                        entry.rotate = data.options?.rotateAuto;
                        entry.transfer = Array.isArray(transfer) ? transfer.length : transfer?.transfer?.length ?? 0;
                        entry.pngSize = [view.getUint32(0), view.getUint32(4), view.getUint32(16), view.getUint32(20)];
                        if (state.capturePixels) {
                            const bytes = Uint8Array.from(data.image);
                            void createImageBitmap(new Blob([bytes], { type: "image/png" })).then(bitmap => {
                                try {
                                    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
                                    const context = canvas.getContext("2d")!;
                                    context.drawImage(bitmap, 0, 0);
                                    entry.pixels = [...context.getImageData(0, 0, 1, 1).data, ...context.getImageData(15, 10, 1, 1).data];
                                } finally {
                                    bitmap.close();
                                }
                            });
                        }
                    }
                }
                if (Array.isArray(transfer)) super.postMessage(message, transfer);
                else super.postMessage(message, transfer);
            }

            terminate() {
                if (this.observation) {
                    this.observation.termination++;
                    this.observation.finishMs = performance.now();
                }
                super.terminate();
            }
        };
    }, workerPath);
}

const observed = (page: Page) => page.evaluate(() => (window as unknown as OcrWindow).ocrObservation);
const png = (width: number, height: number) => [0x89504e47, 0x0d0a1a0a, width, height];
const nativeCount = (page: Page) => page.workers().filter(worker => new URL(worker.url()).pathname === workerPath).length;
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

async function attach(info: TestInfo, name: string, data: unknown) {
    await info.attach(name, { body: JSON.stringify(data, null, 2), contentType: "application/json" });
}

async function open(page: Page) {
    await instrument(page);
    const response = await page.goto(tool);
    expect(response?.status()).toBe(200);
    await waitForHydration(page);
    await expect(page.getByRole("heading", { name: "Image to Text", exact: true })).toBeVisible();
    await expect(picker(page)).toBeVisible();
    await expect(run(page)).toBeDisabled();
    return response!;
}

async function choose(page: Page, id: FixtureId) {
    const fixture = manifest.file.find(value => value.id === id);
    if (!fixture) throw new Error(`Unlisted OCR fixture ${id}`);
    const file = path.join(fixtureDir, fixture.name);
    const bytes = await readFile(file);
    expect(bytes.length).toBe(fixture.bytes);
    expect(digest(bytes)).toBe(fixture.sha256);
    await picker(page).setInputFiles(file);
}

async function ready(page: Page, id: FixtureId) {
    await choose(page, id);
    await expect(run(page)).toBeEnabled();
}

async function processText(page: Page) {
    await run(page).press("Enter");
    await expect(output(page)).toBeVisible({ timeout: 130_000 });
    const value = await output(page).textContent();
    expect(value).toBeTruthy();
    await expect.poll(() => nativeCount(page)).toBe(0);
    return value!;
}

async function noExport(page: Page) {
    await expect(output(page)).toHaveCount(0);
    await expect(copy(page)).toHaveCount(0);
    await expect(download(page)).toHaveCount(0);
}

test("B-E2E01 real classic worker loads only admitted assets after valid explicit activation", async ({ page, context, request }, info) => {
    test.setTimeout(155_000);
    const observedRequest: { url: string; method: string; body: string | null }[] = [];
    context.on("request", value => {
        if (/tesseract|traineddata/i.test(value.url())) {
            observedRequest.push({ url: value.url(), method: value.method(), body: value.postData() });
        }
    });
    await instrument(page);
    for (const unrelated of ["/", "/discover", "/category/image", "/tool/image-resizer"]) {
        await page.goto(unrelated, { waitUntil: "networkidle" });
        await waitForHydration(page);
        expect(observedRequest).toEqual([]);
    }
    const response = await open(page);
    const origin = new URL(page.url()).origin;
    expect(await response.headerValue("content-security-policy")).toMatch(/'nonce-[A-Za-z0-9+/=]+'/);
    await expect(page.getByText("Recognize printed English text with automatic rotation. Your image stays in your browser.")).toBeVisible();
    await expect(page.locator("ins.adsbygoogle, script[src*='adsbygoogle.js']")).toHaveCount(0);
    const notice = page.getByRole("link", { name: "Read Tesseract and bundled software notices" });
    await expect(notice).toHaveAttribute("href", "/licenses/tesseract-6.0.1/NOTICE.md");
    const noticeResponse = await request.get("/licenses/tesseract-6.0.1/NOTICE.md");
    expect(noticeResponse.status()).toBe(200);
    expect(await noticeResponse.text()).toContain("This software is based in part on the work of the Independent JPEG Group.");
    await expect(page.getByRole("img", { name: "Selected source image preview" })).toHaveCount(0);
    await expect(page.getByRole("progressbar")).toHaveCount(0);
    await ready(page, "B01");
    await noExport(page);
    expect(observedRequest).toEqual([]);
    expect((await observed(page)).worker).toEqual([]);
    await processText(page);
    expect(observedRequest).toEqual(asset.map(value => ({ url: origin + value.path, method: "GET", body: null })));
    expect((await observed(page)).worker).toEqual([expect.objectContaining({
        type: "classic", action: ["load", "loadLanguage", "initialize", "recognize"], termination: 1,
        rawEnglish: true, quiet: true, oem: 1, rotate: true, transfer: 1, pngSize: png(1700, 420),
    })]);
    expect((await observed(page)).policy).toEqual([]);
    expect(await page.evaluate(() => crossOriginIsolated)).toBe(false);
    const served = [];
    for (const expected of asset) {
        const response = await request.get(expected.path);
        expect(response.status()).toBe(200);
        const body = await response.body();
        const actual = { path: expected.path, bytes: body.length, sha256: digest(body) };
        expect(actual).toEqual(expected);
        const csp = response.headers()["content-security-policy"];
        expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval'");
        expect(csp).not.toContain("'unsafe-eval'");
        served.push({ ...actual, csp });
    }
    await attach(info, "ocr-assets-and-native-worker", { served, worker: (await observed(page)).worker });
});

test("B-E2E02 independently scores B01/B02 and reports B03/B04/B05/B08 individually", async ({ page }, info) => {
    test.setTimeout(210_000);
    await open(page);
    expect(digest(await readFile(path.join(fixtureDir, "reference.json")))).toBe(manifest.referenceSha256);
    const measured = [];
    for (const id of ["B01", "B02", "B03", "B04", "B05", "B08"] as const) {
        await ready(page, id);
        const text = await processText(page);
        if (id === "B01" || id === "B02") expect(text.split("\n").filter(Boolean).length).toBeGreaterThan(1);
        const score = scoreOcrText(reference.fixture[id].line, text);
        const worker = (await observed(page)).worker.at(-1);
        expect(worker?.termination).toBe(1);
        expect(worker?.rotate).toBe(true);
        expect(worker?.pngSize).toEqual(id === "B08" ? png(2500, 1875) : png(reference.fixture[id].width, reference.fixture[id].height));
        if (id === "B08") await expect(page.getByText("Reduced from 6000 × 4500 px to 2500 × 1875 px for recognition.")).toBeVisible();
        else await expect(page.getByText(/^Reduced from/)).toHaveCount(0);
        measured.push({ id, ...score, worker });
        await attach(info, `ocr-accuracy-${id}`, measured.at(-1));
        await reset(page).click();
        await noExport(page);
    }
    const clean = measured.filter(value => value.id === "B01" || value.id === "B02");
    const cer = clean.reduce((sum, value) => sum + value.charEdits, 0) / clean.reduce((sum, value) => sum + value.refChars, 0);
    await attach(info, "ocr-clean-set-aggregate", { cer, measured });
    expect(cer).toBeLessThanOrEqual(0.02);
});

test("B-E2E02 blank text is a success and B07a–d refuse before workers; fresh input recovers", async ({ page }) => {
    test.setTimeout(155_000);
    await open(page);
    await ready(page, "B06");
    await run(page).click();
    await expect(page.getByRole("status").filter({ hasText: "No text found." })).toBeVisible({ timeout: 130_000 });
    await expect(alert(page)).toHaveCount(0);
    await noExport(page);
    await expect.poll(() => nativeCount(page)).toBe(0);
    expect((await observed(page)).worker.map(value => value.termination)).toEqual([1]);
    for (const id of ["B07a", "B07b", "B07c", "B07d"]) {
        await choose(page, id);
        await expect(alert(page)).toHaveText(/Choose a (?:JPEG, PNG or WebP the browser can open|nonempty image up to 25 MiB)\./);
        await expect(run(page)).toBeDisabled();
        await noExport(page);
        expect((await observed(page)).worker).toHaveLength(1);
    }
    await ready(page, "B01");
    expect(scoreOcrText(reference.fixture.B01.line, await processText(page)).cer).toBeLessThanOrEqual(0.02);
});

test("B-E2E03 B-E2E05 real UTF-8 download and clipboard remain local and Reset revokes result", async ({ page, context }, info) => {
    test.setTimeout(155_000);
    const wire: string[] = [];
    const diagnostics: string[] = [];
    const filename = "B3-OCR-Local-Name-8271.png";
    context.on("request", request => wire.push(`${request.url()} ${request.postData() ?? ""}`));
    page.on("console", message => diagnostics.push(message.text()));
    await open(page);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.evaluate(() => {
        const state = (window as unknown as OcrWindow).ocrObservation;
        const write = navigator.clipboard.writeText.bind(navigator.clipboard);
        navigator.clipboard.writeText = value => {
            state.clipboardWrite.push(value);
            return write(value);
        };
    });
    const storage = () => page.evaluate(async () => ({
        local: Object.entries(localStorage), session: Object.entries(sessionStorage),
        database: await indexedDB.databases(),
        cache: await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url))),
    }));
    const before = await storage();
    await picker(page).setInputFiles({ name: filename, mimeType: "image/png", buffer: await readFile(path.join(fixtureDir, "B02.png")) });
    await expect(page.getByText(filename, { exact: true })).toBeVisible();
    await expect(run(page)).toBeEnabled();
    await expect(picker(page)).toHaveAttribute("accept", "image/jpeg,image/png,image/webp");
    const result = await processText(page);
    expect(result).toContain("\n");
    expect(result).not.toContain("\r");
    await copy(page).press("Enter");
    await expect(page.getByRole("status").filter({ hasText: "Copied." })).toBeVisible();
    expect((await observed(page)).clipboardWrite).toEqual([result]);
    const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
    // The Windows clipboard represents the submitted LF boundaries as CRLF.
    expect(clipboardText.replaceAll("\r\n", "\n")).toBe(result);
    const url = (await download(page).getAttribute("href"))!;
    expect(url).toMatch(/^blob:/);
    const downloaded = page.waitForEvent("download");
    await download(page).press("Enter");
    const artifact = await downloaded;
    expect(artifact.suggestedFilename()).toBe("recognized-text.txt");
    expect(await readFile(await artifact.path())).toEqual(Buffer.from(result, "utf8"));
    await artifact.delete();
    await ready(page, "B01");
    await noExport(page);
    await expect(page.getByRole("status").filter({ hasText: "Copied." })).toHaveCount(0);
    expect((await observed(page)).revoked.filter(revoked => revoked === url)).toHaveLength(1);
    await reset(page).press("Enter");
    await expect(run(page)).toBeDisabled();
    const after = await storage();
    expect(after.database).toEqual(before.database);
    const target = [filename, encodeURIComponent(filename), reference.fixture.B02.line[0], encodeURIComponent(reference.fixture.B02.line[0])];
    const inspected = [JSON.stringify(after), page.url(), ...wire, ...diagnostics];
    for (const value of target) {
        expect(inspected.filter(entry => entry.includes(value))).toEqual([]);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await attach(info, "ocr-local-output-receipt", { bytes: Buffer.byteLength(result), encoding: "utf8", clipboard: "exact", database: after.database, cache: after.cache });
});

test("B-E2E03 transparent PNG/WebP are composited white without enlargement", async ({ page }) => {
    test.setTimeout(155_000);
    await open(page);
    await page.evaluate(() => { (window as unknown as OcrWindow).ocrObservation.capturePixels = true; });
    for (const type of ["image/png", "image/webp"]) {
        const buffer = Buffer.from(await page.evaluate(async mime => {
            const canvas = new OffscreenCanvas(40, 30);
            const context = canvas.getContext("2d")!;
            context.fillStyle = "#000";
            context.fillRect(10, 4, 12, 14);
            const file = await canvas.convertToBlob({ type: mime, quality: 1 });
            if (file.type !== mime) throw new Error("Fixture encoder did not supply requested MIME");
            return [...new Uint8Array(await file.arrayBuffer())];
        }, type));
        await picker(page).setInputFiles({ name: `transparent.${type.split("/")[1]}`, mimeType: type, buffer });
        await expect(run(page)).toBeEnabled();
        const previousRecognitions = (await observed(page)).worker.filter(worker => worker.action.includes("recognize")).length;
        await run(page).click();
        await expect.poll(async () => {
            const current = (await observed(page)).worker.filter(worker => worker.action.includes("recognize"))[previousRecognitions];
            return { pixels: current?.pixels, pngSize: current?.pngSize };
        }).toEqual({ pixels: [255, 255, 255, 255, 0, 0, 0, 255], pngSize: png(40, 30) });
        await expect(run(page)).toBeEnabled({ timeout: 130_000 });
        await expect(alert(page)).toHaveCount(0);
        await expect(page.getByText(/^Reduced from/)).toHaveCount(0);
        await reset(page).click();
    }
});

test("B-E2E03 oriented JPEG gets one dimension swap and a PNG of the accepted size", async ({ page }) => {
    test.setTimeout(155_000);
    await open(page);
    const image = await readFile(path.resolve("test/fixtures/exif-metadata/A04-o6-orientation-6.jpg"));
    expect(digest(image)).toBe("48b740d6c0c0ce7587b858a36d537f98af63e3522af2b47ae573c02d67ed4edf");
    await picker(page).setInputFiles({ name: "orientation-six.jpg", mimeType: "image/jpeg", buffer: image });
    await expect(run(page)).toBeEnabled();
    await expect(page.getByText(/Source: 32 × 64 px.*JPEG/)).toBeVisible();
    await run(page).click();
    await expect.poll(async () => (await observed(page)).worker.at(-1)?.pngSize, { timeout: 130_000 }).toEqual(png(32, 64));
    await expect.poll(() => nativeCount(page), { timeout: 130_000 }).toBe(0);
});

for (const fault of [
    { name: "missing worker", path: workerPath, status: 404, body: "", alert: /OCR could not start in this browser/i },
    { name: "missing core", path: corePath, status: 404, body: "", alert: /text engine could not load/i },
    { name: "missing language data", path: dataPath, status: 404, body: "", alert: /English language data could not load/i },
    { name: "corrupt core script", path: corePath, status: 200, body: "invalid javascript !!!", alert: /text engine could not/i },
    { name: "corrupt language data", path: dataPath, status: 200, body: "invalid training data", alert: /English (language data could not load|text engine could not initialize)/i },
] as const) {
    isolatedTest(`B-E2E04 ${fault.name} stops the worker and a new attempt recovers`, async ({ page, context }, info) => {
        isolatedTest.setTimeout(165_000);
        const faultRequest = (url: URL) => url.pathname === fault.path;
        const diagnostics: string[] = [];
        page.on("console", message => diagnostics.push(message.text()));
        await context.route(faultRequest, route => route.fulfill({
            status: fault.status, contentType: "text/javascript", body: fault.body, headers: { "Cache-Control": "no-store" },
        }));
        try {
            await open(page);
            await ready(page, "B01");
            const request = context.waitForEvent("request", { predicate: request => new URL(request.url()).pathname === fault.path, timeout: 130_000 });
            await run(page).click();
            await request;
            await expect(alert(page)).toHaveText(fault.alert, { timeout: 130_000 });
            await noExport(page);
            await expect.poll(() => nativeCount(page)).toBe(0);
            expect((await observed(page)).worker.map(value => value.termination)).toEqual([1]);
        } finally {
            await context.unroute(faultRequest);
            await attach(info, "ocr-deliberate-asset-fault-browser-diagnostic", { scope: fault.path, console: diagnostics });
        }
        await expect(run(page)).toBeEnabled();
        const result = await processText(page);
        expect(scoreOcrText(reference.fixture.B01.line, result).cer).toBeLessThanOrEqual(0.02);
        expect((await observed(page)).worker.map(value => value.termination)).toEqual([1, 1]);
    });
}

isolatedTest("B-E2E04 Cancel closes a stalled live initialization and recovery can produce text", async ({ page, context }) => {
    isolatedTest.setTimeout(155_000);
    const core = (url: URL) => url.pathname === corePath;
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    let entered!: () => void;
    const enteredCore = new Promise<void>(resolve => { entered = resolve; });
    await context.route(core, async route => {
        entered();
        await held;
        await route.abort().catch(() => undefined);
    });
    try {
        await open(page);
        await ready(page, "B01");
        await run(page).click();
        await enteredCore;
        const progress = page.getByRole("progressbar");
        await expect(progress).toHaveAccessibleName(/Loading text engine|Preparing text engine/);
        await cancel(page).press("Enter");
        await noExport(page);
        await expect(alert(page)).toHaveCount(0);
        await expect(run(page)).toBeEnabled();
        await expect.poll(() => nativeCount(page)).toBe(0);
        expect((await observed(page)).worker.map(value => value.termination)).toEqual([1]);
    } finally {
        release();
        await context.unroute(core);
    }
    expect(scoreOcrText(reference.fixture.B01.line, await processText(page)).cer).toBeLessThanOrEqual(0.02);
});

isolatedTest("B-E2E04 setup deadline expires with a stalled native worker and a safe retry control", async ({ page, context }, info) => {
    isolatedTest.setTimeout(155_000);
    const core = (url: URL) => url.pathname === corePath;
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    let reachedCore = false;
    await context.route(core, async route => {
        reachedCore = true;
        await held;
        await route.abort().catch(() => undefined);
    });
    try {
        await open(page);
        await ready(page, "B01");
        const started = await page.evaluate(() => performance.now());
        await run(page).click();
        await expect.poll(() => reachedCore, { timeout: 130_000 }).toBe(true);
        await expect(alert(page)).toHaveText("OCR setup did not finish. Reload or try again.", { timeout: 130_000 });
        const elapsed = (await page.evaluate(() => performance.now())) - started;
        expect(elapsed).toBeGreaterThanOrEqual(120_000);
        await noExport(page);
        await expect(run(page)).toBeEnabled();
        await expect.poll(() => nativeCount(page)).toBe(0);
        expect((await observed(page)).worker.map(value => value.termination)).toEqual([1]);
        await attach(info, "ocr-native-setup-deadline", { elapsed, worker: (await observed(page)).worker });
    } finally {
        release();
        await context.unroute(core);
    }
});

isolatedTest("B-E2E04 native recognition deadline stops a paused engine and retry succeeds", async ({ page, context }, info) => {
    isolatedTest.setTimeout(160_000);
    const workerSource = await readFile(path.resolve("public" + workerPath), "utf8");
    const marker = "O.Recognize(null)";
    const offset = workerSource.indexOf(marker);
    expect(offset).toBeGreaterThan(0);
    expect(workerSource.indexOf(marker, offset + 1)).toBe(-1);
    const lines = workerSource.slice(0, offset).split("\n");
    const session = await context.newCDPSession(page);
    let sequence = 0;
    let target: string | undefined;
    let paused: { at: number; functionName: string; line: number; column: number } | undefined;
    const pending = new Map<number, (value: unknown) => void>();
    session.on("Target.receivedMessageFromTarget", ({ message }) => {
        const packet = JSON.parse(message);
        if (packet.id) pending.get(packet.id)?.(packet);
        if (packet.method === "Debugger.paused") {
            const frame = packet.params.callFrames[0];
            paused = { at: Date.now(), functionName: frame.functionName, line: frame.location.lineNumber, column: frame.location.columnNumber };
        }
    });
    async function send(sessionId: string, method: string, params = {}) {
        const id = ++sequence;
        const result = new Promise<unknown>(resolve => pending.set(id, resolve));
        try {
            await session.send("Target.sendMessageToTarget", { sessionId, message: JSON.stringify({ id, method, params }) });
            return await result;
        } finally {
            pending.delete(id);
        }
    }
    try {
        await session.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: false });
        let configured: Promise<void> | undefined;
        session.on("Target.attachedToTarget", ({ sessionId, targetInfo }) => {
            if (targetInfo.type !== "worker") return;
            if (target) {
                void send(sessionId, "Runtime.runIfWaitingForDebugger");
                return;
            }
            target = sessionId;
            configured = (async () => {
                expect(new URL(targetInfo.url).pathname).toBe(workerPath);
                expect(await send(sessionId, "Debugger.enable")).toHaveProperty("result");
                expect(await send(sessionId, "Debugger.setBreakpointByUrl", {
                    url: targetInfo.url, lineNumber: lines.length - 1, columnNumber: lines.at(-1)!.length,
                })).toHaveProperty("result.breakpointId");
                expect(await send(sessionId, "Runtime.runIfWaitingForDebugger")).toHaveProperty("result");
            })();
            void configured.catch(() => undefined);
        });
        await open(page);
        await ready(page, "B01");
        await run(page).click();
        await expect.poll(() => Boolean(configured), { timeout: 20_000 }).toBe(true);
        await configured;
        await expect.poll(() => paused, { timeout: 30_000 }).toBeDefined();
        expect((await observed(page)).worker[0].action).toContain("recognize");
        const timeoutText = "Text recognition took too long. Try a smaller image.";
        await expect(alert(page)).toHaveText(timeoutText, { timeout: 130_000 });
        const elapsedSincePause = Date.now() - paused!.at;
        expect(elapsedSincePause).toBeGreaterThanOrEqual(110_000);
        expect(elapsedSincePause).toBeLessThan(130_000);
        await noExport(page);
        await expect.poll(() => nativeCount(page)).toBe(0);
        await expect(run(page)).toBeEnabled();
        expect((await observed(page)).worker.map(value => value.termination)).toEqual([1]);
        await session.send("Target.setAutoAttach", { autoAttach: false, waitForDebuggerOnStart: false, flatten: false });
        const recovered = await processText(page);
        expect((await observed(page)).worker.map(value => value.termination)).toEqual([1, 1]);
        await attach(info, "ocr-native-recognition-deadline", { paused, elapsedSincePause, timeoutText, recovered: Boolean(recovered), worker: (await observed(page)).worker });
    } finally {
        await session.detach();
    }
});

isolatedTest("B-E2E04 partial native asset response body times out and retry succeeds", async ({ page, request, providerIsolation }, info) => {
    isolatedTest.setTimeout(160_000);
    const fixture = process.env.OCR_STALL_FIXTURE_URL;
    isolatedTest.skip(!fixture, "Requires the task-owned streamed loopback fixture.");
    expect(new URL(fixture!).hostname).toBe("127.0.0.1");
    const control = async (state: string) => {
        const response = await request.post(new URL(state, fixture!).href);
        expect(response.ok()).toBe(true);
        return response.json();
    };
    try {
        await control("arm");
        await open(page);
        expect(new URL(page.url()).origin).toBe(new URL(fixture!).origin);
        await ready(page, "B01");
        const started = await page.evaluate(() => performance.now());
        await run(page).click();
        await expect.poll(async () => (await control("status")).bytes, { timeout: 30_000 }).toBe(4096);
        const delivery = await control("status");
        expect(delivery).toMatchObject({ path: corePath, status: 200, bytes: 4096, closed: false });
        expect(delivery.headers["content-length"]).toBe(String(asset[1].bytes));
        expect((await observed(page)).worker[0].action).not.toContain("recognize");
        await expect(alert(page)).toHaveText("OCR setup did not finish. Reload or try again.", { timeout: 130_000 });
        const elapsed = (await page.evaluate(() => performance.now())) - started;
        expect(elapsed).toBeGreaterThanOrEqual(120_000);
        expect(elapsed).toBeLessThan(130_000);
        await noExport(page);
        await expect.poll(() => nativeCount(page)).toBe(0);
        expect((await observed(page)).worker.map(value => value.termination)).toEqual([1]);
        await expect.poll(async () => (await control("status")).closed, { timeout: 5_000 }).toBe(true);
        const disposed = await control("status");
        await control("disarm");
        await expect(run(page)).toBeEnabled();
        const recovered = await processText(page);
        expect((await observed(page)).worker.map(value => value.termination)).toEqual([1, 1]);
        expect(providerIsolation.record).toEqual([]);
        await attach(info, "ocr-native-body-stall-deadline", { delivery, disposed, elapsed, recovered: Boolean(recovered), worker: (await observed(page)).worker });
    } finally {
        await control("disarm");
    }
});

test("B-E2E04 active recognition cannot publish after Cancel, replacement, Reset or exit", async ({ page }) => {
    test.setTimeout(180_000);
    await open(page);
    // Receive genuine native results but hold their delivery so each UI transition
    // is deterministic even on machines that finish recognition before the next click.
    await page.evaluate(() => { (window as unknown as OcrWindow).ocrObservation.holdResult = true; });
    const nativeRecognition = async () => {
        await run(page).click();
        await expect.poll(async () => (await observed(page)).worker.at(-1)?.action.at(-1), { timeout: 130_000 }).toBe("recognize");
        await expect(page.getByRole("progressbar")).toHaveAccessibleName(/Recognizing text/);
    };
    await ready(page, "B08");
    await nativeRecognition();
    await cancel(page).click();
    await noExport(page);
    await expect(run(page)).toBeEnabled();
    await expect.poll(() => nativeCount(page)).toBe(0);
    await ready(page, "B02");
    await nativeRecognition();
    await ready(page, "B01");
    await noExport(page);
    await expect.poll(() => nativeCount(page)).toBe(0);
    await nativeRecognition();
    await reset(page).click();
    await noExport(page);
    await expect(run(page)).toBeDisabled();
    await expect.poll(() => nativeCount(page)).toBe(0);
    expect((await observed(page)).worker.map(value => value.termination)).toEqual([1, 1, 1]);
    await ready(page, "B01");
    await nativeRecognition();
    const documentTimeOrigin = await page.evaluate(() => performance.timeOrigin);
    // The header uses client navigation so the worker observer survives the tool unmount.
    await page.getByRole("banner").getByRole("link", { name: "iworkhere.space", exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === "/");
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentTimeOrigin);
    await expect.poll(() => nativeCount(page)).toBe(0);
    await expect.poll(async () => (await observed(page)).worker.map(value => value.termination)).toEqual([1, 1, 1, 1]);
    await open(page);
    await ready(page, "B01");
    expect(scoreOcrText(reference.fixture.B01.line, await processText(page)).cer).toBeLessThanOrEqual(0.02);
});

isolatedTest("B-E2E06 real service-worker generation leaves cold offline OCR unavailable and caches no engine assets", async ({ context, page, request }, info) => {
    isolatedTest.setTimeout(165_000);
    const script = await (await request.get("/sw.js")).text();
    const generation = /^var GENERATION = "([0-9a-f]{32})";/m.exec(script)?.[1];
    expect(generation).toBeTruthy();
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    const response = await open(page);
    expect(await response.headerValue("x-offline-generation")).toBe(generation);
    const cached = () => page.evaluate(async () => {
        const names = await caches.keys();
        return Object.fromEntries(await Promise.all(names.map(async name => [name, (await (await caches.open(name)).keys()).map(request => new URL(request.url).pathname)])));
    });
    const idle = await cached();
    expect(Object.keys(idle)).toEqual([`iworkhere-shell-g1-${generation}`]);
    for (const value of asset) expect(Object.values(idle).flat()).not.toContain(value.path);
    await ready(page, "B01");
    await context.setOffline(true);
    try {
        await run(page).click();
        await expect(alert(page)).toHaveText(/OCR could not start in this browser|text engine could not load/i, { timeout: 130_000 });
        await noExport(page);
        await expect.poll(() => nativeCount(page)).toBe(0);
    } finally {
        await context.setOffline(false);
    }
    await processText(page);
    const warmed = await cached();
    for (const value of asset) expect(Object.values(warmed).flat()).not.toContain(value.path);
    await attach(info, "ocr-generation-cache-and-native-timing", { generation, idle, warmed, worker: (await observed(page)).worker });
});

function damagedCore(original: Buffer) {
    const source = original.toString("utf8");
    const match = /Ka="data:application\/octet-stream;base64,([A-Za-z0-9+/=]+)"/.exec(source);
    if (!match || !Buffer.from(source).equals(original)) throw new Error("Unexpected pinned core encoding");
    const originalWasm = Buffer.from(match[1], "base64");
    expect(originalWasm.subarray(0, 4).toString("hex")).toBe("0061736d");
    const altered = Buffer.from(originalWasm);
    altered[0] = 1;
    const replacement = altered.toString("base64");
    expect(replacement.length).toBe(match[1].length);
    expect(altered.subarray(1).equals(originalWasm.subarray(1))).toBe(true);
    const start = match.index + match[0].indexOf(match[1]);
    const mutated = source.slice(0, start) + replacement + source.slice(start + replacement.length);
    return { bytes: Buffer.from(mutated), originalWasm: digest(originalWasm), mutatedWasm: digest(altered), byteOffset: 0, decodedLength: altered.length };
}

isolatedTest("B-E2E04 embedded WASM magic corruption stops the native worker and recovers", async ({ page, context, request, providerIsolation, baseURL }, info) => {
    isolatedTest.setTimeout(160_000);
    const coreURL = new URL(corePath, baseURL).href;
    const response = await request.get(coreURL);
    const original = await response.body();
    expect(response.status()).toBe(200);
    expect(digest(original)).toBe(asset[1].sha256);
    const { bytes, ...receipt } = damagedCore(original);
    expect(digest(bytes)).toBe("396579798b0849f9aa6165f008b71baad092b60b2c1767992677fa9c8b673551");
    const diagnostic: string[] = [];
    page.on("console", message => diagnostic.push(message.text()));
    await context.route(coreURL, route => route.fulfill({ status: 200,
        contentType: "text/javascript", headers: { "cache-control": "no-store" }, body: bytes }), { times: 1 });
    await open(page);
    await ready(page, "B01");
    const delivered = context.waitForEvent("response", { predicate: item => item.url() === coreURL, timeout: 130_000 });
    const started = Date.now();
    await run(page).click();
    const nativeResponse = await delivered;
    expect(nativeResponse.status()).toBe(200);
    expect(digest(await nativeResponse.body())).toBe(digest(bytes));
    await expect(alert(page)).toHaveText(/OCR setup did not finish\. Reload or try again\.|The text engine could not load/i, { timeout: 130_000 });
    const elapsedMs = Date.now() - started;
    expect(elapsedMs).toBeLessThan(130_000);
    await noExport(page);
    await expect.poll(() => nativeCount(page)).toBe(0);
    const failure = (await observed(page)).worker;
    expect(failure.map(worker => worker.action)).toEqual([["load"]]);
    expect(failure.map(worker => worker.termination)).toEqual([1]);
    const result = await processText(page);
    expect(scoreOcrText(reference.fixture.B01.line, result).cer).toBeLessThanOrEqual(0.02);
    expect(providerIsolation.record).toEqual([]);
    await attach(info, "embedded-wasm-corruption", { ...receipt, coreURL, originalScript: digest(original), alteredScript: digest(bytes), elapsedMs, diagnostic, failure });
});

isolatedTest("B-E2E05 native vendor diagnostic canaries stay out of application surfaces", async ({ page, context, request, providerIsolation, baseURL }, info) => {
    isolatedTest.skip(process.env.OCR_R3_ENABLED_TRANSPORT !== "true", "Requires the enabled OCR diagnostic transport");
    isolatedTest.setTimeout(275_000);
    const warning = "B4R3_SYNTHETIC_NATIVE_PRINTERR_708533";
    const reject = "B4R3_SYNTHETIC_NATIVE_REJECT_344697";
    const pageErrors: Array<{ message: string; stack?: string }> = [];
    page.on("pageerror", error => pageErrors.push({ message: error.message, stack: error.stack }));
    const coreURL = new URL(corePath, baseURL).href;
    const original = await (await request.get(coreURL)).body();
    expect(digest(original)).toBe(asset[1].sha256);
    const print = "b.printErr||console.warn.bind(console)";
    const altered = damagedCore(original).bytes.toString("utf8");
    expect(altered.split(print)).toHaveLength(2);
    const warningCore = altered.replace(print, 'b.printErr||((message)=>console.warn("B4R3_SYNTHETIC_NATIVE_PRINTERR_708533",message))');
    const rejectCore = original.toString("utf8") + '\nthrow new Error("B4R3_SYNTHETIC_NATIVE_REJECT_344697");\n';
    const requests: string[] = [];
    const diagnostics: Array<{text: string; url: string}> = [];
    const transport: unknown[] = [];
    const logs: unknown[] = [];
    page.on("console", message => diagnostics.push({ text: message.text(), url: message.location().url }));
    context.on("request", outgoing => requests.push(outgoing.url() + "\n" + (outgoing.postData() ?? "")));
    await page.route("**/api/metric", async route => {
        transport.push(route.request().postDataJSON());
        await route.fulfill({ status: 204 });
    });
    await page.route("**/api/log", async route => {
        logs.push(route.request().postDataJSON());
        await route.fulfill({ status: 204 });
    });
    await page.addInitScript(({ path, needle }) => {
        const record: string[] = [];
        Object.defineProperty(window, "__ocrR2Rejects", { value: record });
        const NativeWorker = window.Worker;
        window.Worker = class extends NativeWorker {
            constructor(url: string | URL, options?: WorkerOptions) {
                super(url, options);
                if (new URL(url, location.href).pathname === path) {
                    this.addEventListener("message", event => {
                        const value = event.data;
                        if (value?.action === "load" && value.status === "reject" &&
                            typeof value.data === "string" && value.data.includes(needle)) record.push(value.data);
                    });
                }
            }
        };
    }, { path: workerPath, needle: reject });
    await open(page);
    await expect.poll(() => transport).toContainEqual(expect.objectContaining({ event: "tool_opened", pathname: tool,
        prop: { toolId: "image-to-text", slug: "image-to-text" } }));
    await ready(page, "B01");
    const beforeDatabases = await page.evaluate(() => indexedDB.databases());
    const writeCount = await page.evaluate(() => {
        const state = (window as unknown as OcrWindow).ocrObservation;
        const write = navigator.clipboard.writeText.bind(navigator.clipboard);
        navigator.clipboard.writeText = value => {
            state.clipboardWrite.push(value);
            return write(value);
        };
        return state.clipboardWrite.length;
    });
    const faultSurfaces: string[] = [];
    for (const [script, failure] of [[rejectCore, /text engine could not load/i], [warningCore, /OCR setup did not finish|text engine could not load/i]] as const) {
        await context.route(coreURL, route => route.fulfill({ status: 200, contentType: "text/javascript", body: script }), { times: 1 });
        await run(page).click();
        await expect(alert(page)).toHaveText(failure, { timeout: 130_000 });
        await noExport(page);
        await expect(page.getByRole("status").filter({ hasText: "Copied." })).toHaveCount(0);
        faultSurfaces.push(await page.locator("[data-tool-ui]").innerText());
        await expect.poll(() => nativeCount(page)).toBe(0);
        await expect(run(page)).toBeEnabled();
    }
    const nativeReject = await page.evaluate(() => (window as unknown as { __ocrR2Rejects: string[] }).__ocrR2Rejects);
    expect(nativeReject).toHaveLength(1);
    const warningEvents = diagnostics.filter(item => item.text.includes(warning));
    expect(warningEvents.length).toBeGreaterThan(0);
    expect(warningEvents.every(item => item.url === coreURL)).toBe(true);
    expect(diagnostics.filter(item => item.text.includes(reject))).toEqual([]);
    const safeFailure = await alert(page).innerText();
    expect((await observed(page)).worker.map(worker => worker.termination)).toEqual([1, 1]);
    const result = await processText(page);
    expect((await observed(page)).clipboardWrite).toHaveLength(writeCount);
    await expect.poll(() => transport).toContainEqual(expect.objectContaining({ event: "tool_execution_succeeded", pathname: tool,
        prop: { toolId: "image-to-text", slug: "image-to-text" } }));
    // The browser also surfaces this exact worker compile failure on the page event channel.
    expect(pageErrors).toEqual([{
        message: "Aborted(CompileError: WebAssembly.instantiate(): expected magic word 00 61 73 6d, found 01 61 73 6d @+0). Build with -sASSERTIONS for more info.",
        stack: expect.stringContaining(`at p (${coreURL}:14:224)`),
    }]);
    const persistence = await page.evaluate(async () => {
        const names = await caches.keys();
        const cached = await Promise.all(names.map(async name => [name, (await (await caches.open(name)).keys()).map(key => key.url)]));
        return { location: location.href, local: { ...localStorage }, session: { ...sessionStorage }, db: await indexedDB.databases(), cached };
    });
    expect(persistence.db).toEqual(beforeDatabases);
    for (const marker of [warning, reject]) {
        expect(JSON.stringify({ safeFailure, faultSurfaces, result, persistence, requests, transport, logs })).not.toContain(marker);
    }
    expect(providerIsolation.record).toEqual([]);
    await attach(info, "native-vendor-canary-observations", { warningEvents, nativeReject, transport, logs, safeFailure, persistence });
});

