import { validateBackgroundRemovalSource, type BackgroundRemovalEnvelope } from "./backgroundRemoval";

export const BACKGROUND_REMOVAL_PHASES = ["decode", "initialize", "infer", "encode"] as const;
export type BackgroundRemovalPhase = (typeof BACKGROUND_REMOVAL_PHASES)[number];
export const ADVANCED_BACKGROUND_REMOVAL_PHASES = ["decode", "initialize", "infer", "mask"] as const;
export type AdvancedBackgroundRemovalPhase = (typeof ADVANCED_BACKGROUND_REMOVAL_PHASES)[number];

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
export interface BackgroundRemovalEditableRequest { id: number; type: "run-editable"; source: File; sourceId: string }
export interface BackgroundRemovalEditablePayload {
    sourceId: string;
    width: number;
    height: number;
    sourceRgba: Uint8ClampedArray<ArrayBuffer>;
    baseMask: Uint8Array<ArrayBuffer>;
}
export type BackgroundRemovalEditableTerminal = BackgroundRemovalEditablePayload & { id: number; type: "editable-result"; cleanupAttested: true };
export type BackgroundRemovalEditableReply = BackgroundRemovalEditableTerminal
    | Exclude<BackgroundRemovalTerminal, { type: "result" }>
    | { id: number; type: "phase"; phase: AdvancedBackgroundRemovalPhase };

export function validBackgroundRemovalSourceId(value: unknown): value is string {
    return typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

export function readBackgroundRemovalEditableRequest(value: unknown): BackgroundRemovalEditableRequest | null {
    try {
        const input = packet(value);
        const id = readBackgroundRemovalPacketId(input);
        if (!input || id === null || input.type !== "run-editable" || !exact(input, ["id", "type", "source", "sourceId"])
            || !(input.source instanceof File) || input.source.size < 1 || !validBackgroundRemovalSourceId(input.sourceId)) return null;
        return { id, type: "run-editable", source: input.source, sourceId: input.sourceId };
    } catch {
        return null;
    }
}

export function validBackgroundRemovalEditablePayload(value: BackgroundRemovalEditablePayload, envelope: BackgroundRemovalEnvelope): boolean {
    const { sourceId, width, height, sourceRgba, baseMask } = value;
    if (!validBackgroundRemovalSourceId(sourceId) || validateBackgroundRemovalSource({ width, height }, null, envelope).kind !== "source") return false;
    return sourceRgba instanceof Uint8ClampedArray && baseMask instanceof Uint8Array
        && sourceRgba.buffer instanceof ArrayBuffer && baseMask.buffer instanceof ArrayBuffer
        && !sourceRgba.buffer.resizable && !baseMask.buffer.resizable && sourceRgba.buffer !== baseMask.buffer
        && sourceRgba.byteOffset === 0 && baseMask.byteOffset === 0
        && sourceRgba.byteLength === 4 * width * height && baseMask.byteLength === width * height
        && sourceRgba.buffer.byteLength === sourceRgba.byteLength && baseMask.buffer.byteLength === baseMask.byteLength;
}

export function readBackgroundRemovalEditableReply(value: unknown, sourceId: string, envelope: BackgroundRemovalEnvelope): BackgroundRemovalEditableReply | null {
    try {
        const input = packet(value);
        const id = readBackgroundRemovalPacketId(input);
        if (!input || id === null) return null;
        if (input.type === "phase") {
            const phase = ADVANCED_BACKGROUND_REMOVAL_PHASES.find(phase => phase === input.phase);
            return phase && exact(input, ["id", "type", "phase"]) ? { id, type: "phase", phase } : null;
        }
        if (input.type === "editable-result") {
            if (!exact(input, ["id", "type", "sourceId", "width", "height", "sourceRgba", "baseMask", "cleanupAttested"])
                || input.cleanupAttested !== true || input.sourceId !== sourceId) return null;
            const reply = input as unknown as BackgroundRemovalEditableTerminal;
            return validBackgroundRemovalEditablePayload(reply, envelope) ? reply : null;
        }
        const reply = readBackgroundRemovalWorkerReply(value, envelope);
        return reply?.type === "phase" || reply?.type === "result" ? null : reply;
    } catch {
        return null;
    }
}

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
