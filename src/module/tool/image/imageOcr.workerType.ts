import { normalizeOcrText, type OcrFailureCode, type OcrPhase, type OcrProgress, type OcrResult } from "./imageOcr";

export type OcrAction = "load" | "loadLanguage" | "initialize" | "recognize";

export interface OcrPacketIdentity {
    workerId: string;
    jobId: string;
}

export interface OcrPending extends OcrPacketIdentity {
    action: OcrAction;
}

export interface OcrAssetPaths {
    workerPath: string;
    corePath: string;
    langPath: string;
}

export type OcrRequest =
    | (OcrPacketIdentity & { action: "load"; payload: { options: { lstmOnly: true; corePath: string; logging: false } } })
    | (OcrPacketIdentity & { action: "loadLanguage"; payload: { langs: "eng"; options: { langPath: string; cacheMethod: "none"; gzip: false; lstmOnly: true } } })
    | (OcrPacketIdentity & { action: "initialize"; payload: { langs: "eng"; oem: 1; config: Record<string, never> } })
    | (OcrPacketIdentity & { action: "recognize"; payload: { image: Uint8Array; options: { rotateAuto: true }; output: { text: true } } });

export type OcrNativeEvent = { kind: "ignore" } | { kind: "progress"; progress: OcrProgress } | { kind: "ready" } |
    { kind: "recognized"; result: OcrResult } | { kind: "failed"; code: OcrFailureCode };

const PHASES: Readonly<Record<OcrAction, readonly OcrPhase[]>> = {
    load: ["loading tesseract core", "initializing tesseract"],
    loadLanguage: ["loading language traineddata"],
    initialize: ["initializing api"],
    recognize: ["recognizing text"],
};
const REJECTION: Readonly<Record<OcrAction, OcrFailureCode>> = {
    load: "core-asset",
    loadLanguage: "language-asset",
    initialize: "initialization",
    recognize: "engine",
};

export function createOcrRequest(
    { workerId, jobId, action }: OcrPacketIdentity & { action: Exclude<OcrAction, "recognize"> },
    assets: OcrAssetPaths,
): OcrRequest {
    switch (action) {
        case "load":
            return { workerId, jobId, action, payload: { options: { lstmOnly: true, corePath: assets.corePath, logging: false } } };
        case "loadLanguage":
            return { workerId, jobId, action, payload: { langs: "eng", options: { langPath: assets.langPath, cacheMethod: "none", gzip: false, lstmOnly: true } } };
        case "initialize":
            return { workerId, jobId, action, payload: { langs: "eng", oem: 1, config: {} } };
    }
}

export function createOcrRecognitionRequest({ workerId, jobId }: OcrPacketIdentity, contents: Uint8Array): OcrRequest {
    return { workerId, jobId, action: "recognize", payload: { image: contents, options: { rotateAuto: true }, output: { text: true } } };
}

function record(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readOwn(value: Record<string, unknown>, key: string): unknown {
    return Object.hasOwn(value, key) ? value[key] : undefined;
}

export function readOcrNativeEvent(input: unknown, pending: OcrPending): OcrNativeEvent {
    const protocol = { kind: "failed", code: "protocol" } as const;
    if (!record(input)) return protocol;
    const workerId = readOwn(input, "workerId");
    const jobId = readOwn(input, "jobId");
    if (typeof workerId !== "string" || !workerId || typeof jobId !== "string" || !jobId) return protocol;
    if (workerId !== pending.workerId || jobId !== pending.jobId) return { kind: "ignore" };

    const action = readOwn(input, "action");
    if (typeof action !== "string" || !Object.hasOwn(PHASES, action)) return protocol;
    if (action !== pending.action) return { kind: "ignore" };
    const status = readOwn(input, "status");
    const data = readOwn(input, "data");
    if (status === "progress") {
        if (!record(data)) return { kind: "ignore" };
        const phase = PHASES[action].find(value => value === readOwn(data, "status"));
        const progress = readOwn(data, "progress");
        if (!phase || typeof progress !== "number" || !Number.isFinite(progress)) return { kind: "ignore" };
        return { kind: "progress", progress: { phase, fraction: Math.min(1, Math.max(0, progress)) } };
    }
    if (status === "reject") {
        return typeof data === "string" ? { kind: "failed", code: REJECTION[action] } : protocol;
    }
    if (status !== "resolve") return protocol;
    if (action === "recognize") {
        const normalized = normalizeOcrText(record(data) ? readOwn(data, "text") : undefined);
        return normalized.kind === "valid"
            ? { kind: "recognized", result: normalized.result }
            : { kind: "failed", code: "result-invalid" };
    }
    const valid = action === "load" ? record(data) && readOwn(data, "loaded") === true
        : action === "loadLanguage" ? data === "eng"
            : Object.hasOwn(input, "data") && data === undefined;
    return valid ? { kind: "ready" } : protocol;
}
