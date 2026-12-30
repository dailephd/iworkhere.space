import { applyPalette, GIFEncoder, quantize } from "gifenc";
import { animationLimit, gifPaletteLimits, validGifSequence, type EditableGifSequence, type GifPaletteLimit } from "./imageAnimation";
import { gifByteDigest } from "./imageOutputVerification.client";
import type { GifFrameEvidence } from "./imageGifEncoder.workerType";

export class GifOutputLimit extends RangeError {}

export function prepareGifPalette(rgba: Uint8Array, maximumColors: GifPaletteLimit = 256) {
    if (!gifPaletteLimits.includes(maximumColors)) throw new RangeError("Invalid GIF palette limit");
    const area = rgba.length / 4;
    let alphaChanged = 0;
    let opaque = 0;
    for (let at = 3; at < rgba.length; at += 4) {
        const alpha = rgba[at];
        if (alpha !== 0 && alpha !== 255) alphaChanged++;
        if (alpha >= 128) opaque++;
    }
    const transparent = opaque !== area;
    const reserved = Number(transparent);
    const available = maximumColors - reserved;
    const exact = new Map<number, number>();
    let palette: number[][] = transparent ? [[0, 0, 0]] : [];
    const index = new Uint8Array(area);
    let overflow = false;
    for (let at = 0; at < rgba.length; at += 4) {
        if (rgba[at + 3] < 128) continue;
        const [r, g, b] = [rgba[at], rgba[at + 1], rgba[at + 2]];
        const color = (r << 16) | (g << 8) | b;
        let entry = exact.get(color);
        if (entry === undefined) {
            if (exact.size === available) { overflow = true; break; }
            entry = palette.length;
            exact.set(color, entry);
            palette.push([r, g, b]);
        }
        index[at / 4] = entry;
    }
    if (overflow) {
        // Exclude hidden RGB from the quantizer and reserve zero independently of its mapping.
        const samples = transparent ? new Uint8Array(opaque * 4) : rgba;
        if (transparent) {
            let to = 0;
            for (let at = 0; at < rgba.length; at += 4) {
                if (rgba[at + 3] < 128) continue;
                samples[to++] = rgba[at];
                samples[to++] = rgba[at + 1];
                samples[to++] = rgba[at + 2];
                samples[to++] = 255;
            }
        }
        const quantized = quantize(samples, available, { format: "rgb565" });
        const mapped = applyPalette(samples, quantized, "rgb565");
        palette = transparent ? [[0, 0, 0], ...quantized] : quantized;
        let from = 0;
        for (let pixel = 0; pixel < area; pixel++) {
            index[pixel] = rgba[pixel * 4 + 3] < 128 ? 0 : mapped[from++] + reserved;
        }
    }
    while (palette.length < 2 || (palette.length & (palette.length - 1)) !== 0) palette.push([0, 0, 0]);

    let colorChanged = 0;
    let colorError = 0;
    for (let pixel = 0; pixel < area; pixel++) {
        const at = pixel * 4;
        if (transparent && index[pixel] === 0) {
            rgba.fill(0, at, at + 4);
            continue;
        }
        const [r, g, b] = palette[index[pixel]];
        const difference = Math.abs(rgba[at] - r) + Math.abs(rgba[at + 1] - g) + Math.abs(rgba[at + 2] - b);
        if (difference) colorChanged++;
        colorError += difference;
        rgba[at] = r;
        rgba[at + 1] = g;
        rgba[at + 2] = b;
        rgba[at + 3] = 255;
    }
    return { index, palette, transparent, opaque, alphaChanged, colorChanged, colorError, quantized: overflow };
}

function encodeFrame(index: Uint8Array, width: number, height: number, palette: number[][],
    centiseconds: number, transparent: boolean, remaining: number): Uint8Array<ArrayBuffer> {
    // A frame has at most one data code per pixel. It also writes bounded
    // clear codes, 255-byte sub-block framing, and its local color table.
    // The stream cannot grow beyond the smaller of that reserve and the output budget.
    const capacity = Math.min(remaining, index.length * 2 + 1024);
    if (capacity <= 0) throw new GifOutputLimit();
    const gif = GIFEncoder({ auto: false, initialCapacity: capacity });
    const { stream } = gif;
    const { writeByte, writeBytes, writeBytesView } = stream;
    let used = 0;
    function reserve(count: number) {
        if (count > capacity - used) throw new GifOutputLimit();
        used += count;
    }
    stream.writeByte = value => { reserve(1); writeByte(value); };
    stream.writeBytes = (value, offset, length = value.length) => { reserve(length); writeBytes(value, offset, length); };
    stream.writeBytesView = (value, offset, length = value.length) => { reserve(length); writeBytesView(value, offset, length); };
    gif.writeFrame(index, width, height, { palette, delay: centiseconds * 10, transparent, transparentIndex: 0, dispose: 1 });
    return gif.bytes();
}

const word = (value: number) => [value & 255, value >> 8];

export function openGifEncoder(sequence: EditableGifSequence, maximum: number = animationLimit.output) {
    if (!validGifSequence(sequence) || !Number.isSafeInteger(maximum) || maximum < 1 || maximum > animationLimit.output) {
        throw new RangeError("Invalid GIF settings");
    }
    const { width, height, loop, frames } = sequence;
    const header = Uint8Array.from([71, 73, 70, 56, 57, 97, ...word(width), ...word(height), 0x70, 0, 0,
        ...(loop.original === null ? [] : [0x21, 0xff, 11, ...new TextEncoder().encode("NETSCAPE2.0"), 3, 1, ...word(loop.original), 0])]);
    const chunk: Uint8Array<ArrayBuffer>[] = [];
    const evidence: GifFrameEvidence[] = [];
    let used = header.length + 1;
    let pending = false;
    return {
        async write(rgba: Uint8Array<ArrayBuffer>) {
            const frame = frames[chunk.length];
            if (!frame || pending || rgba.length !== width * height * 4) throw new RangeError("Invalid GIF frame");
            if (used >= maximum) throw new GifOutputLimit();
            pending = true;
            try {
                const { index, palette, ...facts } = prepareGifPalette(rgba, sequence.maximumColors);
                const bytes = encodeFrame(index, width, height, palette, frame.centiseconds, facts.transparent, maximum - used);
                const [pixels, table] = await Promise.all([gifByteDigest(rgba), gifByteDigest(Uint8Array.from(palette.flat()))]);
                evidence.push({ ...facts, pixels, palette: table, colors: palette.length });
                chunk.push(bytes);
                used += bytes.length;
            } finally {
                pending = false;
            }
        },
        finish() {
            if (pending || chunk.length !== frames.length) throw new RangeError("Incomplete GIF");
            const clear = evidence.some(frame => frame.transparent);
            const output = new Uint8Array(used);
            output.set(header);
            let at = header.length;
            for (const bytes of chunk) {
                // Each frame starts with a Graphic Control Extension. Without
                // a global palette, restore background clears to transparency.
                if (clear) bytes[3] = (bytes[3] & 1) | (2 << 2);
                output.set(bytes, at);
                at += bytes.length;
            }
            // The qualified finish operation writes the one-byte GIF trailer.
            const trailer = GIFEncoder({ auto: false, initialCapacity: 1 });
            trailer.finish();
            output.set(trailer.bytesView(), at);
            chunk.length = 0;
            return { bytes: output.buffer, evidence };
        },
    };
}
