import { inspectAvifStill, type AvifStillFacts } from "./imageAvif";
import { avifEncodeWithinLimit, inspectAvifWorkerRequest, isAvifWorkerResponse, positiveInteger, type AvifWorkerRequest } from "./imageAvif.workerType";
import { MAX_SOURCE_BYTES } from "./imageFile";
import { validateImageConverterQuality } from "./imageConverter";
import type { FailureCode, FailureDetail, ImageResult } from "./imageFormatCapabilities";
import type { OutputFacts } from "./imageOutputVerification.client";
import type { DecodeRequest, RasterEncodeOptions, RasterFrame } from "./imageRasterCodec.client";
import type { FormatInspector } from "./imageSourceAdmission.client";

const mime = "image/avif";

function fail(stage: FailureDetail["stage"], code: FailureCode): ImageResult<never> {
    return { ok: false, code, detail: { stage } };
}

export function hasAvifDecodeRuntime(): boolean {
    return typeof createImageBitmap === "function" && typeof document !== "undefined";
}

export function hasAvifEncodeRuntime(): boolean {
    return hasAvifDecodeRuntime() && typeof Worker === "function" && typeof WebAssembly === "object";
}

async function container(blob: Blob, signal: AbortSignal, stage: FailureDetail["stage"]): Promise<ImageResult<AvifStillFacts>> {
    if (signal.aborted) return fail(stage, "cancelled");
    if (!blob.size || blob.size > MAX_SOURCE_BYTES) return fail(stage, blob.size ? "resource-limit" : "invalid-source");
    try {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (signal.aborted) return fail(stage, "cancelled");
        const facts = inspectAvifStill(bytes);
        return facts.ok ? facts : fail(stage, facts.code);
    } catch (error) {
        return fail(stage, signal.aborted ? "cancelled" : error instanceof RangeError ? "resource-limit" : "invalid-source");
    }
}

async function nativeRaster(blob: Blob, facts: AvifStillFacts, signal: AbortSignal, stage: "decode" | "verify"): Promise<ImageResult<RasterFrame>> {
    if (signal.aborted) return fail(stage, "cancelled");
    if (!hasAvifDecodeRuntime()) return fail(stage, "runtime-unavailable");
    let bitmap: ImageBitmap | undefined;
    let canvas: HTMLCanvasElement | undefined;
    try {
        bitmap = await createImageBitmap(blob);
        if (signal.aborted) return fail(stage, "cancelled");
        const { width, height } = bitmap;
        if (width !== facts.dimensions.width || height !== facts.dimensions.height) return fail(stage, "invalid-source");
        canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { colorSpace: "srgb", willReadFrequently: true });
        if (!context) return fail(stage, "runtime-unavailable");
        context.fillRect(width - 1, height - 1, 1, 1);
        if (context.getImageData(width - 1, height - 1, 1, 1).data[3] !== 255) return fail(stage, "resource-limit");
        context.clearRect(width - 1, height - 1, 1, 1);
        context.drawImage(bitmap, 0, 0);
        const rgba = context.getImageData(0, 0, width, height).data;
        if (signal.aborted) return fail(stage, "cancelled");
        if (rgba.length !== 4 * width * height) return fail(stage, "decode-failed");
        if (facts.alpha === "absent") {
            for (let offset = 3; offset < rgba.length; offset += 4) {
                if (rgba[offset] !== 255) return fail(stage, "invalid-source");
            }
        }
        return { ok: true, value: { width, height, rgba, color: "srgb-8bit", orientation: "normalized" } };
    } catch (error) {
        return fail(stage, signal.aborted ? "cancelled" : error instanceof RangeError ? "resource-limit" : "decode-failed");
    } finally {
        bitmap?.close();
        if (canvas) { canvas.width = 0; canvas.height = 0; }
    }
}

export const inspectAvifSource: FormatInspector = async (file, signal) => {
    const facts = await container(file, signal, "admit");
    if (!facts.ok) return facts;
    if (!hasAvifDecodeRuntime()) return fail("admit", "runtime-unavailable");
    let bitmap: ImageBitmap | undefined;
    try {
        bitmap = await createImageBitmap(file);
        if (signal.aborted) return fail("admit", "cancelled");
        const { dimensions, alpha } = facts.value;
        if (bitmap.width !== dimensions.width || bitmap.height !== dimensions.height) return fail("admit", "invalid-source");
        return { ok: true, value: { format: "avif", kind: "still-raster", dimensions, alpha, orientation: "normalized",
            warnings: ["srgb-8bit-normalization", "metadata-not-preserved"] } };
    } catch (error) {
        return fail("admit", signal.aborted ? "cancelled" : error instanceof RangeError ? "resource-limit" : "decode-failed");
    } finally { bitmap?.close(); }
};

