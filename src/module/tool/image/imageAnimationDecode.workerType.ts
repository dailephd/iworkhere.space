
import type { AnimationInventory } from "./imageAnimation";
import type { NativeAnimationFormat } from "./imageAnimationTiming";
import type { FailureCode } from "./imageFormatCapabilities";

export interface NativeDecodeIdentity {
    readonly sourceId: string;
    readonly sessionId: string;
}

export type NativeDecodePurpose = "admit" | "read" | "verify";

export type NativeDecodeRequest = NativeDecodeIdentity & (
    | { readonly type: "open"; readonly file: Blob; readonly format: NativeAnimationFormat; readonly purpose: NativeDecodePurpose }
    | { readonly type: "read"; readonly ordinal: number }
    | { readonly type: "close" }
);

export type NativeDecodeResponse = NativeDecodeIdentity & (
    | { readonly type: "ready"; readonly inventory: AnimationInventory; readonly alpha: boolean; readonly encodedPixels?: readonly string[] }
    | { readonly type: "frame"; readonly ordinal: number; readonly pixels: ArrayBuffer }
    | { readonly type: "failure"; readonly code: FailureCode }
);

export function validDecodeIdentity(value: unknown): value is NativeDecodeIdentity {
    if (!value || typeof value !== "object") return false;
    const { sourceId, sessionId } = value as NativeDecodeIdentity;
    return typeof sourceId === "string" && sourceId.trim() === sourceId && sourceId.length > 0 && sourceId.length <= 128 &&
        typeof sessionId === "string" && /^[0-9a-f-]{36}$/i.test(sessionId);
}

export function sameDecodeIdentity(a: NativeDecodeIdentity, b: NativeDecodeIdentity): boolean {
    return a.sourceId === b.sourceId && a.sessionId === b.sessionId;
}
