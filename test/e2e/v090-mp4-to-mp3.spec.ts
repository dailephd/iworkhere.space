import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFile, readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { Page, TestInfo } from "@playwright/test";
import { isolatedTest as test, expect } from "./support/fixture";
import { waitForHydration } from "./support/hydration";
import { nativeMediaOracle } from "./support/nativeMediaOracle";

const route = "/tool/mp4-to-mp3";
const engineRoot = "/vendor/assets/ffmpeg-reduced/5.1.11-lame3.100/";
const engineAssets = [
    { name: "ffmpeg-core.js", size: 80_262, sha256: "96d84279c31375bcc5fcce1270c19a644755ef80283a612679715d580dd65a1b" },
    { name: "ffmpeg-core.wasm", size: 1_334_764, sha256: "4f88e6199feabd70b4e96f4f06b1f8db56568d326cfed3b355ad560c7585c8b6" },
];
const fixtureDirectory = path.resolve("test/fixtures/mp4-to-mp3");
const privateDirectory = process.env.B3_D_FIXTURE_DIRECTORY ?? path.join(fixtureDirectory, "qualification");
const privateDigest = {
    "D08-25mib.mp4": "083375b2e77041ec81c2b9153ac505913f4bc4d9b9a14411043a854b102bdb9f",
    "D09-long-lowbitrate.mp4": "0e6941f10048913d89c132db874082b12d6411d8d1e3de677247036b01aff517",
    "near-ceiling.mp4": "965d21f6f7074cde8f67f16656388ca091ae2b2bbed45df960367d24bd4833bd",
} as const;
const runFile = promisify(execFile);
const rate = 44_100;
const downloadLink = (page: Page) => page.getByRole("link", { name: "Download MP3", exact: true });
const picker = (page: Page) => page.getByLabel("Choose MP4 file", { exact: true });
const convert = (page: Page) => page.getByRole("button", { name: "Convert", exact: true });

function digest(bytes: Buffer) {
    return createHash("sha256").update(bytes).digest("hex");
}

async function fixture(name: string) {
    if (!Object.hasOwn(privateDigest, name)) return path.join(fixtureDirectory, name);
    const filename = path.join(privateDirectory, name);
    expect(digest(await readFile(filename)), name).toBe(privateDigest[name as keyof typeof privateDigest]);
    return filename;
}

async function openTool(page: Page) {
    await page.goto(route);
    await waitForHydration(page);
    await expect(picker(page)).toBeVisible();
}

function observe(page: Page) {
    const assetRequests: string[] = [];
    const outbound: string[] = [];
    const logs: string[] = [];
    let workers = 0;
    let closed = 0;
    page.context().on("request", request => {
        outbound.push(request.url() + "\n" + (request.postData() ?? ""));
        if (/ffmpeg|\.wasm(?:\?|$)/i.test(request.url())) assetRequests.push(request.url());
    });
    page.on("console", message => logs.push(message.text()));
    page.on("pageerror", error => logs.push(error.message));
    page.on("worker", worker => {
        workers++;
        worker.on("close", () => closed++);
    });
    return { assetRequests, outbound, logs, workers: () => workers, closed: () => closed };
}

interface ProbeResult {
    streams: { codec_type: string; codec_name: string; channels: number; sample_rate: string; bit_rate: string; duration?: string; tags?: Record<string, string> }[];
    format: { format_name: string; tags?: Record<string, string> };
    chapters: unknown[];
}

async function probe(filename: string): Promise<ProbeResult> {
    const ffprobe = await nativeMediaOracle("ffprobe");
    const { stdout } = await runFile(ffprobe,
        ["-v", "error", "-show_streams", "-show_chapters", "-show_format", "-of", "json", filename],
        { timeout: 15_000, windowsHide: true });
    return JSON.parse(stdout) as ProbeResult;
}

