import { MAX_SOURCE_BYTES } from "./imageFile";
import type { FailureCode, ImageDimensions, ImageResult } from "./imageFormatCapabilities";

export type IcoFrameEntry = Readonly<{ itemId: string; index: number; dimensions: ImageDimensions; offset: number; byteLength: number; encoding: "png" | "unsupported" }>;

const HEADER = 6;
const ENTRY = 16;
const MAX_FRAMES = 20;
const PRESETS = [16, 32, 48, 64, 128, 256];
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CRC = Uint32Array.from({ length: 256 }, (_, i) => {
    for (let bit = 0; bit < 8; bit++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
    return i >>> 0;
});

function fail(code: FailureCode, stage: "decode" | "package" = "decode"): ImageResult<never> {
    return { ok: false, code, detail: { stage } };
}

function pngFrame(bytes: Uint8Array, dimensions: ImageDimensions): "png" | "unsupported" | "invalid" {
    if (!PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) return "unsupported";
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = 8;
    let pixels = false;
    let endedPixels = false;
    while (offset + 12 <= bytes.length) {
        const length = data.getUint32(offset);
        if (length > bytes.length - offset - 12) return "invalid";
        const type = data.getUint32(offset + 4);
        const content = offset + 8;
        const end = content + length;
        let crc = 0xffffffff;
        for (let i = offset + 4; i < end; i++) crc = (crc >>> 8) ^ CRC[(crc ^ bytes[i]) & 0xff];
        if ((~crc >>> 0) !== data.getUint32(end)) return "invalid";
        if (type === 0x6163544c || type === 0x6663544c || type === 0x66644154) return "invalid";
        if (offset === 8) {
            if (type !== 0x49484452 || length !== 13 || data.getUint32(content) !== dimensions.width ||
                data.getUint32(content + 4) !== dimensions.height || bytes[content + 10] !== 0 ||
                bytes[content + 11] !== 0 || bytes[content + 12] > 1) return "invalid";
            const depths: Record<number, number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
            if (!depths[bytes[content + 9]]?.includes(bytes[content + 8])) return "invalid";
        } else if (type === 0x49484452) return "invalid";
        if (type === 0x49444154) {
            if (endedPixels) return "invalid";
            pixels = true;
        } else if (pixels) endedPixels = true;
        offset = end + 4;
        if (type === 0x49454e44) return pixels && length === 0 && offset === bytes.length ? "png" : "invalid";
    }
    return "invalid";
}

export function parseIcoDirectory(bytes: Uint8Array): ImageResult<readonly IcoFrameEntry[]> {
    if (!(bytes instanceof Uint8Array) || bytes.length < HEADER) return fail("invalid-source");
    if (bytes.length > MAX_SOURCE_BYTES) return fail("resource-limit");
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (data.getUint16(0, true) !== 0 || data.getUint16(2, true) !== 1) return fail("invalid-source");
    const count = data.getUint16(4, true);
    if (count > MAX_FRAMES) return fail("resource-limit");
    const end = HEADER + count * ENTRY;
    if (!count || end > bytes.length) return fail("invalid-source");
    const entries: IcoFrameEntry[] = [];
    for (let index = 0; index < count; index++) {
        const at = HEADER + ENTRY * index;
        const dimensions = { width: bytes[at] || 256, height: bytes[at + 1] || 256 };
        const byteLength = data.getUint32(at + 8, true);
        const offset = data.getUint32(at + 12, true);
        if (bytes[at + 3] || !byteLength || offset < end || offset > bytes.length - byteLength ||
            entries.some(entry => entry.offset < offset + byteLength && offset < entry.offset + entry.byteLength)) return fail("invalid-source");
        const encoding = pngFrame(bytes.subarray(offset, offset + byteLength), dimensions);
        if (encoding === "invalid") return fail("invalid-source");
        entries.push({ itemId: "ico-frame-" + index, index, dimensions, offset, byteLength, encoding });
    }
    return { ok: true, value: entries };
}

export function encodePngIco(frames: readonly Readonly<{ dimensions: ImageDimensions; bytes: Uint8Array }>[]): ImageResult<Uint8Array> {
    if (!frames.length || frames.length > PRESETS.length) return fail("invalid-option", "package");
    let length = HEADER + ENTRY * frames.length;
    let previous = 0;
    for (const frame of frames) {
        const { width, height } = frame.dimensions;
        if (width !== height || width <= previous || !PRESETS.includes(width)) return fail("invalid-option", "package");
        if (!(frame.bytes instanceof Uint8Array) || pngFrame(frame.bytes, frame.dimensions) !== "png") return fail("invalid-source", "package");
        previous = width;
        length += frame.bytes.length;
        if (length > MAX_SOURCE_BYTES) return fail("resource-limit", "package");
    }
    try {
        const bytes = new Uint8Array(length);
        const data = new DataView(bytes.buffer);
        data.setUint16(2, 1, true);
        data.setUint16(4, frames.length, true);
        let offset = HEADER + ENTRY * frames.length;
        frames.forEach((frame, index) => {
            const at = HEADER + ENTRY * index;
            const size = frame.dimensions.width;
            bytes[at] = bytes[at + 1] = size === 256 ? 0 : size;
            data.setUint16(at + 4, 1, true);
            data.setUint16(at + 6, 32, true);
            data.setUint32(at + 8, frame.bytes.length, true);
            data.setUint32(at + 12, offset, true);
            bytes.set(frame.bytes, offset);
            offset += frame.bytes.length;
        });
        return { ok: true, value: bytes };
    } catch { return fail("resource-limit", "package"); }
}
