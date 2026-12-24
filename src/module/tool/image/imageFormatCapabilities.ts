export type ExtendedFormat = "jpeg" | "png" | "webp" | "svg" | "ico" | "bmp" | "avif";
export type RasterFormat = "jpeg" | "png" | "webp" | "bmp" | "avif";
export type RepresentationKind = "still-raster" | "vector-document" | "image-collection" |
    "animation" | "multipage-document" | "auxiliary-image" | "unknown";
export type ImageOperation = "converter-raster" | "converter-trace" | "converter-icon" |
    "converter-extract-frame" | "resize" | "compress" | "heic-convert" | "cutout";
export type ImageDimensions = Readonly<{ width: number; height: number }>;
export type FailureCode = "unsupported-format" | "unsupported-representation" | "invalid-source" |
    "invalid-option" | "resource-limit" | "decode-failed" | "encode-failed" | "verification-failed" |
    "target-not-met" | "cancelled" | "runtime-unavailable" | "no-object" | "protocol-failed";
export type FailureDetail = Readonly<{
    stage: "admit" | "decode" | "transform" | "encode" | "verify" | "package" | "infer" | "edit";
    reason?: string;
    observedBytes?: number;
    limitBytes?: number;
    dimensions?: ImageDimensions;
}>;
export type ImageResult<T> = { ok: true; value: T } | { ok: false; code: FailureCode; detail?: FailureDetail };
export type CapabilityQuery = Readonly<{
    operation: ImageOperation;
    source: ExtendedFormat;
    target: ExtendedFormat;
    kind: RepresentationKind;
    selectedItem: boolean;
}>;
export type CapabilityDecision = "allowed-by-contract" | "requires-item-selection" |
    "unsupported" | "qualification-pending";

function isCommonRaster(format: ExtendedFormat): boolean {
    return format === "jpeg" || format === "png" || format === "webp";
}

export function getImageCapability(query: CapabilityQuery): CapabilityDecision {
    const { operation, source, target, kind, selectedItem } = query;
    const commonSource = kind === "still-raster" && isCommonRaster(source);
    const vectorSource = kind === "vector-document" && source === "svg";
    const commonTarget = isCommonRaster(target);

    switch (operation) {
        case "converter-raster":
            if (commonSource && commonTarget && source !== target) return "allowed-by-contract";
            if (commonSource && target === "bmp") return "allowed-by-contract";
            if (commonTarget && (vectorSource || (kind === "still-raster" && source === "bmp"))) return "allowed-by-contract";
            if ((commonSource && target === "avif") || (commonTarget && kind === "still-raster" && source === "avif")) return "allowed-by-contract";
            return "unsupported";
        case "converter-trace":
            return commonSource && (source === "png" || source === "jpeg") && target === "svg"
                ? "allowed-by-contract" : "unsupported";
        case "converter-icon":
            return (commonSource || vectorSource) && target === "ico" ? "allowed-by-contract" : "unsupported";
        case "converter-extract-frame":
            if (source !== "ico" || kind !== "image-collection" || !commonTarget) return "unsupported";
            return selectedItem ? "allowed-by-contract" : "requires-item-selection";
        case "resize":
            return commonSource && target === source ? "allowed-by-contract" : "unsupported";
        case "compress":
            if (!commonSource) return "unsupported";
            if (target === "avif") return "allowed-by-contract";
            return target === source || target === "jpeg" || target === "webp"
                ? "allowed-by-contract" : "unsupported";
        case "cutout":
            return commonSource && target === "png" ? "allowed-by-contract" : "unsupported";
        case "heic-convert":
            return "unsupported";
        default:
            return "unsupported";
    }
}
