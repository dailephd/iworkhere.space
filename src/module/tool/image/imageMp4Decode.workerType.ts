import type { FailureCode } from "./imageFormatCapabilities";
import type { Mp4Inventory } from "./imageMp4";
import type { VideoClipPlan } from "./imageVideoClip";

export interface Mp4Identity {
    sourceId: string;
    sessionId: string;
}

export type Mp4Operation = { type: "inspect"; file: File } |
    { type: "decode"; file: File; inventory: Mp4Inventory; plan: VideoClipPlan };

export type Mp4Request = Mp4Identity & (Mp4Operation | { type: "received"; sample: number });

export type Mp4Response = Mp4Identity & (
    { type: "inspected"; inventory: Mp4Inventory } |
    { type: "frame"; trackId: number; sample: number; timestamp: number; width: number; height: number; rgba: ArrayBuffer } |
    { type: "complete"; trackId: number; decoded: number } |
    { type: "failed"; code: FailureCode }
);

export function sameMp4Identity(value: Partial<Mp4Identity> | null | undefined, expected: Mp4Identity) {
    return value?.sourceId === expected.sourceId && value.sessionId === expected.sessionId;
}
