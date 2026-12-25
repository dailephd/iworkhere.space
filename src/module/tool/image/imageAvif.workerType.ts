import { validateImageConverterQuality } from "./imageConverter";
import { MAX_SOURCE_BYTES } from "./imageFile";

export const AVIF_ENCODE_PIXELS = 1920 * 1080;
export const AVIF_ENCODE_AXIS = 1920;

export type AvifWorkerFailure = "invalid-option" | "resource-limit" | "runtime-unavailable" | "encode-failed" | "protocol-failed";
export type AvifWorkerRequest = { id: number; type: "encode"; width: number; height: number; rgba: ArrayBuffer; quality: number };
export type AvifWorkerResponse = { id: number; type: "result"; bytes: ArrayBuffer } |
    { id: number; type: "failed"; code: AvifWorkerFailure };

const failureCodes: readonly AvifWorkerFailure[] = [
    "invalid-option", "resource-limit", "runtime-unavailable", "encode-failed", "protocol-failed",
];

function packet(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;
}

function keys(value: Record<string, unknown>, expected: readonly string[]): boolean {
    return Reflect.ownKeys(value).length === expected.length && expected.every(key => Object.hasOwn(value, key));
}

export function positiveInteger(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function avifEncodeWithinLimit(width: number, height: number): boolean {
    return width <= AVIF_ENCODE_AXIS && height <= AVIF_ENCODE_AXIS && width <= AVIF_ENCODE_PIXELS / height;
}

export function inspectAvifWorkerRequest(value: unknown): AvifWorkerFailure | undefined {
    if (!packet(value) || !keys(value, ["id", "type", "width", "height", "rgba", "quality"]) ||
        value.type !== "encode" || !positiveInteger(value.id) ||
        !positiveInteger(value.width) || !positiveInteger(value.height) || !(value.rgba instanceof ArrayBuffer)) {
        return "protocol-failed";
    }
    if (typeof value.quality !== "number" || validateImageConverterQuality(value.quality)) return "invalid-option";
    if (!avifEncodeWithinLimit(value.width, value.height)) return "resource-limit";
    if (value.rgba.byteLength !== 4 * value.width * value.height) return "protocol-failed";
}

export function isAvifWorkerResponse(value: unknown, id: number): value is AvifWorkerResponse {
    if (!packet(value) || !positiveInteger(value.id) || value.id !== id) return false;
    if (value.type === "result") return keys(value, ["id", "type", "bytes"]) && value.bytes instanceof ArrayBuffer &&
        value.bytes.byteLength > 0 && value.bytes.byteLength <= MAX_SOURCE_BYTES;
    return value.type === "failed" && keys(value, ["id", "type", "code"]) && failureCodes.some(code => value.code === code);
}
