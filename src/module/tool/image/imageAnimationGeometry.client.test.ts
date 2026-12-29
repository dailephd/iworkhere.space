import { describe, expect, it } from "vitest";
import { createGifSequence, editGifSequence, type GifGeometry } from "./imageAnimation";
import { planGifGeometry, transformGifFrame } from "./imageAnimationGeometry.client";
import type { RasterFrame } from "./imageRasterCodec.client";

const transparent = { kind: "transparent" } as const;
const signal = new AbortController().signal;
const size = (width: number, height: number) => ({ width, height });
const sequence = createGifSequence("fixture", "animated", 4, 2, [
    { sourceId: "fixture", sourceOrdinal: 0, centiseconds: 1 },
    { sourceId: "fixture", sourceOrdinal: 1, centiseconds: 23 },
]);

describe("Animation geometry", () => {
    it("preserves the original raster and rejects an unrelated or stale frame", () => {
        const plan = planGifGeometry(sequence, () => size(4, 2));
        if (!plan.ok) throw new Error(plan.code);
        const frame = sequence.frames[0];
        const raster: RasterFrame = { ...size(4, 2), color: "srgb-8bit", orientation: "normalized", rgba: new Uint8ClampedArray(32) };
        expect(transformGifFrame(plan.value, frame, raster, signal)).toEqual({ ok: true, value: raster });
        const sameRaster = transformGifFrame(plan.value, frame, raster, signal);
        expect(sameRaster.ok && sameRaster.value).toBe(raster);
        const updated = editGifSequence(sequence, { kind: "move", id: frame.id, step: 1 });
        expect(transformGifFrame(plan.value, updated.frames[0], raster, signal)).toMatchObject({ code: "protocol-failed" });
        expect(transformGifFrame(plan.value, frame, raster, AbortSignal.abort())).toMatchObject({ code: "cancelled" });
    });

    it("validates dimensions, focal position, fill and prevent-upscaling", () => {
        const settings = { mode: "crop", target: size(2, 2), fill: transparent, noUpscale: true } as const;
        const plan = (geometry: GifGeometry) => planGifGeometry({ ...sequence, geometry }, () => size(4, 2));
        expect(plan({ ...settings, target: size(1.5, 2) })).toMatchObject({ detail: { reason: "target-dimensions" } });
        expect(plan({ ...settings, focal: { x: -0.1, y: 0.5 } })).toMatchObject({ detail: { reason: "focal-point" } });
        expect(plan({ ...settings, mode: "pad", fill: { kind: "solid", color: { r: 256, g: 1, b: 2 } } })).toMatchObject({ ok: false });
        expect(plan({ ...settings, target: size(3, 3) })).toMatchObject({ detail: { reason: "upscale-disabled" } });
        expect(plan({ ...settings, mode: "fit", target: size(8, 8) })).toMatchObject({ value: { sequence: size(4, 2) } });
        expect(plan({ ...settings, focal: { x: 0, y: 0.5 } })).toMatchObject({ value: { frames: [
            { geometry: { sourceRect: { x: 0, y: 0, width: 2, height: 2 } } },
            { geometry: { sourceRect: { x: 0, y: 0, width: 2, height: 2 } } },
        ] } });
        expect(plan({ ...settings, focal: { x: 1, y: 0.5 } })).toMatchObject({ value: { frames: [
            { geometry: { sourceRect: { x: 2, y: 0, width: 2, height: 2 } } },
            { geometry: { sourceRect: { x: 2, y: 0, width: 2, height: 2 } } },
        ] } });
    });

    it("plans a common explicit canvas and preserves ordered source identity and delays", () => {
        const dimensions = (frame: (typeof sequence.frames)[number]) => frame.sourceOrdinal === 0 ? size(4, 2) : size(2, 4);
        const settings = { mode: "fit", target: size(4, 4), fill: transparent, noUpscale: false } as const;
        expect(planGifGeometry(sequence, dimensions)).toMatchObject({ detail: { reason: "dimensions" } });
        expect(planGifGeometry({ ...sequence, geometry: settings }, dimensions)).toMatchObject({ detail: { reason: "common-dimensions" } });
        const pad = planGifGeometry({ ...sequence, geometry: { ...settings, mode: "pad" } }, dimensions);
        expect(pad).toMatchObject({ value: { sequence: { ...size(4, 4), frames: sequence.frames },
            frames: [{ geometry: { padding: { top: 1, bottom: 1, left: 0, right: 0 } } },
                { geometry: { padding: { top: 0, bottom: 0, left: 1, right: 1 } } }] } });
        expect(planGifGeometry({ ...sequence, geometry: { ...settings, mode: "resize" } }, dimensions))
            .toMatchObject({ value: { sequence: size(4, 4), frames: [
                { geometry: { scale: { x: 1, y: 2 } } }, { geometry: { scale: { x: 2, y: 1 } } },
            ] } });
    });

    it("bounds original source area and output area separately", () => {
        const many = createGifSequence("large", "animated", 4, 2, Array.from({ length: 15 }, (_, sourceOrdinal) =>
            ({ sourceId: "large", sourceOrdinal, centiseconds: 1 })));
        const resize = { mode: "resize", target: size(1920, 1080), fill: transparent, noUpscale: false } as const;
        expect(planGifGeometry({ ...many, geometry: resize }, () => size(4, 2))).toMatchObject({ code: "resource-limit" });
        expect(planGifGeometry({ ...many, frames: many.frames.slice(0, 14), geometry: resize }, () => size(4, 2))).toMatchObject({ ok: true });
        expect(planGifGeometry({ ...many, geometry: { ...resize, target: size(1, 1) } }, () => size(1920, 1080)))
            .toMatchObject({ code: "resource-limit", detail: { reason: "source-dimensions" } });
    });
});
