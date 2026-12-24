import { MAX_PIXEL_AREA } from "./imageFile";
import type { FailureCode, ImageDimensions, ImageResult } from "./imageFormatCapabilities";
import type { OpaqueRgb, RasterFrame } from "./imageRasterCodec.client";

export type BmpVariant = "rgb24" | "rgba32";
export type BmpHeader = Readonly<{ dimensions: ImageDimensions; variant: BmpVariant; topDown: boolean; pixelOffset: number; rowStride: number }>;

const FILE_HEADER = 14;
const RGB_HEADER = 40;
const ALPHA_HEADER = 108;
const MASKS = [0x00ff0000, 0x0000ff00, 0x000000ff, 0xff000000];
const SRGB = 0x73524742;

function failure(code: FailureCode, stage: "decode" | "encode" = "decode"): ImageResult<never> {
    return { ok: false, code, detail: { stage } };
}

function stride(width: number, bitsPerPixel: number): number {
    return Math.ceil(width * bitsPerPixel / 32) * 4;
}

export function inspectBmpHeader(bytes: Uint8Array): ImageResult<BmpHeader> {
    if (!(bytes instanceof Uint8Array) || bytes.length < FILE_HEADER + RGB_HEADER || bytes[0] !== 0x42 || bytes[1] !== 0x4d) {
        return failure("invalid-source");
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const size = view.getUint32(2, true);
    const pixelOffset = view.getUint32(10, true);
    const headerSize = view.getUint32(14, true);
    if (size !== bytes.length || view.getUint32(6, true) !== 0 || view.getUint16(26, true) !== 1) return failure("invalid-source");
    const bits = view.getUint16(28, true);
    const compression = view.getUint32(30, true);
    const variant = headerSize === RGB_HEADER && bits === 24 && compression === 0 ? "rgb24" :
        headerSize === ALPHA_HEADER && bits === 32 && compression === 3 ? "rgba32" : null;
    if (!variant) return failure("unsupported-representation");
    if (pixelOffset !== FILE_HEADER + headerSize || pixelOffset >= bytes.length ||
        view.getUint32(46, true) !== 0 || view.getUint32(50, true) !== 0) return failure("invalid-source");
    if (variant === "rgba32" && (MASKS.some((mask, i) => view.getUint32(54 + i * 4, true) !== mask) ||
        view.getUint32(70, true) !== SRGB)) return failure("unsupported-representation");

    const width = view.getInt32(18, true);
    const signedHeight = view.getInt32(22, true);
    const height = Math.abs(signedHeight);
    if (width <= 0 || height === 0) return failure("invalid-source");
    if (width > MAX_PIXEL_AREA / height) return failure("resource-limit");
    const rowStride = stride(width, bits);
    const imageSize = view.getUint32(34, true);
    const actualImageSize = rowStride * height;
    if (actualImageSize !== size - pixelOffset ||
        (imageSize !== actualImageSize && !(variant === "rgb24" && imageSize === 0))) return failure("invalid-source");
    return { ok: true, value: { dimensions: { width, height }, variant, topDown: signedHeight < 0, pixelOffset, rowStride } };
}

export function decodeBmpPixels(bytes: Uint8Array): ImageResult<RasterFrame> {
    const header = inspectBmpHeader(bytes);
    if (!header.ok) return header;
    const { dimensions: { width, height }, variant, pixelOffset, rowStride, topDown } = header.value;
    const alpha = variant === "rgba32";
    try {
        const rgba = new Uint8ClampedArray(width * height * 4);
        for (let y = 0; y < height; y++) {
            let offset = pixelOffset + (topDown ? y : height - 1 - y) * rowStride;
            let out = y * width * 4;
            for (let x = 0; x < width; x++) {
                rgba[out++] = bytes[offset + 2];
                rgba[out++] = bytes[offset + 1];
                rgba[out++] = bytes[offset];
                rgba[out++] = alpha ? bytes[offset + 3] : 255;
                offset += alpha ? 4 : 3;
            }
        }
        return { ok: true, value: { width, height, rgba, color: "srgb-8bit", orientation: "normalized" } };
    } catch { return failure("resource-limit"); }
}

export function encodeBmpPixels(frame: RasterFrame, variant: BmpVariant, background?: OpaqueRgb): ImageResult<Uint8Array> {
    const { width, height, rgba } = frame;
    if (![width, height].every(value => Number.isSafeInteger(value) && value > 0) ||
        !(rgba instanceof Uint8ClampedArray) || frame.color !== "srgb-8bit" || frame.orientation !== "normalized") {
        return failure("invalid-source", "encode");
    }
    if (width > MAX_PIXEL_AREA / height) return failure("resource-limit", "encode");
    if (rgba.length !== width * height * 4) return failure("invalid-source", "encode");
    const opaque = variant === "rgb24";
    if ((!opaque && variant !== "rgba32") || (opaque ? !background ||
        ![background.r, background.g, background.b].every(channel => Number.isInteger(channel) && channel >= 0 && channel <= 255)
        : background !== undefined)) return failure("invalid-option", "encode");
    const depth = opaque ? 24 : 32;
    const rowStride = stride(width, depth);
    const header = opaque ? RGB_HEADER : ALPHA_HEADER;
    const offset = FILE_HEADER + header;
    const pixelBytes = rowStride * height;
    try {
        const bytes = new Uint8Array(offset + pixelBytes);
        const view = new DataView(bytes.buffer);
        bytes[0] = 0x42;
        bytes[1] = 0x4d;
        view.setUint32(2, bytes.length, true);
        view.setUint32(10, offset, true);
        view.setUint32(14, header, true);
        view.setInt32(18, width, true);
        view.setInt32(22, height, true);
        view.setUint16(26, 1, true);
        view.setUint16(28, depth, true);
        view.setUint32(30, opaque ? 0 : 3, true);
        view.setUint32(34, pixelBytes, true);
        if (!opaque) {
            MASKS.forEach((mask, index) => view.setUint32(54 + index * 4, mask, true));
            view.setUint32(70, SRGB, true);
        }
        for (let y = 0; y < height; y++) {
            let out = offset + (height - 1 - y) * rowStride;
            for (let x = 0; x < width; x++) {
                const i = (y * width + x) * 4;
                const alpha = rgba[i + 3];
                if (background) {
                    bytes[out++] = Math.round((rgba[i + 2] * alpha + background.b * (255 - alpha)) / 255);
                    bytes[out++] = Math.round((rgba[i + 1] * alpha + background.g * (255 - alpha)) / 255);
                    bytes[out++] = Math.round((rgba[i] * alpha + background.r * (255 - alpha)) / 255);
                } else {
                    bytes[out++] = rgba[i + 2];
                    bytes[out++] = rgba[i + 1];
                    bytes[out++] = rgba[i];
                    bytes[out++] = alpha;
                }
            }
        }
        return { ok: true, value: bytes };
    } catch { return failure("resource-limit", "encode"); }
}
