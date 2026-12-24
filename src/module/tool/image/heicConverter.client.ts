import { isHeicItemRequest, readHeicItemReply, type HeicContainerFacts, type HeicItemRequest, type HeicItemReply } from "./heicConverter.workerType";
import { validateImageFileSize } from "./imageFile";
import { HeicProcessingError, isHeicPhotoRequest, readHeicPhotoReply, readHeicResponse, type HeicPhotoReply, type HeicPhotoRequest, type HeicWorkerRequest, type HeicWorkerResponse } from "./heicConverter.workerType";

export interface HeicOperation { promise: Promise<HeicWorkerResponse>; cancel(): void }
export interface HeicPhotoOperation { promise: Promise<HeicPhotoReply>; cancel(): void }

export function startHeicOperation(request: HeicWorkerRequest): HeicOperation {
    const sizeError = validateImageFileSize(request.file.size);
    if (sizeError) throw new Error(sizeError);
    return startWorker(request, value => {
        let response: HeicWorkerResponse | null;
        try { response = readHeicResponse(value, request); }
        catch { throw new HeicProcessingError("worker-response-invalid"); }
        if (response?.status !== "error") return response;
        const dimension = response.sourceWidth !== undefined && response.sourceHeight !== undefined
            ? { width: response.sourceWidth, height: response.sourceHeight } : undefined;
        throw new HeicProcessingError(response.category, dimension, request.operation === "convert" ? request.target : "png", request.operation);
    }, true);
}

export function startHeicPhotoOperation(request: HeicPhotoRequest): HeicPhotoOperation {
    if (!isHeicPhotoRequest(request)) throw new HeicProcessingError("worker-response-invalid");
    return startWorker(request, value => readHeicPhotoReply(value, request), false);
}

function startWorker<Reply>(request: HeicWorkerRequest | HeicPhotoRequest | HeicItemRequest, read: (value: unknown) => Reply | null, ignoreWrongId: boolean) {
    let worker: Worker;
    try { worker = new Worker(new URL("./heicConverter.worker.ts", import.meta.url), { type: "module" }); }
    catch { throw new HeicProcessingError("worker-start-failed"); }
    let settled = false;
    let rejectOperation: (error: Error) => void = () => {};
    function terminate() {
        settled = true;
        worker.onmessage = null;
        worker.onerror = null;
        worker.onmessageerror = null;
        worker.terminate();
    }
    const promise = new Promise<Reply>((resolve, reject) => {
        rejectOperation = reject;
        function fail(error: Error) { if (settled) return; terminate(); reject(error); }
        worker.onmessage = event => {
            if (settled) return;
            // A stale identity never completes the current operation.
            if (ignoreWrongId && event.data?.id !== request.id) return;
            try {
                const response = read(event.data);
                if (!response) { fail(new HeicProcessingError("worker-response-invalid")); return; }
                terminate(); resolve(response);
            } catch (failure) {
                fail(failure instanceof HeicProcessingError
                    ? failure : new HeicProcessingError("worker-response-invalid"));
            }
        };
        worker.onerror = event => { event.preventDefault(); fail(new HeicProcessingError("worker-runtime-failed")); };
        worker.onmessageerror = () => fail(new HeicProcessingError("worker-runtime-failed"));
        try { worker.postMessage(request); } catch { fail(new HeicProcessingError("worker-start-failed")); }
    });
    return { promise, cancel() {
        if (settled) return;
        terminate(); rejectOperation(new DOMException("Operation cancelled", "AbortError"));
    } };
}

interface HeicSelectionBinding { file: File; sourceId: string; generation: AbortSignal }
const selectionBinding = new WeakMap<HeicContainerFacts, HeicSelectionBinding>();
let selecting = false;

export async function startHeicItemOperation(
    request: HeicItemRequest, generation: AbortSignal, facts?: HeicContainerFacts,
): Promise<HeicItemReply> {
    generation.throwIfAborted();
    if (!isHeicItemRequest(request) || selecting) throw new HeicProcessingError("worker-response-invalid");
    if (request.operation === "convert-item") {
        const binding = facts && selectionBinding.get(facts);
        const item = facts?.items.find(entry => entry.itemId === request.itemId);
        if (!binding || binding.generation !== generation || binding.file !== request.file ||
            binding.sourceId !== request.sourceId || item?.width !== request.expectedWidth ||
            item.height !== request.expectedHeight) throw new HeicProcessingError("worker-response-invalid");
    }
    selecting = true;
    try {
        const operation = startWorker(request, value => readHeicItemReply(value, request), true);
        const cancel = () => operation.cancel();
        generation.addEventListener("abort", cancel, { once: true });
        if (generation.aborted) cancel();
        try {
            const reply = await operation.promise;
            generation.throwIfAborted();
            if (reply.status === "inspected") {
                for (const item of reply.facts.items) Object.freeze(item);
                Object.freeze(reply.facts.items);
                Object.freeze(reply.facts);
                selectionBinding.set(reply.facts, { file: request.file, sourceId: request.sourceId, generation });
            }
            return reply;
        } finally {
            generation.removeEventListener("abort", cancel);
        }
    } finally {
        selecting = false;
    }
}
