import { detectImageFileFormat, MAX_SOURCE_BYTES, validateImageFileDimension } from "./imageFile";
import type { ExtendedFormat, FailureCode, ImageDimensions, ImageOperation, ImageResult, RepresentationKind } from "./imageFormatCapabilities";
import { hasMp4Signature, mp4Limit, type Mp4Inventory } from "./imageMp4";
import { validAnimationInventory, type AnimationInventory } from "./imageAnimation";
import { BACKGROUND_REMOVAL_ENVELOPE, readBackgroundRemovalHeader } from "./backgroundRemoval";

import { multipageLimit, tiffSignature, validMultipageInventory, validTiffDimensions, type MultipageInventory } from "./imageMultipage";

export type SourceDescriptor = Readonly<{
    sourceId: string;
    format: ExtendedFormat;
    kind: RepresentationKind;
    byteLength: number;
    dimensions?: ImageDimensions;
    orientation: "normalized" | "encoded" | "unknown";
    alpha: "present" | "absent" | "unknown";
    items?: readonly ItemDescriptor[];
    animation?: AnimationInventory;
    multipage?: MultipageInventory;
    warnings: readonly string[];
}>;
export type ItemDescriptor = Readonly<{
    itemId: string;
    width: number;
    height: number;
    role: "primary" | "alternate" | "unknown";
}>;
export type AdmissionRequest = Readonly<{ sourceId: string; file: File; operation: ImageOperation; signal: AbortSignal }>;
export type FormatInspector = (file: File, signal: AbortSignal) => Promise<ImageResult<Omit<SourceDescriptor, "sourceId" | "byteLength">>>;
export type InspectorSet = Readonly<Partial<Record<ExtendedFormat, FormatInspector>>>;

interface SourceCandidate {
    format: ExtendedFormat;
    kind: "still-raster" | "vector-document" | "image-collection" | "animation" | "multipage-document";
}

const HEADER_BYTES = 4096;

export async function admitMp4Source(file: File, sourceId: string, signal: AbortSignal,
    inspect: (file: File, sourceId: string, signal: AbortSignal) => Promise<ImageResult<Mp4Inventory>>): Promise<ImageResult<Mp4Inventory>> {
    if (signal.aborted) return failure("cancelled");
    if (!sourceId.trim() || !Number.isSafeInteger(file.size) || file.size <= 0) return failure("invalid-source");
    if (file.size > mp4Limit.bytes) {
        return { ok: false, code: "resource-limit", detail: { stage: "admit", observedBytes: file.size, limitBytes: mp4Limit.bytes } };
    }
    try {
        const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
        if (signal.aborted) return failure("cancelled");
        if (!hasMp4Signature(bytes, file.size)) return failure("unsupported-format");
        const result = await inspect(file, sourceId, signal);
        return result.ok ? result : failure(result.code);
    } catch { return failure(signal.aborted ? "cancelled" : "invalid-source"); }
}
const COMMON_RASTER = ["jpeg", "png", "webp"] as const;
const OPERATION_SOURCE: Record<ImageOperation, readonly ExtendedFormat[]> = {
    "converter-raster": [...COMMON_RASTER, "svg", "bmp", "avif"],
    "converter-trace": ["png", "jpeg"],
    "converter-icon": [...COMMON_RASTER, "svg"],
    "converter-extract-frame": ["ico"],
    "converter-extract-pages": ["tiff"],
    "converter-create-tiff": COMMON_RASTER,
    "converter-extract-animation": ["gif", "png", "webp"],
    "converter-create-gif": COMMON_RASTER,
    resize: COMMON_RASTER,
    compress: COMMON_RASTER,
    "heic-convert": [],
    cutout: COMMON_RASTER,
};

function failure(code: FailureCode): ImageResult<never> {
    return { ok: false, code, detail: { stage: "admit" } };
}

