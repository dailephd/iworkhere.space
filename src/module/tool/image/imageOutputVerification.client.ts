import { IMAGE_FILE_ENCODING } from "./imageFile";
import type { ImageDimensions, ImageResult, RasterFormat } from "./imageFormatCapabilities";
import { animationLimit, type EditableGifSequence, type GifTarget } from "./imageAnimation";
import type { composeGif, inspectGif } from "./imageGif";
import type { NativeAnimationFormat, EncodedDelay } from "./imageAnimationTiming";
import type { GifFrameEvidence } from "./imageGifEncoder.workerType";
import { multipageFailure, multipageLimit, type MultipageInventory, type TiffAlpha, type TiffColor,
    type TiffCompression } from "./imageMultipage";
import type { RasterFrame } from "./imageRasterCodec.client";
import { inspectTiffFile, readTiffPage } from "./imageTiff.client";
import { inspectTiff } from "./imageTiff";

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

export interface GifOutputFacts {
    readonly kind: "gif-output";
    readonly format: "gif";
    readonly target: GifTarget;
    readonly dimensions: ImageDimensions;
    readonly loop: number | null;
    readonly byteLength: number;
    readonly frames: readonly {
        centiseconds: number; disposal: 1 | 2; transparent: boolean; palette: string; pixels: string; colors: number;
    }[];
}

export interface NativeAnimationOutputFacts {
    readonly kind: "native-animation";
    readonly format: NativeAnimationFormat;
    readonly dimensions: ImageDimensions;
    readonly loop: number;
    readonly byteLength: number;
    readonly frames: readonly { delay: EncodedDelay; disposal: number; blend: string; pixels: string; alpha: boolean }[];
}

export interface TiffPageEvidence {
    readonly dimensions: ImageDimensions;
    readonly color: TiffColor;
    readonly alpha: TiffAlpha;
    readonly compression: TiffCompression;
    readonly predictor: number;
    readonly orientation: number;
    readonly pixels: string;
}

export interface ExpectedTiffOutput {
    readonly kind: "tiff-output";
    readonly format: "tiff";
    readonly byteLength: number;
    readonly pages: readonly TiffPageEvidence[];
}

export interface TiffOutputFacts extends ExpectedTiffOutput {
    readonly inventory: MultipageInventory;
}

export type ExpectedOutput = RasterFacts | (VectorFacts & { tracing: true }) | CollectionFacts | ArchiveFacts |
    GifOutputFacts | NativeAnimationOutputFacts | ExpectedTiffOutput;
export type OutputFacts = RasterFacts | (VectorFacts & { pathCount: number; embeddedRaster: false }) | CollectionFacts |
    ArchiveFacts | GifOutputFacts | NativeAnimationOutputFacts | TiffOutputFacts;
export type OutputReadback = (blob: Blob, signal: AbortSignal) => Promise<ImageResult<OutputFacts>>;
export type VerifiedArtifact = Readonly<{
    artifactId: string;
    sourceId: string;
    itemId?: string;
    variantId?: string;
    blob: Blob;
    filename: string;
    format: ExpectedOutput["format"];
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

const EXTENSION: Record<ExpectedOutput["format"], string> = {
    jpeg: IMAGE_FILE_ENCODING.jpeg.extension,
    png: IMAGE_FILE_ENCODING.png.extension,
    webp: IMAGE_FILE_ENCODING.webp.extension,
    bmp: "bmp",
    avif: "avif",
    svg: "svg",
    ico: "ico",
    zip: "zip",
    gif: "gif",
    apng: "apng",
    tiff: "tiff",
};

export async function gifByteDigest(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

async function tiffPixelDigest(rgba: Uint8ClampedArray): Promise<string> {
    const samples = rgba.buffer instanceof ArrayBuffer
        ? new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength) : Uint8Array.from(rgba);
    return gifByteDigest(samples);
}

export async function expectedTiffPage(raster: RasterFrame, compression: 1 | 8): Promise<TiffPageEvidence> {
    const { rgba, width, height } = raster;
    let color: TiffColor = "black-is-zero";
    let alpha: TiffAlpha = "opaque";
    for (let index = 0; index < rgba.length; index += 4) {
        if (rgba[index + 3] < 255) {
            alpha = "straight";
            color = "rgb";
            break;
        }
        if (rgba[index] !== rgba[index + 1] || rgba[index + 1] !== rgba[index + 2]) color = "rgb";
    }
    return { dimensions: { width, height }, color, alpha, compression, predictor: compression === 8 ? 2 : 1,
        orientation: 1, pixels: await tiffPixelDigest(rgba) };
}

async function readTiffPredictors(file: File, sourceId: string) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0] !== 73 || bytes[1] !== 73 || bytes[2] !== 42 || bytes[3] !== 0) return;
    const inspection = inspectTiff(bytes, sourceId);
    if (inspection.ok) return inspection.value.decoder.map(page => page.predictor);
}

