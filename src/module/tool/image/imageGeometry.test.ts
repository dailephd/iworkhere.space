import { describe, expect, it } from "vitest";
import { physicalSizeToPixels, planGeometry } from "./imageGeometry";
import type { GeometryPlan, GeometryRect } from "./imageGeometry";
import type { ImageDimensions, ImageResult } from "./imageFormatCapabilities";

const square = { width: 100, height: 100 };
const wide = { width: 400, height: 200 };
const zeroPadding = { left: 0, top: 0, right: 0, bottom: 0 };

function plan(result: ImageResult<GeometryPlan>): GeometryPlan {
    if (!result.ok) throw Error("Expected geometry to succeed");
    return result.value;
}

function expectInside(rect: GeometryRect, bounds: ImageDimensions) {
    expect(Object.values(rect).every(Number.isFinite)).toBe(true);
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.width).toBeGreaterThan(0);
    expect(rect.height).toBeGreaterThan(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(bounds.width);
    expect(rect.y + rect.height).toBeLessThanOrEqual(bounds.height);
}

describe("I02a I02-T01 pure 400×200 to 100×100 geometry", () => {
    it("fits to 100×50 with no padding or origin offset", () => {
        expect(planGeometry(wide, { mode: "fit", target: square, noUpscale: false })).toEqual({
            ok: true,
            value: {
                outputDims: { width: 100, height: 50 },
                sourceRect: { x: 0, y: 0, width: 400, height: 200 },
                destinationRect: { x: 0, y: 0, width: 100, height: 50 },
                padding: zeroPadding,
                scale: { x: 0.25, y: 0.25 },
            },
        });
    });

    it("pads to 100×100 with the 100×50 content centered at (0,25)", () => {
        expect(planGeometry(wide, { mode: "pad", target: square, noUpscale: false })).toEqual({
            ok: true,
            value: {
                outputDims: square,
                sourceRect: { x: 0, y: 0, width: 400, height: 200 },
                destinationRect: { x: 0, y: 25, width: 100, height: 50 },
                padding: { left: 0, top: 25, right: 0, bottom: 25 },
                scale: { x: 0.25, y: 0.25 },
            },
        });
    });

    it.each([[0, 0], [0.5, 100], [1, 200]])("crops at focal x=%s to source x=%s", (focalX, expectedX) => {
        expect(planGeometry(wide, { mode: "crop", target: square, noUpscale: false, focal: { x: focalX, y: 0.5 } }))
            .toEqual({
                ok: true,
                value: {
                    outputDims: square,
                    sourceRect: { x: expectedX, y: 0, width: 200, height: 200 },
                    destinationRect: { x: 0, y: 0, width: 100, height: 100 },
                    padding: zeroPadding,
                    scale: { x: 0.5, y: 0.5 },
                },
            });
    });
});

describe("I02a I02-T02 no-upscale geometry", () => {
    const small = { width: 50, height: 25 };

    it("fits without enlargement and puts the odd padding pixel at the bottom", () => {
        const fit = plan(planGeometry(small, { mode: "fit", target: square, noUpscale: true }));
        expect(fit.outputDims).toEqual(small);
        expect(fit.destinationRect).toEqual({ x: 0, y: 0, width: 50, height: 25 });
        expect(fit.scale).toEqual({ x: 1, y: 1 });

        const padded = plan(planGeometry(small, { mode: "pad", target: square, noUpscale: true }));
        expect(padded.outputDims).toEqual(square);
        expect(padded.destinationRect).toEqual({ x: 25, y: 37, width: 50, height: 25 });
        expect(padded.padding).toEqual({ left: 25, top: 37, right: 25, bottom: 38 });
        expect(padded.scale).toEqual({ x: 1, y: 1 });
    });

    it.each(["resize", "crop"] as const)("rejects required upscale in %s", mode => {
        expect(planGeometry(small, { mode, target: square, noUpscale: true }))
            .toEqual({ ok: false, code: "invalid-option", detail: { stage: "transform", reason: "upscale-disabled" } });
    });
});