function scanFrames(data: Buffer, channels: number) {
    let frames = 0;
    let lastOffset = 0;
    for (let i = 0; i < data.length;) {
        if (i + 4 > data.length) throw new Error("Partial MP3 frame header");
        const header = data.readUInt32BE(i);
        if (header >>> 21 !== 0x7ff || ((header >>> 19) & 3) !== 3 || ((header >>> 17) & 3) !== 1 ||
            ((header >>> 12) & 15) !== 11 || ((header >>> 10) & 3) !== 0 ||
            (((header >>> 6) & 3) === 3 ? 1 : 2) !== channels) {
            throw new Error("Unexpected MPEG-1 Layer III frame, rate, bitrate or channels");
        }
        const bytes = 626 + ((header >>> 9) & 1);
        if (i + bytes > data.length) throw new Error("Partial MP3 frame");
        lastOffset = i;
        frames++;
        i += bytes;
    }
    const info = channels === 1 ? 21 : 36;
    if (data.toString("ascii", info, info + 4) !== "Info" || data.readUInt32BE(info + 4) !== 15 ||
        data.readUInt32BE(info + 8) + 1 !== frames || data.readUInt32BE(info + 12) !== data.length) {
        throw new Error("Info frame count or byte count disagrees with the download");
    }
    expect(data.toString("ascii", info + 120, info + 129)).toBe("Lavc59.37");
    const delayPadding = data.readUIntBE(info + 141, 3);
    return { frames, lastOffset, samples: (frames - 1) * 1152 - (delayPadding >>> 12) - (delayPadding & 0xfff) };
}

