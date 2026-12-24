import {
    BACKGROUND_REMOVAL_DECODE_OPTIONS, BACKGROUND_REMOVAL_ENVELOPE, BACKGROUND_REMOVAL_MASK_POLICY, MODEL_SIDE,
    composeBackgroundRemovalAlphaInWorker, encodeBackgroundRemovalPng, makeU2netpTensor, readBackgroundRemovalHeader,
    quantizeBackgroundRemovalMask, readU2netpMask, sameBackgroundRemovalDimension, validateBackgroundRemovalSource, verifyBackgroundRemovalPng,
    validBackgroundRemovalMaskPolicy, yieldBackgroundRemovalTask, type BackgroundRemovalDeflateFactory, type BackgroundRemovalEnvelope,
    type BackgroundRemovalMaskPolicy,
} from "./backgroundRemoval";
import {
    readBackgroundRemovalEditableRequest, readBackgroundRemovalPacketId, readBackgroundRemovalWorkerRequest,
    type AdvancedBackgroundRemovalPhase, type BackgroundRemovalEditableReply, type BackgroundRemovalEditableRequest, type BackgroundRemovalEditableTerminal,
    type BackgroundRemovalPhase,
    type BackgroundRemovalTerminal, type BackgroundRemovalWorkerErrorCode, type BackgroundRemovalWorkerReply,
    type BackgroundRemovalWorkerRequest,
} from "./backgroundRemoval.workerType";

export interface BackgroundRemovalTensor {
    readonly type: string;
    readonly dims: readonly number[];
    readonly data: unknown;
    dispose(): void;
}
export interface BackgroundRemovalSession {
    infer(input: Float32Array, signal: AbortSignal): Promise<BackgroundRemovalTensor>;
    release(): Promise<void>;
}
export interface BackgroundRemovalEngine {
    createSession(signal: AbortSignal): Promise<BackgroundRemovalSession>;
}
export interface BackgroundRemovalWorkerDependencies {
    decode(source: Blob): Promise<ImageBitmap>;
    createCanvas(width: number, height: number): OffscreenCanvas;
    loadEngine(): Promise<BackgroundRemovalEngine>;
    makeDeflate: BackgroundRemovalDeflateFactory;
    post(reply: BackgroundRemovalWorkerReply | BackgroundRemovalEditableReply, transfer?: Transferable[]): void;
}

interface OrtMetadata { name: string; isTensor: boolean; type: string; shape: readonly (number | string)[] }
interface OrtSession {
    inputNames: readonly string[];
    outputNames: readonly string[];
    inputMetadata: readonly OrtMetadata[];
    outputMetadata: readonly OrtMetadata[];
    run(input: Record<string, BackgroundRemovalTensor>, outputNames: string[]): Promise<Record<string, BackgroundRemovalTensor>>;
    release(): Promise<void>;
}
interface OrtModule {
    env: {
        wasm: { numThreads: number; proxy: boolean; wasmPaths: { mjs: string; wasm: string } };
        versions: { web?: string };
        logLevel: string;
    };
    Tensor: new (type: "float32", data: Float32Array, shape: number[]) => BackgroundRemovalTensor;
    InferenceSession: { create(bytes: Uint8Array, options: { executionProviders: ["wasm"]; graphOptimizationLevel: "all" }): Promise<OrtSession> };
}

const ORT_VERSION = "1.31.1";
const ORT_BASE = "/vendor/npm/onnxruntime-web@1.31.1/dist/";
const MODEL_PATH = "/vendor/assets/u2netp/rembg-v0.0.0/u2netp.onnx";
const MODEL_BYTES = 4_574_861;
const MODEL_SHA256 = "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8";
const INPUT_NAME = "input.1";
const OUTPUT_NAME = "1959";
const INPUT_SHAPE = [1, 3, MODEL_SIDE, MODEL_SIDE];
const OUTPUT_SHAPE = [1, 1, MODEL_SIDE, MODEL_SIDE];

class BackgroundRemovalWorkerFault extends Error {
    constructor(readonly code: BackgroundRemovalWorkerErrorCode) { super(code) }
}

