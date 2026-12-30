
import { animationLimit, validGifCanvas } from "./imageAnimation";
import { apngChunk, pngSignature, type ApngImageData } from "./imageApng";
import type { AnimationTiming } from "./imageAnimationTiming";
import type { ImageResult } from "./imageFormatCapabilities";
import type { RasterFrame } from "./imageRasterCodec.client";

export function apngUint32(...values: readonly number[]): Uint8Array<ArrayBuffer> {
    const bytes = new Uint8Array(values.length * 4);
    const view = new DataView(bytes.buffer);
    values.forEach((value, index) => view.setUint32(index * 4, value));
    return bytes;
}

export async function readApngScanlines(image: ApngImageData, unfilteredPixels?: Uint8ClampedArray): Promise<boolean> {
    const extent = image.rowBytes * image.rows;
    // Limit inflater input per pull so invalid streams cannot queue unbounded output before the extent check.
    let part = 0;
    let offset = 0;
    const input = new ReadableStream<Uint8Array<ArrayBuffer>>({
        pull(controller) {
            const current = image.parts[part];
            if (!current) { controller.close(); return; }
            const end = Math.min(current.length, offset + 4_096);
            controller.enqueue(current.subarray(offset, end));
            offset = end;
            if (offset === current.length) { part++; offset = 0; }
        },
    });
    const reader = input.pipeThrough(new DecompressionStream("deflate")).getReader();
    let position = 0;
    try {
        while (true) {
            const { value, done } = await reader.read();
            if (done) return position === extent;
            if (value.length > extent - position) return false;
            const firstFilter = (image.rowBytes - position % image.rowBytes) % image.rowBytes;
            for (let index = firstFilter; index < value.length; index += image.rowBytes) {
                if (value[index] > (unfilteredPixels ? 0 : 4)) return false;
            }
            if (unfilteredPixels) {
                let start = 0;
                while (start < value.length) {
                    const column = (position + start) % image.rowBytes;
                    if (!column) { start++; continue; }
                    const length = Math.min(image.rowBytes - column, value.length - start);
                    const row = Math.floor((position + start) / image.rowBytes);
                    unfilteredPixels.set(value.subarray(start, start + length), row * (image.rowBytes - 1) + column - 1);
                    start += length;
                }
            }
            position += value.length;
        }
    } catch {
        return false;
    } finally {
        try { await reader.cancel(); } catch { /* A failed stream has already stopped. */ }
        reader.releaseLock();
    }
}

interface ApngWriteRequest {
    readonly width: number;
    readonly height: number;
    readonly timing: Extract<AnimationTiming, { ok: true }>;
    readonly signal: AbortSignal;
    frame(ordinal: number): Promise<ImageResult<RasterFrame>>;
}

export async function encodeApng({ width, height, timing, signal, frame }: ApngWriteRequest): Promise<ImageResult<Blob>> {
    if (!validGifCanvas(width, height) || timing.delays.length < 2 || timing.delays.length > animationLimit.frames ||
        width * height * timing.delays.length > animationLimit.displayed) return { ok: false, code: "resource-limit" };
    if (typeof CompressionStream === "undefined") return { ok: false, code: "runtime-unavailable" };
    const ihdr = new Uint8Array(13);
    ihdr.set(apngUint32(width, height));
    ihdr.set([8, 6], 8);
    const parts = [pngSignature, apngChunk("IHDR", ihdr), apngChunk("sRGB", Uint8Array.of(0)),
        apngChunk("acTL", apngUint32(timing.delays.length, timing.loop ?? 1))];
    const end = apngChunk("IEND", new Uint8Array());
    let size = parts.reduce((sum, part) => sum + part.length, end.length);
    let sequence = 0;
    try {
        for (const [ordinal, delay] of timing.delays.entries()) {
            signal.throwIfAborted();
            if (delay.format !== "apng") return { ok: false, code: "protocol-failed" };
            const result = await frame(ordinal);
            if (!result.ok) return result;
            const { rgba } = result.value;
            const control = new Uint8Array(26);
            control.set(apngUint32(sequence++, width, height));
            const view = new DataView(control.buffer);
            view.setUint16(20, delay.numerator);
            view.setUint16(22, delay.denominator);
            parts.push(apngChunk("fcTL", control));
            size += 38;
            const rowBytes = 1 + width * 4;
            let row = 0;
            const rows = new ReadableStream<Uint8Array<ArrayBuffer>>({
                pull(controller) {
                    signal.throwIfAborted();
                    if (row === height) {
                        controller.close();
                        return;
                    }
                    const value = new Uint8Array(rowBytes);
                    value.set(rgba.subarray(row * width * 4, ++row * width * 4), 1);
                    controller.enqueue(value);
                },
            });
            const compressed = rows.pipeThrough(new CompressionStream("deflate")).getReader();
            const abort = () => { void compressed.cancel().catch(() => undefined); };
            signal.addEventListener("abort", abort, { once: true });
            try {
                while (true) {
                    const { value, done } = await compressed.read();
                    signal.throwIfAborted();
                    if (done) break;
                    for (let offset = 0; offset < value.length; offset += 65_536) {
                        const piece = value.subarray(offset, offset + 65_536);
                        const payloadLength = piece.length + (ordinal ? 4 : 0);
                        size += payloadLength + 12;
                        if (size > animationLimit.output) return { ok: false, code: "resource-limit" };
                        if (ordinal === 0) {
                            parts.push(apngChunk("IDAT", piece));
                        } else {
                            const payload = new Uint8Array(payloadLength);
                            payload.set(apngUint32(sequence++));
                            payload.set(piece, 4);
                            parts.push(apngChunk("fdAT", payload));
                        }
                    }
                }
            } finally {
                signal.removeEventListener("abort", abort);
                try { await compressed.cancel(); } catch { /* A failed stream has already stopped. */ }
                compressed.releaseLock();
            }
        }
        signal.throwIfAborted();
        return { ok: true, value: new Blob([...parts, end], { type: "image/apng" }) };
    } catch {
        return { ok: false, code: signal.aborted ? "cancelled" : "encode-failed" };
    }
}
