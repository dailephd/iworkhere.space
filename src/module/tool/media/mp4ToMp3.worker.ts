import {
    inspectMp3, MAX_MP3_BYTES, predictMp3Limit, selectFirstAudio, selectMp3Encoding, verifyMp3Duration,
    type FirstAudio, type Mp4FailureCode,
} from "./mp4ToMp3";
import { readMp4PacketId, readMp4WorkerRequest, type Mp4WorkerResponse } from "./mp4ToMp3.workerType";

const assetBase = "/vendor/assets/ffmpeg-reduced/5.1.11-lame3.100/";
const glueName = "ffmpeg-core.js";
const wasmName = "ffmpeg-core.wasm";
const sourceName = "input.mp4";
const resultName = "output.mp3";

export interface ReducedMp4Engine {
    FS: {
        writeFile(path: string, bytes: Uint8Array): void;
        readdir(path: string): string[];
        analyzePath(path: string): { exists: boolean };
        stat(path: string): { size: number };
        readFile(path: string): Uint8Array;
        unlink(path: string): void;
    };
    _d_probe(): number;
    dEncode(channels: 1 | 2): number;
}
interface FactoryOption { locateFile(name: string): string; print(line: string): void; printErr(line: string): void }
interface FactoryModule { default(options: FactoryOption): Promise<ReducedMp4Engine> }
export interface Mp4AssetEnvironment {
    origin: string;
    fetch(url: string, options: RequestInit): Promise<Response>;
    digest(bytes: ArrayBuffer): Promise<string>;
    importFactory(url: string): Promise<FactoryModule>;
}
export interface ReducedEngineBinding { load(capture: (line: string) => void): Promise<ReducedMp4Engine> }
export interface ApprovedMp4Port { postMessage(packet: Mp4WorkerResponse, transfer?: Transferable[]): void }

async function verifyAsset(environment: Mp4AssetEnvironment, name: string, size: number, sha256: string): Promise<string> {
    const url = new URL(assetBase + name, environment.origin).href;
    const response = await environment.fetch(url, { credentials: "same-origin", redirect: "error" });
    if (!response.ok || response.redirected || response.url !== url || !response.body) throw new Error("asset");
    const reader = response.body.getReader();
    const bytes = new Uint8Array(size);
    let written = 0;
    let finished = false;
    try {
        for (;;) {
            const next = await reader.read();
            if (next.done) { finished = true; break; }
            if (next.value.length > bytes.length - written) throw new Error("asset");
            bytes.set(next.value, written);
            written += next.value.length;
        }
    } finally {
        try { if (!finished) await reader.cancel(); }
        finally { reader.releaseLock(); }
    }
    if (written !== size || (await environment.digest(bytes.buffer)).toLowerCase() !== sha256) throw new Error("asset");
    return url;
}

export async function loadReducedMp4Engine(environment: Mp4AssetEnvironment, capture: (line: string) => void): Promise<ReducedMp4Engine> {
    const glue = await verifyAsset(environment, glueName, 80262, "96d84279c31375bcc5fcce1270c19a644755ef80283a612679715d580dd65a1b");
    const wasm = await verifyAsset(environment, wasmName, 1334764, "4f88e6199feabd70b4e96f4f06b1f8db56568d326cfed3b355ad560c7585c8b6");
    const factory = await environment.importFactory(glue);
    return factory.default({
        locateFile(name) {
            if (name !== wasmName) throw new Error("asset");
            return wasm;
        },
        print: capture,
        printErr: () => undefined,
    });
}

// The authenticated native probe writes exactly one line in this fixed order.
const probePattern = /^\{"streamIndex":(\d{1,2}),"rate":(\d{1,6}),"channels":(\d{1,2}),"durationTicks":"(\d{1,19})","timeBaseNum":(\d{1,10}),"timeBaseDen":(\d{1,10}),"sampleTableFrames":"(\d{1,19})"\}$/;

function nativeProbeAgrees(match: RegExpExecArray, audio: FirstAudio): boolean {
    const [, index, rate, channels, ticks, scaleNumerator, scaleDenominator, frames] = match;
    if (Number(index) !== audio.globalStreamIndex || Number(rate) !== audio.inputHz ||
        Number(channels) !== audio.inputChannels || BigInt(frames) !== BigInt(audio.sampleCount)) return false;
    const denominator = BigInt(scaleDenominator);
    const numerator = BigInt(ticks) * BigInt(scaleNumerator);
    if (denominator === BigInt(0) || numerator <= BigInt(0)) return false;
    const delta = numerator * audio.timeScale - audio.ticks * denominator;
    const scaled = delta * BigInt(10_000);
    const limit = BigInt(11) * denominator * audio.timeScale;
    return scaled >= -limit && scaled <= limit;
}

class WorkerRefusal extends Error {
    constructor(readonly code: Mp4FailureCode) { super(code); }
}

