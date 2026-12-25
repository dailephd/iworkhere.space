import { runImageBatch, type ImageBatchEntry, type ImageBatchEvent, type ImageBatchOptions, type ImageBatchOutcome } from "./imageBatch.client";
import { MAX_SOURCE_BYTES, imageFileBasename } from "./imageFile";
import { type FailureCode, type ImageResult } from "./imageFormatCapabilities";
import { verifyImageOutput } from "./imageOutputVerification.client";
import { readNativeRasterOutput } from "./imageRasterCodec.client";
import { isHeicPhotoOptions, type HeicPhotoOptions } from "./heicConverter";
import { startHeicItemOperation, startHeicOperation, startHeicPhotoOperation } from "./heicConverter.client";
import { HeicProcessingError, type HeicContainerFacts, type HeicWorkerError } from "./heicConverter.workerType";

export type HeicBatchSource = Readonly<{ sourceId: string; file: File }>;
export type HeicBatchRequest = Readonly<{
    sources: readonly HeicBatchSource[];
    options: HeicPhotoOptions;
    signal: AbortSignal;
    onProgress?: (event: ImageBatchEvent) => void;
}>;

const MAX_ITEMS = 20;
const failureCode: Record<HeicWorkerError, FailureCode> = {
    unsupported: "unsupported-format",
    "decode-failed": "decode-failed",
    "source-dimension-limit": "resource-limit",
    "canvas-unavailable": "runtime-unavailable",
    "encode-failed": "encode-failed",
    "worker-start-failed": "runtime-unavailable",
    "worker-runtime-failed": "runtime-unavailable",
    "worker-response-invalid": "protocol-failed",
};

async function waitForWorker<T>(operation: { promise: Promise<T>; cancel(): void }, signal: AbortSignal): Promise<T> {
    const cancel = () => operation.cancel();
    signal.addEventListener("abort", cancel, { once: true });
    try {
        if (signal.aborted) cancel();
        return await operation.promise;
    } finally {
        signal.removeEventListener("abort", cancel);
    }
}

async function inspect(file: File, id: number, signal: AbortSignal) {
    const reply = await waitForWorker(startHeicOperation({ operation: "inspect", file, id }), signal);
    if (reply.status !== "inspected") throw new HeicProcessingError("worker-response-invalid");
    return { width: reply.sourceWidth, height: reply.sourceHeight };
}

export async function convertHeicBatch(request: HeicBatchRequest): Promise<ImageResult<ImageBatchOutcome>> {
    const { sources, signal, onProgress } = request;
    const options = { ...request.options };
    if (signal.aborted) return { ok: false, code: "cancelled" };
    if (!sources.length || !isHeicPhotoOptions(request.options)) return { ok: false, code: "invalid-option" };
    if (sources.length > MAX_ITEMS) return { ok: false, code: "resource-limit" };
    const identities = new Set<string>();
    const entries: ImageBatchEntry<File>[] = [];
    let bytes = 0;
    for (const [ordinal, source] of sources.entries()) {
        if (!(source?.file instanceof File) || typeof source.sourceId !== "string" || !source.sourceId.trim()
            || identities.has(source.sourceId)) return { ok: false, code: "invalid-source" };
        bytes += source.file.size;
        if (bytes > MAX_SOURCE_BYTES) return { ok: false, code: "resource-limit" };
        identities.add(source.sourceId);
        entries.push({ id: source.sourceId, sourceId: source.sourceId, ordinal, request: source.file });
    }
    const batchOptions: ImageBatchOptions<File> = {
        signal, onProgress, maxItems: MAX_ITEMS, maxRetainedBytes: MAX_SOURCE_BYTES,
        async run(entry, signal, onVerifying) {
            const file = entry.request;
            if (!file.size) return { ok: false, code: "invalid-source" };
            try {
                const dimensions = await inspect(file, entry.ordinal * 2 + 1, signal);
                if (signal.aborted) return { ok: false, code: "cancelled" };
                const reply = await waitForWorker(startHeicPhotoOperation({
                    protocol: "heic-photo-r9", operation: "convert-photo", selection: "decoder-default",
                    id: entry.ordinal * 2 + 2, sourceId: entry.sourceId, file,
                    expectedWidth: dimensions.width, expectedHeight: dimensions.height, options,
                }), signal);
                if (signal.aborted) return { ok: false, code: "cancelled" };
                if (reply.status === "error") return { ok: false, code: failureCode[reply.category] };
                onVerifying();
                const extension = options.target === "jpeg" ? "jpg" : options.target;
                const result = await verifyImageOutput({
                    artifactId: entry.id, sourceId: entry.sourceId, blob: reply.blob,
                    filename: `${imageFileBasename(file.name)}-converted.${extension}`,
                    expected: { kind: "still-raster", format: options.target, dimensions },
                    losses: ["metadata-not-preserved", "bit-depth-not-preserved", "decoder-default-photo"],
                    signal,
                }, readNativeRasterOutput);
                return signal.aborted ? { ok: false, code: "cancelled" } : result;
            } catch (failure) {
                if (signal.aborted) return { ok: false, code: "cancelled" };
                return { ok: false, code: failure instanceof HeicProcessingError ? failureCode[failure.category] : "protocol-failed" };
            }
        },
    };
    return runImageBatch(entries, batchOptions);
}

