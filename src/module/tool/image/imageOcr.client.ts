import {
    detectImageFileFormat, MAX_SOURCE_BYTES, validateImageFileSize, type ImageFileDimension, type ImageFileFormat,
} from "./imageFile";
import { decodeImageFile, readImageFileFormat } from "./imageFile.client";
import {
    planOcrPreparation, type OcrFailureCode, type OcrOutcome, type OcrPhase, type OcrPreparation, type OcrProgress,
} from "./imageOcr";
import {
    createOcrRecognitionRequest, createOcrRequest, readOcrNativeEvent, type OcrAction, type OcrAssetPaths,
    type OcrPending,
} from "./imageOcr.workerType";

export interface OcrSource extends ImageFileDimension {
    file: File;
    format: ImageFileFormat;
}

export type OcrSourceOutcome = { kind: "ready"; source: OcrSource } |
    { kind: "failed"; code: OcrFailureCode } | { kind: "cancelled" };

export interface OcrExecution {
    readonly promise: Promise<OcrOutcome>;
    readonly released: Promise<void>;
    cancel(): void;
}

export interface OcrExecutionOption {
    source: OcrSource;
    onProgress: (progress: OcrProgress) => void;
    onPreparation: (preparation: OcrPreparation) => void;
    /** A phase can start before the vendor reports a numeric fraction. */
    onPhase?: (phase: OcrPhase) => void;
}

type OcrPreparedImage = { kind: "ready"; preparation: OcrPreparation; contents: Uint8Array<ArrayBuffer> } |
    { kind: "failed"; code: OcrFailureCode } | { kind: "cancelled" };

const ASSET: Readonly<OcrAssetPaths> = Object.freeze({
    workerPath: "/vendor/npm/tesseract.js@6.0.1/dist/worker.min.js",
    corePath: "/vendor/npm/tesseract.js-core@6.1.2/tesseract-core-simd-lstm.wasm.js",
    langPath: "/vendor/assets/tessdata_fast/4.1.0",
});
const SIMD_PROBE = Uint8Array.of(
    0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 9, 1, 7, 0, 65, 0, 253, 15, 26, 11,
);
const PHASE: Readonly<Record<OcrAction, OcrPhase>> = {
    load: "loading tesseract core",
    loadLanguage: "loading language traineddata",
    initialize: "initializing api",
    recognize: "recognizing text",
};
const NEXT_PHASE = { load: "loadLanguage", loadLanguage: "initialize", initialize: "recognize" } as const;
const TIME_LIMIT = 120_000;
let workerSequence = 0;

function sizeFailure(size: number): OcrFailureCode | null {
    if (!validateImageFileSize(size)) return null;
    return Number.isFinite(size) && size > MAX_SOURCE_BYTES ? "byte-limit" : "empty";
}

function closeBitmap(bitmap: ImageBitmap) {
    try {
        bitmap.close();
    } catch {
        // A host cleanup failure cannot replace a classified outcome.
    }
}

export async function inspectOcrSource(file: File, signal: AbortSignal): Promise<OcrSourceOutcome> {
    if (signal.aborted) return { kind: "cancelled" };
    const code = sizeFailure(file.size);
    if (code) return { kind: "failed", code };

    let format: ImageFileFormat;
    try {
        format = await readImageFileFormat(file);
    } catch {
        return signal.aborted ? { kind: "cancelled" } : { kind: "failed", code: "signature" };
    }
    if (signal.aborted) return { kind: "cancelled" };

    let bitmap: ImageBitmap | undefined;
    try {
        bitmap = await decodeImageFile(file);
        if (signal.aborted) return { kind: "cancelled" };
        const { width, height } = bitmap;
        const validation = planOcrPreparation({ width, height });
        return validation.kind === "failed" ? validation : { kind: "ready", source: { file, format, width, height } };
    } catch {
        return signal.aborted ? { kind: "cancelled" } : { kind: "failed", code: "decode" };
    } finally {
        if (bitmap) closeBitmap(bitmap);
    }
}