interface BackgroundRemovalAssetDependencies {
    importOrt(url: string): Promise<OrtModule>;
    fetchAsset: typeof fetch;
    sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string>;
}

async function trustedSha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
    return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
        byte => byte.toString(16).padStart(2, "0")).join("");
}

async function fetchBackgroundRemovalModel(url: string, signal: AbortSignal,
    dependencies: BackgroundRemovalAssetDependencies): Promise<Uint8Array<ArrayBuffer>> {
    let response: Response;
    try {
        response = await dependencies.fetchAsset(url, { method: "GET", mode: "same-origin", redirect: "error", signal });
    } catch {
        throw new BackgroundRemovalWorkerFault("model-fetch");
    }
    if (!response.ok || response.redirected || !response.body) {
        await response.body?.cancel().catch(() => undefined);
        throw new BackgroundRemovalWorkerFault("model-fetch");
    }
    const declared = response.headers.get("content-length");
    if (declared !== null && declared !== String(MODEL_BYTES)) {
        await response.body.cancel().catch(() => undefined);
        throw new BackgroundRemovalWorkerFault("model-integrity");
    }
    const reader = response.body.getReader();
    const bytes = new Uint8Array(MODEL_BYTES);
    let count = 0;
    const stop = () => { void reader.cancel().catch(() => undefined) };
    signal.addEventListener("abort", stop, { once: true });
    try {
        while (true) {
            signal.throwIfAborted();
            const next = await reader.read();
            signal.throwIfAborted();
            if (next.done) break;
            if (next.value.byteLength > MODEL_BYTES - count) throw new BackgroundRemovalWorkerFault("model-integrity");
            bytes.set(next.value, count);
            count += next.value.byteLength;
        }
    } catch (error) {
        await reader.cancel().catch(() => undefined);
        if (error instanceof BackgroundRemovalWorkerFault) throw error;
        throw new BackgroundRemovalWorkerFault("model-fetch");
    } finally {
        signal.removeEventListener("abort", stop);
        reader.releaseLock();
    }
    if (count !== MODEL_BYTES || await dependencies.sha256(bytes) !== MODEL_SHA256) {
        throw new BackgroundRemovalWorkerFault("model-integrity");
    }
    return bytes;
}

function hasMetadata(items: readonly OrtMetadata[], name: string, shape: number[]): boolean {
    const expected = items.find(item => item.name === name);
    return expected?.isTensor === true && expected.type === "float32" && expected.shape.length === shape.length
        && shape.every((number, index) => expected.shape[index] === number);
}

