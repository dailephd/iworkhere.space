import type { FailureCode, ImageResult } from "./imageFormatCapabilities";
import {
    multipageFailure, tiffRasterDimensions, tiffWarnings, validMultipageInventory, type DecodedMultipagePage, type MultipageInventory, type MultipagePage,
} from "./imageMultipage";
import { validTiffRequest, type TiffRequest, type TiffResponse } from "./imageTiff.workerType";

const workerFailure = new Set<FailureCode>(["invalid-source", "unsupported-representation", "resource-limit",
    "decode-failed", "protocol-failed", "runtime-unavailable"]);
const supportedReason = new Set(["tiff-container", "tiff-source", "bigtiff", "tiff-ifd-entries", "tiff-profile",
    "tiff-tags", "tiff-pages", "tiff-auxiliary-page", "tiff-page-area", "tiff-compression", "tiff-samples",
    "tiff-layout", "tiff-predictor", "tiff-strips", "tiff-strip"]);
const inspectedFile = new WeakMap<MultipageInventory, File>();

export function verifyTiffResponse(request: TiffRequest, value: unknown, page?: MultipagePage): ImageResult<MultipageInventory | DecodedMultipagePage> {
    const stage = request.operation === "inspect" ? "admit" : "decode";
    const invalid = () => multipageFailure("protocol-failed", stage);
    if (!value || typeof value !== "object") return invalid();
    const response = value as TiffResponse;
    if (response.operation !== request.operation || response.sourceId !== request.sourceId ||
        response.requestId !== request.requestId || !response.result) return invalid();
    if (request.operation !== "inspect" && (response.operation === "inspect" || response.ordinal !== request.ordinal ||
        response.pageId !== request.pageId || !page || page.ordinal !== request.ordinal || page.id !== request.pageId)) return invalid();
    if (response.result.ok === false) {
        const { code, detail } = response.result;
        return workerFailure.has(code) ? multipageFailure(code, stage,
            detail?.reason && supportedReason.has(detail.reason) ? detail.reason : undefined) : invalid();
    }
    if (response.result.ok !== true) return invalid();
    if (response.operation === "inspect") return validMultipageInventory(response.result.value, request.sourceId, request.file.size)
        ? response.result : invalid();
    if (!page) return invalid();
    const decoded = response.result.value;
    const expected = tiffRasterDimensions(page, request.operation === "thumbnail");
    const raster = decoded?.raster;
    if (decoded?.sourceId !== request.sourceId || decoded.pageId !== page.id || decoded.ordinal !== page.ordinal ||
        !Array.isArray(decoded.normalization) || decoded.normalization.length !== tiffWarnings.length ||
        !tiffWarnings.every((warning, index) => decoded.normalization[index] === warning) ||
        !raster || raster.width !== expected.width || raster.height !== expected.height ||
        raster.color !== "srgb-8bit" || raster.orientation !== "normalized" ||
        !(raster.rgba instanceof Uint8ClampedArray) || !(raster.rgba.buffer instanceof ArrayBuffer) ||
        raster.rgba.byteOffset !== 0 || raster.rgba.byteLength !== raster.rgba.buffer.byteLength ||
        raster.rgba.length !== expected.width * expected.height * 4) return invalid();
    return response.result;
}

function runTiff<T extends MultipageInventory | DecodedMultipagePage>(request: TiffRequest, signal: AbortSignal,
    accept: (value: MultipageInventory | DecodedMultipagePage) => value is T, page?: MultipagePage): Promise<ImageResult<T>> {
    const stage = request.operation === "inspect" ? "admit" : "decode";
    if (signal.aborted) return Promise.resolve(multipageFailure("cancelled", stage));
    if (!validTiffRequest(request)) return Promise.resolve(multipageFailure("invalid-source", stage));
    return new Promise(resolve => {
        let worker: Worker;
        try {
            worker = new Worker(new URL("./imageTiff.worker.ts", import.meta.url), { type: "module" });
        } catch {
            resolve(multipageFailure("runtime-unavailable", stage));
            return;
        }
        let done = false;
        const finish = (result: ImageResult<T>) => {
            if (done) return;
            done = true;
            signal.removeEventListener("abort", abort);
            worker.terminate();
            resolve(result);
        };
        const abort = () => finish(multipageFailure("cancelled", stage));
        signal.addEventListener("abort", abort, { once: true });
        worker.onmessage = ({ data }: MessageEvent<unknown>) => {
            const checked = verifyTiffResponse(request, data, page);
            finish(checked.ok ? (accept(checked.value) ? { ok: true, value: checked.value }
                : multipageFailure("protocol-failed", stage)) : checked);
        };
        worker.onerror = () => finish(multipageFailure("runtime-unavailable", stage));
        worker.onmessageerror = () => finish(multipageFailure("protocol-failed", stage));
        try { worker.postMessage(request); } catch { finish(multipageFailure("protocol-failed", stage)); }
    });
}

export async function inspectTiffFile(file: File, sourceId: string, signal: AbortSignal) {
    const result = await runTiff({ operation: "inspect", file, sourceId, requestId: crypto.randomUUID() }, signal,
        (value): value is MultipageInventory => "pages" in value);
    if (result.ok && !signal.aborted) inspectedFile.set(result.value, file);
    return result;
}

export function readTiffPage(file: File, inventory: MultipageInventory, page: MultipagePage, thumbnail: boolean, signal: AbortSignal) {
    if (inventory.pages[page.ordinal] !== page || inspectedFile.get(inventory) !== file) {
        return Promise.resolve(multipageFailure("invalid-option", "decode"));
    }
    return runTiff({ operation: thumbnail ? "thumbnail" : "decode", file, sourceId: inventory.sourceId,
        requestId: crypto.randomUUID(), pageId: page.id, ordinal: page.ordinal }, signal,
        (value): value is DecodedMultipagePage => "raster" in value, page);
}
