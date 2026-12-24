import { allocateArchiveNames } from "./imageArchive.client";
import { runImageBatch, type ImageBatchEvent, type ImageBatchOutcome } from "./imageBatch.client";
import { decodeImageFile } from "./imageFile.client";
import type { FailureCode, ImageResult } from "./imageFormatCapabilities";
import { planGeometry, type GeometryPlan, type GeometryRequest } from "./imageGeometry";
import { transformRaster, type GeometryFill } from "./imageGeometry.client";
import { verifyImageOutput } from "./imageOutputVerification.client";
import { encodeNativeResizerRaster, readNativeRasterOutput, type RasterFrame } from "./imageRasterCodec.client";
import { imageResizerFilename } from "./imageResizer";
import { admitImageSource, type FormatInspector } from "./imageSourceAdmission.client";

export type ResizerVariant = Readonly<{ id: string; geometry: GeometryRequest; fill: GeometryFill }>;
export type ResizerVariantRequest = Readonly<{
    sourceId: string; file: File; format: "jpeg" | "png" | "webp"; variants: readonly ResizerVariant[];
    signal: AbortSignal; onProgress?: (event: ImageBatchEvent) => void;
}>;

const fail = (code: FailureCode): ImageResult<never> => ({ ok: false, code });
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

function validFill(variant: ResizerVariant): boolean {
    const fill = variant.fill;
    return fill?.kind === "transparent" || (fill?.kind === "solid" && variant.geometry.mode === "pad" &&
        !!fill.color && [fill.color.r, fill.color.g, fill.color.b].every(value => Number.isInteger(value) && value >= 0 && value <= 255));
}

function snapshot(variant: ResizerVariant): ResizerVariant {
    const { geometry, fill } = variant;
    return { id: variant.id, geometry: { ...geometry, target: { ...geometry.target }, focal: geometry.focal && { ...geometry.focal } },
        fill: fill.kind === "solid" ? { kind: "solid", color: { ...fill.color } } : { kind: "transparent" } };
}

export async function resizeImageVariants(request: ResizerVariantRequest): Promise<ImageResult<ImageBatchOutcome>> {
    const { sourceId, file, format, signal, onProgress } = request;
    if (signal.aborted) return fail("cancelled");
    if (!request.variants.length || !sourceId?.trim()) return fail("invalid-option");
    if (request.variants.length > 20) return fail("resource-limit");
    const ids = new Set<string>();
    for (const variant of request.variants) {
        if (!variant?.id?.trim() || ids.has(variant.id) || !variant.geometry?.target || !validFill(variant)) return fail("invalid-option");
        ids.add(variant.id);
    }
    const variants = request.variants.map(snapshot);
    const job: { frame?: RasterFrame; plans?: GeometryPlan[]; filenames?: readonly string[]; error?: FailureCode } = {};
    const inspect: FormatInspector = async (candidate, currentSignal) => {
        if (candidate !== file) return fail("invalid-source");
        const bytes = new Uint8Array(await candidate.arrayBuffer());
        if (currentSignal.aborted) return fail("cancelled");
        const still = format === "png" ? stillPng(bytes) : format === "webp" ? stillWebp(bytes) : stillJpeg(bytes);
        if (!still) return fail("unsupported-representation");
        const bitmap = await decodeImageFile(candidate);
        let canvas: HTMLCanvasElement | undefined;
        try {
            if (currentSignal.aborted) return fail("cancelled");
            const dimensions = { width: bitmap.width, height: bitmap.height };
            const plans: GeometryPlan[] = [];
            for (const variant of variants) {
                const planned = planGeometry(dimensions, variant.geometry);
                if (!planned.ok) {
                    job.error = planned.code;
                    return fail("invalid-source");
                }
                plans.push(planned.value);
            }
            const names = allocateArchiveNames(plans.map(({ outputDims }) => imageResizerFilename(file.name, outputDims, format)));
            if (!names.ok) { job.error = names.code; return fail("invalid-source"); }
            if (typeof document === "undefined") return fail("runtime-unavailable");
            canvas = document.createElement("canvas");
            canvas.width = dimensions.width;
            canvas.height = dimensions.height;
            const context = canvas.getContext("2d", { willReadFrequently: true });
            if (!context) return fail("runtime-unavailable");
            // An oversized Canvas can otherwise accept drawing and return all-zero pixels.
            context.fillRect(dimensions.width - 1, dimensions.height - 1, 1, 1);
            if (context.getImageData(dimensions.width - 1, dimensions.height - 1, 1, 1).data[3] !== 255) return fail("resource-limit");
            context.clearRect(dimensions.width - 1, dimensions.height - 1, 1, 1);
            context.drawImage(bitmap, 0, 0);
            const rgba = context.getImageData(0, 0, dimensions.width, dimensions.height).data;
            if (currentSignal.aborted) return fail("cancelled");
            if (rgba.length !== 4 * dimensions.width * dimensions.height) return fail("protocol-failed");
            job.frame = { ...dimensions, rgba, color: "srgb-8bit", orientation: "normalized" };
            job.plans = plans;
            job.filenames = names.value;
            return { ok: true, value: { format, kind: "still-raster", dimensions, orientation: "normalized",
                alpha: format === "jpeg" ? "absent" : "unknown", warnings: [] } };
        } finally {
            bitmap.close();
            if (canvas) { canvas.width = 0; canvas.height = 0; }
        }
    };

    const wrongFormat: FormatInspector = async () => fail("invalid-source");
    const admission = await admitImageSource({ sourceId, file, operation: "resize", signal }, {
        jpeg: wrongFormat, png: wrongFormat, webp: wrongFormat, [format]: inspect,
    });
    if (signal.aborted) return fail("cancelled");
    if (!admission.ok) return job.error ? fail(job.error) : admission;
    const { frame, plans, filenames } = job;
    if (admission.value.format !== format || admission.value.orientation !== "normalized" || !frame || !plans || !filenames ||
        admission.value.dimensions?.width !== frame.width || admission.value.dimensions.height !== frame.height) return fail("protocol-failed");

    const losses = format === "jpeg" ? ["metadata-removed", "alpha-flattened"] : ["metadata-removed"];
    return runImageBatch(variants.map((variant, ordinal) => ({
        id: variant.id, variantId: variant.id, ordinal, sourceId, request: variant,
    })), {
        signal, maxItems: 20, maxRetainedBytes: 26_214_400, onProgress,
        async run(entry, jobSignal, verifying) {
            try {
                const transformed = transformRaster(frame, entry.request.geometry, entry.request.fill, jobSignal);
                if (!transformed.ok) return transformed;
                const encoded = await encodeNativeResizerRaster(transformed.value, format, jobSignal);
                if (!encoded.ok) return encoded;
                if (jobSignal.aborted) return fail("cancelled");
                verifying();
                return await verifyImageOutput({ artifactId: entry.id, sourceId, variantId: entry.variantId, blob: encoded.value,
                    filename: filenames[entry.ordinal], expected: { kind: "still-raster", format, dimensions: plans[entry.ordinal].outputDims },
                    losses, signal: jobSignal }, readNativeRasterOutput);
            } finally {
                await new Promise<void>(resolve => setTimeout(resolve, 0));
            }
        },
    });
}
