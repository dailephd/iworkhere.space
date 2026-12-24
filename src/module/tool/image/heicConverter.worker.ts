// The CSP entry of the same pinned package decodes without evaluating strings (v0.6.1 M2-R1); its
// "bitmap" path is the same worker-safe path as heic-to/next.
import { decodeHeicItem, heicTo, inspectHeicItems, isHeic } from "heic-to/csp";
import { validateImageFileDimension, validateImageFileSize } from "./imageFile";
import { heicPreviewDimension } from "./heicConverter";
import { encodeHeicBitmap, encodeHeicPhotoBitmap } from "./heicConverter.canvas";
import { HeicProcessingError, heicErrorResponse, isHeicPhotoRequest, type HeicPhotoReply, type HeicPhotoRequest, type HeicWorkerRequest, type HeicWorkerResponse } from "./heicConverter.workerType";

import { isHeicItemRequest, type HeicItemReply, type HeicItemRequest, type HeicWorkerError } from "./heicConverter.workerType";

interface HeicWorkerScope {
    onmessage: ((event: MessageEvent<HeicWorkerRequest | HeicPhotoRequest | HeicItemRequest>) => void) | null;
    postMessage(message: HeicWorkerResponse | HeicPhotoReply | HeicItemReply): void;
}
const scope = self as unknown as HeicWorkerScope;

async function processRequest(request: HeicWorkerRequest): Promise<HeicWorkerResponse> {
    let bitmap: ImageBitmap | null = null;
    try {
        if (validateImageFileSize(request.file.size) || !await isHeic(request.file)) throw new HeicProcessingError("unsupported");
        try { bitmap = await heicTo({ blob: request.file, type: "bitmap" }); }
        catch { throw new HeicProcessingError("decode-failed"); }
        const sourceWidth = bitmap.width, sourceHeight = bitmap.height;
        if (validateImageFileDimension({ width: sourceWidth, height: sourceHeight })) throw new HeicProcessingError("source-dimension-limit", { width: sourceWidth, height: sourceHeight });
        if (request.operation === "inspect") {
            const preview = heicPreviewDimension(sourceWidth, sourceHeight);
            const previewBlob = await encodeHeicBitmap(bitmap, preview.width, preview.height, "png");
            return { id: request.id, status: "inspected", sourceWidth, sourceHeight, previewBlob };
        }
        // encodeHeicBitmap explicitly fills #ffffff before drawing JPEG; PNG remains transparent.
        const blob = await encodeHeicBitmap(bitmap, sourceWidth, sourceHeight, request.target, request.quality);
        return { id: request.id, status: "converted", sourceWidth, sourceHeight, blob };
    } catch (failure) {
        return heicErrorResponse(request.id, failure instanceof HeicProcessingError ? failure.category : "worker-runtime-failed",
            failure instanceof HeicProcessingError ? failure.dimension : undefined);
    } finally { bitmap?.close(); }
}

async function processPhoto(request: HeicPhotoRequest): Promise<HeicPhotoReply> {
    const identity = { protocol: "heic-photo-r9", id: request.id, sourceId: request.sourceId } as const;
    let bitmap: ImageBitmap | undefined;
    try {
        if (!isHeicPhotoRequest(request)) throw new HeicProcessingError("worker-response-invalid");
        if (!await isHeic(request.file)) throw new HeicProcessingError("unsupported");
        try { bitmap = await heicTo({ blob: request.file, type: "bitmap" }); }
        catch { throw new HeicProcessingError("decode-failed"); }
        const { width, height } = bitmap;
        if (validateImageFileDimension({ width, height })) throw new HeicProcessingError("source-dimension-limit");
        if (width !== request.expectedWidth || height !== request.expectedHeight) throw new HeicProcessingError("worker-response-invalid");
        const blob = await encodeHeicPhotoBitmap(bitmap, width, height, request.options);
        return { ...identity, status: "converted", selection: "decoder-default", sourceWidth: width, sourceHeight: height, blob };
    } catch (failure) {
        return { ...identity, status: "error", category: failure instanceof HeicProcessingError ? failure.category : "worker-runtime-failed" };
    } finally {
        bitmap?.close();
    }
}


async function processItems(value: unknown): Promise<HeicItemReply> {
    const request = value as HeicItemRequest;
    const identity = { protocol: "heic-items-r9", id: request.id, sourceId: request.sourceId } as const;
    const failure = (category: HeicWorkerError): HeicItemReply => ({ ...identity, status: "error", category });
    if (!isHeicItemRequest(value)) return failure("worker-response-invalid");
    let bitmap: ImageBitmap | undefined;
    try {
        const inspection = await inspectHeicItems({ blob: request.file });
        if (request.operation === "inspect-items") {
            return { ...identity, status: "inspected", facts: {
                ...inspection, sourceId: request.sourceId, capability: "selected-top-level-items",
            } };
        }
        const item = inspection.items.find(entry => entry.itemId === request.itemId);
        if (!item || item.width !== request.expectedWidth || item.height !== request.expectedHeight) {
            return failure("worker-response-invalid");
        }
        bitmap = await decodeHeicItem({ blob: request.file, itemId: request.itemId, type: "bitmap" });
        const { width, height } = bitmap;
        if (width !== item.width || height !== item.height) return failure("worker-response-invalid");
        const blob = await encodeHeicPhotoBitmap(bitmap, width, height, request.options);
        return { ...identity, status: "converted", itemId: request.itemId, sourceWidth: width, sourceHeight: height, blob };
    } catch (error) {
        if (error instanceof HeicProcessingError) return failure(error.category);
        const code = error instanceof Error ? error.message : "";
        if (code === "resource-limit") return failure("source-dimension-limit");
        if (code === "unsupported") return failure("unsupported");
        if (code === "invalid-item") return failure("worker-response-invalid");
        return failure("decode-failed");
    } finally { bitmap?.close(); }
}

scope.onmessage = event => {
    const request = event.data;
    if (request && "protocol" in request && request.protocol === "heic-items-r9") {
        void processItems(request).then(response => scope.postMessage(response));
        return;
    }
    const reply = request && ("protocol" in request || (request.operation as string) === "convert-photo")
        ? processPhoto(request as HeicPhotoRequest) : processRequest(request);
    void reply.then(response => scope.postMessage(response));
};
