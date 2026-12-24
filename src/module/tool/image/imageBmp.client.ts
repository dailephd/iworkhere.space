import { decodeBmpPixels, encodeBmpPixels, inspectBmpHeader } from "./imageBmp";
import { MAX_SOURCE_BYTES } from "./imageFile";
import type { FailureCode, ImageResult } from "./imageFormatCapabilities";
import type { OutputReadback } from "./imageOutputVerification.client";
import type { RasterDecode, RasterEncode } from "./imageRasterCodec.client";
import type { FormatInspector } from "./imageSourceAdmission.client";

function fail(code: FailureCode, stage: "admit" | "decode" | "encode" | "verify"): ImageResult<never> {
    return { ok: false, code, detail: { stage } };
}

async function readBytes(blob: Blob, signal: AbortSignal, source: boolean): Promise<ImageResult<Uint8Array>> {
    const stage = source ? "decode" : "verify";
    if (signal.aborted) return fail("cancelled", stage);
    if (blob.size > (source ? MAX_SOURCE_BYTES : 120_000_122)) return fail("resource-limit", stage);
    try {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        return signal.aborted ? fail("cancelled", stage) : { ok: true, value: bytes };
    } catch (error) {
        return fail(signal.aborted ? "cancelled" : error instanceof RangeError ? "resource-limit" : "decode-failed", stage);
    }
}

export const inspectBmpSource: FormatInspector = async (file, signal) => {
    const bytes = await readBytes(file, signal, true);
    if (!bytes.ok) return bytes;
    const info = inspectBmpHeader(bytes.value);
    if (!info.ok) return info;
    return { ok: true, value: { format: "bmp", kind: "still-raster", dimensions: info.value.dimensions,
        orientation: "encoded", alpha: info.value.variant === "rgba32" ? "present" : "absent", warnings: [] } };
};

export const decodeBmpRaster: RasterDecode = async ({ file, descriptor, itemId, signal }) => {
    if (signal.aborted) return fail("cancelled", "decode");
    if (!descriptor.sourceId || descriptor.format !== "bmp" || descriptor.kind !== "still-raster" ||
        itemId !== undefined || file.size !== descriptor.byteLength) return fail("invalid-source", "decode");
    const bytes = await readBytes(file, signal, true);
    if (!bytes.ok) return bytes;
    const info = inspectBmpHeader(bytes.value);
    if (!info.ok) return info;
    if (info.value.dimensions.width !== descriptor.dimensions?.width ||
        info.value.dimensions.height !== descriptor.dimensions?.height) return fail("invalid-source", "decode");
    return decodeBmpPixels(bytes.value);
};

export const encodeBmpRaster: RasterEncode = async (frame, options, signal) => {
    if (signal.aborted) return fail("cancelled", "encode");
    if (options.format !== "bmp") return fail("invalid-option", "encode");
    const result = encodeBmpPixels(frame, options.variant, options.background);
    if (!result.ok) return result;
    return signal.aborted ? fail("cancelled", "encode") :
        { ok: true, value: new Blob([result.value as Uint8Array<ArrayBuffer>], { type: "image/bmp" }) };
};

export const readBmpOutput: OutputReadback = async (blob, signal) => {
    const bytes = await readBytes(blob, signal, false);
    if (!bytes.ok) return bytes;
    const result = decodeBmpPixels(bytes.value);
    if (!result.ok) return result;
    const { width, height } = result.value;
    return { ok: true, value: { kind: "still-raster", format: "bmp", dimensions: { width, height } } };
};