export async function decodeAvifRaster(request: DecodeRequest): Promise<ImageResult<RasterFrame>> {
    const { descriptor, file, itemId, signal } = request;
    if (signal.aborted) return fail("decode", "cancelled");
    // The caller also checks its local binding between this descriptor and File.
    if (itemId !== undefined || !descriptor.sourceId.trim() || descriptor.byteLength !== file.size ||
        descriptor.format !== "avif" || descriptor.kind !== "still-raster" || descriptor.orientation !== "normalized") {
        return fail("decode", "invalid-source");
    }
    const facts = await container(file, signal, "decode");
    if (!facts.ok) return facts;
    if (descriptor.dimensions?.width !== facts.value.dimensions.width || descriptor.dimensions.height !== facts.value.dimensions.height ||
        descriptor.alpha !== facts.value.alpha) return fail("decode", "invalid-source");
    return nativeRaster(file, facts.value, signal, "decode");
}

export async function readAvifOutput(blob: Blob, signal: AbortSignal): Promise<ImageResult<OutputFacts>> {
    if (signal.aborted) return fail("verify", "cancelled");
    if (blob.type !== mime) return fail("verify", "verification-failed");
    const facts = await container(blob, signal, "verify");
    if (!facts.ok) return facts;
    const decoded = await nativeRaster(blob, facts.value, signal, "verify");
    if (!decoded.ok) return decoded;
    return { ok: true, value: { kind: "still-raster", format: "avif", dimensions: facts.value.dimensions } };
}

export async function encodeAvifRaster(frame: RasterFrame, options: Extract<RasterEncodeOptions, { format: "avif" }>, signal: AbortSignal): Promise<ImageResult<Blob>> {
    if (signal.aborted) return fail("encode", "cancelled");
    if (options?.format !== "avif" || validateImageConverterQuality(options.quality)) return fail("encode", "invalid-option");
    if (!positiveInteger(frame.width) || !positiveInteger(frame.height) || frame.color !== "srgb-8bit" ||
        frame.orientation !== "normalized" || !(frame.rgba instanceof Uint8ClampedArray)) return fail("encode", "protocol-failed");
    if (!avifEncodeWithinLimit(frame.width, frame.height)) return fail("encode", "resource-limit");
    if (!hasAvifEncodeRuntime()) return fail("encode", "runtime-unavailable");
    if (frame.rgba.byteLength !== 4 * frame.width * frame.height) return fail("encode", "protocol-failed");

    let rgba: ArrayBuffer;
    try { rgba = frame.rgba.slice().buffer; }
    catch { return fail("encode", "resource-limit"); }
    const request: AvifWorkerRequest = { id: 1, type: "encode", width: frame.width, height: frame.height, rgba, quality: options.quality };
    const invalid = inspectAvifWorkerRequest(request);
    if (invalid) return fail("encode", invalid);
    return new Promise(resolve => {
        let worker: Worker;
        try { worker = new Worker(new URL("./imageAvif.worker.ts", import.meta.url), { type: "module" }); }
        catch { resolve(fail("encode", "runtime-unavailable")); return; }
        let settled = false;
        const abort = () => finish(fail("encode", "cancelled"));
        function finish(result: ImageResult<Blob>) {
            if (settled) return;
            settled = true;
            signal.removeEventListener("abort", abort);
            worker.onmessage = worker.onmessageerror = worker.onerror = null;
            worker.terminate();
            resolve(result);
        }
        worker.onmessage = ({ data }: MessageEvent<unknown>) => {
            if (signal.aborted) return abort();
            if (!isAvifWorkerResponse(data, request.id)) return finish(fail("encode", "protocol-failed"));
            if (data.type === "failed") return finish(fail("encode", data.code));
            finish({ ok: true, value: new Blob([data.bytes], { type: mime }) });
        };
        worker.onmessageerror = () => finish(fail("encode", "protocol-failed"));
        worker.onerror = event => { event.preventDefault(); finish(fail("encode", "runtime-unavailable")); };
        signal.addEventListener("abort", abort, { once: true });
        if (signal.aborted) return abort();
        try { worker.postMessage(request, [rgba]); }
        catch { finish(fail("encode", "protocol-failed")); }
    });
}
