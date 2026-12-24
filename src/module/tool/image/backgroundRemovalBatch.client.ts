import { BACKGROUND_REMOVAL_ENVELOPE, readBackgroundRemovalHeader } from "./backgroundRemoval";
import { startBackgroundRemovalEditable } from "./backgroundRemoval.client";
import type { AdvancedBackgroundRemovalPhase, BackgroundRemovalErrorCode } from "./backgroundRemoval.workerType";
import { runImageBatch, type ImageBatchEvent, type ImageBatchOutcome } from "./imageBatch.client";
import { composeCutout, type CutoutExportOptions } from "./imageComposition.client";
import type { FailureCode, ImageResult } from "./imageFormatCapabilities";
import { createMaskSession, type MaskSession } from "./imageMask";
import type { VerifiedArtifact } from "./imageOutputVerification.client";

export interface CutoutSource { readonly file: File; readonly sourceId: string }
interface CutoutBatchRequest {
    sources: readonly CutoutSource[];
    options: CutoutExportOptions;
    signal: AbortSignal;
    onProgress?: (event: ImageBatchEvent) => void;
    onEdit?: (session: MaskSession, source: CutoutSource, signal: AbortSignal,
        exportCurrent: () => Promise<ImageResult<VerifiedArtifact>>) => Promise<ImageResult<VerifiedArtifact>>;
}
const ENVELOPE = BACKGROUND_REMOVAL_ENVELOPE;
export const CUTOUT_BATCH_LIMIT = 20;

function mapError(code: BackgroundRemovalErrorCode): FailureCode {
    if (code === "empty") return "invalid-source";
    if (code === "format") return "unsupported-format";
    if (["source-limit", "dimension", "output-limit", "canvas"].includes(code)) return "resource-limit";
    if (code === "decode" || code === "source-alpha" || code === "infer") return "decode-failed";
    if (code === "protocol" || code === "mask-invalid") return "protocol-failed";
    return "runtime-unavailable";
}

export async function inferCutoutMask(source: CutoutSource, signal: AbortSignal,
    onPhase: (phase: AdvancedBackgroundRemovalPhase) => void): Promise<ImageResult<MaskSession>> {
    if (signal.aborted) return { ok: false, code: "cancelled" };
    const inspected = await readBackgroundRemovalHeader(source.file, ENVELOPE, signal);
    if (signal.aborted) return { ok: false, code: "cancelled" };
    if (inspected.kind === "failure") return { ok: false, code: mapError(inspected.code) };
    const operation = startBackgroundRemovalEditable({ file: source.file, dimension: inspected.dimension, format: inspected.format }, source.sourceId, onPhase);
    signal.addEventListener("abort", operation.cancel, { once: true });
    try {
        if (signal.aborted) operation.cancel();
        const result = await operation.result;
        const capacity = await operation.capacity;
        if (signal.aborted || result.kind === "cancelled") return { ok: false, code: "cancelled" };
        if (capacity !== "available") return { ok: false, code: "runtime-unavailable" };
        if (result.kind === "failure") return { ok: false, code: mapError(result.code) };
        if (result.kind === "no-object") return { ok: false, code: "no-object" };
        return createMaskSession({ ...result.dimension, sourceId: result.sourceId, sourceRgba: result.sourceRgba, baseMask: result.baseMask });
    } finally {
        signal.removeEventListener("abort", operation.cancel);
    }
}

export async function runCutoutBatch(request: CutoutBatchRequest): Promise<ImageResult<ImageBatchOutcome>> {
    const { sources, signal, onProgress, onEdit } = request;
    if (signal.aborted) return { ok: false, code: "cancelled" };
    if (!sources.length) return { ok: false, code: "invalid-option" };
    if (sources.length > CUTOUT_BATCH_LIMIT) return { ok: false, code: "resource-limit" };
    const options = structuredClone(request.options);
    let total = 0;
    for (const source of sources) {
        if (!(source.file instanceof File)) return { ok: false, code: "invalid-source" };
        total += source.file.size;
        if (total > ENVELOPE.maxSourceBytes) return { ok: false, code: "resource-limit" };
    }
    return runImageBatch(sources.map((source, ordinal) => ({
        id: source.sourceId, sourceId: source.sourceId, ordinal, request: { ...source },
    })), {
        signal, onProgress, maxItems: CUTOUT_BATCH_LIMIT, maxRetainedBytes: ENVELOPE.maxSourceBytes,
        async run(entry, signal, onVerifying): Promise<ImageResult<VerifiedArtifact>> {
            const inferred = await inferCutoutMask(entry.request, signal, () => {});
            if (!inferred.ok) return inferred;
            const exportCurrent = async (): Promise<ImageResult<VerifiedArtifact>> => {
                if (signal.aborted) return { ok: false, code: "cancelled" };
                onVerifying();
                return composeCutout(inferred.value, options, signal, { artifactId: entry.id, filename: entry.request.file.name });
            };
            return onEdit ? onEdit(inferred.value, entry.request, signal, exportCurrent) : exportCurrent();
        },
    });
}
