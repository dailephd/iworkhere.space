import { validateBackgroundRemovalSource, type BackgroundRemovalEnvelope } from "./backgroundRemoval";

export const BACKGROUND_REMOVAL_PHASES = ["decode", "initialize", "infer", "encode"] as const;
export type BackgroundRemovalPhase = (typeof BACKGROUND_REMOVAL_PHASES)[number];

const WORKER_FAILURE_CODES = [
    "decode", "dimension", "canvas", "source-alpha", "unsupported-runtime", "runtime-load",
    "model-fetch", "model-integrity", "model-interface", "initialize", "infer", "mask-invalid",
    "encode", "output-limit", "output-invalid", "cleanup", "protocol",
] as const;
export type BackgroundRemovalWorkerErrorCode = (typeof WORKER_FAILURE_CODES)[number];
export type BackgroundRemovalErrorCode = BackgroundRemovalWorkerErrorCode | "empty" | "source-limit" | "format"
    | "worker-startup" | "worker-runtime" | "deadline" | "busy" | "verification-deadline";

export type BackgroundRemovalWorkerRequest = { id: number; type: "run"; source: File } | { id: number; type: "cancel" };
export type BackgroundRemovalTerminal = { id: number; type: "result"; png: Blob; width: number; height: number; cleanupAttested: true }
    | { id: number; type: "no-object" | "drained"; cleanupAttested: true }
    | { id: number; type: "failed"; code: BackgroundRemovalWorkerErrorCode; cleanupAttested: boolean };
export type BackgroundRemovalWorkerReply = { id: number; type: "phase"; phase: BackgroundRemovalPhase } | BackgroundRemovalTerminal;

function packet(value: unknown): Record<string, unknown> | null {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (Reflect.ownKeys(descriptors).some(key => typeof key !== "string" || !descriptors[key].enumerable || !("value" in descriptors[key]))) return null;
    return value as Record<string, unknown>;
}

function exact(value: object, keys: string[]): boolean {
    return Reflect.ownKeys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

export function readBackgroundRemovalPacketId(value: unknown): number | null {
    try {
        if (typeof value !== "object" || value === null || !Object.hasOwn(value, "id")) return null;
        const descriptor = Object.getOwnPropertyDescriptor(value, "id");
        const id: unknown = descriptor?.value;
        return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null;
    } catch {
        return null;
    }
}

export function readBackgroundRemovalWorkerRequest(value: unknown): BackgroundRemovalWorkerRequest | null {
    try {
        const input = packet(value);
        const id = readBackgroundRemovalPacketId(input);
        if (!input || id === null) return null;
        if (input.type === "cancel" && exact(input, ["id", "type"])) return { id, type: "cancel" };
        if (input.type === "run" && exact(input, ["id", "type", "source"])
            && typeof File !== "undefined" && input.source instanceof File) return { id, type: "run", source: input.source };
        return null;
    } catch {
        return null;
    }
}

export function readBackgroundRemovalWorkerReply(value: unknown, envelope: BackgroundRemovalEnvelope): BackgroundRemovalWorkerReply | null {
    try {
        const input = packet(value);
        const id = readBackgroundRemovalPacketId(input);
        if (!input || id === null) return null;
        if (input.type === "phase" && exact(input, ["id", "type", "phase"])
            && BACKGROUND_REMOVAL_PHASES.some(phase => phase === input.phase)) {
            return { id, type: "phase", phase: input.phase as BackgroundRemovalPhase };
        }
        if ((input.type === "drained" || input.type === "no-object") && exact(input, ["id", "type", "cleanupAttested"])
            && input.cleanupAttested === true) return { id, type: input.type, cleanupAttested: true };
        if (input.type === "failed" && exact(input, ["id", "type", "code", "cleanupAttested"])
            && WORKER_FAILURE_CODES.some(code => code === input.code) && typeof input.cleanupAttested === "boolean"
            && input.cleanupAttested === (input.code !== "cleanup")) {
            return { id, type: "failed", code: input.code as BackgroundRemovalWorkerErrorCode, cleanupAttested: input.cleanupAttested };
        }
        if (input.type === "result" && exact(input, ["id", "type", "png", "width", "height", "cleanupAttested"])
            && input.cleanupAttested === true && typeof input.width === "number" && typeof input.height === "number"
            && input.png instanceof Blob && input.png.type === "image/png" && input.png.size > 0 && input.png.size <= envelope.maxOutputBytes) {
            const dimension = { width: input.width, height: input.height };
            if (validateBackgroundRemovalSource(dimension, null, envelope).kind === "source") {
                return { id, type: "result", png: input.png, ...dimension, cleanupAttested: true };
            }
        }
        return null;
    } catch {
        return null;
    }
}
