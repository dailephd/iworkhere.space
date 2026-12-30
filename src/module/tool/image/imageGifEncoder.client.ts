import { validGifSequence, type EditableGifFrame, type EditableGifSequence } from "./imageAnimation";
import type { FailureCode, ImageResult } from "./imageFormatCapabilities";
import { isGifEncodeResponse, type GifEncodeIdentity, type GifEncodeRequest, type GifEncodeResponse } from "./imageGifEncoder.workerType";
import type { RasterFrame } from "./imageRasterCodec.client";

let runId = 0;

function fail(code: FailureCode): ImageResult<never> {
    return { ok: false, code, detail: { stage: "encode" } };
}

export async function encodeGifSequence(sequence: EditableGifSequence, signal: AbortSignal,
    read: (frame: EditableGifFrame) => Promise<ImageResult<RasterFrame>>,
    progress?: (completed: number, total: number) => void): Promise<ImageResult<Extract<GifEncodeResponse, { type: "encoded" }>>> {
    if (signal.aborted) return fail("cancelled");
    if (!validGifSequence(sequence)) return fail("invalid-option");
    const identity: GifEncodeIdentity = { id: ++runId, sourceId: sequence.sourceId, revision: sequence.revision };
    let worker: Worker;
    try {
        worker = new Worker(new URL("./imageGifEncoder.worker.ts", import.meta.url), { type: "module" });
    } catch { return fail("runtime-unavailable"); }
    const terminate = () => worker.terminate();
    signal.addEventListener("abort", terminate, { once: true });

    function exchange(request: GifEncodeRequest, frame?: EditableGifFrame, transfer: Transferable[] = []) {
        return new Promise<ImageResult<GifEncodeResponse>>(resolve => {
            if (signal.aborted) { resolve(fail("cancelled")); return; }
            function finish(result: ImageResult<GifEncodeResponse>) {
                worker.onmessage = worker.onmessageerror = worker.onerror = null;
                signal.removeEventListener("abort", cancel);
                resolve(result);
            }
            const cancel = () => finish(fail("cancelled"));
            worker.onmessage = ({ data }: MessageEvent<unknown>) => {
                if (!isGifEncodeResponse(data, identity, sequence, frame)) finish(fail("protocol-failed"));
                else if (data.type === "failed") finish(fail(data.code));
                else finish({ ok: true, value: data });
            };
            worker.onmessageerror = () => finish(fail("protocol-failed"));
            worker.onerror = event => { event.preventDefault(); finish(fail("encode-failed")); };
            signal.addEventListener("abort", cancel, { once: true });
            try { worker.postMessage(request, transfer); }
            catch { finish(fail("protocol-failed")); }
        });
    }

    try {
        const ready = await exchange({ ...identity, type: "start", sequence });
        if (!ready.ok) return ready;
        for (const frame of sequence.frames) {
            if (signal.aborted) return fail("cancelled");
            const decoded = await read(frame);
            if (signal.aborted) return fail("cancelled");
            if (!decoded.ok) return decoded;
            const { width, height, rgba } = decoded.value;
            const buffer = rgba.byteOffset === 0 && rgba.byteLength === rgba.buffer.byteLength &&
                rgba.buffer instanceof ArrayBuffer ? rgba.buffer : new Uint8ClampedArray(rgba).buffer;
            const result = await exchange({ ...identity, type: "frame", frame, width, height, rgba: buffer }, frame, [buffer]);
            if (!result.ok) return result;
            progress?.(frame.ordinal + 1, sequence.frames.length);
            if (result.value.type === "encoded") return { ok: true, value: result.value };
        }
        return fail("protocol-failed");
    } catch { return fail(signal.aborted ? "cancelled" : "encode-failed"); }
    finally {
        signal.removeEventListener("abort", terminate);
        terminate();
    }
}
