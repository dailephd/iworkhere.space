import { MAX_PIXEL_AREA } from "./imageFile";

export const PNG_LOSSLESS_PROTOCOL = "png-lossless-r13";
const failureCodes = ["invalid-option", "resource-limit", "encode-failed", "runtime-unavailable", "protocol-failed"] as const;
type PngFailureCode = typeof failureCodes[number];

export interface PngLosslessRequest {
    protocol: typeof PNG_LOSSLESS_PROTOCOL;
    id: number;
    width: number;
    height: number;
    rgba: ArrayBuffer;
}

export type PngLosslessResponse =
    { protocol: typeof PNG_LOSSLESS_PROTOCOL; id: number; type: "result"; png: Blob } |
    { protocol: typeof PNG_LOSSLESS_PROTOCOL; id: number; type: "failed"; code: PngFailureCode };

export function validPngJobId(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function pngRasterByteLength(width: unknown, height: unknown): number | null {
    if (!validPngJobId(width) || !validPngJobId(height) || width > MAX_PIXEL_AREA / height) return null;
    return 4 * width * height;
}

function exactKeys(record: object, keys: readonly string[]): boolean {
    return Reflect.ownKeys(record).length === keys.length && keys.every(key => Object.hasOwn(record, key));
}

export function inspectPngLosslessRequest(value: unknown): PngFailureCode | null {
    if (!value || typeof value !== "object") return "protocol-failed";
    const packet = value as PngLosslessRequest;
    if (!exactKeys(packet, ["protocol", "id", "width", "height", "rgba"]) ||
        packet.protocol !== PNG_LOSSLESS_PROTOCOL || !validPngJobId(packet.id) ||
        !(packet.rgba instanceof ArrayBuffer)) return "protocol-failed";
    if (!validPngJobId(packet.width) || !validPngJobId(packet.height)) return "invalid-option";
    const bytes = pngRasterByteLength(packet.width, packet.height);
    if (bytes === null) return "resource-limit";
    return packet.rgba.byteLength === bytes ? null : "invalid-option";
}

export function isPngLosslessResponse(value: unknown, id: number): value is PngLosslessResponse {
    if (!value || typeof value !== "object") return false;
    const packet = value as PngLosslessResponse;
    if (!validPngJobId(id) || packet.protocol !== PNG_LOSSLESS_PROTOCOL || packet.id !== id) return false;
    if (packet.type === "result") {
        return exactKeys(packet, ["protocol", "id", "type", "png"]) && packet.png instanceof Blob && packet.png.size > 0;
    }
    return packet.type === "failed" && exactKeys(packet, ["protocol", "id", "type", "code"]) && failureCodes.includes(packet.code);
}