export async function loadAdmittedBackgroundRemovalEngine(origin: string,
    dependencies: BackgroundRemovalAssetDependencies = {
        importOrt: async url => await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url) as OrtModule,
        fetchAsset: (...args) => fetch(...args),
        sha256: trustedSha256,
    }): Promise<BackgroundRemovalEngine> {
    if (!/^https?:$/.test(new URL(origin).protocol) || new URL(origin).origin !== origin) {
        throw new BackgroundRemovalWorkerFault("unsupported-runtime");
    }
    const absolute = (path: string) => new URL(path, origin).href;
    let ort: OrtModule;
    try {
        ort = await dependencies.importOrt(absolute(ORT_BASE + "ort.wasm.min.mjs"));
    } catch {
        throw new BackgroundRemovalWorkerFault("runtime-load");
    }
    if (ort.env?.versions?.web !== ORT_VERSION) throw new BackgroundRemovalWorkerFault("model-interface");
    try {
        ort.env.wasm.numThreads = 1;
        ort.env.wasm.proxy = false;
        ort.env.wasm.wasmPaths = {
            mjs: absolute(ORT_BASE + "ort-wasm-simd-threaded.mjs"),
            wasm: absolute(ORT_BASE + "ort-wasm-simd-threaded.wasm"),
        };
        ort.env.logLevel = "warning";
    } catch {
        throw new BackgroundRemovalWorkerFault("runtime-load");
    }
    return {
        async createSession(signal) {
            const model = await fetchBackgroundRemovalModel(absolute(MODEL_PATH), signal, dependencies);
            signal.throwIfAborted();
            const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
            try {
                if (session.inputNames.length !== 1 || session.inputNames[0] !== INPUT_NAME || session.outputNames[0] !== OUTPUT_NAME
                    || !hasMetadata(session.inputMetadata, INPUT_NAME, INPUT_SHAPE) || !hasMetadata(session.outputMetadata, OUTPUT_NAME, OUTPUT_SHAPE)) {
                    throw new Error();
                }
            } catch {
                try { await session.release() } catch { throw new BackgroundRemovalWorkerFault("cleanup") }
                throw new BackgroundRemovalWorkerFault("model-interface");
            }
            return {
                release: () => session.release(),
                async infer(input, signal) {
                    signal.throwIfAborted();
                    const tensor = new ort.Tensor("float32", input, INPUT_SHAPE.slice());
                    let primary: BackgroundRemovalTensor | undefined;
                    let outputsClean = false;
                    try {
                        const returned = await session.run({ [INPUT_NAME]: tensor }, [OUTPUT_NAME]);
                        primary = Object.hasOwn(returned, OUTPUT_NAME) ? returned[OUTPUT_NAME] : undefined;
                        let cleanupFailed = false;
                        for (const other of new Set(Object.values(returned))) {
                            if (other === primary || other === tensor) continue;
                            try { other.dispose() } catch { cleanupFailed = true }
                        }
                        if (cleanupFailed) throw new BackgroundRemovalWorkerFault("cleanup");
                        outputsClean = true;
                    } finally {
                        let cleanupFailed = false;
                        try { tensor.dispose() } catch { cleanupFailed = true }
                        if (primary && primary !== tensor && (!outputsClean || cleanupFailed || signal.aborted)) {
                            try { primary.dispose() } catch { cleanupFailed = true }
                        }
                        if (cleanupFailed) throw new BackgroundRemovalWorkerFault("cleanup");
                    }
                    signal.throwIfAborted();
                    if (!primary || primary === tensor) throw new BackgroundRemovalWorkerFault("mask-invalid");
                    return primary;
                },
            };
        },
    };
}

function failed(id: number, code: BackgroundRemovalWorkerErrorCode): BackgroundRemovalTerminal {
    return { id, type: "failed", code, cleanupAttested: code !== "cleanup" };
}

function closeCanvas(canvas: OffscreenCanvas) {
    canvas.width = 0;
    canvas.height = 0;
}

type RunRequest = Extract<BackgroundRemovalWorkerRequest, { type: "run" }> | BackgroundRemovalEditableRequest;

export function executeBackgroundRemoval(request: Extract<RunRequest, { type: "run" }>,
    dependencies: BackgroundRemovalWorkerDependencies, envelope: BackgroundRemovalEnvelope, maskPolicy: BackgroundRemovalMaskPolicy,
    signal: AbortSignal): Promise<BackgroundRemovalTerminal>;
export function executeBackgroundRemoval(request: RunRequest,
    dependencies: BackgroundRemovalWorkerDependencies, envelope: BackgroundRemovalEnvelope, maskPolicy: BackgroundRemovalMaskPolicy,
    signal: AbortSignal): Promise<BackgroundRemovalTerminal | BackgroundRemovalEditableTerminal>;
