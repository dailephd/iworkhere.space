import type { FailureCode, ImageResult } from "./imageFormatCapabilities";
import type { RasterFrame } from "./imageRasterCodec.client";
import { inspectSafeSvg } from "./imageSvgRaster.client";
import { readSvgTraceReply, SVG_TRACE_MAX_BYTES, SVG_TRACE_MAX_PIXELS, validTraceOptions, type SvgTraceOptions } from "./imageSvgTrace.workerType";

function failure(code: FailureCode): ImageResult<never> {
    return { ok: false, code, detail: { stage: "encode" } };
}

export async function traceRasterToSvg(frame: RasterFrame, options: SvgTraceOptions, signal: AbortSignal): Promise<ImageResult<Blob>> {
    if (signal.aborted) return failure("cancelled");
    if (!validTraceOptions(options)) return failure("invalid-option");
    const { width, height, rgba } = frame;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 ||
        !(rgba instanceof Uint8ClampedArray) || frame.orientation !== "normalized" || frame.color !== "srgb-8bit") return failure("invalid-source");
    if (width > SVG_TRACE_MAX_PIXELS / height) return failure("resource-limit");
    if (rgba.length !== width * height * 4) return failure("invalid-source");
    const result = await new Promise<ImageResult<Blob>>(resolve => {
        let worker: Worker;
        let copy: Uint8ClampedArray<ArrayBuffer>;
        try {
            copy = new Uint8ClampedArray(rgba);
            worker = new Worker(new URL("./imageSvgTrace.worker.ts", import.meta.url), { type: "module" });
        } catch (error) {
            resolve(failure(error instanceof RangeError ? "resource-limit" : "runtime-unavailable"));
            return;
        }
        const id = 1; // Each request has a dedicated worker.
        let settled = false;
        function finish(value: ImageResult<Blob>) {
            if (settled) return;
            settled = true;
            signal.removeEventListener("abort", abort);
            worker.removeEventListener("message", message);
            worker.removeEventListener("messageerror", protocolError);
            worker.removeEventListener("error", workerError);
            worker.terminate();
            resolve(value);
        }
        function abort() { finish(failure("cancelled")); }
        function protocolError() { finish(failure("protocol-failed")); }
        function workerError() { finish(failure("runtime-unavailable")); }
        function message(event: MessageEvent<unknown>) {
            if (typeof event.data === "object" && event.data !== null && "id" in event.data &&
                typeof event.data.id === "number" && event.data.id !== id) return;
            const reply = readSvgTraceReply(event.data, id);
            if (!reply) return protocolError();
            if (reply.kind === "failed") return finish(failure(reply.code));
            const blob = new Blob([reply.svg], { type: "image/svg+xml" });
            finish(blob.size > SVG_TRACE_MAX_BYTES ? failure("resource-limit") : { ok: true, value: blob });
        }
        worker.addEventListener("message", message);
        worker.addEventListener("messageerror", protocolError);
        worker.addEventListener("error", workerError);
        signal.addEventListener("abort", abort, { once: true });
        if (signal.aborted) return abort();
        try { worker.postMessage({ id, width, height, rgba: copy, options }, [copy.buffer]); }
        catch { protocolError(); }
    });
    if (signal.aborted) return failure("cancelled");
    if (!result.ok) return result;
    const svg = await inspectSafeSvg(result.value, signal);
    if (signal.aborted) return failure("cancelled");
    if (!svg.ok) return svg;
    const [x, y, w, h] = svg.value.geometry.viewBox;
    if (x !== 0 || y !== 0 || w !== width || h !== height || svg.value.pathCount < 1) return failure("verification-failed");
    return { ok: true, value: svg.value.blob };
}
