
import { animationLimit, frameId, validAnimationInventory, validGifCanvas, type AnimationFrame, type AnimationInventory } from "./imageAnimation";
import { nativeAnimationLoop } from "./imageAnimationTiming";
import type { ImageResult } from "./imageFormatCapabilities";

const invalid = { ok: false, code: "invalid-source" } as const;
const unsupported = { ok: false, code: "unsupported-representation" } as const;
const limit = { ok: false, code: "resource-limit" } as const;

export function readWebp24(bytes: Uint8Array, start: number): number {
    return bytes[start] | bytes[start + 1] << 8 | bytes[start + 2] << 16;
}

export function writeWebp24(bytes: Uint8Array, start: number, value: number): void {
    bytes[start] = value & 255;
    bytes[start + 1] = (value >>> 8) & 255;
    bytes[start + 2] = (value >>> 16) & 255;
}

interface WebpChunk {
    readonly type: string;
    readonly start: number;
    readonly end: number;
    readonly next: number;
}

function fourcc(bytes: Uint8Array, offset: number): string {
    return String.fromCharCode(...bytes.subarray(offset, offset + 4));
}

function chunk(bytes: Uint8Array, offset: number, limit: number): WebpChunk | undefined {
    if (limit - offset < 8) return;
    const size = new DataView(bytes.buffer, bytes.byteOffset + offset + 4, 4).getUint32(0, true);
    const start = offset + 8;
    const end = start + size;
    const next = end + size % 2;
    if (next > limit || (end !== next && bytes[end] !== 0)) return;
    return { type: fourcc(bytes, offset), start, end, next };
}

function validRiff(bytes: Uint8Array): boolean {
    return bytes.length >= 20 && fourcc(bytes, 0) === "RIFF" && fourcc(bytes, 8) === "WEBP" &&
        new DataView(bytes.buffer, bytes.byteOffset + 4, 4).getUint32(0, true) === bytes.length - 8;
}

function extendedCanvas(bytes: Uint8Array, header: WebpChunk) {
    if (header.end - header.start !== 10 || bytes[header.start] & 0xc1 || readWebp24(bytes, header.start + 1)) return;
    return { flags: bytes[header.start], width: readWebp24(bytes, header.start + 4) + 1, height: readWebp24(bytes, header.start + 7) + 1 };
}

interface WebpImage {
    readonly width: number;
    readonly height: number;
    readonly alpha: boolean;
    readonly codec: "VP8" | "VP8L";
    readonly parts: Uint8Array<ArrayBuffer>;
}

function inspectImage(bytes: Uint8Array<ArrayBuffer>, offset: number, end: number): WebpImage | undefined {
    let image = chunk(bytes, offset, end);
    let alphaChunk: WebpChunk | undefined;
    if (image?.type === "ALPH") {
        alphaChunk = image;
        image = chunk(bytes, image.next, end);
    }
    if (!image || image.next !== end) return;
    const { start } = image;
    const size = image.end - start;
    const parts = bytes.subarray(offset, end);
    if (image.type === "VP8L") {
        if (alphaChunk || size < 6 || bytes[start] !== 0x2f) return;
        const bits = new DataView(bytes.buffer, bytes.byteOffset + start + 1, 4).getUint32(0, true);
        if (bits >>> 29) return;
        return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, alpha: !!(bits & 0x10000000), codec: "VP8L", parts };
    }
    if (image.type !== "VP8 " || size <= 10 || bytes[start + 3] !== 0x9d || bytes[start + 4] !== 1 || bytes[start + 5] !== 0x2a) return;
    const tag = readWebp24(bytes, start);
    if ((tag & 1) || !(tag & 16) || ((tag >>> 1) & 7) > 3 || (tag >>> 5) > size - 10) return;
    const view = new DataView(bytes.buffer, bytes.byteOffset + start + 6, 4);
    const width = view.getUint16(0, true);
    const height = view.getUint16(2, true);
    if ((width | height) & 0xc000 || !width || !height) return;
    if (alphaChunk) {
        const alphaSize = alphaChunk.end - alphaChunk.start;
        const flags = bytes[alphaChunk.start];
        const method = flags & 3;
        if (alphaSize < 2 || method > 1 || flags & 0xe0 || (!method && alphaSize !== 1 + width * height)) return;
    }
    return { width, height, alpha: !!alphaChunk, codec: "VP8", parts };
}

