import { encodeAvifRaster, hasAvifEncodeRuntime, readAvifOutput } from "./imageAvif.client";
import { avifEncodeWithinLimit } from "./imageAvif.workerType";
import { planByteTargetCandidates, searchOrderedByteCandidates, type NativeCompressionFormat,
    type OrderedByteStep } from "./imageByteTarget";
import { imageCompressorFilename, validateImageCompressorQuality } from "./imageCompressor";
import { imageFileBasename, MAX_PIXEL_AREA } from "./imageFile";
import { decodeImageFile } from "./imageFile.client";
import type { FailureCode, ImageResult } from "./imageFormatCapabilities";
import { transformRaster } from "./imageGeometry.client";
import { verifyImageOutput, type VerifiedArtifact } from "./imageOutputVerification.client";
import { encodeLosslessPng } from "./imagePngLossless.client";
import { encodeNativeRaster, readNativeRasterOutput, type RasterFrame } from "./imageRasterCodec.client";
import { admitImageSource, type FormatInspector } from "./imageSourceAdmission.client";

export type AdvancedCompressionOptions =
    { mode: "compare"; format: "avif"; quality: number } |
    { mode: "quality"; format: NativeCompressionFormat; quality: number | null } |
    { mode: "target"; format: NativeCompressionFormat; maxBytes: number; qualityFloor: number | null; allowResize: boolean;
        losslessPngFallback?: boolean };
export type AdvancedCompressionRequest = Readonly<{
    sourceId: string; file: File; options: AdvancedCompressionOptions; signal: AbortSignal; variantId?: string;
}>;

interface AdvancedCompressionArtifact extends VerifiedArtifact {
    readonly losslessPng?: true;
}

interface TargetCandidate {
    byteLength: number;
    facts: VerifiedArtifact["facts"];
    eligible?: AdvancedCompressionArtifact;
}

const fail = (code: FailureCode): ImageResult<never> => ({ ok: false, code });
const white = { r: 255, g: 255, b: 255 } as const;

const fourCC = (bytes: Uint8Array, at: number) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);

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

function stillWebp(bytes: Uint8Array): boolean {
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
        } else if (type === "VP8 " || type === "VP8L") {
            if (imageData || length === 0) return false;
            imageData = true;
        } else if (type !== "ALPH" && type !== "ICCP" && type !== "EXIF" && type !== "XMP ") return false;
        at += 8 + padded;
    }
    return at === bytes.length && imageData;
}

