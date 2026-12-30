import { decodeAvifRaster, encodeAvifRaster, hasAvifEncodeRuntime, inspectAvifSource, readAvifOutput } from "./imageAvif.client";
import { decodeBmpPixels } from "./imageBmp";
import { decodeBmpRaster, encodeBmpRaster, inspectBmpSource, readBmpOutput } from "./imageBmp.client";
import { extendedConverterTargets, ICO_SIZE_OPTIONS, type ConverterSettings } from "./imageConverterExtended";
import { imageFileBasename, MAX_PIXEL_AREA, MAX_SOURCE_BYTES, detectImageFileFormat } from "./imageFile";
import { decodeImageFile } from "./imageFile.client";
import type { FailureCode, FailureDetail, ImageDimensions, ImageResult } from "./imageFormatCapabilities";
import { transformRaster } from "./imageGeometry.client";
import { decodeIcoFrame, encodeIcoFrames, inspectIcoSource, readIcoOutput } from "./imageIco.client";
import { verifyImageOutput, type ExpectedOutput, type OutputReadback, type VerifiedArtifact } from "./imageOutputVerification.client";
import { encodeNativeRaster, readNativeRasterOutput, type RasterFrame } from "./imageRasterCodec.client";
import { admitImageSource, type FormatInspector, type SourceDescriptor } from "./imageSourceAdmission.client";
import { inspectSafeSvg, inspectSvgSource, rasterizeSafeSvg, readTracedSvgOutput } from "./imageSvgRaster.client";
import { traceRasterToSvg } from "./imageSvgTrace.client";
import { validGifCanvas } from "./imageAnimation";

export type ExtendedConversionRequest = Readonly<{ artifactId: string; sourceId: string; file: File;
    descriptor: SourceDescriptor; itemId?: string; settings: ConverterSettings; signal: AbortSignal }>;

type Encoded = { blob: Blob; expected: ExpectedOutput; readback: OutputReadback; losses: readonly string[] };

// A descriptor holds an identity for as long as its owner retains it. No decoded data is cached.
const files = new WeakMap<SourceDescriptor, File>();
const NORMALIZATION = ["metadata-not-preserved", "srgb-8bit-normalization"];
const fourCC = (bytes: Uint8Array, at: number) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);

function fail(code: FailureCode, stage: FailureDetail["stage"] = "admit"): ImageResult<never> {
    return { ok: false, code, detail: { stage } };
}

function stillPng(bytes: Uint8Array): boolean {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let imageData = false;
    for (let at = 8; at + 12 <= bytes.length;) {
        const length = view.getUint32(at);
        if (length > bytes.length - at - 12) return false;
        const type = fourCC(bytes, at + 4);
        if (!/^[A-Za-z]{4}$/.test(type) || type === "acTL" || type === "fcTL" || type === "fdAT") return false;
        if (at === 8 ? (type !== "IHDR" || length !== 13) : type === "IHDR") return false;
        if (type === "IDAT" && length > 0) imageData = true;
        if (type === "IEND") return imageData && length === 0 && at + 12 === bytes.length;
        if (type[0] === type[0].toUpperCase() && type !== "IHDR" && type !== "PLTE" && type !== "IDAT") return false;
        at += length + 12;
    }
    return false;
}

type CheckEncodedAxes = (width: number, height: number) => void;

function stillWebp(bytes: Uint8Array, checkAxes?: CheckEncodedAxes): boolean {
    if (bytes.length < 20) return false;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(4, true) !== bytes.length - 8) return false;
    let imageData = false;
    let at = 12;
    for (; at + 8 <= bytes.length;) {
        const type = fourCC(bytes, at);
        const length = view.getUint32(at + 4, true);
        const padded = length + (length % 2);
        if (padded > bytes.length - at - 8 || (padded !== length && bytes[at + 8 + length] !== 0)) return false;
        if (type === "VP8X") {
            if (at !== 12 || length !== 10 || (bytes[at + 8] & 0x02)) return false;
            if (checkAxes) checkAxes(1 + (view.getUint32(at + 12, true) & 0xffffff),
                1 + view.getUint16(at + 15, true) + bytes[at + 17] * 65536);
        } else if (type === "VP8 " || type === "VP8L") {
            if (imageData || length === 0) return false;
            if (checkAxes && type === "VP8L") {
                if (length < 5 || bytes[at + 8] !== 0x2f) return false;
                const packed = view.getUint32(at + 9, true);
                checkAxes(1 + (packed & 0x3fff), 1 + ((packed >>> 14) & 0x3fff));
            } else if (checkAxes) {
                if (length < 10) return false;
                checkAxes(view.getUint16(at + 14, true) & 0x3fff, view.getUint16(at + 16, true) & 0x3fff);
            }
            imageData = true;
        } else if (type !== "ALPH" && type !== "ICCP" && type !== "EXIF" && type !== "XMP ") return false;
        at += 8 + padded;
    }
    return at === bytes.length && imageData;
}

