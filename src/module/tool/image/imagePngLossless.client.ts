import { detectImageFileFormat } from "./imageFile";
import type { FailureCode, ImageResult } from "./imageFormatCapabilities";
import { isPngLosslessResponse, pngRasterByteLength, PNG_LOSSLESS_PROTOCOL, validPngJobId,
    type PngLosslessRequest } from "./imagePngLossless.workerType";
import type { RasterFrame } from "./imageRasterCodec.client";

function fail(stage: "encode" | "verify", code: FailureCode): ImageResult<never> {
    return { ok: false, code, detail: { stage, reason: "lossless-png" } };
}

function readNormalizedPixels(frame: RasterFrame, bitmap?: ImageBitmap): ImageResult<Uint8ClampedArray<ArrayBuffer>> {
    const stage = bitmap ? "verify" : "encode";
    const { width, height } = frame;
    const canvas = document.createElement("canvas");
    try {
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", { colorSpace: "srgb", willReadFrequently: true });
        if (!context) return fail(stage, "runtime-unavailable");
        context.fillRect(width - 1, height - 1, 1, 1);
        if (context.getImageData(width - 1, height - 1, 1, 1).data[3] !== 255) return fail(stage, "resource-limit");
        context.clearRect(width - 1, height - 1, 1, 1);
        if (bitmap) {
            context.drawImage(bitmap, 0, 0);
        } else {
            const input = context.createImageData(width, height);
            input.data.set(frame.rgba);
            context.putImageData(input, 0, 0);
        }
        const pixels = context.getImageData(0, 0, width, height).data;
        if (pixels.byteLength !== frame.rgba.byteLength) return fail(stage, "resource-limit");
        return { ok: true, value: pixels };
    } catch (error) {
        return fail(stage, error instanceof RangeError ? "resource-limit" : bitmap ? "verification-failed" : "runtime-unavailable");
    } finally {
        canvas.width = 0;
        canvas.height = 0;
    }
}

function encodeInWorker(request: PngLosslessRequest, signal: AbortSignal): Promise<ImageResult<Blob>> {
    return new Promise(resolve => {
        let worker: Worker;
        try { worker = new Worker(new URL("./imagePngLossless.worker.ts", import.meta.url), { type: "module" }); }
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
            if (!isPngLosslessResponse(data, request.id)) return finish(fail("encode", "protocol-failed"));
            finish(data.type === "result" ? { ok: true, value: data.png } : fail("encode", data.code));
        };
        worker.onmessageerror = () => finish(fail("encode", "protocol-failed"));
        worker.onerror = () => finish(fail("encode", "runtime-unavailable"));
        signal.addEventListener("abort", abort, { once: true });
        if (signal.aborted) return abort();
        try { worker.postMessage(request, [request.rgba]); }
        catch (error) { finish(fail("encode", error instanceof RangeError ? "resource-limit" : "protocol-failed")); }
    });
}

async function verifyPixels(frame: RasterFrame, png: Blob, signal: AbortSignal): Promise<ImageResult<Blob>> {
    let bitmap: ImageBitmap | undefined;
    try {
        if (png.type !== "image/png" || png.size < 45) return fail("verify", "verification-failed");
        const header = new Uint8Array(await png.slice(0, 24).arrayBuffer());
        const view = new DataView(header.buffer);
        const end = new Uint8Array(await png.slice(-12).arrayBuffer());
        if (signal.aborted) return fail("verify", "cancelled");
        if (detectImageFileFormat(header) !== "png" || view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452 ||
            view.getUint32(16) !== frame.width || view.getUint32(20) !== frame.height ||
            !end.every((byte, index) => byte === [0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130][index])) {
            return fail("verify", "verification-failed");
        }
        bitmap = await createImageBitmap(png);
        if (signal.aborted) return fail("verify", "cancelled");
        if (bitmap.width !== frame.width || bitmap.height !== frame.height) return fail("verify", "verification-failed");
        const actual = readNormalizedPixels(frame, bitmap);
        if (!actual.ok) return actual;
        bitmap.close();
        bitmap = undefined;
        const expected = readNormalizedPixels(frame);
        if (!expected.ok) return fail("verify", expected.code);
        for (let index = 0; index < expected.value.length; index++) {
            if (actual.value[index] !== expected.value[index]) return fail("verify", "verification-failed");
        }
        return { ok: true, value: png };
    } catch (error) {
        return fail("verify", signal.aborted ? "cancelled" : error instanceof RangeError ? "resource-limit" : "verification-failed");
    } finally {
        bitmap?.close();
    }
}

export async function encodeLosslessPng(frame: RasterFrame, signal: AbortSignal): Promise<ImageResult<Blob>> {
    if (signal.aborted) return fail("encode", "cancelled");
    if (!frame || frame.orientation !== "normalized" || frame.color !== "srgb-8bit" ||
        !(frame.rgba instanceof Uint8ClampedArray) || !validPngJobId(frame.width) || !validPngJobId(frame.height)) {
        return fail("encode", "invalid-option");
    }
    const bytes = pngRasterByteLength(frame.width, frame.height);
    if (bytes === null) return fail("encode", "resource-limit");
    if (frame.rgba.byteLength !== bytes) return fail("encode", "invalid-option");
    if (typeof Worker !== "function" || typeof document === "undefined" || typeof createImageBitmap !== "function") {
        return fail("encode", "runtime-unavailable");
    }
    // Canvas returns a separate, exact-length copy with the qualified sRGB/alpha normalization.
    const pixels = readNormalizedPixels(frame);
    if (!pixels.ok) return pixels;
    const rgba = pixels.value.buffer;
    const encoded = await encodeInWorker({ protocol: PNG_LOSSLESS_PROTOCOL, id: 1, width: frame.width, height: frame.height, rgba }, signal);
    if (signal.aborted) return fail("encode", "cancelled");
    if (!encoded.ok) return encoded;
    return verifyPixels(frame, encoded.value, signal);
}
