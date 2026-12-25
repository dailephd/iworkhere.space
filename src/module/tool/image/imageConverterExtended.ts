import { avifEncodeWithinLimit } from "./imageAvif.workerType";
import type { BmpVariant } from "./imageBmp";
import { getImageCapability, type ImageDimensions, type ImageOperation } from "./imageFormatCapabilities";
import type { OpaqueRgb } from "./imageRasterCodec.client";
import type { SourceDescriptor } from "./imageSourceAdmission.client";
import type { SvgTraceOptions } from "./imageSvgTrace.workerType";

export type CommonConverterFormat = "jpeg" | "png" | "webp";
export type ConverterExtendedTarget = CommonConverterFormat | "svg" | "ico" | "bmp" | "avif";
export type ConverterSettings =
    { target: "avif"; quality: number } |
    { target: "png"; dimensions?: ImageDimensions } |
    { target: "jpeg"; quality: number; background: OpaqueRgb; dimensions?: ImageDimensions } |
    { target: "webp"; quality: number; dimensions?: ImageDimensions } |
    { target: "svg"; trace: SvgTraceOptions } |
    { target: "ico"; sizes: readonly number[] } |
    { target: "bmp"; variant: BmpVariant; background?: OpaqueRgb };

export const ICO_SIZE_OPTIONS = [16, 32, 48, 64, 128, 256] as const;
export const DEFAULT_TRACE_OPTIONS: SvgTraceOptions = { detail: "balanced", colors: 16, noise: "low", smoothing: "off" };

export function converterOperation(source: SourceDescriptor, target: ConverterExtendedTarget): ImageOperation {
    if (target === "ico") return "converter-icon";
    if (target === "svg") return "converter-trace";
    return source.format === "ico" ? "converter-extract-frame" : "converter-raster";
}

export function extendedConverterTargets(
    source: SourceDescriptor, selectedItemId: string | undefined, avifEncodingAvailable = false,
): readonly ConverterExtendedTarget[] {
    const native = source.kind === "still-raster" && (source.format === "jpeg" || source.format === "png" || source.format === "webp");
    const candidates: readonly ConverterExtendedTarget[] = native
        ? ["jpeg", "png", "webp", "svg", "ico", "bmp", "avif"]
        : ["png", "jpeg", "webp", "ico"];
    const selectedItem = selectedItemId !== undefined && source.items?.some(item => item.itemId === selectedItemId) === true;
    const dimensions = source.dimensions;
    const eligibleForAvif = avifEncodingAvailable && dimensions && avifEncodeWithinLimit(dimensions.width, dimensions.height);
    return candidates.filter(target => (target !== "avif" || eligibleForAvif) && getImageCapability({
        operation: converterOperation(source, target), source: source.format, kind: source.kind, target, selectedItem,
    }) === "allowed-by-contract");
}