function stillJpeg(bytes: Uint8Array, checkAxes?: CheckEncodedAxes): boolean {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let frameHeader = false;
    let scanned = false;
    let entropy = false;
    for (let at = 2; at < bytes.length;) {
        if (entropy) while (at < bytes.length && bytes[at] !== 0xff) at++;
        if (bytes[at++] !== 0xff) return false;
        while (bytes[at] === 0xff) at++;
        const marker = bytes[at++];
        if (entropy && (marker === 0 || (marker >= 0xd0 && marker <= 0xd7))) continue;
        entropy = false;
        if (marker === 0xd9) return scanned && at === bytes.length;
        if (marker < 0xc0 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || at + 2 > bytes.length) return false;
        const length = view.getUint16(at);
        if (length < 2 || length > bytes.length - at) return false;
        if (marker === 0xe2 && length >= 6 && fourCC(bytes, at + 2) === "MPF\0") return false;
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xcc) {
            if (frameHeader || (marker !== 0xc0 && marker !== 0xc1 && marker !== 0xc2)) return false;
            if (checkAxes) {
                if (length < 8) return false;
                checkAxes(view.getUint16(at + 5), view.getUint16(at + 3));
            }
            frameHeader = true;
        }
        if (marker === 0xda) {
            if (!frameHeader) return false;
            scanned = true;
            entropy = true;
        }
        at += length;
    }
    return false;
}

async function rasterPixels(bitmap: ImageBitmap, signal: AbortSignal): Promise<ImageResult<RasterFrame>> {
    let canvas: HTMLCanvasElement | undefined;
    const { width, height } = bitmap;
    try {
        if (signal.aborted) return fail("cancelled", "decode");
        if (width <= 0 || height <= 0 || width > MAX_PIXEL_AREA / height) return fail("resource-limit", "decode");
        canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return fail("runtime-unavailable", "decode");
        context.fillRect(width - 1, height - 1, 1, 1);
        if (context.getImageData(width - 1, height - 1, 1, 1).data[3] !== 255) return fail("resource-limit", "decode");
        context.clearRect(width - 1, height - 1, 1, 1);
        context.drawImage(bitmap, 0, 0);
        const rgba = context.getImageData(0, 0, width, height).data;
        return { ok: true, value: { width, height, rgba, color: "srgb-8bit", orientation: "normalized" } };
    } finally {
        bitmap.close();
        if (canvas) { canvas.width = 0; canvas.height = 0; }
    }
}

async function inspectNative(file: File, signal: AbortSignal, boundedGif = false): ReturnType<FormatInspector> {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (signal.aborted) return fail("cancelled");
    const format = detectImageFileFormat(bytes);
    if (!format) return fail("unsupported-format");
    let fits = true;
    const checkAxes: CheckEncodedAxes | undefined = boundedGif ? (width, height) => {
        fits &&= validGifCanvas(width, height);
    } : undefined;
    if (!(format === "png" ? stillPng(bytes) : format === "jpeg" ? stillJpeg(bytes, checkAxes) : stillWebp(bytes, checkAxes))) {
        return fail("unsupported-representation");
    }
    if (checkAxes && format === "png") {
        const header = new DataView(bytes.buffer);
        checkAxes(header.getUint32(16), header.getUint32(20));
    }
    if (!fits) return fail("resource-limit");
    const bitmap = await decodeImageFile(file);
    try {
        if (signal.aborted) return fail("cancelled");
        return { ok: true, value: { format, kind: "still-raster", dimensions: { width: bitmap.width, height: bitmap.height },
            orientation: "normalized", alpha: format === "jpeg" ? "absent" : "unknown", warnings: [] } };
    } finally { bitmap.close(); }
}

