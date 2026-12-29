import type { ImageResult } from "./imageFormatCapabilities";
import { multipageFailure, type TiffCreationPage } from "./imageMultipage";
import { validTiffEncodeRequest, validTiffEncodeResponse, type TiffEncodeIdentity, type TiffEncodeRequest,
    type TiffEncodeResponse, type TiffEncodeSequence } from "./imageTiffEncode.workerType";
import type { RasterFrame } from "./imageRasterCodec.client";

let operationId = 0;

interface EncodedTiff {
    readonly blob: Blob;
    readonly byteLength: number;
}

export async function encodeTiffSequence(sourceId: string, revision: number, sequence: TiffEncodeSequence, signal: AbortSignal,
    read: (page: TiffCreationPage) => Promise<ImageResult<RasterFrame>>, progress: (completed: number) => void): Promise<ImageResult<EncodedTiff>> {
    const identity: TiffEncodeIdentity = { id: ++operationId, sourceId, revision };
    const start = { ...identity, type: "start", sequence } as const;
    if (signal.aborted) return multipageFailure("cancelled", "encode");
    if (!validTiffEncodeRequest(start)) return multipageFailure("invalid-option", "encode");
    let worker: Worker;
    try {
        worker = new Worker(new URL("./imageTiffEncode.worker.ts", import.meta.url), { type: "module" });
    } catch {
        return multipageFailure("runtime-unavailable", "encode");
    }
    const terminate = () => worker.terminate();
    signal.addEventListener("abort", terminate, { once: true });

    function exchange(request: TiffEncodeRequest, page?: TiffCreationPage, transfer: Transferable[] = []) {
        return new Promise<ImageResult<TiffEncodeResponse>>(resolve => {
            if (signal.aborted) { resolve(multipageFailure("cancelled", "encode")); return; }
            function finish(result: ImageResult<TiffEncodeResponse>) {
                worker.onmessage = worker.onmessageerror = worker.onerror = null;
                signal.removeEventListener("abort", cancel);
                resolve(result);
            }
            const cancel = () => finish(multipageFailure("cancelled", "encode"));
            worker.onmessage = ({ data }: MessageEvent<unknown>) => {
                if (!validTiffEncodeResponse(data, identity, sequence, page)) finish(multipageFailure("protocol-failed", "encode"));
                else if (data.type === "failed") finish(multipageFailure(data.code, "encode"));
                else finish({ ok: true, value: data });
            };
            worker.onmessageerror = () => finish(multipageFailure("protocol-failed", "encode"));
            worker.onerror = event => { event.preventDefault(); finish(multipageFailure("encode-failed", "encode")); };
            signal.addEventListener("abort", cancel, { once: true });
            try { worker.postMessage(request, transfer); }
            catch { finish(multipageFailure("protocol-failed", "encode")); }
        });
    }

    try {
        const ready = await exchange(start);
        if (!ready.ok) return ready;
        for (const page of sequence.pages) {
            const decoded = await read(page);
            if (signal.aborted) return multipageFailure("cancelled", "encode");
            if (!decoded.ok) return decoded;
            const { width, height, rgba } = decoded.value;
            if (width !== page.width || height !== page.height || rgba.length !== width * height * 4 ||
                decoded.value.color !== "srgb-8bit" || decoded.value.orientation !== "normalized") {
                return multipageFailure("protocol-failed", "encode");
            }
            const buffer = rgba.byteOffset === 0 && rgba.byteLength === rgba.buffer.byteLength && rgba.buffer instanceof ArrayBuffer
                ? rgba.buffer : new Uint8ClampedArray(rgba).buffer;
            const result = await exchange({ ...identity, type: "page", page, rgba: buffer }, page, [buffer]);
            if (!result.ok) return result;
            progress(page.ordinal + 1);
            if (result.value.type === "encoded") return { ok: true, value: { blob: result.value.blob, byteLength: result.value.byteLength } };
        }
        return multipageFailure("protocol-failed", "encode");
    } catch {
        return multipageFailure(signal.aborted ? "cancelled" : "encode-failed", "encode");
    } finally {
        signal.removeEventListener("abort", terminate);
        terminate();
    }
}
