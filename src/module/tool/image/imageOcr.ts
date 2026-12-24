import { MAX_PIXEL_AREA, type ImageFileDimension } from "./imageFile";

export type OcrErrorCode = "empty" | "byte-limit" | "signature" | "decode" | "pixel-limit" | "invalid-dimensions" |
    "preprocess" | "unsupported-environment" | "asset-config" | "worker-startup" | "core-asset" | "language-asset" |
    "initialization" | "engine" | "protocol" | "result-invalid" | "initialization-timeout" | "recognition-timeout" | "cancelled";
export type OcrFailureCode = Exclude<OcrErrorCode, "cancelled">;
export type OcrResult = { kind: "text"; text: string } | { kind: "no-text" };
export type OcrOutcome = { kind: "success"; result: OcrResult; preparation: OcrPreparation } |
    { kind: "failed"; code: OcrFailureCode } | { kind: "cancelled" };
export type OcrPhase = "loading tesseract core" | "initializing tesseract" | "loading language traineddata" |
    "initializing api" | "recognizing text";

export interface OcrProgress {
    phase: OcrPhase;
    fraction: number;
}

export interface OcrPreparation {
    source: ImageFileDimension;
    target: ImageFileDimension;
    reduced: boolean;
}

export interface OcrAccuracy {
    refChars: number;
    hypChars: number;
    charEdits: number;
    cer: number | null;
    refWords: number;
    hypWords: number;
    wordEdits: number;
    wer: number | null;
    exact: boolean;
}

const MAX_PREPARED_AXIS = 2500;
const MAX_TEXT_LENGTH = MAX_PREPARED_AXIS ** 2;

export function planOcrPreparation({ width, height }: ImageFileDimension):
    { kind: "ready"; preparation: OcrPreparation } | { kind: "failed"; code: "invalid-dimensions" | "pixel-limit" } {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
        return { kind: "failed", code: "invalid-dimensions" };
    }
    if (width * height > MAX_PIXEL_AREA) return { kind: "failed", code: "pixel-limit" };

    const longest = Math.max(width, height);
    const reduced = longest > MAX_PREPARED_AXIS;
    // The validated area keeps these integer products exact, including half-pixel ties.
    const target = reduced ? {
        width: Math.max(1, Math.round(width * MAX_PREPARED_AXIS / longest)),
        height: Math.max(1, Math.round(height * MAX_PREPARED_AXIS / longest)),
    } : { width, height };
    return {
        kind: "ready",
        preparation: {
            source: { width, height },
            target,
            reduced,
        },
    };
}

export function normalizeOcrText(input: unknown): { kind: "valid"; result: OcrResult } | { kind: "invalid" } {
    if (typeof input !== "string" || input.length > MAX_TEXT_LENGTH) return { kind: "invalid" };
    const text = input.replace(/\r\n?/g, "\n").trim();
    return { kind: "valid", result: text ? { kind: "text", text } : { kind: "no-text" } };
}

function distance(reference: string[], hypothesis: string[]): number {
    let previous = Array.from({ length: hypothesis.length + 1 }, (_, index) => index);
    let current = new Array<number>(hypothesis.length + 1);
    for (let row = 1; row <= reference.length; row++) {
        current[0] = row;
        for (let column = 1; column <= hypothesis.length; column++) {
            const substitution = reference[row - 1] === hypothesis[column - 1] ? 0 : 1;
            current[column] = Math.min(previous[column] + 1, current[column - 1] + 1, previous[column - 1] + substitution);
        }
        [previous, current] = [current, previous];
    }
    return previous[hypothesis.length];
}

export function scoreOcrText(referenceLines: readonly string[], hypothesis: string): OcrAccuracy {
    const reference = referenceLines.join("\n").replace(/\s+/g, " ").trim();
    const normalizedHypothesis = hypothesis.replace(/\s+/g, " ").trim();
    const referenceChars = Array.from(reference);
    const hypothesisChars = Array.from(normalizedHypothesis);
    const referenceWords = reference ? reference.split(" ") : [];
    const hypothesisWords = normalizedHypothesis ? normalizedHypothesis.split(" ") : [];
    const charEdits = distance(referenceChars, hypothesisChars);
    const wordEdits = distance(referenceWords, hypothesisWords);
    return {
        refChars: referenceChars.length,
        hypChars: hypothesisChars.length,
        charEdits,
        cer: referenceChars.length ? charEdits / referenceChars.length : null,
        refWords: referenceWords.length,
        hypWords: hypothesisWords.length,
        wordEdits,
        wer: referenceWords.length ? wordEdits / referenceWords.length : null,
        exact: reference === normalizedHypothesis,
    };
}
