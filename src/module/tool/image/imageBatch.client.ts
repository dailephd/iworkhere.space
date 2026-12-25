import type { FailureCode, ImageResult } from "./imageFormatCapabilities";
import type { VerifiedArtifact } from "./imageOutputVerification.client";

export type ImageBatchEntry<T> = Readonly<{ id: string; sourceId: string; itemId?: string; variantId?: string; ordinal: number; request: T }>;
export type ImageBatchItemState = "queued" | "running" | "verifying" | "completed" | "failed" | "cancelled";
export type ImageBatchEvent = Readonly<{ id: string; ordinal: number; state: ImageBatchItemState }>;
export type ImageBatchItemResult = Readonly<{ id: string; ordinal: number; outcome: ImageResult<VerifiedArtifact> }>;
export type ImageBatchOutcome = Readonly<{
    status: "completed" | "partial" | "failed" | "cancelled"; items: readonly ImageBatchItemResult[]; retainedBytes: number;
}>;
export type ImageBatchOptions<T> = Readonly<{
    signal: AbortSignal; maxItems: number; maxRetainedBytes: number;
    run: (entry: ImageBatchEntry<T>, signal: AbortSignal, onVerifying: () => void) => Promise<ImageResult<VerifiedArtifact>>;
    onProgress?: (event: ImageBatchEvent) => void;
}>;

const failureCode = new Set<FailureCode>([
    "unsupported-format", "unsupported-representation", "invalid-source", "invalid-option", "resource-limit",
    "decode-failed", "encode-failed", "verification-failed", "target-not-met", "cancelled", "runtime-unavailable",
    "no-object", "protocol-failed",
]);
const validId = (id: unknown): id is string => typeof id === "string" && id.trim().length > 0;
const positiveLimit = (value: number, max: number) => Number.isSafeInteger(value) && value > 0 && value <= max;
const fail = (code: FailureCode): ImageResult<never> => ({ ok: false, code });

function matches(entry: ImageBatchEntry<unknown>, artifact: VerifiedArtifact): boolean {
    return !!artifact && validId(artifact.artifactId) && artifact.sourceId === entry.sourceId &&
        artifact.itemId === entry.itemId && artifact.variantId === entry.variantId &&
        artifact.blob instanceof Blob && artifact.blob.size > 0 && artifact.blob.size === artifact.byteLength &&
        validId(artifact.filename) && !!artifact.facts && artifact.facts.format === artifact.format && Array.isArray(artifact.losses);
}

export async function runImageBatch<T>(
    entries: readonly ImageBatchEntry<T>[], options: ImageBatchOptions<T>,
): Promise<ImageResult<ImageBatchOutcome>> {
    const { signal, maxItems, maxRetainedBytes, run, onProgress } = options;
    if (!positiveLimit(maxItems, 20) || !positiveLimit(maxRetainedBytes, 26_214_400) || !entries.length) return fail("invalid-option");
    if (entries.length > maxItems) return fail("resource-limit");
    const queue = entries.map(entry => ({ ...entry }));
    const ids = new Set<string>();
    for (const [ordinal, entry] of queue.entries()) {
        if (!validId(entry.id) || ids.has(entry.id) || !validId(entry.sourceId) ||
            (entry.itemId !== undefined && !validId(entry.itemId)) ||
            (entry.variantId !== undefined && !validId(entry.variantId)) || entry.ordinal !== ordinal) return fail("invalid-option");
        ids.add(entry.id);
    }

    const emit = (entry: ImageBatchEntry<T>, state: ImageBatchItemState) => {
        try { onProgress?.({ id: entry.id, ordinal: entry.ordinal, state }); } catch { /* Progress cannot change ownership. */ }
    };
    if (!signal.aborted) for (const entry of queue) emit(entry, "queued");
    const items: ImageBatchItemResult[] = [];
    const artifactIds = new Set<string>();
    let retainedBytes = 0;
    let cancelled = signal.aborted;
    for (const entry of queue) {
        let outcome: ImageResult<VerifiedArtifact> = fail("cancelled");
        if (!cancelled && !signal.aborted) {
            emit(entry, "running");
            let active = true;
            let verifying = false;
            try {
                if (!signal.aborted) {
                    const result = await run(entry, signal, () => {
                        if (!active || verifying || signal.aborted) return;
                        verifying = true;
                        emit(entry, "verifying");
                    });
                    if (result?.ok === true) {
                        const artifact = result.value;
                        if (!matches(entry, artifact) || artifactIds.has(artifact.artifactId)) outcome = fail("protocol-failed");
                        else if (artifact.byteLength > maxRetainedBytes - retainedBytes) outcome = fail("resource-limit");
                        else outcome = result;
                    } else {
                        outcome = fail(result?.ok === false && failureCode.has(result.code) ? result.code : "protocol-failed");
                    }
                }
            } catch {
                outcome = fail("protocol-failed");
            } finally {
                active = false;
            }
        }
        if (signal.aborted || cancelled || (!outcome.ok && outcome.code === "cancelled")) {
            cancelled = true;
            outcome = fail("cancelled");
        }
        if (outcome.ok) {
            retainedBytes += outcome.value.byteLength;
            artifactIds.add(outcome.value.artifactId);
        }
        items.push({ id: entry.id, ordinal: entry.ordinal, outcome });
        emit(entry, outcome.ok ? "completed" : cancelled ? "cancelled" : "failed");
    }
    const status = cancelled || signal.aborted ? "cancelled" : artifactIds.size === queue.length ? "completed"
        : artifactIds.size ? "partial" : "failed";
    return { ok: true, value: { status, items, retainedBytes } };
}
