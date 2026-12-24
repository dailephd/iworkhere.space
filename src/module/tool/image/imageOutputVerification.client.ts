import { IMAGE_FILE_ENCODING } from "./imageFile";
import type { ExtendedFormat, ImageDimensions, ImageResult, RasterFormat } from "./imageFormatCapabilities";

interface RasterFacts {
    kind: "still-raster";
    format: RasterFormat;
    dimensions: ImageDimensions;
}

interface CollectionFacts {
    kind: "image-collection";
    format: "ico";
    frames: readonly ImageDimensions[];
}

interface ArchiveFacts {
    kind: "archive";
    format: "zip";
    entries: readonly { name: string; byteLength: number; sha256: string }[];
}

interface VectorFacts {
    kind: "vector-document";
    format: "svg";
    viewBox: readonly [number, number, number, number];
}

export type ExpectedOutput = RasterFacts | (VectorFacts & { tracing: true }) | CollectionFacts | ArchiveFacts;
export type OutputFacts = RasterFacts | (VectorFacts & { pathCount: number; embeddedRaster: false }) | CollectionFacts | ArchiveFacts;
export type OutputReadback = (blob: Blob, signal: AbortSignal) => Promise<ImageResult<OutputFacts>>;
export type VerifiedArtifact = Readonly<{
    artifactId: string;
    sourceId: string;
    itemId?: string;
    variantId?: string;
    blob: Blob;
    filename: string;
    format: ExtendedFormat | "zip";
    byteLength: number;
    facts: OutputFacts;
    losses: readonly string[];
}>;
export type VerifyRequest = Readonly<{
    artifactId: string;
    sourceId: string;
    itemId?: string;
    variantId?: string;
    blob: Blob;
    filename: string;
    expected: ExpectedOutput;
    losses: readonly string[];
    signal: AbortSignal;
}>;

const EXTENSION: Record<ExtendedFormat | "zip", string> = {
    jpeg: IMAGE_FILE_ENCODING.jpeg.extension,
    png: IMAGE_FILE_ENCODING.png.extension,
    webp: IMAGE_FILE_ENCODING.webp.extension,
    bmp: "bmp",
    avif: "avif",
    svg: "svg",
    ico: "ico",
    zip: "zip",
};

function sameDimensions(expected: ImageDimensions, actual: ImageDimensions): boolean {
    return !!expected && !!actual && Number.isSafeInteger(expected.width) && expected.width > 0 &&
        Number.isSafeInteger(expected.height) && expected.height > 0 &&
        expected.width === actual.width && expected.height === actual.height;
}

function sameFrames(expected: CollectionFacts["frames"], actual: CollectionFacts["frames"]): boolean {
    if (!Array.isArray(expected) || !Array.isArray(actual) || expected.length === 0 || expected.length !== actual.length) {
        return false;
    }
    for (let index = 0; index < expected.length; index++) {
        if (!sameDimensions(expected[index], actual[index])) return false;
    }
    return true;
}

function sameEntries(expected: ArchiveFacts["entries"], actual: ArchiveFacts["entries"]): boolean {
    if (!Array.isArray(expected) || !Array.isArray(actual) || expected.length === 0 || expected.length !== actual.length) {
        return false;
    }
    for (let index = 0; index < expected.length; index++) {
        const entry = expected[index];
        const member = actual[index];
        if (!entry || !member || typeof entry.name !== "string" || !entry.name ||
            !Number.isSafeInteger(entry.byteLength) || entry.byteLength < 0 ||
            typeof entry.sha256 !== "string" || entry.sha256.length !== 64 || !/^[0-9a-fA-F]{64}$/.test(entry.sha256) ||
            entry.name !== member.name || entry.byteLength !== member.byteLength || entry.sha256 !== member.sha256) {
            return false;
        }
    }
    return true;
}

function sameViewBox(expected: VectorFacts["viewBox"], actual: VectorFacts["viewBox"]): boolean {
    if (!Array.isArray(expected) || !Array.isArray(actual) || expected.length !== 4 || actual.length !== 4 ||
        !(expected[2] > 0) || !(expected[3] > 0)) return false;
    for (let index = 0; index < 4; index++) {
        if (!Number.isFinite(expected[index]) || expected[index] !== actual[index]) return false;
    }
    return true;
}

function validOutputKind(expected: ExpectedOutput): boolean {
    switch (expected?.kind) {
        case "still-raster":
            return expected.format === "jpeg" || expected.format === "png" || expected.format === "webp" ||
                expected.format === "bmp" || expected.format === "avif";
        case "vector-document":
            return expected.format === "svg" && expected.tracing === true;
        case "image-collection":
            return expected.format === "ico";
        case "archive":
            return expected.format === "zip";
        default:
            return false;
    }
}

function matchesOutput(expected: ExpectedOutput, actual: OutputFacts): boolean {
    if (!actual || expected.kind !== actual.kind || expected.format !== actual.format) return false;
    switch (expected.kind) {
        case "still-raster":
            return actual.kind === "still-raster" && sameDimensions(expected.dimensions, actual.dimensions);
        case "vector-document":
            return actual.kind === "vector-document" && actual.embeddedRaster === false &&
                Number.isSafeInteger(actual.pathCount) && actual.pathCount > 0 && sameViewBox(expected.viewBox, actual.viewBox);
        case "image-collection":
            return actual.kind === "image-collection" && sameFrames(expected.frames, actual.frames);
        case "archive":
            return actual.kind === "archive" && sameEntries(expected.entries, actual.entries);
    }
}

function failure(signal: AbortSignal): ImageResult<never> {
    return { ok: false, code: signal.aborted ? "cancelled" : "verification-failed", detail: { stage: "verify" } };
}

export async function verifyImageOutput(request: VerifyRequest, readback: OutputReadback): Promise<ImageResult<VerifiedArtifact>> {
    const { artifactId, sourceId, itemId, variantId, blob, filename, expected, losses, signal } = request;
    if (signal.aborted) return failure(signal);
    if (!(blob instanceof Blob) || !Number.isSafeInteger(blob.size) || blob.size <= 0 || !validOutputKind(expected) ||
        typeof filename !== "string" || !filename.endsWith("." + EXTENSION[expected.format])) {
        return failure(signal);
    }

    try {
        const result = await readback(blob, signal);
        if (signal.aborted) return failure(signal);
        if (!result || result.ok !== true || !matchesOutput(expected, result.value)) return failure(signal);
        return {
            ok: true,
            value: {
                artifactId, sourceId, blob, filename, format: expected.format, byteLength: blob.size,
                facts: result.value, losses,
                ...(itemId !== undefined && { itemId }),
                ...(variantId !== undefined && { variantId }),
            },
        };
    } catch {
        return failure(signal);
    }
}
