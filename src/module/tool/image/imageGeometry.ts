import { MAX_PIXEL_AREA } from "./imageFile";
import type { ImageDimensions, ImageResult } from "./imageFormatCapabilities";

export type GeometryPoint = Readonly<{ x: number; y: number }>;
export type GeometryRect = Readonly<{ x: number; y: number; width: number; height: number }>;
export type GeometryRequest = Readonly<{
    mode: "resize" | "fit" | "crop" | "pad";
    target: ImageDimensions;
    noUpscale: boolean;
    focal?: GeometryPoint;
}>;
export type GeometryPlan = Readonly<{
    outputDims: ImageDimensions;
    sourceRect: GeometryRect;
    destinationRect: GeometryRect;
    padding: Readonly<{ left: number; top: number; right: number; bottom: number }>;
    scale: Readonly<{ x: number; y: number }>;
}>;
export type PhysicalSizeRequest = Readonly<{ width: number; height: number; unit: "in" | "cm"; dpi: number }>;

function validDimensions(dimensions: ImageDimensions): boolean {
    return Number.isSafeInteger(dimensions.width) && dimensions.width > 0 &&
        Number.isSafeInteger(dimensions.height) && dimensions.height > 0;
}

function exceedsArea(dimensions: ImageDimensions): boolean {
    return dimensions.width > MAX_PIXEL_AREA / dimensions.height;
}

function failure(
    code: "invalid-source" | "invalid-option" | "resource-limit",
    reason: "source-dimensions" | "target-dimensions" | "pixel-area" | "focal-point" |
        "upscale-disabled" | "physical-size" | "transform-mode",
): ImageResult<never> {
    return { ok: false, code, detail: { stage: "transform", reason } };
}

export function planGeometry(source: ImageDimensions, request: GeometryRequest): ImageResult<GeometryPlan> {
    const { mode, target, noUpscale, focal = { x: 0.5, y: 0.5 } } = request;
    if (!validDimensions(source)) return failure("invalid-source", "source-dimensions");
    if (!validDimensions(target)) return failure("invalid-option", "target-dimensions");
    if (exceedsArea(source) || exceedsArea(target)) return failure("resource-limit", "pixel-area");
    if (!focal || !Number.isFinite(focal.x) || focal.x < 0 || focal.x > 1 ||
        !Number.isFinite(focal.y) || focal.y < 0 || focal.y > 1) return failure("invalid-option", "focal-point");

    let sourceRect: GeometryRect = { x: 0, y: 0, width: source.width, height: source.height };
    let destinationRect: GeometryRect = { x: 0, y: 0, width: target.width, height: target.height };
    let outputDims: ImageDimensions = { width: target.width, height: target.height };
    let padding = { left: 0, top: 0, right: 0, bottom: 0 };
    const scaleX = target.width / source.width;
    const scaleY = target.height / source.height;

    switch (mode) {
        case "resize":
            if (noUpscale && (scaleX > 1 || scaleY > 1)) return failure("invalid-option", "upscale-disabled");
            break;
        case "crop": {
            const scale = Math.max(scaleX, scaleY);
            if (noUpscale && scale > 1) return failure("invalid-option", "upscale-disabled");
            // On the limiting axis, keep the exact source size despite division roundoff.
            const width = scale === scaleX ? source.width : Math.min(target.width / scale, source.width);
            const height = scale === scaleY ? source.height : Math.min(target.height / scale, source.height);
            const x = Math.min(source.width - width, Math.max(0, focal.x * source.width - width / 2));
            const y = Math.min(source.height - height, Math.max(0, focal.y * source.height - height / 2));
            sourceRect = { x, y, width, height };
            break;
        }
        case "fit":
        case "pad": {
            const scale = Math.min(scaleX, scaleY, noUpscale ? 1 : Infinity);
            const maxWidth = noUpscale ? Math.min(target.width, source.width) : target.width;
            const maxHeight = noUpscale ? Math.min(target.height, source.height) : target.height;
            const width = Math.min(maxWidth, Math.max(1, Math.round(source.width * scale)));
            const height = Math.min(maxHeight, Math.max(1, Math.round(source.height * scale)));
            if (mode === "fit") {
                outputDims = { width, height };
                destinationRect = { x: 0, y: 0, width, height };
            } else {
                const left = Math.floor((target.width - width) / 2);
                const top = Math.floor((target.height - height) / 2);
                padding = { left, top, right: target.width - width - left, bottom: target.height - height - top };
                destinationRect = { x: left, y: top, width, height };
            }
            break;
        }
        default:
            return failure("invalid-option", "transform-mode");
    }

    return {
        ok: true,
        value: {
            outputDims, sourceRect, destinationRect, padding,
            scale: { x: destinationRect.width / sourceRect.width, y: destinationRect.height / sourceRect.height },
        },
    };
}

export function physicalSizeToPixels(request: PhysicalSizeRequest): ImageResult<ImageDimensions> {
    const { width, height, unit, dpi } = request;
    if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0 ||
        !Number.isFinite(dpi) || dpi <= 0 || (unit !== "in" && unit !== "cm")) {
        return failure("invalid-option", "physical-size");
    }

    const unitPerInch = unit === "cm" ? 2.54 : 1;
    const dimensions = { width: Math.round(width / unitPerInch * dpi), height: Math.round(height / unitPerInch * dpi) };
    if (!Number.isSafeInteger(dimensions.width) || !Number.isSafeInteger(dimensions.height) || exceedsArea(dimensions)) {
        return failure("resource-limit", "pixel-area");
    }
    if (dimensions.width === 0 || dimensions.height === 0) return failure("invalid-option", "physical-size");
    return { ok: true, value: dimensions };
}