export interface HeicSelectedJob { readonly sourceId: string; readonly file: File; readonly facts: HeicContainerFacts; readonly itemId: string }
export async function convertHeicSelectedBatch(request: Readonly<{
    jobs: readonly HeicSelectedJob[]; options: HeicPhotoOptions; signal: AbortSignal;
}>): Promise<ImageResult<ImageBatchOutcome>> {
    const { jobs, signal } = request;
    if (signal.aborted) return { ok: false, code: "cancelled" };
    if (!jobs.length || !isHeicPhotoOptions(request.options)) return { ok: false, code: "invalid-option" };
    if (jobs.length > MAX_ITEMS) return { ok: false, code: "resource-limit" };
    const options = { ...request.options };
    const sources = new Map<string, File>();
    const entries: ImageBatchEntry<HeicSelectedJob>[] = [];
    const seen = new Set<string>();
    let bytes = 0;
    for (const [ordinal, job] of jobs.entries()) {
        if (typeof job.sourceId !== "string" || !job.sourceId.trim() || !(job.file instanceof File) ||
            job.facts.sourceId !== job.sourceId || !/^[a-f0-9]{64}$/.test(job.itemId)) {
            return { ok: false, code: "invalid-source" };
        }
        const sameRow = sources.get(job.sourceId);
        if (sameRow && sameRow !== job.file) return { ok: false, code: "invalid-source" };
        if (!sameRow) {
            bytes += job.file.size;
            if (bytes > MAX_SOURCE_BYTES) return { ok: false, code: "resource-limit" };
            sources.set(job.sourceId, job.file);
        }
        const id = JSON.stringify([job.sourceId, job.itemId]);
        if (seen.has(id)) return { ok: false, code: "invalid-source" };
        seen.add(id);
        entries.push({ id, sourceId: job.sourceId, itemId: job.itemId, ordinal, request: { ...job } });
    }
    return runImageBatch(entries, {
        signal, maxItems: MAX_ITEMS, maxRetainedBytes: MAX_SOURCE_BYTES,
        async run(entry, activeSignal, onVerifying) {
            const { file, facts, sourceId, itemId } = entry.request;
            const displayOrdinal = facts.items.findIndex(item => item.itemId === itemId);
            if (displayOrdinal < 0) return { ok: false, code: "invalid-source" };
            const { width, height } = facts.items[displayOrdinal];
            try {
                const reply = await startHeicItemOperation({
                    protocol: "heic-items-r9", operation: "convert-item", id: entry.ordinal + 1,
                    sourceId, itemId, file, expectedWidth: width, expectedHeight: height, options,
                }, activeSignal, facts);
                if (activeSignal.aborted) return { ok: false, code: "cancelled" };
                if (reply.status === "error") return { ok: false, code: failureCode[reply.category] };
                if (reply.status !== "converted") return { ok: false, code: "protocol-failed" };
                onVerifying();
                const extension = options.target === "jpeg" ? "jpg" : options.target;
                return await verifyImageOutput({
                    artifactId: entry.id, sourceId, itemId, blob: reply.blob,
                    filename: `${imageFileBasename(file.name)}-item-${displayOrdinal + 1}-converted.${extension}`,
                    expected: { kind: "still-raster", format: options.target, dimensions: { width, height } },
                    losses: ["metadata-not-preserved", "bit-depth-not-preserved"], signal: activeSignal,
                }, readNativeRasterOutput);
            } catch (error) {
                if (activeSignal.aborted) return { ok: false, code: "cancelled" };
                return { ok: false, code: error instanceof HeicProcessingError ? failureCode[error.category] : "protocol-failed" };
            }
        },
    });
}