export async function inspectGifStillSource(file: File, sourceId: string, signal: AbortSignal): Promise<ImageResult<SourceDescriptor>> {
    const inspect: FormatInspector = (candidate, abort) => inspectNative(candidate, abort, true);
    const result = await admitImageSource({ sourceId, file, signal, operation: "converter-create-gif" },
        { jpeg: inspect, png: inspect, webp: inspect });
    if (signal.aborted) return fail("cancelled");
    if (result.ok) files.set(result.value, file);
    return result;
}

export async function inspectExtendedConverterSource(file: File, sourceId: string, signal: AbortSignal): Promise<ImageResult<SourceDescriptor>> {
    if (signal.aborted) return fail("cancelled");
    if (file.size === 0 || file.size > MAX_SOURCE_BYTES) return fail(file.size === 0 ? "invalid-source" : "resource-limit");
    try {
        const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
        if (signal.aborted) return fail("cancelled");
        const ico = header[0] === 0 && header[1] === 0 && header[2] === 1 && header[3] === 0;
        const result = await admitImageSource({ sourceId, file, signal, operation: ico ? "converter-extract-frame" : "converter-raster" },
            ico ? { ico: inspectIcoSource } : { jpeg: inspectNative, png: inspectNative, webp: inspectNative, svg: inspectSvgSource, bmp: inspectBmpSource, avif: inspectAvifSource });
        if (signal.aborted) return fail("cancelled");
        if (result.ok) files.set(result.value, file);
        return result;
    } catch (error) {
        return fail(signal.aborted ? "cancelled" : error instanceof RangeError ? "resource-limit" : "decode-failed");
    }
}

function bound(file: File, descriptor: SourceDescriptor): boolean {
    return files.get(descriptor) === file && descriptor.byteLength === file.size;
}

async function decode(file: File, descriptor: SourceDescriptor, itemId: string | undefined, signal: AbortSignal, target?: ImageDimensions): Promise<ImageResult<RasterFrame>> {
    if (signal.aborted) return fail("cancelled", "decode");
    if (descriptor.format === "svg") return target ? rasterizeSafeSvg(file, target, signal) : fail("invalid-option");
    if (descriptor.format === "ico") return decodeIcoFrame({ file, descriptor, itemId, signal });
    if (descriptor.format === "avif") return decodeAvifRaster({ file, descriptor, itemId, signal });
    if (descriptor.format === "bmp") return decodeBmpRaster({ file, descriptor, itemId, signal });
    const result = await rasterPixels(await decodeImageFile(file), signal);
    if (result.ok && (result.value.width !== descriptor.dimensions?.width || result.value.height !== descriptor.dimensions.height)) {
        return fail("invalid-source", "decode");
    }
    return result;
}

export async function decodeGifStillSource(file: File, descriptor: SourceDescriptor, signal: AbortSignal): Promise<ImageResult<RasterFrame>> {
    if (!bound(file, descriptor) || descriptor.kind !== "still-raster" ||
        (descriptor.format !== "jpeg" && descriptor.format !== "png" && descriptor.format !== "webp")) return fail("invalid-source", "decode");
    try {
        return await decode(file, descriptor, undefined, signal);
    } catch {
        return fail(signal.aborted ? "cancelled" : "decode-failed", "decode");
    }
}

async function previewPng(frame: RasterFrame, signal: AbortSignal): Promise<ImageResult<Blob>> {
    const scale = Math.min(1, 512 / Math.max(frame.width, frame.height));
    const limited = scale === 1 ? { ok: true as const, value: frame } : transformRaster(frame, {
        mode: "fit", noUpscale: true, target: { width: Math.max(1, Math.round(frame.width * scale)), height: Math.max(1, Math.round(frame.height * scale)) },
    }, { kind: "transparent" }, signal);
    if (!limited.ok) return limited;
    const png = await encodeNativeRaster(limited.value, { format: "png" }, signal);
    if (!png.ok) return png;
    const actual = await readNativeRasterOutput(png.value, signal);
    if (signal.aborted) return fail("cancelled", "verify");
    if (!actual.ok || actual.value.kind !== "still-raster" || actual.value.format !== "png" ||
        actual.value.dimensions.width !== limited.value.width || actual.value.dimensions.height !== limited.value.height) {
        return fail("verification-failed", "verify");
    }
    return png;
}