async function decode(filename: string) {
    const ffmpeg = await nativeMediaOracle("ffmpeg");
    return new Promise<{ bytes: number; head: Buffer }>((resolve, reject) => {
        const child = spawn(ffmpeg, ["-hide_banner", "-nostdin", "-v", "error", "-xerror", "-err_detect", "explode",
            "-threads", "1", "-i", filename, "-map", "0:a:0", "-f", "s16le", "-acodec", "pcm_s16le", "pipe:1"],
        { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
        const head = Buffer.alloc(44_100 * 4);
        let bytes = 0;
        let diagnostics = "";
        const deadline = setTimeout(() => child.kill(), 30_000);
        child.stdout.on("data", (chunk: Buffer) => {
            if (bytes < head.length) chunk.copy(head, bytes, 0, Math.min(chunk.length, head.length - bytes));
            bytes += chunk.length;
        });
        child.stderr.on("data", (chunk: Buffer) => { diagnostics = (diagnostics + chunk.toString()).slice(-1000); });
        child.on("error", reject);
        child.on("close", (code, signal) => {
            clearTimeout(deadline);
            if (code === 0) resolve({ bytes, head });
            else reject(new Error(`Native full MP3 decode failed (${code ?? signal}): ${diagnostics}`));
        });
    });
}

function tone(pcm: Buffer, channels: number, channel: number, frequency: number): number {
    let real = 0;
    let imaginary = 0;
    // An integer number of seconds is unnecessary because the alternative tones are far apart.
    for (let i = 5000; i < 13000; i++) {
        const value = pcm.readInt16LE((i * channels + channel) * 2) / 32768;
        const phase = (2 * Math.PI * frequency * i) / rate;
        real += value * Math.cos(phase);
        imaginary += value * Math.sin(phase);
    }
    return Math.hypot(real, imaginary);
}

async function downloadMp3(page: Page, info: TestInfo) {
    await expect(downloadLink(page)).toHaveCount(1, { timeout: 182_000 });
    await expect(downloadLink(page)).toHaveAttribute("href", /^blob:/);
    const pending = page.waitForEvent("download");
    await downloadLink(page).click();
    const download = await pending;
    expect(download.suggestedFilename()).toBe("converted.mp3");
    const filename = info.outputPath("converted.mp3");
    await download.saveAs(filename);
    return filename;
}

test("D-I03 serves only the authenticated production media assets", async ({ request }) => {
    for (const asset of engineAssets) {
        const response = await request.get(engineRoot + asset.name);
        expect(response.status()).toBe(200);
        expect(response.headers()["content-type"]).toMatch(asset.name.endsWith(".wasm") ? /application\/wasm/ : /javascript/);
        expect(response.headers()["content-security-policy"]).toContain("'wasm-unsafe-eval'");
        const bytes = await response.body();
        expect(bytes.length).toBe(asset.size);
        expect(digest(bytes)).toBe(asset.sha256);
    }
});

const conversionCases = [
    { id: "D01", name: "D01-aac-short.mp4", seconds: 5, channels: 2, tones: [440, 440] },
    { id: "D03", name: "D03-two-audio.mp4", seconds: 4, channels: 2, tones: [440, 440] },
    { id: "D04", name: "D04-mono.mp4", seconds: 8, channels: 1, tones: [523.25] },
    { id: "D05", name: "D05-stereo.mp4", seconds: 10, channels: 2, tones: [440, 880] },
    { id: "D09", name: "D09-long-lowbitrate.mp4", seconds: 1200, channels: 1, tones: [330] },
    { id: "D10", name: "D10-surround51.mp4", seconds: 6, channels: 2, tones: [440, 440] },
    { id: "near-ceiling", name: "near-ceiling.mp4", seconds: 58.816, channels: 2, tones: [330, 330] },
];

for (const item of conversionCases) {
    test(`D-E2E01/02/05 ${item.id} native selected audio, verified download and worker cleanup`, async ({ page }, info) => {
        test.setTimeout(225_000);
        const witness = observe(page);
        await openTool(page);
        expect(witness.assetRequests).toEqual([]);
        expect(witness.workers()).toBe(0);
        const input = await fixture(item.name);
        const source = await probe(input);
        const audio = source.streams.filter(stream => stream.codec_type === "audio");
        expect(audio[0]?.codec_name).toBe("aac");
        expect(Math.abs(Number(audio[0].duration) - item.seconds)).toBeLessThanOrEqual(0.001);
        if (item.id === "D03") {
            expect(audio).toHaveLength(2);
            expect(Number(audio[1].duration)).toBeCloseTo(6, 2);
        }
        if (item.id === "D10") expect(audio[0].channels).toBe(6);
        const canary = "b3-d-local-only-a9c129";
        if (item.id === "D01") {
            await picker(page).setInputFiles({ name: `${canary}-<literal>.mp4`, mimeType: "video/mp4", buffer: await readFile(input) });
            await expect(page.getByText(`${canary}-<literal>.mp4`, { exact: true })).toBeVisible();
        } else {
            await picker(page).setInputFiles(input);
        }
        expect(witness.assetRequests).toEqual([]);
        const started = performance.now();
        if (item.id === "D01") {
            await convert(page).focus();
            await convert(page).press("Enter");
        } else {
            await convert(page).click();
        }
        const output = await downloadMp3(page, info);
        const wallMs = performance.now() - started;
        await expect.poll(witness.closed).toBe(1);
        expect(witness.workers()).toBe(1);
        expect([...new Set(witness.assetRequests)].sort()).toEqual(engineAssets.map(asset => new URL(engineRoot + asset.name, page.url()).href).sort());
        const bytes = await readFile(output);
        expect(bytes.length).toBeLessThanOrEqual(32 * 1024 * 1024);
        const frame = scanFrames(bytes, item.channels);
        if (item.id === "D01") {
            expect(() => scanFrames(bytes.subarray(0, frame.lastOffset), item.channels)).toThrow(/count/);
        }
        const description = await probe(output);
        expect(description.streams).toHaveLength(1);
        expect(description.streams[0]).toMatchObject({ codec_type: "audio", codec_name: "mp3", channels: item.channels, sample_rate: "44100", bit_rate: "192000" });
        // ffprobe exposes the fixed Info encoder field for the admitted stereo frames only.
        expect(description.streams[0].tags ?? {}).toEqual(item.channels === 1 ? {} : { encoder: "Lavc59.37" });
        expect(description.format).toMatchObject({ format_name: "mp3" });
        expect(description.format.tags ?? {}).toEqual({});
        expect(description.chapters).toEqual([]);
        const decoded = await decode(output);
        expect(decoded.bytes / (2 * item.channels)).toBe(frame.samples);
        const discrepancyMs = Math.abs(frame.samples / rate - item.seconds) * 1000;
        expect(discrepancyMs).toBeLessThanOrEqual(100);
        const energies = item.tones.map((hz, channel) => ({
            target: tone(decoded.head, item.channels, channel, hz),
            alternate: tone(decoded.head, item.channels, channel, hz === 440 ? 880 : 440),
        }));
        for (const energy of energies) expect(energy.target).toBeGreaterThan(Math.max(20, 10 * energy.alternate));
        if (item.id === "D10") expect(energies[0].target / energies[1].target).toBeCloseTo(1, 1);
        expect([...witness.outbound, ...witness.logs, page.url()].join("\n")).not.toContain(canary);
        const storage = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
        expect(storage).not.toContain(canary);
        await info.attach("native-media-proof", {
            body: JSON.stringify({ wallMs, discrepancyMs, energies, closedWorkers: witness.closed(), assets: witness.assetRequests, ...frame,
                source: { duration: audio[0].duration, channels: audio[0].channels }, bytes: bytes.length, sha256: digest(bytes) }),
            contentType: "application/json",
        });
    });
}

test("D-E2E01/02 refuses unsupported, incomplete and oversized sources before any engine request", async ({ page }) => {
    test.setTimeout(70_000);
    const witness = observe(page);
    await openTool(page);
    for (const [name, message] of [
        ["D02-no-audio.mp4", /no audio stream/i],
        ["D06a-truncated-no-moov.mp4", /complete supported MP4/i],
        ["D06b-truncated-faststart.mp4", /complete supported MP4|first audio stream cannot/i],
        ["D07-unknown-audio-codec.mp4", /first audio stream must use AAC/i],
        ["DS1-hls-playlist-named-mp4.mp4", /complete supported MP4/i],
        ["D08-25mib.mp4", /up to 25 MiB/i],
    ] as const) {
        await picker(page).setInputFiles(await fixture(name));
        if (!name.startsWith("D08")) await convert(page).click();
        await expect(page.getByRole("alert").filter({ hasText: message }), name).toBeVisible();
        await expect(downloadLink(page)).toHaveCount(0);
        expect(witness.assetRequests, name).toEqual([]);
        expect(witness.workers(), name).toBe(0);
        await page.getByRole("button", { name: "Reset", exact: true }).click();
    }
    const broken = await readFile(await fixture("D01-aac-short.mp4"));
    for (let offset = broken.indexOf("stco"); offset >= 0; offset = broken.indexOf("stco", offset + 4)) {
        broken.writeUInt32BE(broken.length + 64, offset + 12);
    }
    await picker(page).setInputFiles({ name: "invalid-sample-coverage.mp4", mimeType: "video/mp4", buffer: broken });
    await convert(page).click();
    await expect(page.getByRole("alert").filter({ hasText: /complete supported MP4|first audio stream cannot/i })).toBeVisible();
    await expect(downloadLink(page)).toHaveCount(0);
    expect(witness.assetRequests).toEqual([]);
    expect(witness.workers()).toBe(0);
});

test("D-E2E01/03 resets after blocked and substituted production assets and then converts", async ({ createIsolatedContext, baseURL }, info) => {
    test.setTimeout(85_000);
    const context = await createIsolatedContext({ serviceWorkers: "block", viewport: info.project.use.viewport, baseURL });
    const page = await context.newPage();
    const witness = observe(page);
    await openTool(page);
    const input = await fixture("D01-aac-short.mp4");
    const binding = new URL(engineRoot + "ffmpeg-core.js", page.url()).href;
    const wasm = new URL(engineRoot + "ffmpeg-core.wasm", page.url()).href;
    await context.route(binding, request => request.abort());
    await picker(page).setInputFiles(input);
    await convert(page).click();
    await expect(page.getByRole("alert").filter({ hasText: /converter could not start/i })).toBeVisible();
    await expect(downloadLink(page)).toHaveCount(0);
    await expect.poll(witness.closed).toBe(1);
    await context.unroute(binding);
    await context.route(wasm, request => request.fulfill({ contentType: "application/wasm", body: Buffer.alloc(1_334_764) }));
    await convert(page).click();
    await expect(page.getByRole("alert").filter({ hasText: /converter could not start/i })).toBeVisible();
    await expect(downloadLink(page)).toHaveCount(0);
    await expect.poll(witness.closed).toBe(2);
    await context.unroute(wasm);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(convert(page)).toBeDisabled();
    await picker(page).setInputFiles(input);
    await convert(page).click();
    await downloadMp3(page, info);
    await expect.poll(witness.closed).toBe(3);
});

test("D-E2E03/04 terminates a native worker on cancel, replacement, deadline and route exit", async ({ createIsolatedContext, baseURL }, info) => {
    test.setTimeout(100_000);
    const context = await createIsolatedContext({ serviceWorkers: "block", viewport: info.project.use.viewport, baseURL });
    const page = await context.newPage();
    const witness = observe(page);
    await openTool(page);
    await page.clock.install();
    const binding = new URL(engineRoot + "ffmpeg-core.js", page.url()).href;
    const input = await fixture("D01-aac-short.mp4");
    for (const [index, action] of ["cancel", "replacement", "timeout", "exit"].entries()) {
        let release!: () => void;
        const held = new Promise<void>(resolve => { release = resolve; });
        await context.route(binding, async request => {
            await held;
            await request.abort().catch(() => undefined);
        });
        try {
            await picker(page).setInputFiles(input);
            const started = page.waitForEvent("worker");
            await convert(page).click();
            await started;
            await expect(page.getByRole("progressbar", { name: "Conversion progress" })).toBeVisible();
            if (action === "cancel") {
                await page.getByRole("button", { name: "Cancel", exact: true }).click();
                await expect(picker(page)).toBeFocused();
            } else if (action === "replacement") {
                await picker(page).setInputFiles(await fixture("D04-mono.mp4"));
            } else if (action === "timeout") {
                await page.clock.fastForward(180_001);
                await expect(page.getByRole("alert").filter({ hasText: /conversion took too long/i })).toBeVisible();
            } else {
                await page.goto("/category/media");
            }
            await expect(downloadLink(page)).toHaveCount(0);
            await expect.poll(witness.closed).toBe(index + 1);
        } finally {
            release();
            await context.unroute(binding);
        }
    }
    await openTool(page);
    await picker(page).setInputFiles(input);
    await convert(page).click();
    await downloadMp3(page, info);
    await expect.poll(witness.closed).toBe(5);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(downloadLink(page)).toHaveCount(0);
    await expect(convert(page)).toBeDisabled();
});

test("B4-R3 D-E2E03 terminates active native encoding and withdraws prior output", async ({ page }, info) => {
    test.setTimeout(100_000);
    const witness = observe(page);
    await page.addInitScript(() => {
        const events: { progress: number[]; revoked: string[] } = { progress: [], revoked: [] };
        Object.defineProperty(window, "mediaLifecycle", { value: events });
        const NativeWorker = window.Worker;
        window.Worker = class extends NativeWorker {
            constructor(url: string | URL, options?: WorkerOptions) {
                super(url, options);
                this.addEventListener("message", ({ data }) => {
                    if (data?.status === "progress" && typeof data.fraction === "number") {
                        events.progress.push(data.fraction);
                    }
                });
            }
        };
        const revoke = URL.revokeObjectURL.bind(URL);
        URL.revokeObjectURL = url => {
            events.revoked.push(url);
            revoke(url);
        };
    });
    const events = () => page.evaluate(() => Reflect.get(window, "mediaLifecycle") as { progress: number[]; revoked: string[] });
    const short = await fixture("D01-aac-short.mp4");
    const long = await fixture("D09-long-lowbitrate.mp4");
    await openTool(page);
    await picker(page).setInputFiles(short);
    await convert(page).click();
    await expect(downloadLink(page)).toBeVisible();
    const priorUrl = await downloadLink(page).getAttribute("href");
    expect(priorUrl).toMatch(/^blob:/);
    await picker(page).setInputFiles(long);
    await expect(downloadLink(page)).toHaveCount(0);
    expect((await events()).revoked).toContain(priorUrl);

    for (const action of ["Cancel", "replacement", "Reset", "exit"]) {
        await picker(page).setInputFiles(long);
        const before = (await events()).progress.length;
        const closed = witness.closed();
        await convert(page).click();
        // 0.25 is sent by the real worker only after the engine loaded and its native probe agreed.
        await expect.poll(async () => (await events()).progress.slice(before), { intervals: [20, 50, 100] }).toContain(0.25);
        expect((await events()).progress.slice(before)).not.toContain(0.85);
        if (action === "exit") {
            await page.goto("/category/media", { waitUntil: "commit" });
        } else if (action === "replacement") {
            await picker(page).setInputFiles(short);
        } else {
            await page.getByRole("button", { name: action, exact: true }).click();
        }
        await expect.poll(witness.closed).toBe(closed + 1);
        await expect(downloadLink(page)).toHaveCount(0);
        if (action !== "exit") {
            expect((await events()).progress.slice(before)).not.toContain(0.85);
        }
    }
    await openTool(page);
    await picker(page).setInputFiles(short);
    await convert(page).click();
    const output = await downloadMp3(page, info);
    const frames = scanFrames(await readFile(output), 2);
    expect(Math.abs(frames.samples / rate - 5)).toBeLessThanOrEqual(0.1);
});

test("B4-R3 D-E2E05 contains a native worker boundary fault in enabled transport", async ({ page, context }, info) => {
    test.skip(process.env.MEDIA_R3_ENABLED_TRANSPORT !== "true", "Requires the retained enabled telemetry build");
    const witness = observe(page);
    const canary = "media-r3-native-metadata-36ac587";
    const faults: string[] = [];
    const transport: unknown[] = [];
    const appLogs: unknown[] = [];
    let injected = 0;
    const chunk = "/_next/static/chunks/2t222ei66rcj1.js";
    const nativeCall = "s.dEncode(w.channels)";
    await page.route("**/api/metric", async intercepted => {
        transport.push(intercepted.request().postDataJSON());
        await intercepted.fulfill({ status: 204 });
    });
    await page.route("**/api/log", async intercepted => {
        appLogs.push(intercepted.request().postDataJSON());
        await intercepted.fulfill({ status: 204 });
    });
    page.on("console", message => {
        if (new URL(message.location().url || "about:blank").pathname === chunk
            && message.type() === "debug" && message.text() === canary) faults.push(message.text());
    });
    await context.route("**" + chunk, async intercepted => {
        const response = await intercepted.fetch({ maxRedirects: 0 });
        const original = await response.body();
        expect(digest(original)).toBe("f0677bc943098a5ae97deef347eb4123ee650f44f6ef39f3dbd8695e2c06ef8a");
        const script = original.toString("utf8");
        expect(script.split(nativeCall)).toHaveLength(2);
        const fault = '(()=>{const status=s.dEncode(w.channels);if(status!==0)return status;const fault=new Error("media-r3-native-metadata-36ac587");console.debug(fault.message);throw fault;})()';
        injected++;
        await intercepted.fulfill({ response, body: script.replace(nativeCall, fault) });
    }, { times: 1 });
    await openTool(page);
    const input = await fixture("D01-aac-short.mp4");
    await picker(page).setInputFiles(input);
    await convert(page).click();
    await expect(page.getByRole("alert").filter({ hasText: "Conversion did not finish. Try a complete MP4 with AAC audio." })).toBeVisible();
    expect(injected).toBe(1);
    await expect.poll(() => faults).toEqual([canary]);
    await expect(downloadLink(page)).toHaveCount(0);
    await expect.poll(witness.closed).toBe(1);
    expect(JSON.stringify(transport)).not.toContain('"tool_execution_succeeded"');

    await convert(page).click();
    const result = await downloadMp3(page, info);
    expect(Math.abs(scanFrames(await readFile(result), 2).samples / rate - 5)).toBeLessThanOrEqual(0.1);
    await expect.poll(witness.closed).toBe(2);
    await expect.poll(() => JSON.stringify(transport)).toContain('"tool_execution_succeeded"');
    await expect.poll(() => JSON.stringify(transport)).toContain('"mp4-to-mp3"');
    const browserState = await page.evaluate(() => JSON.stringify([location.href, localStorage, sessionStorage, document.body.innerText]));
    expect(JSON.stringify([browserState, witness.outbound, transport, appLogs])).not.toContain(canary);
    expect(witness.logs.filter(log => log.includes(canary))).toEqual([canary]);
    await info.attach("media-worker-boundary", {
        body: JSON.stringify({ injected, faults, closed: witness.closed(), transport, appLogs }),
        contentType: "application/json",
    });
});

test("B4-R4 D-E2E04 measures the native twenty-minute MP3 resource envelope", async ({ page }, info) => {
    const evidence = process.env.MEDIA_R4_RESOURCE_DIRECTORY;
    test.skip(!evidence, "Requires the dedicated desktop process sampler");
    if (!evidence) return;
    test.setTimeout(290_000);
    const marker = (phase: string) => appendFile(path.join(evidence, "browser-phases.jsonl"), JSON.stringify({ phase, timestampMs: Date.now() }) + "\n");
    const witness = observe(page);
    page.on("worker", worker => {
        void marker("worker-created");
        worker.on("close", () => { void marker("worker-closed"); });
    });
    const input = await fixture("D09-long-lowbitrate.mp4");
    const source = await probe(input);
    const firstAudio = source.streams.find(stream => stream.codec_type === "audio");
    expect(firstAudio).toMatchObject({ codec_name: "aac", channels: 1 });
    expect(Number(firstAudio?.duration)).toBe(1200);
    const browserVersion = page.context().browser()?.version();
    await page.addInitScript(() => {
        const revoked: string[] = [];
        Object.defineProperty(window, "mediaR4RevokedUrls", { value: revoked });
        const original = URL.revokeObjectURL.bind(URL);
        URL.revokeObjectURL = url => { revoked.push(url); original(url); };
    });
    await openTool(page);
    await marker("sampler-request");
    await expect.poll(() => readFile(path.join(evidence, "sampler-ready.txt"), "utf8").catch(() => ""), { timeout: 20_000 }).toContain("ready");
    expect(witness.workers()).toBe(0);
    expect(witness.assetRequests).toEqual([]);
    await marker("baseline-start");
    await new Promise(resolve => setTimeout(resolve, 12_000));
    expect(witness.workers()).toBe(0);
    expect(witness.assetRequests).toEqual([]);
    await marker("input-start");
    await picker(page).setInputFiles(input);
    expect(witness.assetRequests).toEqual([]);
    await marker("convert-start");
    const started = performance.now();
    await convert(page).click();
    const output = await downloadMp3(page, info);
    const wallMs = performance.now() - started;
    await marker("download-complete");
    expect(wallMs).toBeLessThanOrEqual(180_000);
    await expect.poll(witness.closed).toBe(1);
    expect(witness.workers()).toBe(1);
    expect([...new Set(witness.assetRequests)].sort()).toEqual(engineAssets.map(asset => new URL(engineRoot + asset.name, page.url()).href).sort());

    const bytes = await readFile(output);
    expect(bytes.length).toBeLessThanOrEqual(32 * 1024 * 1024);
    const frame = scanFrames(bytes, 1);
    const description = await probe(output);
    expect(description.streams).toHaveLength(1);
    expect(description.streams[0]).toMatchObject({ codec_type: "audio", codec_name: "mp3", channels: 1, sample_rate: "44100", bit_rate: "192000" });
    expect(description.streams[0].tags ?? {}).toEqual({});
    expect(description.format.tags ?? {}).toEqual({});
    expect(description.chapters).toEqual([]);
    const decoded = await decode(output);
    expect(decoded.bytes / 2).toBe(frame.samples);
    const discrepancyMs = Math.abs(frame.samples / rate - 1200) * 1000;
    expect(discrepancyMs).toBeLessThanOrEqual(100);
    expect(tone(decoded.head, 1, 0, 330)).toBeGreaterThan(Math.max(20, 10 * tone(decoded.head, 1, 0, 440)));

    const href = await downloadLink(page).getAttribute("href");
    expect(href).toMatch(/^blob:/);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(downloadLink(page)).toHaveCount(0);
    await expect(convert(page)).toBeDisabled();
    expect(await page.evaluate(() => Reflect.get(window, "mediaR4RevokedUrls") as string[])).toContain(href);
    await marker("settle-start");
    await new Promise(resolve => setTimeout(resolve, 60_500));
    expect(witness.closed()).toBe(1);
    expect(page.isClosed()).toBe(false);
    await marker("settle-end");
    await expect.poll(() => readFile(path.join(evidence, "sampler-closed.txt"), "utf8").catch(() => ""), { timeout: 15_000 }).toContain("closed");
    await info.attach("desktop-native-media-proof", {
        body: JSON.stringify({ browserVersion, wallMs, discrepancyMs, assets: witness.assetRequests, workers: witness.workers(), closed: witness.closed(),
            source: { duration: firstAudio?.duration, channels: firstAudio?.channels }, bytes: bytes.length, sha256: digest(bytes), ...frame }),
        contentType: "application/json",
    });
});