function stillJpeg(bytes: Uint8Array): boolean {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let frameHeader = false;
    let scanned = false;
    let entropy = false;
    for (let at = 2; at < bytes.length;) {
        if (entropy) {
            while (at < bytes.length && bytes[at] !== 0xff) at++;
        }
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

function validOptions(options: AdvancedCompressionOptions): boolean {
    if (options?.mode === "compare") return options.format === "avif" && !validateImageCompressorQuality(options.quality);
    if (!options || (options.format !== "jpeg" && options.format !== "png" && options.format !== "webp")) return false;
    if (options.mode !== "quality" && (options.mode !== "target" || !Number.isSafeInteger(options.maxBytes) || options.maxBytes <= 0 ||
        typeof options.allowResize !== "boolean")) return false;
    if (options.mode === "target" && options.losslessPngFallback !== undefined &&
        typeof options.losslessPngFallback !== "boolean") return false;
    const quality = options.mode === "quality" ? options.quality : options.qualityFloor;
    return options.format === "png" ? quality === null : quality !== null && !validateImageCompressorQuality(quality);
}

async function loadFrame(request: AdvancedCompressionRequest): Promise<ImageResult<RasterFrame>> {
    const { sourceId, file, signal } = request;
    const job: { frame?: RasterFrame } = {};
    function inspector(format: NativeCompressionFormat, isStill: (bytes: Uint8Array) => boolean): FormatInspector {
        return async (candidate, candidateSignal) => {
            if (candidate !== file) return fail("invalid-source");
            const still = isStill(new Uint8Array(await candidate.arrayBuffer()));
            if (candidateSignal.aborted) return fail("cancelled");
            if (!still) return fail("unsupported-representation");
            const bitmap = await decodeImageFile(candidate);
            let canvas: HTMLCanvasElement | undefined;
            try {
                if (candidateSignal.aborted) return fail("cancelled");
                const { width, height } = bitmap;
                if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) return fail("invalid-source");
                if (width > MAX_PIXEL_AREA / height || (request.options.mode === "compare" && !avifEncodeWithinLimit(width, height))) {
                    return fail("resource-limit");
                }
                if (typeof document === "undefined") return fail("runtime-unavailable");
                canvas = document.createElement("canvas");
                canvas.width = width;
                canvas.height = height;
                const context = canvas.getContext("2d", { willReadFrequently: true });
                if (!context) return fail("runtime-unavailable");
                context.fillRect(width - 1, height - 1, 1, 1);
                if (context.getImageData(width - 1, height - 1, 1, 1).data[3] !== 255) return fail("resource-limit");
                context.clearRect(width - 1, height - 1, 1, 1);
                context.drawImage(bitmap, 0, 0);
                const rgba = context.getImageData(0, 0, width, height).data;
                if (candidateSignal.aborted) return fail("cancelled");
                if (rgba.length !== width * height * 4) return fail("protocol-failed");
                job.frame = { width, height, rgba, color: "srgb-8bit", orientation: "normalized" };
                return { ok: true, value: { format, kind: "still-raster", dimensions: { width, height }, orientation: "normalized",
                    alpha: format === "jpeg" ? "absent" : "unknown", warnings: [] } };
            } finally {
                bitmap.close();
                if (canvas) { canvas.width = 0; canvas.height = 0; }
            }
        };
    }

    const result = await admitImageSource({ sourceId, file, signal, operation: "compress" }, {
        jpeg: inspector("jpeg", stillJpeg), png: inspector("png", stillPng), webp: inspector("webp", stillWebp),
    });
    if (signal.aborted) return fail("cancelled");
    if (!result.ok) return result;
    const frame = job.frame;
    if (!frame || result.value.orientation !== "normalized" ||
        result.value.dimensions?.width !== frame.width || result.value.dimensions.height !== frame.height) return fail("protocol-failed");
    return { ok: true, value: frame };
}

class CandidateRejected {
    constructor(readonly failure: Extract<ImageResult<VerifiedArtifact>, { ok: false }>) {}
}

export async function compressAdvancedImage(request: AdvancedCompressionRequest): Promise<ImageResult<AdvancedCompressionArtifact>> {
    const { sourceId, file, variantId, signal } = request;
    const options = { ...request.options };
    if (signal.aborted) return fail("cancelled");
    if (!validOptions(options) || (variantId !== undefined && (typeof variantId !== "string" || !variantId.trim()))) return fail("invalid-option");

    if (options.mode === "compare" && (variantId !== "avif" || !hasAvifEncodeRuntime())) {
        return fail(variantId !== "avif" ? "invalid-option" : "runtime-unavailable");
    }
    const loaded = await loadFrame(request);
    if (signal.aborted) return fail("cancelled");
    if (!loaded.ok) return loaded;
    const source = loaded.value;
    if (options.mode === "compare") {
        const encoded = await encodeAvifRaster(source, { format: "avif", quality: options.quality }, signal);
        if (signal.aborted) return fail("cancelled");
        if (!encoded.ok) return encoded;
        return verifyImageOutput({ artifactId: JSON.stringify([sourceId, variantId]), sourceId, variantId,
            blob: encoded.value, filename: imageFileBasename(file.name) + "-compressed.avif",
            losses: ["metadata-removed", "color-depth-normalized", "lossy-encoding"], signal,
            expected: { kind: "still-raster", format: "avif", dimensions: { width: source.width, height: source.height } },
        }, readAvifOutput);
    }
    const { format } = options;
    const losses = ["metadata-removed", "color-depth-normalized"];
    if (format !== "png") losses.push("lossy-encoding");
    if (format === "jpeg") losses.push("alpha-flattened");
    const filename = imageCompressorFilename(file.name, format);
    const artifactId = JSON.stringify([sourceId, variantId ?? null]);

    async function encode(frame: RasterFrame, quality: number | null, losslessPng = false): Promise<ImageResult<AdvancedCompressionArtifact>> {
        if (format !== "png" && quality === null) return fail("protocol-failed");
        const encoded = losslessPng ? await encodeLosslessPng(frame, signal) :
            await encodeNativeRaster(frame, format === "png" ? { format } :
            format === "jpeg" ? { format, quality: quality!, background: white } : { format, quality: quality! }, signal);
        if (signal.aborted) return fail("cancelled");
        if (!encoded.ok) return encoded;
        const verified = await verifyImageOutput({ artifactId, sourceId, variantId, blob: encoded.value, filename, losses, signal,
            expected: { kind: "still-raster", format, dimensions: { width: frame.width, height: frame.height } },
        }, readNativeRasterOutput);
        if (!losslessPng) return verified;
        if (!verified.ok) return { ...verified, detail: { stage: "verify", reason: "lossless-png" } };
        return { ok: true, value: { ...verified.value, losslessPng: true } };
    }

    if (options.mode === "quality") return encode(source, options.quality);
    const plan = planByteTargetCandidates({ ...options, dimensions: { width: source.width, height: source.height } });
    if (!plan.ok) return plan;
    const candidates = plan.value;
    const cancelled = new CandidateRejected({ ok: false, code: "cancelled" });
    const checkpoint = () => { if (signal.aborted) throw cancelled; };
    const { maxBytes, losslessPngFallback } = options;

    function measure(result: ImageResult<AdvancedCompressionArtifact>): TargetCandidate {
        if (!result.ok) throw new CandidateRejected(result);
        const { byteLength, facts } = result.value;
        const candidate = { byteLength, facts, ...(byteLength <= maxBytes && { eligible: result.value }) };
        return candidate;
    }

    function* steps(): Generator<OrderedByteStep<TargetCandidate>> {
        let frame: RasterFrame = source;
        for (const candidate of candidates) {
            yield async () => {
                const { dimensions, quality } = candidate;
                if (frame.width !== dimensions.width || frame.height !== dimensions.height) {
                    frame = source;
                    const change = transformRaster(source, { mode: "resize", target: dimensions, noUpscale: true }, { kind: "transparent" }, signal);
                    if (!change.ok) throw new CandidateRejected(change);
                    frame = change.value;
                }
                const measured = measure(await encode(frame, quality));
                await new Promise<void>(resolve => setTimeout(resolve, 0));
                return measured;
            };
            if (format === "png" && losslessPngFallback) {
                yield async () => {
                    const measured = measure(await encode(frame, null, true));
                    await new Promise<void>(resolve => setTimeout(resolve, 0));
                    return measured;
                };
            }
        }
    }

    try {
        const result = await searchOrderedByteCandidates({ maxBytes: options.maxBytes, steps: steps(),
            byteLength: candidate => candidate.byteLength, checkpoint });
        checkpoint();
        if (result.match?.eligible) return { ok: true, value: result.match.eligible };
        if (!result.smallest || result.smallest.facts.kind !== "still-raster") return fail("protocol-failed");
        return { ok: false, code: "target-not-met", detail: { stage: "encode", reason: "smallest-verified-candidate",
            observedBytes: result.smallest.byteLength, dimensions: result.smallest.facts.dimensions, limitBytes: options.maxBytes } };
    } catch (error) {
        if (signal.aborted) return fail("cancelled");
        if (error instanceof CandidateRejected) return error.failure;
        return fail("protocol-failed");
    }
}
