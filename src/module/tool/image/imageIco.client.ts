import { MAX_SOURCE_BYTES } from "./imageFile";
import type { FailureCode, ImageDimensions, ImageResult } from "./imageFormatCapabilities";
import { encodePngIco, parseIcoDirectory, type IcoFrameEntry } from "./imageIco";
import type { OutputReadback } from "./imageOutputVerification.client";
import type { DecodeRequest, RasterFrame } from "./imageRasterCodec.client";
import { validateSelectedImageItem, type FormatInspector, type ItemDescriptor } from "./imageSourceAdmission.client";

function fail(code: FailureCode, stage: "decode" | "package" | "verify" = "decode"): ImageResult<never> {
    return { ok: false, code, detail: { stage } };
}

async function readDirectory(blob: Blob, signal: AbortSignal): Promise<ImageResult<readonly IcoFrameEntry[]>> {
    if (signal.aborted) return fail("cancelled");
    if (blob.size > MAX_SOURCE_BYTES) return fail("resource-limit");
    try {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        return signal.aborted ? fail("cancelled") : parseIcoDirectory(bytes);
    } catch (error) {
        return fail(signal.aborted ? "cancelled" : error instanceof RangeError ? "resource-limit" : "decode-failed");
    }
}

async function decodePng(blob: Blob, expected: ImageDimensions, signal: AbortSignal, pixels: false): Promise<ImageResult<ImageDimensions>>;
async function decodePng(blob: Blob, expected: ImageDimensions, signal: AbortSignal, pixels: true): Promise<ImageResult<RasterFrame>>;
async function decodePng(blob: Blob, expected: ImageDimensions, signal: AbortSignal, pixels: boolean): Promise<ImageResult<ImageDimensions | RasterFrame>> {
    if (signal.aborted) return fail("cancelled");
    if (typeof createImageBitmap === "undefined") return fail("runtime-unavailable");
    let bitmap: ImageBitmap | undefined;
    let canvas: HTMLCanvasElement | undefined;
    try {
        bitmap = await createImageBitmap(blob);
        if (signal.aborted) return fail("cancelled");
        const { width, height } = bitmap;
        if (width !== expected.width || height !== expected.height) return fail("decode-failed");
        if (!pixels) return { ok: true, value: { width, height } };
        canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) return fail("runtime-unavailable");
        context.drawImage(bitmap, 0, 0);
        const rgba = context.getImageData(0, 0, width, height).data;
        return { ok: true, value: { width, height, rgba, color: "srgb-8bit", orientation: "normalized" } };
    } catch (error) {
        return fail(signal.aborted ? "cancelled" : error instanceof RangeError ? "resource-limit" : "decode-failed");
    } finally {
        bitmap?.close();
        if (canvas) { canvas.width = 0; canvas.height = 0; }
    }
}

function payload(blob: Blob, entry: IcoFrameEntry): Blob {
    return blob.slice(entry.offset, entry.offset + entry.byteLength, "image/png");
}

export const inspectIcoSource: FormatInspector = async (file, signal) => {
    const result = await readDirectory(file, signal);
    if (!result.ok) return result;
    const items: ItemDescriptor[] = [];
    for (const entry of result.value) {
        if (entry.encoding !== "png") continue;
        const decoded = await decodePng(payload(file, entry), entry.dimensions, signal, false);
        if (!decoded.ok) return decoded;
        if (signal.aborted) return fail("cancelled");
        items.push({ itemId: entry.itemId, ...decoded.value, role: "unknown" });
    }
    if (!items.length) return fail("unsupported-representation");
    const excluded = result.value.length - items.length;
    return { ok: true, value: { kind: "image-collection", format: "ico", orientation: "normalized", alpha: "unknown",
        items, warnings: excluded ? ["ico-excluded-" + excluded] : [] } };
};

export async function decodeIcoFrame({ file, descriptor, itemId, signal }: DecodeRequest): Promise<ImageResult<RasterFrame>> {
    if (signal.aborted) return fail("cancelled");
    if (descriptor.byteLength !== file.size || itemId === undefined) return fail("invalid-option");
    const item = validateSelectedImageItem(descriptor, { sourceId: descriptor.sourceId, itemId });
    if (!item.ok) return item;
    const result = await readDirectory(file, signal);
    if (!result.ok) return result;
    const entry = result.value.find(candidate => candidate.itemId === itemId);
    if (!entry || entry.encoding !== "png" || entry.dimensions.width !== item.value.width ||
        entry.dimensions.height !== item.value.height) return fail("invalid-source");
    return decodePng(payload(file, entry), entry.dimensions, signal, true);
}

export async function encodeIcoFrames(frames: readonly Readonly<{ dimensions: ImageDimensions; blob: Blob }>[], signal: AbortSignal): Promise<ImageResult<Blob>> {
    if (signal.aborted) return fail("cancelled", "package");
    if (!frames.length || frames.length > 6) return fail("invalid-option", "package");
    const verified: { dimensions: ImageDimensions; bytes: Uint8Array }[] = [];
    let total = 0;
    try {
        for (const { dimensions, blob } of frames) {
            total += blob.size;
            if (total + 6 + 16 * frames.length > MAX_SOURCE_BYTES) return fail("resource-limit", "package");
            const result = await decodePng(blob, dimensions, signal, false);
            if (!result.ok) return result;
            if (signal.aborted) return fail("cancelled", "package");
            verified.push({ dimensions, bytes: new Uint8Array(await blob.arrayBuffer()) });
            if (signal.aborted) return fail("cancelled", "package");
        }
        const result = encodePngIco(verified);
        if (!result.ok) return result;
        return { ok: true, value: new Blob([result.value as Uint8Array<ArrayBuffer>], { type: "image/x-icon" }) };
    } catch (error) {
        return fail(signal.aborted ? "cancelled" : error instanceof RangeError ? "resource-limit" : "encode-failed", "package");
    }
}

export const readIcoOutput: OutputReadback = async (blob, signal) => {
    const directory = await readDirectory(blob, signal);
    if (!directory.ok) return directory;
    if (directory.value.length > 6) return fail("verification-failed", "verify");
    const frames: ImageDimensions[] = [];
    let offset = 6 + 16 * directory.value.length;
    let previous = 0;
    for (const entry of directory.value) {
        const { width, height } = entry.dimensions;
        if (entry.encoding !== "png" || entry.offset !== offset || width !== height ||
            width <= previous || ![16, 32, 48, 64, 128, 256].includes(width)) return fail("verification-failed", "verify");
        const decoded = await decodePng(payload(blob, entry), entry.dimensions, signal, false);
        if (!decoded.ok) return decoded;
        if (signal.aborted) return fail("cancelled", "verify");
        frames.push(decoded.value);
        previous = width;
        offset += entry.byteLength;
    }
    return offset === blob.size ? { ok: true, value: { kind: "image-collection", format: "ico", frames } } :
        fail("verification-failed", "verify");
};
