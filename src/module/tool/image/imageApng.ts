
import { animationLimit, frameId, validAnimationInventory, validGifCanvas, type AnimationFrame, type AnimationInventory } from "./imageAnimation";
import { delayMilliseconds, nativeAnimationLoop, type EncodedDelay } from "./imageAnimationTiming";
import type { ImageResult } from "./imageFormatCapabilities";

export const pngSignature = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
const chunkLimit = 8192;
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    return value;
});

function crc32(bytes: Uint8Array): number {
    let crc = 0xffff_ffff;
    for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffff_ffff) >>> 0;
}

export function apngChunk(type: string, payload: Uint8Array): Uint8Array<ArrayBuffer> {
    const chunk = new Uint8Array(payload.length + 12);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, payload.length);
    for (let i = 0; i < 4; i++) chunk[i + 4] = type.charCodeAt(i);
    chunk.set(payload, 8);
    view.setUint32(chunk.length - 4, crc32(chunk.subarray(4, chunk.length - 4)));
    return chunk;
}

export interface ApngImageData {
    readonly rowBytes: number;
    readonly rows: number;
    readonly parts: Uint8Array<ArrayBuffer>[];
}

export interface ApngInspection {
    readonly inventory: AnimationInventory;
    readonly alpha: boolean;
    readonly images: readonly ApngImageData[];
}

const invalid = { ok: false, code: "invalid-source" } as const;
const unsupported = { ok: false, code: "unsupported-representation" } as const;
const limit = { ok: false, code: "resource-limit" } as const;

export function inspectApng(bytes: Uint8Array<ArrayBuffer>, sourceId: string): ImageResult<ApngInspection> {
    if (bytes.length > animationLimit.source) return limit;
    if (bytes.length < 45 || !pngSignature.every((byte, index) => bytes[index] === byte)) return invalid;
    const read = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const frames: AnimationFrame[] = [];
    const images: ApngImageData[] = [];
    let canvasWidth = 0;
    let canvasHeight = 0;
    let channels = 0;
    let count = 0;
    let plays = 0;
    let sequence = 0;
    let previous = "";
    let current: ApngImageData | undefined;
    let defaultImage: ApngImageData | undefined;
    let defaultIsFrame = false;
    let srgb = false;
    let offset = 8;
    let chunks = 0;

    while (offset + 12 <= bytes.length) {
        if (++chunks > chunkLimit) return limit;
        const size = read.getUint32(offset);
        if (size > bytes.length - offset - 12) return invalid;
        const start = offset + 8;
        const end = start + size;
        const type = String.fromCharCode(...bytes.subarray(offset + 4, start));
        if (read.getUint32(end) !== crc32(bytes.subarray(offset + 4, end))) return invalid;
        if (chunks === 1 && type !== "IHDR") return invalid;

        switch (type) {
            case "IHDR": {
                if (size !== 13 || chunks !== 1) return invalid;
                canvasWidth = read.getUint32(start);
                canvasHeight = read.getUint32(start + 4);
                if (!validGifCanvas(canvasWidth, canvasHeight)) return limit;
                const color = bytes[start + 9];
                if (bytes[start + 8] !== 8 || (color !== 2 && color !== 6) || bytes[start + 10] ||
                    bytes[start + 11] || bytes[start + 12]) return unsupported;
                channels = color === 6 ? 4 : 3;
                break;
            }
            case "sRGB":
                if (srgb || defaultImage || frames.length || size !== 1 || bytes[start] > 3) return invalid;
                srgb = true;
                break;
            case "acTL":
                if (count || defaultImage || size !== 8) return invalid;
                count = read.getUint32(start);
                plays = read.getUint32(start + 4);
                if (count < 2) return unsupported;
                if (count > animationLimit.frames || canvasWidth * canvasHeight * count > animationLimit.displayed) return limit;
                break;
            case "fcTL": {
                if (!count || size !== 26 || frames.length >= count || (current && !current.parts.length) ||
                    read.getUint32(start) !== sequence++) return invalid;
                const width = read.getUint32(start + 4);
                const height = read.getUint32(start + 8);
                const x = read.getUint32(start + 12);
                const y = read.getUint32(start + 16);
                const dispose = bytes[start + 24];
                const blend = bytes[start + 25];
                if (!width || !height || width > canvasWidth - x || height > canvasHeight - y || dispose > 2 || blend > 1) return invalid;
                if (!defaultImage && (x || y || width !== canvasWidth || height !== canvasHeight)) return invalid;
                const delay: EncodedDelay = { format: "apng", numerator: read.getUint16(start + 20), denominator: read.getUint16(start + 22) };
                const milliseconds = delayMilliseconds(delay);
                const ordinal = frames.length;
                frames.push({ id: frameId(ordinal), ordinal, rectangle: { x, y, width, height }, delay,
                    milliseconds, centiseconds: Math.floor(milliseconds / 10), disposal: dispose as 0 | 1 | 2,
                    blend: blend ? "transparent-over" : "replace" });
                current = { rowBytes: width * channels + 1, rows: height, parts: [] };
                images.push(current);
                break;
            }
            case "IDAT":
                if (!count) return unsupported;
                if (defaultImage && previous !== "IDAT") return invalid;
                if (!defaultImage) {
                    defaultIsFrame = !!current;
                    defaultImage = current ?? { rowBytes: canvasWidth * channels + 1, rows: canvasHeight, parts: [] };
                    if (!current) images.push(defaultImage);
                }
                if (size) defaultImage.parts.push(bytes.subarray(start, end));
                break;
            case "fdAT":
                if (!defaultImage?.parts.length || !current || current === defaultImage || size < 4 ||
                    read.getUint32(start) !== sequence++) return invalid;
                if (size > 4) current.parts.push(bytes.subarray(start + 4, end));
                break;
            case "IEND": {
                if (size || end + 4 !== bytes.length || frames.length !== count || !defaultImage?.parts.length ||
                    images.some(image => !image.parts.length)) return invalid;
                const inventory: AnimationInventory = { format: "apng", sourceId, width: canvasWidth, height: canvasHeight,
                    frames, duration: frames.reduce((sum, frame) => sum + frame.milliseconds, 0), loop: nativeAnimationLoop(plays), encodedLoop: plays,
                    warnings: frames.some(frame => frame.milliseconds === 0) ? ["zero-delay"] : [], defaultImage: defaultIsFrame ? "frame" : "poster" };
                return validAnimationInventory(inventory, sourceId) ? { ok: true, value: { inventory, images, alpha: channels === 4 } } : limit;
            }
            default:
                return unsupported;
        }
        previous = type;
        offset = end + 4;
    }
    return invalid;
}