function inspectAvifBrand(bytes: Uint8Array, byteLength: number): SourceCandidate | undefined {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let size = view.getUint32(0);
    let majorOffset = 8;
    if (size === 1) {
        if (bytes.length < 24 || view.getUint32(8) !== 0) return undefined;
        size = view.getUint32(12);
        majorOffset = 16;
    } else if (size === 0) {
        size = byteLength;
    }
    const brandOffset = majorOffset + 8;
    if (size < brandOffset || size > byteLength || size > bytes.length || (size - brandOffset) % 4 !== 0) {
        return undefined;
    }

    const avif = 0x61766966;
    const avis = 0x61766973;
    const major = view.getUint32(majorOffset);
    let stillBrand = major === avif;
    let animationBrand = major === avis;
    for (let offset = brandOffset; offset < size; offset += 4) {
        const brand = view.getUint32(offset);
        stillBrand ||= brand === avif;
        animationBrand ||= brand === avis;
    }
    if (animationBrand) return { format: "avif", kind: "animation" };
    if (stillBrand) return { format: "avif", kind: "still-raster" };
}

function detectCandidate(bytes: Uint8Array, byteLength: number): SourceCandidate | undefined {
    if (tiffSignature(bytes)) return { format: "tiff", kind: "multipage-document" };
    const raster = detectImageFileFormat(bytes);
    if (raster) return { format: raster, kind: "still-raster" };
    const signature = String.fromCharCode(...bytes.subarray(0, 6));
    if (signature === "GIF87a" || signature === "GIF89a") return { format: "gif", kind: "animation" };
    if (bytes[0] === 0x42 && bytes[1] === 0x4d) return { format: "bmp", kind: "still-raster" };
    if (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0) {
        return { format: "ico", kind: "image-collection" };
    }
    if (bytes.length >= 8 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
        return inspectAvifBrand(bytes, byteLength);
    }

    // Recognize a root tag only. The supplied inspector validates the complete document.
    try {
        const prefix = new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: bytes.length < byteLength });
        const afterProlog = prefix.replace(/^[ \t\r\n]*(?:<\?xml[ \t\r\n][^?]*\?>[ \t\r\n]*)?/, "");
        const afterComments = afterProlog.replace(/^(?:<!--(?:(?!-->)[\s\S])*-->[ \t\r\n]*)*/, "");
        if (/^<(?:[A-Za-z_][\w.-]*:)?svg(?=[ \t\r\n/>])/.test(afterComments) ||
            (bytes.length < byteLength && afterComments.startsWith("<!--") && !afterComments.includes("-->"))) {
            return { format: "svg", kind: "vector-document" };
        }
    } catch {
        // A non-UTF-8 prefix does not establish an SVG candidate.
    }
}

function dimensionFailure(dimensions: ImageDimensions | undefined): "invalid-source" | "resource-limit" | undefined {
    if (!dimensions || !Number.isSafeInteger(dimensions.width) || !Number.isSafeInteger(dimensions.height) ||
        dimensions.width <= 0 || dimensions.height <= 0) return "invalid-source";
    if (!Number.isSafeInteger(dimensions.width * dimensions.height)) return "resource-limit";
    // Safe positive axes leave only the legacy pixel-area rejection.
    if (validateImageFileDimension(dimensions)) return "resource-limit";
}

function validItemList(items: readonly ItemDescriptor[] | undefined): items is readonly ItemDescriptor[] {
    if (!Array.isArray(items) || items.length === 0) return false;
    for (const item of items) {
        if (!item || typeof item.itemId !== "string" || !item.itemId.trim() || dimensionFailure(item) ||
            (item.role !== "primary" && item.role !== "alternate" && item.role !== "unknown")) return false;
    }
    return true;
}

function uniqueItemIds(items: readonly ItemDescriptor[]): boolean {
    return new Set(items.map(item => item.itemId)).size === items.length;
}

