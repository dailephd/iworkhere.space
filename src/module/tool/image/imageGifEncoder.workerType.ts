import { animationLimit, validGifSequence, type EditableGifFrame, type EditableGifSequence } from "./imageAnimation";

export interface GifEncodeIdentity {
    readonly id: number;
    readonly sourceId: string;
    readonly revision: number;
}

export interface GifFrameEvidence {
    readonly pixels: string;
    readonly palette: string;
    readonly colors: number;
    readonly quantized: boolean;
    readonly transparent: boolean;
    readonly alphaChanged: number;
    readonly colorChanged: number;
    readonly colorError: number;
    readonly opaque: number;
}

export type GifEncodeRequest = GifEncodeIdentity & (
    { type: "start"; sequence: EditableGifSequence } |
    { type: "frame"; frame: EditableGifFrame; width: number; height: number; rgba: ArrayBuffer }
);

export type GifEncodeResponse = GifEncodeIdentity & (
    { type: "ready" } |
    { type: "accepted"; ordinal: number; frameId: string } |
    { type: "encoded"; ordinal: number; frameId: string; bytes: ArrayBuffer; evidence: readonly GifFrameEvidence[] } |
    { type: "failed"; code: "encode-failed" | "resource-limit" | "protocol-failed" }
);

export function sameEncodeIdentity(value: GifEncodeIdentity, expected: GifEncodeIdentity): boolean {
    return value.id === expected.id && value.sourceId === expected.sourceId && value.revision === expected.revision;
}

function integer(value: unknown, minimum: number, maximum: number): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= minimum && value <= maximum;
}

export function isGifEncodeIdentity(value: unknown): value is GifEncodeIdentity {
    if (!value || typeof value !== "object") return false;
    const { id, sourceId, revision } = value as GifEncodeIdentity;
    return integer(id, 1, Number.MAX_SAFE_INTEGER) && typeof sourceId === "string" &&
        sourceId.length > 0 && sourceId.length <= 128 && integer(revision, 0, Number.MAX_SAFE_INTEGER);
}

export function isGifEncodeStart(value: unknown): value is Extract<GifEncodeRequest, { type: "start" }> {
    if (!isGifEncodeIdentity(value)) return false;
    const message = value as Extract<GifEncodeRequest, { type: "start" }>;
    return message.type === "start" && validGifSequence(message.sequence) &&
        message.sourceId === message.sequence.sourceId && message.revision === message.sequence.revision;
}

export function isGifEncodeFrame(value: unknown, identity: GifEncodeIdentity,
    sequence: EditableGifSequence, expected?: EditableGifFrame): value is Extract<GifEncodeRequest, { type: "frame" }> {
    if (!expected || !isGifEncodeIdentity(value) || !sameEncodeIdentity(value, identity)) return false;
    const message = value as Extract<GifEncodeRequest, { type: "frame" }>;
    const frame = message.frame;
    return message.type === "frame" && !!frame && frame.id === expected.id && frame.ordinal === expected.ordinal &&
        frame.sourceId === expected.sourceId && frame.sourceOrdinal === expected.sourceOrdinal &&
        frame.centiseconds === expected.centiseconds && message.width === sequence.width && message.height === sequence.height &&
        message.rgba instanceof ArrayBuffer && message.rgba.byteLength === sequence.width * sequence.height * 4;
}

export function validGifFrameEvidence(value: unknown, area: number, maximumColors = 256): value is GifFrameEvidence {
    if (!value || typeof value !== "object") return false;
    const frame = value as GifFrameEvidence;
    const digest = (value: unknown) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
    return digest(frame.pixels) && digest(frame.palette) && typeof frame.transparent === "boolean" &&
        integer(frame.colors, 2, maximumColors) && (frame.colors & (frame.colors - 1)) === 0 &&
        typeof frame.quantized === "boolean" && (frame.quantized || frame.colorChanged === 0) &&
        integer(frame.opaque, 0, area) && frame.transparent === (frame.opaque < area) &&
        integer(frame.alphaChanged, 0, area) && integer(frame.colorChanged, 0, frame.opaque) &&
        integer(frame.colorError, frame.colorChanged, frame.colorChanged * 765);
}

export function isGifEncodeResponse(value: unknown, identity: GifEncodeIdentity,
    sequence: EditableGifSequence, frame?: EditableGifFrame): value is GifEncodeResponse {
    if (!isGifEncodeIdentity(value) || !sameEncodeIdentity(value, identity)) return false;
    const message = value as GifEncodeResponse;
    if (message.type === "failed") return message.code === "encode-failed" || message.code === "resource-limit" || message.code === "protocol-failed";
    if (!frame) return message.type === "ready";
    if ((message.type !== "accepted" && message.type !== "encoded") ||
        message.frameId !== frame.id || message.ordinal !== frame.ordinal) return false;
    if (frame.ordinal < sequence.frames.length - 1) return message.type === "accepted";
    return message.type === "encoded" && message.bytes instanceof ArrayBuffer &&
        integer(message.bytes.byteLength, 1, animationLimit.output) && Array.isArray(message.evidence) &&
        message.evidence.length === sequence.frames.length &&
        message.evidence.every(item => validGifFrameEvidence(item, sequence.width * sequence.height, sequence.maximumColors));
}
