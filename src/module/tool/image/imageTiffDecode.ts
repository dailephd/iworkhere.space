import type { ImageResult } from "./imageFormatCapabilities";
import { multipageFailure, tiffRasterDimensions, tiffWarnings, type DecodedMultipagePage } from "./imageMultipage";
import type { TiffPageReference } from "./imageTiff";

function unpackPackBits(input: Uint8Array, output: Uint8Array, rowBytes: number): boolean {
    let pos = 0;
    let written = 0;
    while (pos < input.length) {
        const code = input[pos++];
        if (code === 128) continue;
        const count = code < 128 ? code + 1 : 257 - code;
        if (count > output.length - written || count > rowBytes - written % rowBytes) return false;
        if (code < 128) {
            if (count > input.length - pos) return false;
            output.set(input.subarray(pos, pos + count), written);
            pos += count;
        } else {
            if (pos === input.length) return false;
            output.fill(input[pos++], written, written + count);
        }
        written += count;
    }
    return written === output.length;
}

function unpackLzw(input: Uint8Array, output: Uint8Array): boolean {
    const prefix = new Uint16Array(4096);
    const suffix = new Uint8Array(4096);
    const stack = new Uint8Array(4096);
    let bits = 0;
    let bitCount = 0;
    let pos = 0;
    let written = 0;
    let width = 9;
    let next = 258;
    let old = -1;
    let head = 0;
    let started = false;

    while (true) {
        while (bitCount < width) {
            if (pos === input.length) return false;
            bits = (bits << 8) | input[pos++];
            bitCount += 8;
        }
        bitCount -= width;
        const code = (bits >>> bitCount) & ((1 << width) - 1);
        if (code === 256) {
            width = 9;
            next = 258;
            old = -1;
            started = true;
            continue;
        }
        if (!started) return false;
        if (code === 257) return written === output.length && pos === input.length;
        if (code > next || (old < 0 && code >= 256) || written >= output.length) return false;

        let cursor = code;
        let length = 0;
        if (cursor === next) {
            stack[length++] = head;
            cursor = old;
        }
        while (cursor >= 258) {
            stack[length++] = suffix[cursor];
            cursor = prefix[cursor];
        }
        head = cursor;
        stack[length++] = head;
        if (length > output.length - written) return false;
        while (length) output[written++] = stack[--length];

        if (old >= 0 && next < 4096) {
            prefix[next] = old;
            suffix[next++] = head;
            // TIFF switches one code earlier than the late-change LZW variant.
            if (width < 12 && next === (1 << width) - 1) width++;
        }
        old = code;
    }
}

async function inflateStrip(input: Uint8Array<ArrayBuffer>, output: Uint8Array, signal: AbortSignal): Promise<boolean> {
    let offset = 0;
    const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
        pull(controller) {
            if (offset === input.length || signal.aborted) { controller.close(); return; }
            const end = Math.min(offset + 4096, input.length);
            controller.enqueue(input.subarray(offset, end));
            offset = end;
        },
    });
    const reader = stream.pipeThrough(new DecompressionStream("deflate")).getReader();
    let written = 0;
    try {
        while (!signal.aborted) {
            const { value, done } = await reader.read();
            if (done) return !signal.aborted && written === output.length;
            if (value.length > output.length - written) return false;
            output.set(value, written);
            written += value.length;
        }
        return false;
    } catch {
        return false;
    } finally {
        try { await reader.cancel(); } catch { /* An errored stream is already stopped. */ }
        reader.releaseLock();
    }
}

export async function decodeTiffPage(bytes: Uint8Array<ArrayBuffer>, sourceId: string, reference: TiffPageReference,
    thumbnail: boolean, signal: AbortSignal): Promise<ImageResult<DecodedMultipagePage>> {
    const { page, channels, strips, predictor } = reference;
    const cancelled = () => multipageFailure("cancelled", "decode");
    if (signal.aborted) return cancelled();
    if (page.compression === 8 && typeof DecompressionStream !== "function") return multipageFailure("runtime-unavailable", "decode");
    const { width, height } = tiffRasterDimensions(page, thumbnail);
    const rgba = new Uint8ClampedArray(width * height * 4);
    const rowBytes = page.original.width * channels;
    const scratch = page.compression === 1 ? undefined : new Uint8Array(Math.max(...strips.map(strip => strip.samples)));
    // Map original axes to destination axes. A thumbnail samples only the chosen original coordinates.
    const xMap = thumbnail ? sampledAxis(page.original.width, page.orientation >= 5 ? height : width) : undefined;
    const yMap = thumbnail ? sampledAxis(page.original.height, page.orientation >= 5 ? width : height) : undefined;
    let row = 0;
    for (const strip of strips) {
        if (signal.aborted) return cancelled();
        const input = bytes.subarray(strip.offset, strip.offset + strip.length);
        const samples = scratch?.subarray(0, strip.samples) ?? input;
        const valid = page.compression === 1 ? input.length === strip.samples
            : page.compression === 32773 ? unpackPackBits(input, samples, rowBytes)
            : page.compression === 5 ? unpackLzw(input, samples)
            : await inflateStrip(input, samples, signal);
        if (signal.aborted) return cancelled();
        if (!valid) return multipageFailure("decode-failed", "decode", "tiff-strip");
        for (let line = 0; line < strip.rows; line++, row++) {
            const start = line * rowBytes;
            const y = yMap ? yMap[row] : row;
            if (y < 0) continue;
            if (predictor === 2) {
                for (let offset = start + channels; offset < start + rowBytes; offset++) {
                    samples[offset] = (samples[offset] + samples[offset - channels]) & 255;
                }
            }
            for (let column = 0; column < page.original.width; column++) {
                const x = xMap ? xMap[column] : column;
                if (x < 0) continue;
                const read = start + column * channels;
                const write = orientedIndex(x, y, width, height, page.orientation) * 4;
                const gray = page.color === "white-is-zero" ? 255 - samples[read] : samples[read];
                rgba[write] = gray;
                rgba[write + 1] = channels === 1 ? gray : samples[read + 1];
                rgba[write + 2] = channels === 1 ? gray : samples[read + 2];
                rgba[write + 3] = channels === 4 ? samples[read + 3] : 255;
            }
        }
    }
    return { ok: true, value: { sourceId, pageId: page.id, ordinal: page.ordinal, normalization: tiffWarnings,
        raster: { width, height, rgba, color: "srgb-8bit", orientation: "normalized" } } };
}

function sampledAxis(input: number, output: number): Int16Array {
    const map = new Int16Array(input).fill(-1);
    for (let index = 0; index < output; index++) map[Math.floor(index * input / output)] = index;
    return map;
}

function orientedIndex(x: number, y: number, width: number, height: number, orientation: number): number {
    switch (orientation) {
        case 2: return y * width + width - 1 - x;
        case 3: return (height - 1 - y) * width + width - 1 - x;
        case 4: return (height - 1 - y) * width + x;
        case 5: return x * width + y;
        case 6: return x * width + width - 1 - y;
        case 7: return (height - 1 - x) * width + width - 1 - y;
        case 8: return (height - 1 - x) * width + y;
        default: return y * width + x;
    }
}