export async function previewExtendedConverterSource(file: File, descriptor: SourceDescriptor, itemId: string | undefined, signal: AbortSignal): Promise<ImageResult<Blob>> {
    if (signal.aborted) return fail("cancelled");
    if (!bound(file, descriptor)) return fail("invalid-source");
    try {
        let svgDim = descriptor.dimensions;
        if (descriptor.format === "svg") {
            const svg = await inspectSafeSvg(file, signal);
            if (!svg.ok) return svg;
            const [, , width, height] = svg.value.geometry.viewBox;
            const scale = 512 / Math.max(width, height);
            svgDim = { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
        }
        const decoded = await decode(file, descriptor, itemId, signal, svgDim);
        return decoded.ok ? await previewPng(decoded.value, signal) : decoded;
    } catch (error) {
        return fail(signal.aborted ? "cancelled" : error instanceof RangeError ? "resource-limit" : "decode-failed", "decode");
    }
}

async function encodeIcon(request: ExtendedConversionRequest, sizes: readonly number[]): Promise<ImageResult<Encoded>> {
    const { file, descriptor, itemId, signal } = request;
    if (!sizes.length || new Set(sizes).size !== sizes.length || sizes.some(size => !ICO_SIZE_OPTIONS.some(preset => size === preset))) {
        return fail("invalid-option", "package");
    }
    const source = descriptor.format === "svg" ? undefined : await decode(file, descriptor, itemId, signal);
    if (source && !source.ok) return source;
    const frames: { dimensions: ImageDimensions; blob: Blob }[] = [];
    for (const size of [...sizes].sort((a, b) => a - b)) {
        const dimensions = { width: size, height: size };
        const frame = source?.ok ? transformRaster(source.value, { mode: "pad", target: dimensions, noUpscale: false },
            { kind: "transparent" }, signal) : await rasterizeSafeSvg(file, dimensions, signal);
        if (!frame.ok) return frame;
        const png = await encodeNativeRaster(frame.value, { format: "png" }, signal);
        if (!png.ok) return png;
        frames.push({ dimensions, blob: png.value });
    }
    const ico = await encodeIcoFrames(frames, signal);
    return ico.ok ? { ok: true, value: { blob: ico.value, expected: { format: "ico", kind: "image-collection",
        frames: frames.map(frame => frame.dimensions) }, readback: readIcoOutput, losses: NORMALIZATION } } : ico;
}

async function encode(request: ExtendedConversionRequest): Promise<ImageResult<Encoded>> {
    const { settings, file, descriptor, itemId, signal } = request;
    if (settings.target === "ico") return encodeIcon(request, settings.sizes);
    const dimensions = "dimensions" in settings ? settings.dimensions : undefined;
    if (dimensions && descriptor.format !== "svg") return fail("invalid-option");
    const result = await decode(file, descriptor, itemId, signal, dimensions);
    if (!result.ok) return result;
    if (signal.aborted) return fail("cancelled", "encode");
    const { width, height } = result.value;
    if (settings.target === "svg") {
        const traced = await traceRasterToSvg(result.value, settings.trace, signal);
        if (!traced.ok) return traced;
        return { ok: true, value: { blob: traced.value, expected: { kind: "vector-document", format: "svg",
            tracing: true, viewBox: [0, 0, width, height] }, readback: readTracedSvgOutput,
            losses: [...NORMALIZATION, "vector-approximation", "alpha-approximation"] } };
    }
    const { target } = settings;
    if (settings.target === "avif") {
        const avif = await encodeAvifRaster(result.value, { format: "avif", quality: settings.quality }, signal);
        return avif.ok ? { ok: true, value: { blob: avif.value, expected: { kind: "still-raster", format: "avif",
            dimensions: { width, height } }, readback: readAvifOutput, losses: [...NORMALIZATION, "lossy-encoding"] } } : avif;
    }
    const blob = settings.target === "bmp"
        ? await encodeBmpRaster(result.value, { format: "bmp", variant: settings.variant, background: settings.background }, signal)
        : await encodeNativeRaster(result.value, settings.target === "jpeg"
            ? { format: "jpeg", quality: settings.quality, background: settings.background }
            : settings.target === "webp" ? { format: "webp", quality: settings.quality } : { format: "png" }, signal);
    if (!blob.ok) return blob;
    const losses = [...NORMALIZATION];
    if (target === "jpeg" || target === "webp") losses.push("lossy-encoding");
    if (target === "jpeg" || (settings.target === "bmp" && settings.variant === "rgb24")) losses.push("opaque-background");
    return { ok: true, value: { blob: blob.value, expected: { kind: "still-raster", format: target,
        dimensions: { width, height } }, readback: target === "bmp" ? readBmpOutput : readNativeRasterOutput, losses } };
}

async function previewArtifact(artifact: VerifiedArtifact, signal: AbortSignal): Promise<ImageResult<Blob>> {
    const { blob, facts } = artifact;
    if (facts.kind === "vector-document") {
        const [, , width, height] = facts.viewBox;
        const frame = await rasterizeSafeSvg(blob, { width, height }, signal);
        return frame.ok ? previewPng(frame.value, signal) : frame;
    }
    if (facts.kind === "image-collection") {
        const file = new File([blob], artifact.filename, { type: blob.type });
        const framed = await inspectIcoSource(file, signal);
        if (!framed.ok) return framed;
        const itemId = framed.value.items?.at(-1)?.itemId;
        const frame = await decodeIcoFrame({ file, descriptor: { ...framed.value, sourceId: artifact.sourceId,
            byteLength: file.size }, itemId, signal });
        return frame.ok ? previewPng(frame.value, signal) : frame;
    }
    if (facts.kind !== "still-raster") return fail("verification-failed", "verify");
    if (facts.format === "png" && facts.dimensions.width <= 512 && facts.dimensions.height <= 512) return { ok: true, value: blob };
    const frame = facts.format === "bmp" ? decodeBmpPixels(new Uint8Array(await blob.arrayBuffer())) :
        await rasterPixels(await createImageBitmap(blob), signal);
    return frame.ok ? previewPng(frame.value, signal) : frame;
}

export async function convertExtendedImage(request: ExtendedConversionRequest): Promise<ImageResult<Readonly<{ artifact: VerifiedArtifact; preview: Blob }>>> {
    const { file, descriptor, artifactId, sourceId, itemId, settings, signal } = request;
    if (signal.aborted) return fail("cancelled");
    if (!artifactId.trim() || !bound(file, descriptor) || sourceId !== descriptor.sourceId ||
        (descriptor.format !== "ico" && itemId !== undefined)) return fail("invalid-source");
    if (settings.target === "avif" && !hasAvifEncodeRuntime()) return fail("runtime-unavailable", "encode");
    if (!extendedConverterTargets(descriptor, itemId, true).includes(settings.target)) return fail("invalid-option");
    try {
        const encoded = await encode(request);
        if (!encoded.ok) return encoded;
        if (signal.aborted) return fail("cancelled", "verify");
        const { blob, expected, readback, losses } = encoded.value;
        const extension = expected.format === "jpeg" ? "jpg" : expected.format;
        const stem = imageFileBasename(file.name).replace(/[\u0000-\u001f\u007f\\/:*?"<>|\u202a-\u202e\u2066-\u2069]/g, "_").slice(0, 160).trim() || "image";
        const frame = itemId ? "-frame-" + (Number(itemId.slice("ico-frame-".length)) + 1) : "";
        const filename = stem + frame + "-converted." + extension;
        const checked = await verifyImageOutput({ artifactId, sourceId, itemId, filename, blob, expected, losses, signal }, readback);
        if (!checked.ok) return checked;
        const preview = await previewArtifact(checked.value, signal);
        if (signal.aborted) return fail("cancelled", "verify");
        return preview.ok ? { ok: true, value: { artifact: checked.value, preview: preview.value } } : preview;
    } catch (error) {
        return fail(signal.aborted ? "cancelled" : error instanceof RangeError ? "resource-limit" : "encode-failed", "encode");
    }
}