function validWarnings(warnings: readonly string[]): boolean {
    if (!Array.isArray(warnings) || warnings.length > 16) return false;
    for (const warning of warnings) {
        if (typeof warning !== "string" || warning.length > 64 ||
            !/^[a-z]/.test(warning) || /[^a-z0-9-]/.test(warning)) return false;
    }
    return true;
}

function descriptorFailure(
    facts: Omit<SourceDescriptor, "sourceId" | "byteLength">,
    candidate: SourceCandidate,
): FailureCode | undefined {
    if (!facts || facts.format !== candidate.format) return "invalid-source";
    if (facts.kind !== candidate.kind) {
        if (facts.kind === "animation" || facts.kind === "multipage-document" || facts.kind === "auxiliary-image" ||
            facts.kind === "unknown") return "unsupported-representation";
        return "invalid-source";
    }
    if ((facts.orientation !== "normalized" && facts.orientation !== "encoded" && facts.orientation !== "unknown") ||
        (facts.alpha !== "present" && facts.alpha !== "absent" && facts.alpha !== "unknown") ||
        !validWarnings(facts.warnings)) return "invalid-source";
    if (facts.kind === "image-collection") {
        if (!validItemList(facts.items)) return "invalid-source";
    } else if (facts.items !== undefined) {
        return "invalid-source";
    }
    if (facts.dimensions !== undefined || facts.kind === "still-raster") return dimensionFailure(facts.dimensions);
}

function inspectorFailure(code: FailureCode): ImageResult<never> {
    switch (code) {
        case "unsupported-format":
        case "unsupported-representation":
        case "invalid-source":
        case "resource-limit":
        case "cancelled":
        case "runtime-unavailable":
        case "protocol-failed":
            return failure(code);
        default:
            return { ok: false, code: "decode-failed", detail: { stage: "decode" } };
    }
}

export async function preflightTiffCreationSource(file: File, signal: AbortSignal): Promise<ImageResult<ImageDimensions>> {
    const result = await admitImageSource({ sourceId: "tiff-preflight", file, operation: "converter-create-tiff", signal }, {
        jpeg: inspect,
        png: inspect,
        webp: inspect,
    });
    return result.ok && result.value.dimensions ? { ok: true, value: result.value.dimensions } :
        result.ok ? failure("invalid-source") : result;

    async function inspect(candidate: File, abort: AbortSignal): ReturnType<FormatInspector> {
        // Reuse encoded-header checks so every page's area is known before any native pixel decode.
        const header = await readBackgroundRemovalHeader(candidate, {
            ...BACKGROUND_REMOVAL_ENVELOPE, maxSourceBytes: multipageLimit.source,
            maxSide: multipageLimit.axis, maxPixels: multipageLimit.area,
        }, abort);
        if (abort.aborted) return failure("cancelled");
        if (header.kind === "failure") return failure(header.code === "dimension" ? "resource-limit" : "unsupported-representation");
        if (!validTiffDimensions(header.dimension.width, header.dimension.height)) return failure("resource-limit");
        return { ok: true, value: { format: header.format, dimensions: header.dimension, kind: "still-raster",
            orientation: "encoded", alpha: "unknown", warnings: [] } };
    }
}