function cleanOwnedFiles(engine: ReducedMp4Engine, baseline: string | undefined): boolean {
    let cleaned = true;
    for (const name of [sourceName, resultName]) {
        try { if (engine.FS.analyzePath(name).exists) engine.FS.unlink(name); }
        catch { cleaned = false; }
    }
    try { return cleaned && JSON.stringify(engine.FS.readdir("/").slice().sort()) === baseline; }
    catch { return false; }
}

export function createMp4WorkerHandler(binding: ReducedEngineBinding, port: ApprovedMp4Port): (value: unknown) => Promise<void> {
    let consumed = false;
    return async value => {
        if (consumed) return;
        consumed = true;
        const id = readMp4PacketId(value);
        if (id === null) return;
        const fail = (code: Mp4FailureCode) => port.postMessage({ id, status: "error", code });
        const request = readMp4WorkerRequest(value);
        if (!request) return fail("protocol");
        const input = new Uint8Array(request.input);
        const audio = selectFirstAudio(input);
        if (!audio.ok) return fail(audio.code);
        const estimate = predictMp3Limit(audio.value);
        if (!estimate.ok) return fail(estimate.code);
        const encoding = selectMp3Encoding(audio.value);
        let phase: Mp4FailureCode = "engine-load";
        let engine: ReducedMp4Engine | undefined;
        let baseline: string | undefined;
        let probePhase = false;
        let probeReply: RegExpExecArray | undefined;
        let duplicateProbe = false;
        let response: Mp4WorkerResponse;
        try {
            port.postMessage({ id, status: "progress", fraction: 0 });
            engine = await binding.load(line => {
                if (!probePhase || typeof line !== "string" || line.length > 256) return;
                const match = probePattern.exec(line);
                if (!match) return;
                if (probeReply) duplicateProbe = true;
                else probeReply = match;
            });
            phase = "engine-run";
            baseline = JSON.stringify(engine.FS.readdir("/").slice().sort());
            if (engine.FS.analyzePath(sourceName).exists || engine.FS.analyzePath(resultName).exists) throw new WorkerRefusal("engine-run");
            engine.FS.writeFile(sourceName, input);
            probePhase = true;
            const probeStatus = engine._d_probe();
            probePhase = false;
            if (probeStatus !== 0 || !probeReply || duplicateProbe || !nativeProbeAgrees(probeReply, audio.value)) {
                throw new WorkerRefusal("invalid-audio");
            }
            port.postMessage({ id, status: "progress", fraction: 0.25 });
            if (engine.dEncode(encoding.channels) !== 0) throw new WorkerRefusal("engine-run");
            phase = "read-output";
            port.postMessage({ id, status: "progress", fraction: 0.85 });
            if (!engine.FS.analyzePath(resultName).exists) throw new WorkerRefusal("read-output");
            const size = engine.FS.stat(resultName).size;
            if (!Number.isSafeInteger(size) || size < 0) throw new WorkerRefusal("read-output");
            if (size === 0) throw new WorkerRefusal("invalid-output");
            if (size > MAX_MP3_BYTES) throw new WorkerRefusal("output-limit");
            const bytes = engine.FS.readFile(resultName);
            if (!(bytes instanceof Uint8Array)) throw new WorkerRefusal("read-output");
            if (bytes.byteLength !== size) throw new WorkerRefusal("invalid-output");
            phase = "invalid-output";
            const inspected = inspectMp3(bytes, encoding);
            if (!inspected.ok) throw new WorkerRefusal(inspected.code);
            const { ticks, timeScale } = audio.value;
            const proof = { ticks, timeScale, encodedSamples: inspected.value.encodedSamples };
            if (!verifyMp3Duration(inspected.value, audio.value, proof).ok) throw new WorkerRefusal("invalid-output");
            const output = new Uint8Array(size);
            output.set(bytes);
            response = { id, status: "success", output: output.buffer, encoding, proof };
        } catch (error) {
            response = { id, status: "error", code: error instanceof WorkerRefusal ? error.code : phase };
        } finally {
            probePhase = false;
            probeReply = undefined;
        }
        if (engine && !cleanOwnedFiles(engine, baseline)) return fail("engine-run");
        port.postMessage(response, response.status === "success" ? [response.output] : undefined);
    };
}

interface Mp4WorkerScope extends ApprovedMp4Port {
    location: Location;
    onmessage: ((event: MessageEvent) => void) | null;
}

// Match the other tool workers. Turbopack folds away a typeof window check in this entry.
if (typeof self !== "undefined" && typeof document === "undefined" && typeof self.postMessage === "function") {
    const scope = self as unknown as Mp4WorkerScope;
    const environment: Mp4AssetEnvironment = {
        origin: scope.location.origin,
        fetch: (url, options) => fetch(url, options),
        async digest(bytes) {
            const digest = await crypto.subtle.digest("SHA-256", bytes);
            return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
        },
        importFactory: async url => await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url) as FactoryModule,
    };
    const handle = createMp4WorkerHandler({ load: capture => loadReducedMp4Engine(environment, capture) }, scope);
    scope.onmessage = event => { void handle(event.data); };
}