export async function readTiffOutput(blob: Blob, sourceId: string, signal: AbortSignal,
    progress?: (completed: number) => void): Promise<ImageResult<TiffOutputFacts>> {
    if (signal.aborted) return multipageFailure("cancelled", "verify");
    if (blob.type !== "image/tiff" || blob.size > multipageLimit.retained) return multipageFailure("verification-failed", "verify");
    const file = new File([blob], "output.tiff", { type: blob.type });
    const predictors = await readTiffPredictors(file, sourceId);
    if (signal.aborted) return multipageFailure("cancelled", "verify");
    if (!predictors) return multipageFailure("verification-failed", "verify");
    const inspected = await inspectTiffFile(file, sourceId, signal);
    if (!inspected.ok) return inspected;
    const inventory = inspected.value;
    if (predictors.length !== inventory.pageCount) return multipageFailure("verification-failed", "verify");
    const pages: TiffPageEvidence[] = [];
    for (const page of inventory.pages) {
        const decoded = await readTiffPage(file, inventory, page, false, signal);
        if (!decoded.ok) return decoded;
        const pixels = await tiffPixelDigest(decoded.value.raster.rgba);
        if (signal.aborted) return multipageFailure("cancelled", "verify");
        pages.push({ dimensions: page.original, color: page.color, alpha: page.alpha, compression: page.compression,
            predictor: predictors[page.ordinal], orientation: page.orientation, pixels });
        progress?.(page.ordinal + 1);
    }
    return { ok: true, value: { kind: "tiff-output", format: "tiff", byteLength: file.size, pages, inventory } };
}

export function expectedGifOutput(sequence: EditableGifSequence, byteLength: number,
    evidence: readonly GifFrameEvidence[]): GifOutputFacts {
    const disposal = evidence.some(frame => frame.transparent) ? 2 : 1;
    return { kind: "gif-output", format: "gif", target: sequence.target, byteLength,
        dimensions: { width: sequence.width, height: sequence.height }, loop: sequence.loop.original,
        frames: sequence.frames.map(({ centiseconds }, ordinal) => {
            const { pixels, palette, transparent, colors } = evidence[ordinal];
            return { centiseconds, disposal, pixels, palette, transparent, colors };
        }) };
}

export function sameGifOutput(expected: GifOutputFacts, actual: GifOutputFacts): boolean {
    return actual?.kind === "gif-output" && actual.format === "gif" && actual.target === expected.target &&
        actual.loop === expected.loop && actual.byteLength === expected.byteLength &&
        sameDimensions(expected.dimensions, actual.dimensions) && Array.isArray(actual.frames) &&
        expected.frames.length === actual.frames.length && expected.frames.every((frame, ordinal) => {
            const observed = actual.frames[ordinal];
            return observed && observed.centiseconds === frame.centiseconds && observed.disposal === frame.disposal &&
                observed.transparent === frame.transparent && observed.colors === frame.colors &&
                observed.palette === frame.palette && observed.pixels === frame.pixels;
        });
}