export async function admitImageSource(request: AdmissionRequest, inspectors: InspectorSet): Promise<ImageResult<SourceDescriptor>> {
    const { sourceId, file, operation, signal } = request;
    if (signal.aborted) return failure("cancelled");
    if (typeof sourceId !== "string" || !sourceId.trim() || !file || !Number.isSafeInteger(file.size) || file.size <= 0) {
        return failure("invalid-source");
    }
    const byteLength = file.size;
    if (byteLength > MAX_SOURCE_BYTES) {
        return { ok: false, code: "resource-limit", detail: { stage: "admit", observedBytes: byteLength, limitBytes: MAX_SOURCE_BYTES } };
    }

    let header: Uint8Array;
    try {
        header = new Uint8Array(await file.slice(0, HEADER_BYTES).arrayBuffer());
    } catch {
        return failure(signal.aborted ? "cancelled" : "invalid-source");
    }
    if (signal.aborted) return failure("cancelled");
    const signature = detectCandidate(header, byteLength);
    const candidate = operation === "converter-extract-animation" && (signature?.format === "png" || signature?.format === "webp") ?
        { ...signature, kind: "animation" as const } : signature;
    if (!candidate || !Object.hasOwn(OPERATION_SOURCE, operation) || !OPERATION_SOURCE[operation].includes(candidate.format)) {
        return failure("unsupported-format");
    }
    if (candidate.kind === "animation" && candidate.format !== "gif" && operation !== "converter-extract-animation") return failure("unsupported-representation");
    const inspect = inspectors[candidate.format];
    if (!inspect) return failure("runtime-unavailable");

    try {
        const result = await inspect(file, signal);
        if (signal.aborted) return failure("cancelled");
        if (result?.ok === false && candidate.format === "gif" && result.code === "unsupported-representation" &&
            result.detail?.reason === "static") {
            return { ok: false, code: result.code, detail: { stage: "admit", reason: "static" } };
        }
        if (result?.ok === false) return candidate.format === "tiff" ? result : inspectorFailure(result.code);
        if (result?.ok !== true) return failure("invalid-source");
        const facts = result.value;
        const invalid = descriptorFailure(facts, candidate);
        if (invalid) return failure(invalid);
        if (facts.items && !uniqueItemIds(facts.items)) return failure("invalid-source");
        const { format, kind, dimensions, orientation, alpha, items, warnings, animation, multipage } = facts;
        if (kind === "multipage-document") {
            if (dimensions || !validMultipageInventory(multipage, sourceId, byteLength) ||
                warnings.length !== multipage.warnings.length || warnings.some((warning, index) => warning !== multipage.warnings[index])) {
                return failure("invalid-source");
            }
        } else if (multipage !== undefined) return failure("invalid-source");
        if (kind === "animation") {
            if (!validAnimationInventory(animation, sourceId) ||
                (format === "gif" ? animation.format !== undefined : animation.format !== (format === "png" ? "apng" : format)) ||
                dimensions?.width !== animation.width ||
                dimensions?.height !== animation.height || warnings.length !== animation.warnings.length ||
                warnings.some((warning, index) => warning !== animation.warnings[index])) return failure("invalid-source");
        } else if (animation !== undefined) return failure("invalid-source");
        return {
            ok: true,
            value: {
                sourceId, byteLength, format, kind, orientation, alpha, warnings: [...warnings],
                ...(dimensions && { dimensions: { width: dimensions.width, height: dimensions.height } }),
                ...(items && { items: items.map(({ itemId, width, height, role }) => ({ itemId, width, height, role })) }),
                ...(animation && { animation }),
                ...(multipage && { multipage }),
            },
        };
    } catch {
        return signal.aborted ? failure("cancelled") : inspectorFailure("decode-failed");
    }
}

export function validateSelectedImageItem(
    descriptor: SourceDescriptor,
    selection: Readonly<{ sourceId: string; itemId: string }>,
): ImageResult<ItemDescriptor> {
    if (!descriptor || typeof descriptor.sourceId !== "string" || !descriptor.sourceId.trim() ||
        !Number.isSafeInteger(descriptor.byteLength) || descriptor.byteLength <= 0 || descriptor.byteLength > MAX_SOURCE_BYTES ||
        descriptorFailure(descriptor, { format: "ico", kind: "image-collection" }) || !descriptor.items) {
        return failure("invalid-source");
    }
    const matches = descriptor.items.filter(item => item.itemId === selection?.itemId);
    if (matches.length > 1) return failure("invalid-option");
    if (!uniqueItemIds(descriptor.items)) return failure("invalid-source");
    if (selection?.sourceId !== descriptor.sourceId || matches.length !== 1) return failure("invalid-option");
    return { ok: true, value: matches[0] };
}