describe("I02a I02-T03 physical units and numeric limits", () => {
    it.each([
        [{ width: 2, height: 3, unit: "in", dpi: 300 }, { width: 600, height: 900 }],
        [{ width: 2.54, height: 5.08, unit: "cm", dpi: 300 }, { width: 300, height: 600 }],
        [{ width: 0.5, height: 1.5, unit: "in", dpi: 1 }, { width: 1, height: 2 }],
        [{ width: 20, height: 50, unit: "in", dpi: 100 }, { width: 2000, height: 5000 }],
        [{ width: 20, height: 5000 / 300, unit: "in", dpi: 300 }, { width: 6000, height: 5000 }],
    ] as const)("converts %j to %j pixels", (request, dimensions) => {
        expect(physicalSizeToPixels(request)).toEqual({ ok: true, value: dimensions });
    });

    it.each([
        { width: 0 }, { height: -3 }, { width: NaN }, { height: Infinity }, { dpi: 0 }, { dpi: -300 },
        { dpi: Infinity }, { width: 0.001 }, { width: Number.MIN_VALUE, dpi: Number.MIN_VALUE },
    ])("rejects invalid or subpixel physical input %j", overrides => {
        expect(physicalSizeToPixels({ width: 2, height: 3, unit: "in", dpi: 300, ...overrides }))
            .toMatchObject({ ok: false, code: "invalid-option" });
    });

    it.each([
        { width: 6001, height: 5000, dpi: 1 },
        { width: Number.MAX_SAFE_INTEGER, height: Number.MAX_SAFE_INTEGER, dpi: 1 },
        { width: Number.MAX_SAFE_INTEGER, height: 1, dpi: 2 },
        { width: Number.MAX_VALUE, height: 1, dpi: 2 },
    ])("rejects excessive area or unsafe arithmetic %j", dimensions => {
        expect(physicalSizeToPixels({ ...dimensions, unit: "in" })).toMatchObject({ ok: false, code: "resource-limit" });
    });

    it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])("rejects invalid source and target dimension %s", size => {
        expect(planGeometry({ width: size, height: 2 }, { mode: "fit", target: square, noUpscale: false }))
            .toMatchObject({ ok: false, code: "invalid-source" });
        expect(planGeometry(wide, { mode: "fit", target: { width: 2, height: size }, noUpscale: false }))
            .toMatchObject({ ok: false, code: "invalid-option" });
    });

    it("accepts exactly 30 MP and rejects over-limit source or target before computing geometry", () => {
        const atLimit = { width: 6000, height: 5000 };
        const overLimit = { width: 6001, height: 5000 };
        expect(planGeometry(atLimit, { mode: "resize", target: atLimit, noUpscale: true }))
            .toMatchObject({ ok: true, value: { outputDims: atLimit } });
        expect(planGeometry(overLimit, { mode: "fit", target: square, noUpscale: true }))
            .toMatchObject({ ok: false, code: "resource-limit" });
        expect(planGeometry(wide, { mode: "fit", target: overLimit, noUpscale: true }))
            .toMatchObject({ ok: false, code: "resource-limit" });
    });
});

describe("I02a I02-T04 rounding, focal points and rectangle bounds", () => {
    it("uses effective scale after fitting and assigns an odd right padding pixel", () => {
        const source = { width: 3, height: 5 };
        const target = { width: 6, height: 8 };
        const padded = plan(planGeometry(source, { mode: "pad", target, noUpscale: false, focal: { x: 1, y: 0 } }));
        expect(padded.destinationRect).toEqual({ x: 0, y: 0, width: 5, height: 8 });
        expect(padded.padding).toEqual({ left: 0, top: 0, right: 1, bottom: 0 });
        expect(padded.scale.x).toBeCloseTo(1.6666666667);
        expect(padded.scale.y).toBe(1.6);
        expectInside(padded.sourceRect, source);
        expectInside(padded.destinationRect, target);
    });

    it("preserves fractional crop coordinates, centers omitted focal and clamps vertical edges", () => {
        const source = { width: 5, height: 9 };
        const target = { width: 4, height: 2 };
        for (const [focal, y] of [[undefined, 3.25], [{ x: 1, y: 0 }, 0], [{ x: 0, y: 1 }, 6.5]] as const) {
            const cropped = plan(planGeometry(source, { mode: "crop", target, noUpscale: false, focal }));
            expect(cropped.sourceRect).toEqual({ x: 0, y, width: 5, height: 2.5 });
            expect(cropped.destinationRect).toEqual({ x: 0, y: 0, width: 4, height: 2 });
            expect(cropped.padding).toEqual(zeroPadding);
            expectInside(cropped.sourceRect, source);
            expectInside(cropped.destinationRect, target);
        }
    });

    it("rounds thin fits to at least one pixel and ignores valid focal input for fit", () => {
        const source = { width: 30_000_000, height: 1 };
        const defaultFit = plan(planGeometry(source, { mode: "fit", target: square, noUpscale: false }));
        const offCenter = plan(planGeometry(source, { mode: "fit", target: square, noUpscale: false, focal: { x: 0, y: 1 } }));
        expect(defaultFit.outputDims).toEqual({ width: 100, height: 1 });
        expect(offCenter).toEqual(defaultFit);
        expectInside(offCenter.sourceRect, source);
        expectInside(offCenter.destinationRect, offCenter.outputDims);
    });

    it.each([{ x: 1.001, y: 0 }, { x: 0.5, y: -0.1 }, { x: NaN, y: 0 }, { x: 0, y: Infinity }])(
        "rejects invalid focal point %j", focal => {
            expect(planGeometry(wide, { mode: "crop", target: square, noUpscale: false, focal }))
                .toMatchObject({ ok: false, code: "invalid-option" });
        },
    );

    it("resizes directly with independent axis scales and rejects enlargement of even one axis", () => {
        const target = { width: 100, height: 80 };
        const resized = plan(planGeometry(wide, { mode: "resize", target, noUpscale: true }));
        expect(resized.outputDims).toEqual(target);
        expect(resized.scale).toEqual({ x: 0.25, y: 0.4 });
        expectInside(resized.sourceRect, wide);
        expectInside(resized.destinationRect, resized.outputDims);
        expect(planGeometry(wide, { mode: "resize", target: { width: 401, height: 80 }, noUpscale: true }))
            .toMatchObject({ ok: false, code: "invalid-option" });
        expect(planGeometry(wide, { mode: "resize", target: { width: 100, height: 201 }, noUpscale: true }))
            .toMatchObject({ ok: false, code: "invalid-option" });
    });
});
