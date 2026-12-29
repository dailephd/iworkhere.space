
import { animationLimit, validAnimationInventory, type AnimationFrame, type AnimationInventory, type DisplayedAnimationFrame } from "./imageAnimation";
import type { NativeAnimationFormat } from "./imageAnimationTiming";
import { sameDecodeIdentity, type NativeDecodePurpose, type NativeDecodeRequest, type NativeDecodeResponse } from "./imageAnimationDecode.workerType";
import type { FailureCode, ImageResult } from "./imageFormatCapabilities";
import type { SourceDescriptor } from "./imageSourceAdmission.client";

type ReadResponse = Extract<NativeDecodeResponse, { type: "ready" | "frame" }>;

function failure(code: FailureCode): ImageResult<never> {
    return { ok: false, code, detail: { stage: "decode" } };
}

export function openNativeAnimation(file: Blob, format: NativeAnimationFormat, sourceId: string, signal: AbortSignal,
    purpose: NativeDecodePurpose, expected?: AnimationInventory) {
    if (signal.aborted) return failure("cancelled");
    if (file.size <= 0 || file.size > animationLimit.source) return failure("resource-limit");
    if (typeof Worker === "undefined" || typeof crypto?.randomUUID !== "function") return failure("runtime-unavailable");

    const identity = { sourceId, sessionId: crypto.randomUUID() };
    let worker: Worker;
    try {
        worker = new Worker(new URL("./imageAnimationDecode.worker.ts", import.meta.url), { type: "module" });
    } catch {
        return failure("runtime-unavailable");
    }

    let closed = false;
    let pending: ((result: ImageResult<ReadResponse>) => void) | undefined;
    function close(code?: FailureCode) {
        if (closed) return;
        closed = true;
        signal.removeEventListener("abort", abort);
        if (code || pending) {
            worker.terminate();
            pending?.(failure(code ?? "cancelled"));
            pending = undefined;
            return;
        }
        try { worker.postMessage({ ...identity, type: "close" } satisfies NativeDecodeRequest); }
        catch { worker.terminate(); }
    }
    function abort() { close("cancelled"); }
    worker.onerror = () => close("runtime-unavailable");
    worker.onmessageerror = () => close("protocol-failed");
    worker.onmessage = ({ data }: MessageEvent<NativeDecodeResponse>) => {
        if (!pending || !data || !sameDecodeIdentity(data, identity)) return close("protocol-failed");
        if (data.type === "failure") {
            const code = data.code;
            close(code === "runtime-unavailable" || code === "unsupported-representation" || code === "invalid-source" ||
                code === "resource-limit" || code === "verification-failed" || code === "decode-failed" ? code : "protocol-failed");
            return;
        }
        if (data.type !== "ready" && data.type !== "frame") return close("protocol-failed");
        const finish = pending;
        pending = undefined;
        finish({ ok: true, value: data });
    };
    signal.addEventListener("abort", abort, { once: true });

    function request(message: NativeDecodeRequest): Promise<ImageResult<ReadResponse>> {
        if (closed || signal.aborted) return Promise.resolve(failure("cancelled"));
        if (pending) {
            close("protocol-failed");
            return Promise.resolve(failure("protocol-failed"));
        }
        return new Promise(resolve => {
            pending = resolve;
            try { worker.postMessage(message); } catch { close("protocol-failed"); }
        });
    }

    const ready = request({ ...identity, type: "open", file, format, purpose }).then(result => {
        if (!result.ok) return result;
        const { value } = result;
        const validEncodedPixels = value.type === "ready" && (purpose === "verify" && format === "apng" ?
            Array.isArray(value.encodedPixels) && value.encodedPixels.length === value.inventory?.frames?.length &&
                value.encodedPixels.every(pixel => typeof pixel === "string" && /^[0-9a-f]{64}$/.test(pixel)) :
            value.encodedPixels === undefined);
        if (value.type === "ready" && validEncodedPixels && typeof value.alpha === "boolean" && validAnimationInventory(value.inventory, sourceId) &&
            value.inventory.format === format && (!expected || JSON.stringify(expected) === JSON.stringify(value.inventory))) {
            return { ok: true as const, value };
        }
        close("protocol-failed");
        return failure("protocol-failed");
    });

    async function read(frame: AnimationFrame): Promise<ImageResult<DisplayedAnimationFrame>> {
        const opened = await ready;
        if (!opened.ok) return opened;
        const { inventory } = opened.value;
        if ((expected ?? inventory).frames[frame.ordinal] !== frame) return failure("protocol-failed");
        const result = await request({ ...identity, type: "read", ordinal: frame.ordinal });
        if (!result.ok) return result;
        const { value } = result;
        if (value.type !== "frame" || value.ordinal !== frame.ordinal || !(value.pixels instanceof ArrayBuffer) ||
            value.pixels.byteLength !== inventory.width * inventory.height * 4) {
            close("protocol-failed");
            return failure("protocol-failed");
        }
        return { ok: true, value: { sourceId, frame, raster: { width: inventory.width, height: inventory.height,
            rgba: new Uint8ClampedArray(value.pixels), color: "srgb-8bit", orientation: "normalized" } } };
    }

    return { ok: true as const, value: { ready, read, close } };
}

export async function inspectNativeAnimation(file: File, format: NativeAnimationFormat, sourceId: string, signal: AbortSignal):
    Promise<ImageResult<Omit<SourceDescriptor, "sourceId" | "byteLength">>> {
    const opened = openNativeAnimation(file, format, sourceId, signal, "admit");
    if (!opened.ok) return opened;
    try {
        const result = await opened.value.ready;
        if (!result.ok) return result;
        const { inventory, alpha } = result.value;
        const { width, height, warnings } = inventory;
        return { ok: true, value: { format: format === "apng" ? "png" : "webp", kind: "animation", animation: inventory,
            dimensions: { width, height }, alpha: alpha ? "present" : "absent", orientation: "normalized", warnings } };
    } finally {
        opened.value.close();
    }
}
