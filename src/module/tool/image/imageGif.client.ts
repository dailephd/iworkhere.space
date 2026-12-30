import { animationLimit, type AnimationFrame, type AnimationInventory, type DisplayedAnimationFrame } from "./imageAnimation";
import type { FailureCode, ImageResult } from "./imageFormatCapabilities";
import { isGifResponse, type GifIdentity, type GifRequest, type GifResponse } from "./imageGif.workerType";
import type { SourceDescriptor } from "./imageSourceAdmission.client";

let sequence = 0;

function failure(code: FailureCode, reason?: string): ImageResult<never> {
    return { ok: false, code, detail: { stage: "decode", ...(reason && { reason }) } };
}

function openWorker(file: File, sourceId: string, operation: GifIdentity["operation"], signal: AbortSignal) {
    if (signal.aborted) return failure("cancelled");
    if (!file.size) return failure("invalid-source");
    if (file.size > animationLimit.source) return failure("resource-limit");
    let worker: Worker;
    try {
        worker = new Worker(new URL("./imageGif.worker.ts", import.meta.url), { type: "module" });
    } catch {
        return failure("runtime-unavailable");
    }
    const identity: GifIdentity = { id: ++sequence, sourceId, operation };
    let closed = false;
    function close() {
        if (closed) return;
        closed = true;
        worker.terminate();
        signal.removeEventListener("abort", close);
    }
    signal.addEventListener("abort", close, { once: true });

    function receive(request: GifRequest, inventory?: AnimationInventory, ordinal?: number,
        output?: GifOutputFacts): Promise<ImageResult<GifResponse>> {
        if (closed || signal.aborted) return Promise.resolve(failure(signal.aborted ? "cancelled" : "protocol-failed"));
        return new Promise(resolve => {
            function finish(result: ImageResult<GifResponse>) {
                worker.onmessage = null;
                worker.onmessageerror = null;
                worker.onerror = null;
                signal.removeEventListener("abort", cancel);
                if (!result.ok) close();
                resolve(result);
            }
            const cancel = () => finish(failure("cancelled"));
            worker.onmessage = ({ data }: MessageEvent<unknown>) => {
                if (!isGifResponse(data, identity, inventory, ordinal, output)) finish(failure("protocol-failed"));
                else if (data.type === "failed") finish(failure(data.code, data.reason));
                else finish({ ok: true, value: data });
            };
            worker.onmessageerror = () => finish(failure("protocol-failed"));
            worker.onerror = event => {
                event.preventDefault();
                finish(failure("decode-failed"));
            };
            signal.addEventListener("abort", cancel, { once: true });
            try {
                worker.postMessage(request);
            } catch {
                finish(failure("protocol-failed"));
            }
        });
    }
    return { ok: true as const, value: { receive, identity, close } };
}

export async function inspectGifSource(file: File, signal: AbortSignal, sourceId: string):
    Promise<ImageResult<Omit<SourceDescriptor, "sourceId" | "byteLength">>> {
    const worker = openWorker(file, sourceId, "inspect", signal);
    if (!worker.ok) return worker;
    const { receive, identity, close } = worker.value;
    try {
        const result = await receive({ ...identity, type: "start", file, first: 0, last: 0 });
        if (!result.ok) return result;
        if (result.value.type !== "inventory") return failure("protocol-failed");
        const animation = result.value.inventory;
        return { ok: true, value: { kind: "animation", format: "gif", animation, dimensions: animation,
            alpha: "unknown", orientation: "normalized", warnings: animation.warnings } };
    } finally {
        close();
    }
}

interface GifFrameReader {
    read(frame: AnimationFrame): Promise<ImageResult<DisplayedAnimationFrame>>;
    close(): void;
}

export function openGifFrameReader(file: File, inventory: AnimationInventory, first: number, last: number,
    signal: AbortSignal, mode: "frames" | "sequence" = "frames"): ImageResult<GifFrameReader> {
    if (!inventory.frames[first] || !inventory.frames[last] || first > last ||
        (mode === "frames" && last - first >= animationLimit.members)) {
        return failure("invalid-option");
    }
    const worker = openWorker(file, inventory.sourceId, mode, signal);
    if (!worker.ok) return worker;
    const { receive, identity, close } = worker.value;
    let next = first;
    let started = false;
    let waiting = false;
    return { ok: true, value: { close, async read(frame) {
        const ordinal = frame.ordinal;
        if (waiting || frame !== inventory.frames[ordinal] || ordinal < next || ordinal > last ||
            ((!started || mode === "frames") && ordinal !== next)) return failure("protocol-failed");
        waiting = true;
        const request: GifRequest = !started ? { ...identity, type: "start", file, first, last }
            : { ...identity, type: "next", ordinal };
        started = true;
        try {
            const result = await receive(request, inventory, ordinal);
            if (!result.ok) return result;
            const message = result.value;
            if (message.type !== "frame") return failure("protocol-failed");
            next = ordinal + 1;
            if (ordinal === last) close();
            return { ok: true, value: { sourceId: message.sourceId, frame, raster: {
                width: message.width, height: message.height, rgba: new Uint8ClampedArray(message.rgba),
                color: "srgb-8bit", orientation: "normalized",
            } } };
        } finally {
            waiting = false;
        }
    } } };
}
import type { GifOutputFacts } from "./imageOutputVerification.client";

export async function readVerifiedGifOutput(blob: Blob, sourceId: string, expected: GifOutputFacts, signal: AbortSignal) {
    if (blob.type !== "image/gif" || blob.size !== expected.byteLength || blob.size > animationLimit.output) return failure("verification-failed");
    const file = new File([blob], "output.gif", { type: blob.type });
    const worker = openWorker(file, sourceId, "verify", signal);
    if (!worker.ok) return worker;
    const { identity, receive, close } = worker.value;
    try {
        const response = await receive({ ...identity, type: "verify", file }, undefined, undefined, expected);
        if (!response.ok) return response;
        const message = response.value;
        return message.type === "verified" ? { ok: true as const, value: message.facts } : failure("verification-failed");
    } finally { close(); }
}