export function inspectEncodedStillWebp(bytes: Uint8Array<ArrayBuffer>): ImageResult<WebpImage> {
    if (bytes.length > animationLimit.output) return limit;
    if (!validRiff(bytes)) return invalid;
    const header = chunk(bytes, 12, bytes.length);
    if (!header) return invalid;
    if (header.type !== "VP8X") {
        const image = inspectImage(bytes, 12, bytes.length);
        return image && header.type !== "ALPH" ? { ok: true, value: image } : invalid;
    }
    const canvas = extendedCanvas(bytes, header);
    if (!canvas || canvas.flags & ~0x30) return unsupported;
    let offset = header.next;
    if (canvas.flags & 0x20) {
        const profile = chunk(bytes, offset, bytes.length);
        if (!profile || profile.type !== "ICCP" || profile.end - profile.start < 128 ||
            profile.end - profile.start > 4096 || fourcc(bytes, profile.start + 36) !== "acsp") return unsupported;
        offset = profile.next;
    }
    const image = inspectImage(bytes, offset, bytes.length);
    if (!image || canvas.width !== image.width || canvas.height !== image.height || (!!(canvas.flags & 16) !== image.alpha)) return invalid;
    return { ok: true, value: image };
}

export interface AnimatedWebpInspection {
    readonly inventory: AnimationInventory;
    readonly alpha: boolean;
}

export function inspectAnimatedWebp(bytes: Uint8Array<ArrayBuffer>, sourceId: string): ImageResult<AnimatedWebpInspection> {
    if (bytes.length > animationLimit.source) return limit;
    if (!validRiff(bytes)) return invalid;
    const header = chunk(bytes, 12, bytes.length);
    if (header?.type !== "VP8X") return unsupported;
    const canvas = extendedCanvas(bytes, header);
    if (!canvas) return invalid;
    if (!(canvas.flags & 2) || canvas.flags & ~0x12) return unsupported;
    const { width, height } = canvas;
    if (!validGifCanvas(width, height)) return limit;
    const animation = chunk(bytes, header.next, bytes.length);
    if (!animation || animation.type !== "ANIM" || animation.end - animation.start !== 6) return invalid;
    const control = new DataView(bytes.buffer, bytes.byteOffset + animation.start, 6);
    if (control.getUint32(0, true) !== 0) return unsupported;
    const plays = control.getUint16(4, true);
    const frames: AnimationFrame[] = [];
    let alpha = false;
    let duration = 0;

    for (let offset = animation.next; offset < bytes.length;) {
        const entry = chunk(bytes, offset, bytes.length);
        if (!entry || entry.type !== "ANMF" || entry.end - entry.start < 24) return invalid;
        const ordinal = frames.length;
        if (ordinal >= animationLimit.frames || (ordinal + 1) * width * height > animationLimit.displayed) return limit;
        const start = entry.start;
        const x = 2 * readWebp24(bytes, start);
        const y = 2 * readWebp24(bytes, start + 3);
        const w = readWebp24(bytes, start + 6) + 1;
        const h = readWebp24(bytes, start + 9) + 1;
        const milliseconds = readWebp24(bytes, start + 12);
        const flags = bytes[start + 15];
        if (w > width - x || h > height - y || flags & ~3) return invalid;
        const image = inspectImage(bytes, start + 16, entry.end);
        if (!image || image.width !== w || image.height !== h) return invalid;
        alpha ||= image.alpha;
        duration += milliseconds;
        frames.push({ id: frameId(ordinal), ordinal, rectangle: { x, y, width: w, height: h }, milliseconds,
            centiseconds: Math.floor(milliseconds / 10), delay: { format: "webp", milliseconds }, disposal: flags & 1 ? 1 : 0,
            blend: flags & 2 ? "replace" : "transparent-over", codec: image.codec, alpha: image.alpha });
        offset = entry.next;
    }
    if (frames.length < 2) return unsupported;
    if (alpha !== !!(canvas.flags & 16)) return invalid;
    const inventory: AnimationInventory = { format: "webp", sourceId, width, height, frames, duration,
        loop: nativeAnimationLoop(plays), encodedLoop: plays, background: 0, warnings: frames.some(frame => frame.milliseconds === 0) ? ["zero-delay"] : [] };
    return validAnimationInventory(inventory, sourceId) ? { ok: true, value: { inventory, alpha } } : limit;
}

export function webpChunk(type: string, data: Uint8Array): Uint8Array<ArrayBuffer> {
    const bytes = new Uint8Array(8 + data.length + data.length % 2);
    for (let index = 0; index < 4; index++) bytes[index] = type.charCodeAt(index);
    new DataView(bytes.buffer).setUint32(4, data.length, true);
    bytes.set(data, 8);
    return bytes;
}