export async function prepareOcrImage(source: OcrSource, signal: AbortSignal): Promise<OcrPreparedImage> {
    if (signal.aborted) return { kind: "cancelled" };
    const code = sizeFailure(source.file.size);
    if (code) return { kind: "failed", code };
    let bitmap: ImageBitmap;
    try {
        bitmap = await decodeImageFile(source.file);
    } catch {
        return signal.aborted ? { kind: "cancelled" } : { kind: "failed", code: "decode" };
    }

    let canvas: OffscreenCanvas | undefined;
    let drawn = false;
    try {
        if (signal.aborted) return { kind: "cancelled" };
        const { width, height } = bitmap;
        const plan = planOcrPreparation({ width, height });
        if (plan.kind === "failed") return plan;
        if (width !== source.width || height !== source.height) return { kind: "failed", code: "decode" };

        const { preparation } = plan;
        const target = preparation.target;
        canvas = new OffscreenCanvas(target.width, target.height);
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) return { kind: "failed", code: "preprocess" };
        context.fillStyle = "#fff";
        context.fillRect(0, 0, target.width, target.height);
        context.globalCompositeOperation = "source-over";
        if (preparation.reduced) {
            context.imageSmoothingEnabled = true;
            context.imageSmoothingQuality = "high";
        }
        context.drawImage(bitmap, 0, 0, target.width, target.height);
        drawn = true;
        closeBitmap(bitmap);
        if (signal.aborted) return { kind: "cancelled" };

        const blob = await canvas.convertToBlob({ type: "image/png" });
        if (signal.aborted) return { kind: "cancelled" };
        if (blob.type !== "image/png" || !blob.size) return { kind: "failed", code: "preprocess" };
        const contents = new Uint8Array(await blob.arrayBuffer());
        if (signal.aborted) return { kind: "cancelled" };
        if (detectImageFileFormat(contents.subarray(0, 12)) !== "png") return { kind: "failed", code: "preprocess" };
        return { kind: "ready", preparation, contents };
    } catch {
        return signal.aborted ? { kind: "cancelled" } : { kind: "failed", code: "preprocess" };
    } finally {
        if (!drawn) closeBitmap(bitmap);
        if (canvas) {
            try {
                canvas.width = 0;
                canvas.height = 0;
            } catch {
                // Release our reference even if the browser refuses to resize it.
            }
        }
    }
}

export function resolveOcrAssetPaths(origin: string, candidate: OcrAssetPaths): OcrAssetPaths | null {
    try {
        const base = new URL(origin);
        if (base.origin !== origin || (base.protocol !== "http:" && base.protocol !== "https:")) return null;
        const workerPath = origin + ASSET.workerPath;
        const corePath = origin + ASSET.corePath;
        const langPath = origin + ASSET.langPath;
        if ((candidate.workerPath !== ASSET.workerPath && candidate.workerPath !== workerPath) ||
            (candidate.corePath !== ASSET.corePath && candidate.corePath !== corePath) ||
            (candidate.langPath !== ASSET.langPath && candidate.langPath !== langPath)) return null;
        return { workerPath, corePath, langPath };
    } catch {
        return null;
    }
}

function supportedEnvironment(): boolean {
    try {
        return typeof Worker === "function" && typeof WebAssembly?.validate === "function" && WebAssembly.validate(SIMD_PROBE);
    } catch {
        return false;
    }
}