export async function executeBackgroundRemoval(request: RunRequest,
    dependencies: BackgroundRemovalWorkerDependencies, envelope: BackgroundRemovalEnvelope, maskPolicy: BackgroundRemovalMaskPolicy,
    signal: AbortSignal): Promise<BackgroundRemovalTerminal | BackgroundRemovalEditableTerminal> {
    const { id, source } = request;
    const drained: BackgroundRemovalTerminal = { id, type: "drained", cleanupAttested: true };
    const postPhase = (phase: BackgroundRemovalPhase | AdvancedBackgroundRemovalPhase) => {
        signal.throwIfAborted();
        if (phase === "mask") dependencies.post({ id, type: "phase", phase });
        else dependencies.post({ id, type: "phase", phase });
    };
    let bitmap: ImageBitmap | undefined;
    let large: OffscreenCanvas | undefined;
    let small: OffscreenCanvas | undefined;
    let session: BackgroundRemovalSession | undefined;
    let tensor: BackgroundRemovalTensor | undefined;
    let code: BackgroundRemovalWorkerErrorCode = "decode";
    let result: BackgroundRemovalTerminal | BackgroundRemovalEditableTerminal;

    async function run(): Promise<BackgroundRemovalTerminal | BackgroundRemovalEditableTerminal> {
        if (!validBackgroundRemovalMaskPolicy(maskPolicy)) return failed(id, "unsupported-runtime");
        const header = await readBackgroundRemovalHeader(source, envelope, signal);
        signal.throwIfAborted();
        if (header.kind === "failure") return failed(id, header.code === "dimension" ? "dimension" : "decode");
        postPhase("decode");
        bitmap = await dependencies.decode(source);
        signal.throwIfAborted();
        const dimension = { width: bitmap.width, height: bitmap.height };
        if (!sameBackgroundRemovalDimension(dimension, header.dimension)
            || validateBackgroundRemovalSource(dimension, null, envelope).kind === "failure") return failed(id, "dimension");

        code = "canvas";
        large = dependencies.createCanvas(dimension.width, dimension.height);
        const full = large.getContext("2d", { willReadFrequently: true });
        if (!full) return failed(id, "canvas");
        full.drawImage(bitmap, 0, 0);
        const rgba = full.getImageData(0, 0, dimension.width, dimension.height).data;
        if (!(rgba instanceof Uint8ClampedArray) || rgba.length !== dimension.width * dimension.height * 4) return failed(id, "source-alpha");
        small = dependencies.createCanvas(MODEL_SIDE, MODEL_SIDE);
        const preprocess = small.getContext("2d", { willReadFrequently: true });
        if (!preprocess) return failed(id, "canvas");
        preprocess.imageSmoothingEnabled = true;
        preprocess.imageSmoothingQuality = "high";
        preprocess.drawImage(bitmap, 0, 0, MODEL_SIDE, MODEL_SIDE);
        const input = makeU2netpTensor(preprocess.getImageData(0, 0, MODEL_SIDE, MODEL_SIDE).data);
        if (input.kind === "failure") return failed(id, input.code);

        const closing = [bitmap, large, small] as const;
        bitmap = large = small = undefined;
        let cleanupFailed = false;
        for (const item of closing) {
            try { if ("close" in item) item.close(); else closeCanvas(item) } catch { cleanupFailed = true }
        }
        if (cleanupFailed) return failed(id, "cleanup");

        code = "runtime-load";
        postPhase("initialize");
        const engine = await dependencies.loadEngine();
        signal.throwIfAborted();
        code = "initialize";
        session = await engine.createSession(signal);
        signal.throwIfAborted();
        code = "infer";
        postPhase("infer");
        tensor = await session.infer(input.data, signal);
        await yieldBackgroundRemovalTask();
        signal.throwIfAborted();
        code = "mask-invalid";
        const mask = readU2netpMask(tensor, maskPolicy);
        if (mask.kind === "failure") return failed(id, mask.code);
        if (mask.kind === "no-object") return { id, type: "no-object", cleanupAttested: true };
        if (request.type === "run-editable") {
            postPhase("mask");
            const quantized = await quantizeBackgroundRemovalMask(mask.mask, dimension, envelope, signal);
            if (quantized.kind === "failure") return failed(id, quantized.code);
            return { id, type: "editable-result", sourceId: request.sourceId, ...dimension, sourceRgba: rgba,
                baseMask: quantized.mask, cleanupAttested: true };
        }
        const composed = await composeBackgroundRemovalAlphaInWorker(rgba, dimension, mask.mask, envelope, signal);
        if (composed.kind === "failure") return failed(id, composed.code);
        code = "encode";
        postPhase("encode");
        const png = await encodeBackgroundRemovalPng(rgba, dimension, envelope, dependencies.makeDeflate, signal);
        signal.throwIfAborted();
        if (png.kind === "failure") return failed(id, png.code);
        const verified = await verifyBackgroundRemovalPng(png.blob, dimension, envelope, signal);
        signal.throwIfAborted();
        if (verified.kind === "failure") return failed(id, verified.code);
        return { id, type: "result", png: verified.blob, ...dimension, cleanupAttested: true };
    }

    try {
        result = await run();
    } catch (error) {
        const cause = error instanceof BackgroundRemovalWorkerFault ? error.code : code;
        result = signal.aborted && cause !== "cleanup" ? drained : failed(id, cause);
    }
    let cleanupFailed = false;
    for (const cleanup of [() => bitmap?.close(), () => large && closeCanvas(large),
        () => small && closeCanvas(small), () => tensor?.dispose()]) {
        try { cleanup() } catch { cleanupFailed = true }
    }
    try { await session?.release() } catch { cleanupFailed = true }
    if (cleanupFailed || !result.cleanupAttested) return failed(id, "cleanup");
    return signal.aborted ? drained : result;
}

