import { planGeometry, type GeometryRequest } from "./imageGeometry";
import type { FailureCode, ImageResult } from "./imageFormatCapabilities";
import type { OpaqueRgb, RasterFrame } from "./imageRasterCodec.client";

export type GeometryFill = Readonly<{ kind: "transparent" }> | Readonly<{ kind: "solid"; color: OpaqueRgb }>;

function failure(code: FailureCode): ImageResult<never> {
    return { ok: false, code, detail: { stage: "transform" } };
}

function validChannel(channel: number): boolean {
    return Number.isInteger(channel) && channel >= 0 && channel <= 255;
}

function hasBackingStore(context: CanvasRenderingContext2D, width: number, height: number): boolean {
    // Some browsers accept the dimensions but silently ignore drawing on an unallocatable Canvas.
    const x = width - 1;
    const y = height - 1;
    context.fillRect(x, y, 1, 1);
    const alpha = context.getImageData(x, y, 1, 1).data[3];
    context.clearRect(x, y, 1, 1);
    return alpha === 255;
}

export function transformRaster(
    frame: RasterFrame, request: GeometryRequest, fill: GeometryFill, signal: AbortSignal,
): ImageResult<RasterFrame> {
    if (signal.aborted) return failure("cancelled");
    if (!frame || frame.color !== "srgb-8bit" || frame.orientation !== "normalized" ||
        !(frame.rgba instanceof Uint8ClampedArray)) return failure("protocol-failed");

    const plan = planGeometry({ width: frame.width, height: frame.height }, request);
    if (!plan.ok) return plan.code === "invalid-source" ? failure("protocol-failed") : plan;
    if (frame.rgba.length !== 4 * frame.width * frame.height) return failure("protocol-failed");
    if (!fill || (fill.kind !== "transparent" && fill.kind !== "solid")) return failure("invalid-option");
    if (fill.kind === "solid" && (request.mode !== "pad" || !fill.color ||
        !validChannel(fill.color.r) || !validChannel(fill.color.g) || !validChannel(fill.color.b))) {
        return failure("invalid-option");
    }
    if (typeof document === "undefined") return failure("runtime-unavailable");

    let source: HTMLCanvasElement | undefined;
    let destination: HTMLCanvasElement | undefined;
    try {
        source = document.createElement("canvas");
        source.width = frame.width;
        source.height = frame.height;
        const sourceContext = source.getContext("2d");
        if (!sourceContext) return failure("runtime-unavailable");
        if (!hasBackingStore(sourceContext, frame.width, frame.height)) return failure("resource-limit");
        const pixels = sourceContext.createImageData(frame.width, frame.height);
        pixels.data.set(frame.rgba);
        sourceContext.putImageData(pixels, 0, 0);

        const { sourceRect, destinationRect, outputDims, padding } = plan.value;
        destination = document.createElement("canvas");
        destination.width = outputDims.width;
        destination.height = outputDims.height;
        const context = destination.getContext("2d", { willReadFrequently: true });
        if (!context) return failure("runtime-unavailable");
        if (!hasBackingStore(context, outputDims.width, outputDims.height)) return failure("resource-limit");
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = "high";
        context.drawImage(source, sourceRect.x, sourceRect.y, sourceRect.width, sourceRect.height,
            destinationRect.x, destinationRect.y, destinationRect.width, destinationRect.height);

        if (fill.kind === "solid") {
            const { r, g, b } = fill.color;
            const { x, y, width, height } = destinationRect;
            context.fillStyle = `rgb(${r}, ${g}, ${b})`;
            context.fillRect(0, 0, outputDims.width, padding.top);
            context.fillRect(0, y + height, outputDims.width, padding.bottom);
            context.fillRect(0, y, padding.left, height);
            context.fillRect(x + width, y, padding.right, height);
        }

        const { data } = context.getImageData(0, 0, outputDims.width, outputDims.height);
        if (signal.aborted) return failure("cancelled");
        if (data.length !== 4 * outputDims.width * outputDims.height) return failure("protocol-failed");
        return { ok: true, value: { ...outputDims, rgba: data, color: "srgb-8bit", orientation: "normalized" } };
    } catch {
        return failure(signal.aborted ? "cancelled" : "protocol-failed");
    } finally {
        if (source) { source.width = 0; source.height = 0; }
        if (destination) { destination.width = 0; destination.height = 0; }
    }
}
