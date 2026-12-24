import type { ImageDimensions, ImageResult } from "./imageFormatCapabilities";

export type OrderedByteStep<T> = () => Promise<T>;
export type OrderedByteOutcome<T> = Readonly<{ match: T | null; smallest: T | null; attempts: number }>;

function positiveInteger(value: number): boolean {
    return Number.isSafeInteger(value) && value > 0;
}

export async function searchOrderedByteCandidates<T>(input: Readonly<{
    maxBytes: number; initial?: T; steps: Iterable<OrderedByteStep<T>>; byteLength: (candidate: T) => number; checkpoint: () => void;
}>): Promise<OrderedByteOutcome<T>> {
    const { maxBytes, initial, steps, byteLength, checkpoint } = input;
    if (!positiveInteger(maxBytes)) throw new RangeError("Invalid byte limit");
    let smallest: T | null = null;
    let smallestBytes = Infinity;
    let attempts = 0;
    function evaluate(candidate: T): boolean {
        const measured = byteLength(candidate);
        if (!positiveInteger(measured)) throw new RangeError("Invalid candidate byte length");
        if (measured < smallestBytes) {
            smallest = candidate;
            smallestBytes = measured;
        }
        return measured <= maxBytes;
    }

    checkpoint();
    if (initial !== undefined) {
        const matches = evaluate(initial);
        checkpoint();
        if (matches) return { match: initial, smallest, attempts };
    }
    for (const step of steps) {
        attempts++;
        const candidate = await step();
        checkpoint();
        const matches = evaluate(candidate);
        checkpoint();
        if (matches) return { match: candidate, smallest, attempts };
    }
    checkpoint();
    return { match: null, smallest, attempts };
}

export type NativeCompressionFormat = "jpeg" | "png" | "webp";
export type ByteTargetRequest = Readonly<{
    dimensions: ImageDimensions; format: NativeCompressionFormat; maxBytes: number; qualityFloor: number | null; allowResize: boolean;
}>;
export type ByteTargetCandidate = Readonly<{ dimensions: ImageDimensions; format: NativeCompressionFormat; quality: number | null }>;

export function planByteTargetCandidates(request: ByteTargetRequest): ImageResult<readonly ByteTargetCandidate[]> {
    const { dimensions, format, maxBytes, qualityFloor, allowResize } = request;
    if (!dimensions || !positiveInteger(dimensions.width) || !positiveInteger(dimensions.height) ||
        !positiveInteger(maxBytes) || typeof allowResize !== "boolean" ||
        (format !== "png" && format !== "jpeg" && format !== "webp") ||
        (format === "png" ? qualityFloor !== null : qualityFloor === null ||
            !Number.isInteger(qualityFloor) || qualityFloor < 10 || qualityFloor > 100 || qualityFloor % 5 !== 0)) {
        return { ok: false, code: "invalid-option" };
    }
    if (dimensions.width > 30_000_000 / dimensions.height) return { ok: false, code: "resource-limit" };

    const candidates: ByteTargetCandidate[] = [];
    const seen = new Set<string>();
    for (const scale of allowResize ? [1, 0.75, 0.5, 0.35, 0.25] : [1]) {
        const size = { width: Math.max(1, Math.floor(dimensions.width * scale)),
            height: Math.max(1, Math.floor(dimensions.height * scale)) };
        const key = size.width + "x" + size.height;
        if (seen.has(key)) continue;
        seen.add(key);
        if (qualityFloor === null) candidates.push({ dimensions: size, format, quality: null });
        else for (let quality = 100; quality >= qualityFloor; quality -= 5) candidates.push({ dimensions: size, format, quality });
    }
    return { ok: true, value: candidates };
}