export function serveBackgroundRemovalWorker(dependencies: BackgroundRemovalWorkerDependencies,
    envelope: BackgroundRemovalEnvelope, maskPolicy: BackgroundRemovalMaskPolicy): (packet: unknown) => void {
    let active: { id: number; controller: AbortController } | undefined;
    let used = false;
    return packet => {
        const request = readBackgroundRemovalWorkerRequest(packet) ?? readBackgroundRemovalEditableRequest(packet);
        if (request?.type === "cancel") {
            if (active?.id === request.id) active.controller.abort();
            return;
        }
        if (used) return;
        if (!request) {
            const id = readBackgroundRemovalPacketId(packet);
            if (id !== null) {
                used = true;
                dependencies.post(failed(id, "protocol"));
            }
            return;
        }
        used = true;
        const controller = new AbortController();
        active = { id: request.id, controller };
        void executeBackgroundRemoval(request, dependencies, envelope, maskPolicy, controller.signal).then(reply => {
            active = undefined;
            if (reply.type === "editable-result") dependencies.post(reply, [reply.sourceRgba.buffer, reply.baseMask.buffer]);
            else dependencies.post(reply);
        });
    };
}

interface BackgroundRemovalWorkerScope {
    location: Location;
    postMessage(reply: BackgroundRemovalWorkerReply | BackgroundRemovalEditableReply, transfer: Transferable[]): void;
    onmessage: ((event: MessageEvent<unknown>) => void) | null;
}

export function supportsBackgroundRemovalRuntime(): boolean {
    // A module with no imports and a v128.const instruction in a function body.
    const simd = new Uint8Array([
        0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0,
        10, 23, 1, 21, 0, 253, 12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 26, 11,
    ]);
    return typeof WebAssembly === "object" && WebAssembly.validate(simd)
        && !!globalThis.crypto?.subtle && typeof CompressionStream === "function";
}

if (typeof self !== "undefined" && typeof document === "undefined" && typeof self.postMessage === "function") {
    const scope = self as unknown as BackgroundRemovalWorkerScope;
    const receive = serveBackgroundRemovalWorker({
        decode: source => createImageBitmap(source, BACKGROUND_REMOVAL_DECODE_OPTIONS),
        createCanvas: (width, height) => new OffscreenCanvas(width, height),
        loadEngine: () => {
            if (!supportsBackgroundRemovalRuntime()) {
                throw new BackgroundRemovalWorkerFault("unsupported-runtime");
            }
            return loadAdmittedBackgroundRemovalEngine(scope.location.origin);
        },
        makeDeflate: () => new CompressionStream("deflate"),
        post: (packet, transfer = []) => scope.postMessage(packet, transfer),
    }, BACKGROUND_REMOVAL_ENVELOPE, BACKGROUND_REMOVAL_MASK_POLICY);
    scope.onmessage = event => receive(event.data);
}
