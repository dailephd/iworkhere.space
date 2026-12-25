import { detectImageFileFormat, IMAGE_FILE_ENCODING, MAX_PIXEL_AREA, type ImageFileFormat } from "./imageFile";
import { validateImageConverterQuality } from "./imageConverter";
import type { FailureCode, ImageResult } from "./imageFormatCapabilities";
import type { OutputFacts } from "./imageOutputVerification.client";
import type { SourceDescriptor } from "./imageSourceAdmission.client";

export type RasterFrame = Readonly<{
    width: number; height: number; rgba: Uint8ClampedArray; color: "srgb-8bit"; orientation: "normalized";
}>;
export type OpaqueRgb = Readonly<{ r: number; g: number; b: number }>;
export type DecodeRequest = Readonly<{ file: File; descriptor: SourceDescriptor; itemId?: string; signal: AbortSignal }>;
export type RasterEncodeOptions = { format: "png" } | { format: "jpeg"; quality: number; background: OpaqueRgb } |
    { format: "webp"; quality: number } | { format: "bmp"; variant: "rgb24" | "rgba32"; background?: OpaqueRgb } |
    { format: "avif"; quality: number };
export type RasterDecode = (request: DecodeRequest) => Promise<ImageResult<RasterFrame>>;
export type RasterEncode = (frame: RasterFrame, options: RasterEncodeOptions, signal: AbortSignal) => Promise<ImageResult<Blob>>;

function failure(stage: "encode" | "verify", code: FailureCode): ImageResult<never> {
    return { ok: false, code, detail: { stage } };
}

function validAxes(width: number, height: number): boolean {
    return Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0;
}

function validRgb(color: OpaqueRgb): boolean {
    return !!color && [color.r, color.g, color.b].every(channel => Number.isInteger(channel) && channel >= 0 && channel <= 255);
}

async function readSignature(blob: Blob): Promise<ImageFileFormat | null> {
    return detectImageFileFormat(new Uint8Array(await blob.slice(0, 12).arrayBuffer()));
}

export async function encodeNativeRaster(
    frame: RasterFrame, options: RasterEncodeOptions, signal: AbortSignal,
): Promise<ImageResult<Blob>> {
    if (signal.aborted) return failure("encode", "cancelled");
    if (!options) return failure("encode", "invalid-option");
    const format = options.format;
    if (format !== "png" && format !== "jpeg" && format !== "webp") return failure("encode", "unsupported-format");
    if ((format !== "png" && validateImageConverterQuality(options.quality)) ||
        (format === "jpeg" && !validRgb(options.background))) return failure("encode", "invalid-option");
    return encodeCanvas(frame, format, format === "png" ? undefined : options.quality / 100,
        format === "jpeg" ? options.background : undefined, signal);
}

export async function encodeNativeResizerRaster(
    frame: RasterFrame, format: ImageFileFormat, signal: AbortSignal,
): Promise<ImageResult<Blob>> {
    if (signal.aborted) return failure("encode", "cancelled");
    if (format !== "jpeg" && format !== "png" && format !== "webp") return failure("encode", "unsupported-format");
    return encodeCanvas(frame, format, format === "png" ? undefined : 0.92,
        format === "jpeg" ? { r: 255, g: 255, b: 255 } : undefined, signal);
}

async function encodeCanvas(
    frame: RasterFrame, format: ImageFileFormat, quality: number | undefined, background: OpaqueRgb | undefined,
    signal: AbortSignal,
): Promise<ImageResult<Blob>> {
    if (!frame || !validAxes(frame.width, frame.height) || frame.color !== "srgb-8bit" ||
        frame.orientation !== "normalized" || !(frame.rgba instanceof Uint8ClampedArray)) {
        return failure("encode", "protocol-failed");
    }
    const { width, height } = frame;
    if (width > MAX_PIXEL_AREA / height) return failure("encode", "resource-limit");
    if (frame.rgba.length !== 4 * width * height) return failure("encode", "protocol-failed");
    if (typeof document === "undefined") return failure("encode", "runtime-unavailable");

    let source: HTMLCanvasElement | undefined;
    let flattened: HTMLCanvasElement | undefined;
    try {
        source = document.createElement("canvas");
        source.width = width;
        source.height = height;
        const context = source.getContext("2d");
        if (!context) return failure("encode", "runtime-unavailable");
        const pixels = context.createImageData(width, height);
        pixels.data.set(frame.rgba);
        context.putImageData(pixels, 0, 0);

        if (background) {
            flattened = document.createElement("canvas");
            flattened.width = width;
            flattened.height = height;
            const destination = flattened.getContext("2d");
            if (!destination) return failure("encode", "runtime-unavailable");
            const { r, g, b } = background;
            destination.fillStyle = `rgb(${r}, ${g}, ${b})`;
            destination.fillRect(0, 0, width, height);
            destination.drawImage(source, 0, 0);
        }
        const canvas = flattened ?? source;
        if (typeof canvas.toBlob !== "function") return failure("encode", "runtime-unavailable");
        const mime = IMAGE_FILE_ENCODING[format].mime;
        const blob = await new Promise<Blob | null>(resolve => {
            if (quality === undefined) canvas.toBlob(resolve, mime);
            else canvas.toBlob(resolve, mime, quality);
        });
        if (signal.aborted) return failure("encode", "cancelled");
        if (!blob || blob.size === 0 || blob.type !== mime) return failure("encode", "encode-failed");
        const signature = await readSignature(blob);
        if (signal.aborted) return failure("encode", "cancelled");
        if (signature !== format) return failure("encode", "encode-failed");
        return { ok: true, value: blob };
    } catch {
        return failure("encode", signal.aborted ? "cancelled" : "encode-failed");
    } finally {
        if (flattened) { flattened.width = 0; flattened.height = 0; }
        if (source) { source.width = 0; source.height = 0; }
    }
}

export async function readNativeRasterOutput(blob: Blob, signal: AbortSignal): Promise<ImageResult<OutputFacts>> {
    if (signal.aborted) return failure("verify", "cancelled");
    if (!(blob instanceof Blob) || blob.size === 0) return failure("verify", "verification-failed");
    let bitmap: ImageBitmap | undefined;
    try {
        const format = await readSignature(blob);
        if (signal.aborted) return failure("verify", "cancelled");
        if (!format) return failure("verify", "unsupported-format");
        if (typeof createImageBitmap !== "function") return failure("verify", "runtime-unavailable");
        bitmap = await createImageBitmap(blob);
        if (signal.aborted) return failure("verify", "cancelled");
        const { width, height } = bitmap;
        if (!validAxes(width, height)) return failure("verify", "verification-failed");
        if (width > MAX_PIXEL_AREA / height) return failure("verify", "resource-limit");
        return { ok: true, value: { kind: "still-raster", format, dimensions: { width, height } } };
    } catch {
        return failure("verify", signal.aborted ? "cancelled" : "decode-failed");
    } finally {
        bitmap?.close();
    }
}
