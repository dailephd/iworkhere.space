
import { crc32, deflateSync } from "node:zlib";

export const redPixel = [255, 0, 0, 255];
export const bluePixel = [0, 0, 255, 255];
export const greenPixel = [0, 255, 0, 255];
export const clearPixel = [0, 0, 0, 0];
export const partialBlue = [0, 0, 255, 128];

export const expectedApngPixels = [
    [redPixel, redPixel, clearPixel].flat(),
    [redPixel, [127, 0, 128, 255], clearPixel].flat(),
    [redPixel, redPixel, bluePixel].flat(),
    [clearPixel, redPixel, clearPixel].flat(),
];

function pngChunk(type: string, data: Buffer): Buffer {
    const bytes = Buffer.alloc(12 + data.length);
    bytes.writeUInt32BE(data.length);
    bytes.write(type, 4);
    data.copy(bytes, 8);
    bytes.writeUInt32BE(crc32(bytes.subarray(4, 8 + data.length)), 8 + data.length);
    return bytes;
}

function unsigned(...values: number[]): Buffer {
    const result = Buffer.alloc(values.length * 4);
    values.forEach((value, index) => result.writeUInt32BE(value, index * 4));
    return result;
}

export function apngFixture(options: { poster?: boolean; plays?: number; rgb?: boolean; extraScanline?: boolean;
    filter?: number; ancillary?: string; frameCount?: number; interlace?: number } = {}) {
    const { poster, plays = 2, rgb, extraScanline, filter = 0, ancillary, frameCount, interlace = 0 } = options;
    const encode = (pixels: readonly number[][], excess = false) => {
        const samples = pixels.flatMap(pixel => rgb ? pixel.slice(0, 3) : pixel);
        const row = Buffer.from([filter, ...samples]);
        return deflateSync(excess ? Buffer.concat([row, row]) : row);
    };
    const frames = rgb ?
        [{ pixels: [redPixel, redPixel, redPixel], x: 0, control: [0, 0] }, { pixels: [bluePixel], x: 1, control: [0, 1] }] :
        [
            { pixels: poster ? [redPixel, redPixel] : [redPixel, redPixel, clearPixel], x: 0, control: [0, 0] },
            { pixels: [partialBlue], x: 1, control: [2, 1] },
            { pixels: [bluePixel], x: 2, control: [1, 0] },
            { pixels: [clearPixel], x: 0, control: [0, 0] },
        ];
    const delays = [[0, 1, 0, 3], [0, 0, 0, 0], [0, 7, 0, 100], [0, 7, 0, 100]];
    const parts = [Buffer.from("89504e470d0a1a0a", "hex"),
        pngChunk("IHDR", Buffer.concat([unsigned(3, 1), Buffer.from([8, rgb ? 2 : 6, 0, 0, interlace])]))];
    if (ancillary) parts.push(pngChunk(ancillary, Buffer.of(0)));
    parts.push(pngChunk("acTL", unsigned(frameCount ?? frames.length, plays)));
    if (poster) parts.push(pngChunk("IDAT", encode([greenPixel, greenPixel, greenPixel])));
    let sequence = 0;
    for (const [ordinal, frame] of frames.entries()) {
        const control = Buffer.concat([unsigned(sequence++, frame.pixels.length, 1, frame.x, 0), Buffer.from([...delays[ordinal], ...frame.control])]);
        parts.push(pngChunk("fcTL", control));
        const data = encode(frame.pixels, !!extraScanline && ordinal === frames.length - 1);
        parts.push(!poster && ordinal === 0 ? pngChunk("IDAT", data) : pngChunk("fdAT", Buffer.concat([unsigned(sequence++), data])));
    }
    parts.push(pngChunk("IEND", Buffer.alloc(0)));
    return Buffer.concat(parts);
}

// VP8 chunks were generated from opaque red and a native canvas WebP with opaque,
// half-alpha and transparent samples. VP8L chunks were generated independently with Pillow.
export const vp8AnimationFixture = Buffer.from(
    "UklGRgABAABXRUJQVlA4WAoAAAASAAAAAwAAAAAAQU5JTQYAAAAAAAAAAgBBTk1GTAAAAAAAAAAAAAMAAAAAABEAAAJWUDggNAAAADACAJ0BKgQAAQAAwBIloAJ0ugH4AfgABGgAAP76IZf/d5qw03f1rf/1o5+uif60c/9ZWABBTk1GgAAAAAAAAAAAAAMAAAAAAAAAAAJBTFBIBQAAAAD/gAD/AFZQOCBaAAAA8AMAnQEqBAABAADAEiWoAnS6AfgB+oFKA/ACtAP4BlAH6AAt2suogAD+/no/+iQX/gz565f/WmSZdT0bhel2mSZdT0f/3L5/+6tzGKWqulGsL7ELv/ycIAAA", "base64");
export const vp8lAnimationFixture = Buffer.from(
    "UklGRuoAAABXRUJQVlA4WAoAAAASAAAAAwAAAAAAQU5JTQYAAAAAAAAAAABBTk1GMAAAAAAAAAAAAAMAAAAAAA0AAAJWUDhMFwAAAC8DAAAQFyAQSNofeo35j/kPbKFKEf0PAEFOTUYoAAAAAQAAAAAAAAAAAAAABwAAAVZQOEwPAAAALwAAABAHENH/AgYiov8BAEFOTUYoAAAAAAAAAAAAAAAAAAAAGwAAAlZQOEwPAAAALwAAAAAHENH//gciov8BAEFOTUYmAAAAAQAAAAAAAAAAAAAAAwAAAlZQOEwNAAAALwAAABAHEBERiIj+BwA=", "base64");

export const expectedVp8lPixels = [
    [redPixel, redPixel, clearPixel, greenPixel].flat(),
    [redPixel, redPixel, partialBlue, greenPixel].flat(),
    [bluePixel, redPixel, clearPixel, greenPixel].flat(),
    [bluePixel, redPixel, clearPixel, greenPixel].flat(),
];
