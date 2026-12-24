export type SvgTraceOptions = Readonly<{ detail: "high" | "balanced" | "low"; colors: number; noise: "off" | "low" | "high"; smoothing: "off" | "low" | "high" }>;
export type SvgTraceRequest = Readonly<{ id: number; width: number; height: number; rgba: Uint8ClampedArray; options: SvgTraceOptions }>;
export type SvgTraceReply = Readonly<{ id: number; kind: "traced"; svg: string }> |
    Readonly<{ id: number; kind: "failed"; code: "invalid-source" | "invalid-option" | "resource-limit" | "encode-failed" | "protocol-failed" }>;

export const SVG_TRACE_MAX_PIXELS = 512 * 512;
export const SVG_TRACE_MAX_BYTES = 25 * 1024 * 1024;

function objectWith(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && Object.keys(value).length === keys.length &&
        keys.every(key => Object.hasOwn(value, key));
}

function positive(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function validTraceOptions(value: unknown): value is SvgTraceOptions {
    return objectWith(value, ["detail", "colors", "noise", "smoothing"]) &&
        (value.detail === "high" || value.detail === "balanced" || value.detail === "low") &&
        positive(value.colors) && value.colors >= 2 && value.colors <= 64 &&
        (value.noise === "off" || value.noise === "low" || value.noise === "high") &&
        (value.smoothing === "off" || value.smoothing === "low" || value.smoothing === "high");
}

export function readSvgTraceRequest(value: unknown): SvgTraceRequest | null {
    if (!objectWith(value, ["id", "width", "height", "rgba", "options"])) return null;
    const { id, width, height, rgba, options } = value;
    if (!positive(id) || !positive(width) || !positive(height) || width > SVG_TRACE_MAX_PIXELS / height ||
        !(rgba instanceof Uint8ClampedArray) || rgba.byteLength !== width * height * 4 || !validTraceOptions(options)) return null;
    return { id, width, height, rgba, options };
}

export function readSvgTraceReply(value: unknown, expectedId: number): SvgTraceReply | null {
    if (!positive(expectedId) || typeof value !== "object" || value === null) return null;
    if (objectWith(value, ["id", "kind", "svg"]) && value.id === expectedId && value.kind === "traced" &&
        typeof value.svg === "string" && value.svg.length > 0 && value.svg.length <= SVG_TRACE_MAX_BYTES) {
        return { id: expectedId, kind: "traced", svg: value.svg };
    }
    if (!objectWith(value, ["id", "kind", "code"]) || value.id !== expectedId || value.kind !== "failed") return null;
    const { code } = value;
    return code === "invalid-source" || code === "invalid-option" || code === "resource-limit" ||
        code === "encode-failed" || code === "protocol-failed" ? { id: expectedId, kind: "failed", code } : null;
}
