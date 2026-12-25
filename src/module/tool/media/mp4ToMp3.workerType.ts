import { MAX_MP3_BYTES, MAX_MP4_BYTES, mp4FailureCodes, type Mp3DurationProof, type Mp3Encoding, type Mp4FailureCode } from "./mp4ToMp3";

export interface Mp4WorkerRequest { id: number; operation: "convert"; input: ArrayBuffer }
export type Mp4WorkerResponse =
    | { id: number; status: "progress"; fraction: number }
    | { id: number; status: "success"; output: ArrayBuffer; encoding: Mp3Encoding; proof: Mp3DurationProof }
    | { id: number; status: "error"; code: Mp4FailureCode };

function record(value: unknown): value is Record<string, unknown> {
    if (!value || typeof value !== "object") return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

function fields(value: Record<string, unknown>, ...keys: string[]): boolean {
    return Reflect.ownKeys(value).length === keys.length && keys.every(key => {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        return descriptor !== undefined && "value" in descriptor;
    });
}

export function readMp4PacketId(value: unknown): number | null {
    if (!record(value)) return null;
    const id: unknown = Object.getOwnPropertyDescriptor(value, "id")?.value;
    return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function isMp4ProgressPacket(value: unknown): boolean {
    return record(value) && Object.getOwnPropertyDescriptor(value, "status")?.value === "progress";
}

function boundedBuffer(value: unknown, limit: number): value is ArrayBuffer {
    return value instanceof ArrayBuffer && value.byteLength > 0 && value.byteLength <= limit;
}

export function readMp4WorkerRequest(value: unknown): Mp4WorkerRequest | null {
    if (!record(value) || !fields(value, "id", "operation", "input")) return null;
    const id = readMp4PacketId(value);
    if (id === null || value.operation !== "convert" || !boundedBuffer(value.input, MAX_MP4_BYTES)) return null;
    return { id, operation: "convert", input: value.input };
}

function readEncoding(value: unknown): Mp3Encoding | null {
    if (!record(value) || !fields(value, "channels", "hz", "kbps") ||
        (value.channels !== 1 && value.channels !== 2) || value.hz !== 44100 || value.kbps !== 192) return null;
    return { channels: value.channels, hz: 44100, kbps: 192 };
}

function readProof(value: unknown): Mp3DurationProof | null {
    if (!record(value) || !fields(value, "ticks", "timeScale", "encodedSamples")) return null;
    const { ticks, timeScale, encodedSamples } = value;
    if (typeof ticks !== "bigint" || typeof timeScale !== "bigint" || typeof encodedSamples !== "bigint" ||
        ticks <= BigInt(0) || timeScale <= BigInt(0) || timeScale > BigInt(0xffffffff) || ticks > BigInt(1200) * timeScale ||
        encodedSamples <= BigInt(0) || encodedSamples > BigInt(52_924_410)) return null;
    return { ticks, timeScale, encodedSamples };
}

export function readMp4WorkerResponse(value: unknown): Mp4WorkerResponse | null {
    if (!record(value)) return null;
    const id = readMp4PacketId(value);
    if (id === null) return null;
    const status: unknown = Object.getOwnPropertyDescriptor(value, "status")?.value;
    if (status === "progress" && fields(value, "id", "status", "fraction")) {
        const fraction = value.fraction;
        return typeof fraction === "number" && Number.isFinite(fraction) && fraction >= 0 && fraction < 1
            ? { id, status, fraction } : null;
    }
    if (status === "error" && fields(value, "id", "status", "code")) {
        const code = mp4FailureCodes.find(candidate => candidate === value.code);
        return code ? { id, status, code } : null;
    }
    if (status === "success" && fields(value, "id", "status", "output", "encoding", "proof")) {
        const encoding = readEncoding(value.encoding);
        const proof = readProof(value.proof);
        if (encoding && proof && boundedBuffer(value.output, MAX_MP3_BYTES)) return { id, status, encoding, proof, output: value.output };
    }
    return null;
}
