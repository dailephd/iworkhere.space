import { animationLimit, validGifCanvas, type EditableGifFrame, type EditableGifSequence, type GifGeometry } from "./imageAnimation";
import { planGeometry, type GeometryPlan } from "./imageGeometry";
import { transformRaster } from "./imageGeometry.client";
import type { FailureCode, ImageDimensions, ImageResult } from "./imageFormatCapabilities";
import type { RasterFrame } from "./imageRasterCodec.client";

interface GifFramePlan {
    readonly frame: EditableGifFrame;
    readonly source: ImageDimensions;
    readonly geometry?: GeometryPlan;
}

export interface GifGeometryPlan {
    readonly sequence: EditableGifSequence;
    readonly frames: readonly GifFramePlan[];
}

function fail(code: FailureCode, reason: string): ImageResult<never> {
    return { ok: false, code, detail: { stage: "transform", reason } };
}

function sameSize(a: ImageDimensions, b: ImageDimensions): boolean {
    return a.width === b.width && a.height === b.height;
}

function validFill(settings: Exclude<GifGeometry, { mode: "original" }>): boolean {
    const { fill, mode } = settings;
    return fill?.kind === "transparent" || (mode === "pad" && fill?.kind === "solid" && !!fill.color &&
        [fill.color.r, fill.color.g, fill.color.b].every(channel => Number.isInteger(channel) && channel >= 0 && channel <= 255));
}

export function planGifGeometry(sequence: EditableGifSequence,
    dimensions: (frame: EditableGifFrame) => ImageDimensions | undefined): ImageResult<GifGeometryPlan> {
    const settings = sequence.geometry;
    if (settings.mode !== "original") {
        const { width, height } = settings.target;
        if (![width, height].every(value => Number.isSafeInteger(value) && value > 0)) {
            return fail("invalid-option", "target-dimensions");
        }
        if (width > animationLimit.axis || height > animationLimit.axis ||
            (settings.mode !== "fit" && !validGifCanvas(width, height))) return fail("resource-limit", "pixel-area");
        if (typeof settings.noUpscale !== "boolean" || !validFill(settings)) return fail("invalid-option", "geometry-settings");
    }
    if (!sequence.frames.length || sequence.frames.length > animationLimit.frames) return fail("invalid-option", "frame-count");
    let common: ImageDimensions | undefined;
    let sourceArea = 0;
    const frames: GifFramePlan[] = [];
    for (const frame of sequence.frames) {
        const source = dimensions(frame);
        if (!source || !validGifCanvas(source.width, source.height)) return fail("resource-limit", "source-dimensions");
        sourceArea += source.width * source.height;
        if (sourceArea > animationLimit.displayed) return fail("resource-limit", "source-dimensions");
        const plan = settings.mode === "original" ? undefined : planGeometry(source, settings);
        if (plan && !plan.ok) return plan;
        const geometry = plan?.value;
        const output = geometry?.outputDims ?? source;
        if (common && !sameSize(common, output)) {
            return fail("invalid-option", settings.mode === "original" ? "dimensions" : "common-dimensions");
        }
        common = output;
        frames.push({ frame, source, geometry });
    }
    if (!common || !validGifCanvas(common.width, common.height) ||
        common.width * common.height > animationLimit.displayed / frames.length) return fail("resource-limit", "pixel-area");
    return { ok: true, value: { sequence: { ...sequence, width: common.width, height: common.height }, frames } };
}

export function transformGifFrame(plan: GifGeometryPlan, frame: EditableGifFrame, raster: RasterFrame,
    signal: AbortSignal): ImageResult<RasterFrame> {
    if (signal.aborted) return fail("cancelled", "frame-plan");
    const planned = plan.frames[frame.ordinal];
    if (planned?.frame !== frame || !sameSize(planned.source, raster)) return fail("protocol-failed", "frame-plan");
    const settings = plan.sequence.geometry;
    if (settings.mode === "original") return { ok: true, value: raster };
    const output = transformRaster(raster, settings, settings.fill, signal);
    return !output.ok || sameSize(plan.sequence, output.value) ? output : fail("protocol-failed", "frame-plan");
}
