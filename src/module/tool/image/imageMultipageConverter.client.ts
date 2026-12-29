import { allocateArchiveNames, packageImageArchive } from "./imageArchive.client";
import { readImageArchiveOutput } from "./imageArchiveReadback.client";
import { runImageBatch } from "./imageBatch.client";
import { decodeGifStillSource, inspectExtendedConverterSource } from "./imageConverterExtended.client";
import { IMAGE_FILE_ENCODING, imageFileBasename } from "./imageFile";
import { getImageCapability, type ImageDimensions, type ImageResult } from "./imageFormatCapabilities";
import { transformRaster } from "./imageGeometry.client";
import { multipageFailure, multipageLimit, tiffSelection, validTiffCreationCount, validTiffDimensions, type MultipageInventory,
    type MultipagePage, type TiffCreationSequence, type TiffCreationSource } from "./imageMultipage";
import { expectedTiffPage, readTiffOutput, verifyImageOutput, type TiffPageEvidence, type VerifiedArtifact } from "./imageOutputVerification.client";
import { encodeNativeRaster, readNativeRasterOutput, type RasterEncodeOptions, type RasterFrame } from "./imageRasterCodec.client";
import { admitImageSource, preflightTiffCreationSource } from "./imageSourceAdmission.client";
import { inspectTiffFile, readTiffPage } from "./imageTiff.client";
import { encodeTiffPng, verifyTiffPngSamples } from "./imageTiffPng.client";
import { encodeTiffSequence } from "./imageTiffEncode.client";

export interface AdmittedTiff {
    readonly file: File;
    readonly inventory: MultipageInventory;
}
export type TiffExportSettings = Extract<RasterEncodeOptions, { format: "png" | "jpeg" | "webp" }>;

interface TiffExportRequest {
    readonly source: AdmittedTiff;
    readonly ids: readonly string[];
    readonly settings: TiffExportSettings;
    readonly archive: boolean;
    readonly signal: AbortSignal;
    readonly progress: (completed: number) => void;
}

export interface TiffExport {
    readonly pages: readonly VerifiedArtifact[];
    readonly archive?: VerifiedArtifact;
}