export function startOcrOperation(option: OcrExecutionOption, candidate: OcrAssetPaths = ASSET): OcrExecution {
    let resolveOutcome!: (outcome: OcrOutcome) => void;
    let resolveRelease!: () => void;
    const promise = new Promise<OcrOutcome>(resolve => { resolveOutcome = resolve; });
    const released = new Promise<void>(resolve => { resolveRelease = resolve; });
    const controller = new AbortController();
    const workerId = `ocr-${++workerSequence}`;
    let jobNumber = 0;
    let worker: Worker | undefined;
    let pending: OcrPending | undefined;
    let assets: OcrAssetPaths | null = null;
    let image: Extract<OcrPreparedImage, { kind: "ready" }> | undefined;
    let preparation: OcrPreparation | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let deadline = performance.now() + TIME_LIMIT;
    let timeoutCode: OcrFailureCode = "initialization-timeout";
    let settled = false;
    let observedNative = false;
    let coreInitializing = false;

    function finish(result: OcrOutcome) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        controller.abort();
        pending = undefined;
        image = undefined;
        const currentWorker = worker;
        worker = undefined;
        if (currentWorker) {
            currentWorker.onmessage = null;
            currentWorker.onerror = null;
            currentWorker.onmessageerror = null;
            try {
                currentWorker.terminate();
            } catch {
                // The owned session is already detached and cannot publish.
            }
        }
        resolveOutcome(result);
    }

    function fail(code: OcrFailureCode) {
        finish({ kind: "failed", code });
    }

    function current() {
        if (settled) return false;
        if (performance.now() < deadline) return true;
        fail(timeoutCode);
        return false;
    }

    function armDeadline() {
        clearTimeout(timer);
        timer = setTimeout(() => {
            if (current()) armDeadline();
        }, Math.ceil(Math.max(0, deadline - performance.now())));
    }

    function notify(callback: () => void) {
        try {
            callback();
        } catch {
            // Presentation observes an operation without controlling its settlement.
        }
        return current();
    }

    function send(action: OcrAction) {
        if (!worker || !assets || !current()) return;
        if (action === "recognize") {
            timeoutCode = "recognition-timeout";
            deadline = performance.now() + TIME_LIMIT;
            armDeadline();
        }
        if (!notify(() => option.onPhase?.(PHASE[action]))) return;

        const identity = { workerId, jobId: `${action}-${++jobNumber}`, action };
        pending = identity;
        try {
            if (action === "recognize") {
                const contents = image?.contents;
                image = undefined;
                if (!contents) {
                    fail("protocol");
                    return;
                }
                worker.postMessage(createOcrRecognitionRequest(identity, contents), [contents.buffer]);
            } else {
                worker.postMessage(createOcrRequest({ ...identity, action }, assets));
            }
        } catch {
            fail(observedNative ? "protocol" : "worker-startup");
        }
    }

    function onMessage({ data }: MessageEvent<unknown>) {
        if (!current() || !pending) return;
        const action = pending.action;
        const event = readOcrNativeEvent(data, pending);
        if (event.kind === "ignore") return;
        if (event.kind === "failed") {
            fail(event.code);
            return;
        }
        observedNative = true;
        if (event.kind === "progress") {
            if (coreInitializing && event.progress.phase === "loading tesseract core") return;
            if (event.progress.phase === "initializing tesseract") coreInitializing = true;
            notify(() => option.onProgress(event.progress));
            return;
        }
        pending = undefined;
        if (event.kind === "recognized" && preparation) {
            finish({ kind: "success", result: event.result, preparation });
        } else if (action !== "recognize") {
            send(NEXT_PHASE[action]);
        } else {
            fail("protocol");
        }
    }

    async function prepareAndStart() {
        try {
            const prepared = await prepareOcrImage(option.source, controller.signal);
            if (!current()) return;
            if (prepared.kind !== "ready") {
                finish(prepared);
                return;
            }
            image = prepared;
            preparation = prepared.preparation;
            if (!notify(() => option.onPreparation(prepared.preparation))) return;

            assets = resolveOcrAssetPaths(globalThis.location?.origin ?? "", candidate);
            if (!assets) {
                fail("asset-config");
                return;
            }
            if (!supportedEnvironment()) {
                fail("unsupported-environment");
                return;
            }
            if (!current()) return;
            try {
                worker = new Worker(assets.workerPath);
                worker.onmessage = onMessage;
                worker.onerror = event => {
                    event.preventDefault();
                    if (current()) fail(observedNative ? "engine" : "worker-startup");
                };
                worker.onmessageerror = () => {
                    if (current()) fail("protocol");
                };
            } catch {
                fail("worker-startup");
                return;
            }
            send("load");
        } catch {
            if (current()) fail("preprocess");
        } finally {
            resolveRelease();
        }
    }

    armDeadline();
    void prepareAndStart();
    return { promise, released, cancel: () => finish({ kind: "cancelled" }) };
}
