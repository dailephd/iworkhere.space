import { animationLimit, frameId, validAnimationInventory, type AnimationInventory } from "./imageAnimation";
import { sameGifOutput, type GifOutputFacts } from "./imageOutputVerification.client";

export interface GifIdentity {
    readonly id: number;
    readonly sourceId: string;
    readonly operation: "inspect" | "frames" | "sequence" | "verify";
}

export type GifRequest = (GifIdentity & { type: "start"; file: File; first: number; last: number }) |
    (GifIdentity & { type: "next"; ordinal: number }) | (GifIdentity & { type: "verify"; file: File });

export type GifWorkerFailure = "invalid-source" | "unsupported-representation" | "resource-limit" | "decode-failed" | "protocol-failed" | "verification-failed";

export type GifResponse = (GifIdentity & { type: "inventory"; inventory: AnimationInventory }) |
    (GifIdentity & { type: "frame"; ordinal: number; frameId: string; width: number; height: number; rgba: ArrayBuffer }) |
    (GifIdentity & { type: "verified"; facts: GifOutputFacts }) |
    (GifIdentity & { type: "failed"; code: GifWorkerFailure; reason?: "static" });

const failures: readonly GifWorkerFailure[] = [
    "invalid-source", "unsupported-representation", "resource-limit", "decode-failed", "protocol-failed", "verification-failed",
];

function packet(value: unknown): value is Record<string, unknown> {
    return Boolean(value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype);
}

function ordinal(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value < animationLimit.frames;
}

export function sameGifIdentity(a: GifIdentity, b: GifIdentity): boolean {
    return a.id === b.id && a.sourceId === b.sourceId && a.operation === b.operation;
}

export function isGifRequest(value: unknown): value is GifRequest {
    if (!packet(value) || typeof value.id !== "number" || !Number.isSafeInteger(value.id) || value.id < 1 ||
        typeof value.sourceId !== "string" || !value.sourceId.trim() || value.sourceId.length > 128 ||
        (value.operation !== "inspect" && value.operation !== "frames" && value.operation !== "sequence" && value.operation !== "verify")) return false;
    if (value.operation === "verify") return value.type === "verify" && value.file instanceof File;
    if (value.type === "next") return (value.operation === "frames" || value.operation === "sequence") && ordinal(value.ordinal);
    if (value.type !== "start" || !(value.file instanceof File) || !ordinal(value.first) || !ordinal(value.last)) return false;
    if (value.operation === "inspect") return value.first === 0 && value.last === 0;
    return value.last >= value.first && (value.operation === "sequence" || value.last - value.first < animationLimit.members);
}

export function isGifResponse(value: unknown, identity: GifIdentity, expected?: AnimationInventory, next?: number,
    output?: GifOutputFacts): value is GifResponse {
    if (!packet(value) || value.id !== identity.id || value.sourceId !== identity.sourceId ||
        value.operation !== identity.operation) return false;
    if (value.type === "failed") return failures.some(code => value.code === code) &&
        (value.reason === undefined || (value.reason === "static" && value.code === "unsupported-representation"));
    if (identity.operation === "inspect") return value.type === "inventory" && validAnimationInventory(value.inventory, identity.sourceId);
    if (identity.operation === "verify") {
        return value.type === "verified" && !!output && sameGifOutput(output, value.facts as GifOutputFacts);
    }
    return value.type === "frame" && expected !== undefined && expected.sourceId === identity.sourceId &&
        next !== undefined && expected.frames[next]?.id === frameId(next) && value.ordinal === next &&
        value.frameId === expected.frames[next].id && value.width === expected.width && value.height === expected.height &&
        value.rgba instanceof ArrayBuffer && value.rgba.byteLength === expected.width * expected.height * 4;
}