function safeTiffStem(name: string): string {
    return [...imageFileBasename(name).normalize("NFC").replace(/[.\\/:*?"<>|\p{Cc}\p{Cf}\p{Cs}]/gu, "_")]
        .slice(0, 57).join("").trim() || "image";
}

export async function admitTiffCreationSources(existing: readonly TiffCreationSource[], files: readonly File[],
    signal: AbortSignal): Promise<ImageResult<readonly TiffCreationSource[]>> {
    const totalBytes = [...existing.map(page => page.file), ...files].reduce((sum, file) => sum + file.size, 0);
    if (existing.length + files.length > multipageLimit.pages || totalBytes > multipageLimit.source) {
        return multipageFailure("resource-limit", "admit");
    }
    let area = existing.reduce((sum, page) => sum + page.display.width * page.display.height, 0);
    const headers: ImageDimensions[] = [];
    for (const file of files) {
        const header = await preflightTiffCreationSource(file, signal);
        if (!header.ok) return header;
        area += header.value.width * header.value.height;
        if (area > multipageLimit.documentArea) return multipageFailure("resource-limit", "admit");
        headers.push(header.value);
    }
    const sources = [...existing];
    for (const [index, file] of files.entries()) {
        const id = crypto.randomUUID();
        const inspected = await inspectExtendedConverterSource(file, id, signal);
        if (!inspected.ok) return inspected;
        const display = inspected.value.dimensions;
        const header = headers[index];
        if (!display || !validTiffDimensions(display.width, display.height) ||
            !((display.width === header.width && display.height === header.height) ||
                (display.width === header.height && display.height === header.width)) ||
            getImageCapability({ operation: "converter-create-tiff", source: inspected.value.format, target: "tiff",
                kind: inspected.value.kind, selectedItem: false }) !== "allowed-by-contract") {
            return multipageFailure("unsupported-representation", "admit");
        }
        sources.push({ id, file, descriptor: inspected.value, display });
    }
    return { ok: true, value: sources };
}

export async function previewTiffCreationSource(source: TiffCreationSource, thumbnail: boolean, signal: AbortSignal) {
    const decoded = await decodeGifStillSource(source.file, source.descriptor, signal);
    if (!decoded.ok) return decoded;
    const { width, height } = decoded.value;
    const scale = Math.min(1, (thumbnail ? multipageLimit.thumbnailAxis : 512) / Math.max(width, height));
    const limited = scale === 1 ? decoded : transformRaster(decoded.value, {
        mode: "fit", noUpscale: true, target: { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) },
    }, { kind: "transparent" }, signal);
    return limited.ok ? encodeNativeRaster(limited.value, { format: "png" }, signal) : limited;
}

export async function createTiffArtifact(sequence: TiffCreationSequence, signal: AbortSignal,
    progress: (stage: "encode" | "verify", completed: number) => void): Promise<ImageResult<VerifiedArtifact>> {
    const { id, revision, operation, compression, pages } = sequence;
    if (!validTiffCreationCount(operation, pages.length)) return multipageFailure("invalid-option", "edit");
    if (pages.reduce((sum, page) => sum + page.file.size, 0) > multipageLimit.source) return multipageFailure("resource-limit", "admit");
    const expected: TiffPageEvidence[] = [];
    const encoded = await encodeTiffSequence(id, revision, { operation, compression,
        pages: pages.map(({ id, display }, ordinal) => ({ id, ordinal, ...display })) }, signal, async page => {
        const source = pages[page.ordinal];
        if (source.id !== page.id || source.descriptor.sourceId !== source.id) return multipageFailure("protocol-failed", "decode");
        const decoded = await decodeGifStillSource(source.file, source.descriptor, signal);
        if (decoded.ok && !signal.aborted) expected.push(await expectedTiffPage(decoded.value, compression));
        return decoded;
    }, completed => progress("encode", completed));
    if (!encoded.ok) return encoded;
    progress("verify", 0);
    return verifyImageOutput({
        artifactId: crypto.randomUUID(), sourceId: id, blob: encoded.value.blob, signal,
        filename: operation === "single" ? safeTiffStem(pages[0].file.name) + "-converted.tiff" : "images-multipage.tiff",
        expected: { kind: "tiff-output", format: "tiff", byteLength: encoded.value.byteLength, pages: expected },
        losses: ["Lossless for normalized browser samples. Source metadata is omitted."],
    }, (blob, abort) => readTiffOutput(blob, id, abort, completed => progress("verify", completed)));
}

export async function previewVerifiedTiff(artifact: VerifiedArtifact, ordinal: number, signal: AbortSignal) {
    if (artifact.facts.kind !== "tiff-output") return multipageFailure("verification-failed", "verify");
    const file = new File([artifact.blob], "preview.tiff", { type: "image/tiff" });
    const inventory = await inspectTiffFile(file, artifact.sourceId, signal);
    if (!inventory.ok) return inventory;
    const page = inventory.value.pages[ordinal];
    if (!page) return multipageFailure("invalid-option", "edit");
    const decoded = await readTiffPage(file, inventory.value, page, true, signal);
    return decoded.ok ? encodeNativeRaster(decoded.value.raster, { format: "png" }, signal) : decoded;
}

export async function admitMultipageTiff(file: File, sourceId: string, signal: AbortSignal): Promise<ImageResult<AdmittedTiff>> {
    const result = await admitImageSource({ sourceId, file, operation: "converter-extract-pages", signal }, {
        async tiff(file, signal) {
            const result = await inspectTiffFile(file, sourceId, signal);
            if (!result.ok) return result;
            return { ok: true, value: { format: "tiff", kind: "multipage-document", orientation: "encoded",
                alpha: result.value.pages.some(page => page.alpha === "straight") ? "present" : "absent",
                warnings: result.value.warnings, multipage: result.value } };
        },
    });
    if (!result.ok) return result;
    return result.value.multipage ? { ok: true, value: { file, inventory: result.value.multipage } }
        : multipageFailure("protocol-failed", "admit");
}

export async function previewTiffPage(source: AdmittedTiff, page: MultipagePage, thumbnail: boolean, signal: AbortSignal) {
    const result = await readTiffPage(source.file, source.inventory, page, thumbnail, signal);
    return result.ok ? encodeTiffPng(result.value.raster, multipageLimit.area * 5, signal) : result;
}

async function readTiffExtraction(blob: Blob, raster: RasterFrame, settings: TiffExportSettings, signal: AbortSignal) {
    const facts = await readNativeRasterOutput(blob, signal);
    if (!facts.ok) return facts;
    const format = settings.format;
    if (facts.value.kind !== "still-raster" || facts.value.format !== format ||
        facts.value.dimensions.width !== raster.width || facts.value.dimensions.height !== raster.height ||
        blob.type !== IMAGE_FILE_ENCODING[format].mime) return multipageFailure("verification-failed", "verify");
    if (format === "png" && !await verifyTiffPngSamples(blob, raster, signal)) {
        return multipageFailure(signal.aborted ? "cancelled" : "verification-failed", "verify");
    }
    if (format === "webp") {
        const bitmap = await createImageBitmap(blob);
        const canvas = document.createElement("canvas");
        try {
            if (signal.aborted) return multipageFailure("cancelled", "verify");
            canvas.width = raster.width;
            canvas.height = raster.height;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (!ctx) return multipageFailure("runtime-unavailable", "verify");
            ctx.drawImage(bitmap, 0, 0);
            for (let row = 0; row < raster.height; row++) {
                const actual = ctx.getImageData(0, row, raster.width, 1).data;
                for (let index = 3; index < actual.length; index += 4) {
                    if (actual[index] !== raster.rgba[row * actual.length + index]) return multipageFailure("verification-failed", "verify");
                }
            }
        } finally {
            bitmap.close();
            canvas.width = 0;
            canvas.height = 0;
        }
    }
    return facts;
}

function lossMessages(settings: TiffExportSettings): readonly string[] {
    const notes = ["Unprofiled samples interpreted as sRGB. TIFF metadata is omitted."];
    if (settings.format === "jpeg") notes.push("JPEG uses lossy encoding and replaces transparency with the selected background.");
    if (settings.format === "webp") notes.push("WebP can change color samples even at quality 100.");
    return notes;
}

export async function exportTiffPages({ source, ids, settings, archive, signal, progress }: TiffExportRequest): Promise<ImageResult<TiffExport>> {
    const { file, inventory } = source;
    const { sourceId } = inventory;
    const selected = tiffSelection(inventory, ids);
    if (!selected.ok || !selected.value.length || getImageCapability({
        operation: "converter-extract-pages", source: "tiff", target: settings.format,
        kind: "multipage-document", selectedItem: true,
    }) !== "allowed-by-contract") return multipageFailure("invalid-option", "edit");

    const stem = safeTiffStem(file.name);
    const names = allocateArchiveNames(selected.value.map(page =>
        stem + "-page-" + String(page.ordinal + 1).padStart(4, "0") + "." + IMAGE_FILE_ENCODING[settings.format].extension));
    if (!names.ok) return names;
    const runId = crypto.randomUUID();
    const losses = lossMessages(settings);
    const queue = selected.value.map((page, ordinal) => ({
        id: runId + "-" + page.ordinal, sourceId, itemId: page.id, ordinal, request: { page, filename: names.value[ordinal] },
    }));

    let failed = false;
    const work = await runImageBatch(queue, {
        signal, maxItems: multipageLimit.members, maxRetainedBytes: multipageLimit.retained,
        async run({ id, request: { page, filename } }, abort, verifying) {
            if (failed) return multipageFailure("verification-failed", "verify");
            const decoded = await readTiffPage(file, inventory, page, false, abort);
            if (!decoded.ok) return decoded;
            const { raster } = decoded.value;
            const encoded = settings.format === "png"
                ? await encodeTiffPng(raster, multipageLimit.retained, abort)
                : await encodeNativeRaster(raster, settings, abort);
            if (!encoded.ok) return encoded;
            if (encoded.value.size > multipageLimit.retained) return multipageFailure("resource-limit", "encode");
            verifying();
            return verifyImageOutput({ artifactId: id, sourceId, itemId: page.id, filename, blob: encoded.value,
                signal: abort, losses, expected: { kind: "still-raster", format: settings.format, dimensions: page.display },
            }, (blob, signal) => readTiffExtraction(blob, raster, settings, signal));
        },
        onProgress(event) {
            if (event.state === "failed") failed = true;
            if (event.state === "completed") progress(event.ordinal + 1);
        },
    });
    if (!work.ok) return work;
    if (signal.aborted || work.value.status === "cancelled") return multipageFailure("cancelled", "encode");
    const pages: VerifiedArtifact[] = [];
    for (const { outcome } of work.value.items) {
        if (!outcome.ok) return outcome;
        pages.push(outcome.value);
    }
    if (pages.length !== queue.length || work.value.status !== "completed") return multipageFailure("verification-failed", "verify");
    if (!archive) return { ok: true, value: { pages } };
    const zip = await packageImageArchive(pages.map(page => ({ name: page.filename, blob: page.blob })), signal);
    if (!zip.ok) return zip;
    const verified = await verifyImageOutput({ artifactId: runId, sourceId, filename: stem + "-pages.zip",
        blob: zip.value.blob, signal, losses, expected: { kind: "archive", format: "zip", entries: zip.value.entries },
    }, readImageArchiveOutput);
    return verified.ok ? { ok: true, value: { pages, archive: verified.value } } : verified;
}