export async function readGifOutputFacts(blob: Blob, inspect: typeof inspectGif, compose: typeof composeGif): Promise<GifOutputFacts> {
    if (blob.type !== "image/gif" || !blob.size || blob.size > animationLimit.output) throw new Error("Invalid GIF file");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const gif = inspect(bytes, "gif-output");
    const target = gif.frames.length === 1 ? "static" : "animated";
    if ((target === "static" && gif.loop !== null) || gif.globalColors !== 0 || gif.background !== 0) throw new Error("Invalid GIF container");
    const frames: GifOutputFacts["frames"][number][] = [];
    for (const { ordinal, data } of compose(bytes, gif, 0, gif.frames.length - 1)) {
        const { paletteStart, colors, delay, disposal, transparent, rectangle, local, interlaced } = gif.frames[ordinal];
        if (!local || interlaced || rectangle.x !== 0 || rectangle.y !== 0 || rectangle.width !== gif.width ||
            rectangle.height !== gif.height || (disposal !== 1 && disposal !== 2) || (transparent !== null && transparent !== 0)) {
            throw new Error("Invalid GIF frame");
        }
        for (let at = 0; at < data.length; at += 4) if (!data[at + 3]) data.fill(0, at, at + 4);
        const [pixels, palette] = await Promise.all([
            gifByteDigest(new Uint8Array(data.buffer)), gifByteDigest(bytes.subarray(paletteStart, paletteStart + colors * 3)),
        ]);
        frames.push({ centiseconds: delay, disposal, transparent: transparent !== null, pixels, palette, colors });
    }
    if (frames.length !== gif.frames.length) throw new Error("Incomplete GIF readback");
    return { kind: "gif-output", format: "gif", target, dimensions: { width: gif.width, height: gif.height },
        loop: gif.loop, byteLength: bytes.length, frames };
}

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

export async function digestAnimationPixels(rgba: Uint8ClampedArray): Promise<{ pixels: string; alpha: boolean }> {
    const bytes = new Uint8Array(rgba);
    let alpha = false;
    for (let index = 0; index < bytes.length; index += 4) {
        alpha ||= bytes[index + 3] < 255;
        if (!bytes[index + 3]) bytes.fill(0, index, index + 3);
    }
    return { pixels: await gifByteDigest(bytes), alpha };
}

function sameEncodedDelay(a: EncodedDelay, b: EncodedDelay): boolean {
    if (a.format === "apng" && b.format === "apng") return a.numerator === b.numerator && a.denominator === b.denominator;
    return a.format === "webp" && b.format === "webp" && a.milliseconds === b.milliseconds;
}

function sameNativeAnimation(expected: NativeAnimationOutputFacts, actual: NativeAnimationOutputFacts): boolean {
    return expected.loop === actual.loop && expected.byteLength === actual.byteLength &&
        sameDimensions(expected.dimensions, actual.dimensions) && expected.frames.length === actual.frames.length &&
        expected.frames.every((frame, index) => {
            const other = actual.frames[index];
            return sameEncodedDelay(frame.delay, other.delay) && frame.blend === other.blend && frame.disposal === other.disposal &&
                frame.pixels === other.pixels && frame.alpha === other.alpha;
        });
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
        case "native-animation":
            return expected.format === "apng" || expected.format === "webp";
        case "gif-output":
            return expected.format === "gif";
        case "tiff-output":
            return expected.format === "tiff" && expected.pages.length > 0 && expected.pages.length <= multipageLimit.pages;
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
        case "native-animation":
            return actual.kind === "native-animation" && sameNativeAnimation(expected, actual);
        case "gif-output":
            return actual.kind === "gif-output" && sameGifOutput(expected, actual);
        case "tiff-output":
            return actual.kind === "tiff-output" && expected.byteLength === actual.byteLength && expected.pages.length === actual.pages.length &&
                expected.pages.every((page, index) => {
                    const other = actual.pages[index];
                    return sameDimensions(page.dimensions, other.dimensions) && page.color === other.color && page.alpha === other.alpha &&
                        page.compression === other.compression && page.predictor === other.predictor && page.orientation === other.orientation &&
                        page.pixels === other.pixels;
                });
    }
}

function failure(signal: AbortSignal): ImageResult<never> {
    return { ok: false, code: signal.aborted ? "cancelled" : "verification-failed", detail: { stage: "verify" } };
}

export async function verifyImageOutput(request: VerifyRequest, readback: OutputReadback): Promise<ImageResult<VerifiedArtifact>> {
    const { artifactId, sourceId, itemId, variantId, blob, filename, expected, losses, signal } = request;
    if (signal.aborted) return failure(signal);
    if (!(blob instanceof Blob) || !Number.isSafeInteger(blob.size) || blob.size <= 0 || !validOutputKind(expected) ||
        (expected.kind === "gif-output" && (blob.type !== "image/gif" || blob.size !== expected.byteLength || blob.size > animationLimit.output)) ||
        (expected.kind === "native-animation" &&
            (blob.type !== `image/${expected.format}` || blob.size !== expected.byteLength || blob.size > animationLimit.output)) ||
        (expected.kind === "tiff-output" && (blob.type !== "image/tiff" || blob.size !== expected.byteLength || blob.size > multipageLimit.retained)) ||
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
