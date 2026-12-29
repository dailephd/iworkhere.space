import { apngChunk, pngSignature } from "./imageApng";
import { apngUint32, readApngScanlines } from "./imageApng.client";
import type { ImageResult } from "./imageFormatCapabilities";
import { multipageFailure } from "./imageMultipage";
import type { RasterFrame } from "./imageRasterCodec.client";

function pngHeader(frame: RasterFrame) {
    const header = new Uint8Array(13);
    header.set(apngUint32(frame.width, frame.height));
    header.set([8, 6, 0, 0, 0], 8);
    return apngChunk("IHDR", header);
}

export async function encodeTiffPng(frame: RasterFrame, maxBytes: number, signal: AbortSignal): Promise<ImageResult<Blob>> {
    if (signal.aborted) return multipageFailure("cancelled", "encode");
    if (typeof CompressionStream !== "function") return multipageFailure("runtime-unavailable", "encode");
    const parts: BlobPart[] = [pngSignature, pngHeader(frame)];
    const rowBytes = frame.width * 4;
    let size = 45; // Signature, IHDR and IEND.
    let row = 0;
    const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
        pull(controller) {
            if (row === frame.height || signal.aborted) { controller.close(); return; }
            const line = new Uint8Array(rowBytes + 1);
            line.set(frame.rgba.subarray(row * rowBytes, (row + 1) * rowBytes), 1);
            row++;
            controller.enqueue(line);
        },
    });
    const reader = stream.pipeThrough(new CompressionStream("deflate")).getReader();
    try {
        while (!signal.aborted) {
            const { value, done } = await reader.read();
            if (signal.aborted) break;
            if (done) {
                parts.push(apngChunk("IEND", new Uint8Array(0)));
                return { ok: true, value: new Blob(parts, { type: "image/png" }) };
            }
            const chunk = apngChunk("IDAT", value);
            size += chunk.byteLength;
            if (size > maxBytes) return multipageFailure("resource-limit", "encode");
            parts.push(chunk);
        }
        return multipageFailure("cancelled", "encode");
    } catch {
        return multipageFailure(signal.aborted ? "cancelled" : "encode-failed", "encode");
    } finally {
        try { await reader.cancel(); } catch { /* An errored stream is already stopped. */ }
        reader.releaseLock();
    }
}

function sameBytes(a: ArrayLike<number>, b: ArrayLike<number>) {
    if (a.length !== b.length) return false;
    for (let index = 0; index < a.length; index++) if (a[index] !== b[index]) return false;
    return true;
}

export async function verifyTiffPngSamples(blob: Blob, expected: RasterFrame, signal: AbortSignal): Promise<boolean> {
    if (signal.aborted || blob.type !== "image/png") return false;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const header = pngHeader(expected);
    if (!sameBytes(bytes.subarray(0, 8), pngSignature) || !sameBytes(bytes.subarray(8, 8 + header.length), header)) return false;
    const view = new DataView(bytes.buffer);
    const parts: Uint8Array<ArrayBuffer>[] = [];
    let offset = 8 + header.length;
    while (!signal.aborted && offset + 12 <= bytes.length) {
        const size = view.getUint32(offset);
        if (size > bytes.length - offset - 12) return false;
        const end = offset + size + 12;
        const chunk = bytes.subarray(offset, end);
        const type = String.fromCharCode(...chunk.subarray(4, 8));
        const payload = chunk.subarray(8, 8 + size);
        if (type === "IEND") {
            if (size || end !== bytes.length || !parts.length || !sameBytes(chunk, apngChunk("IEND", payload))) return false;
            const rgba = new Uint8ClampedArray(expected.rgba.length);
            return await readApngScanlines({ rows: expected.height, rowBytes: expected.width * 4 + 1, parts }, rgba) &&
                !signal.aborted && sameBytes(rgba, expected.rgba);
        }
        if (type !== "IDAT" || !size || !sameBytes(chunk, apngChunk("IDAT", payload))) return false;
        parts.push(payload);
        offset = end;
    }
    return false;
}
