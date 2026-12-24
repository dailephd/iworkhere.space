import { afterEach, describe, expect, it, vi } from "vitest";
import { transformRaster } from "./imageGeometry.client";
import type { GeometryRequest } from "./imageGeometry";
import type { RasterFrame } from "./imageRasterCodec.client";

const request: GeometryRequest = { mode: "pad", target: { width: 4, height: 3 }, noUpscale: true };
const transparent = { kind: "transparent" } as const;
const frame: RasterFrame = {
    width: 2, height: 1, rgba: new Uint8ClampedArray([255, 0, 0, 128, 0, 0, 255, 255]),
    color: "srgb-8bit", orientation: "normalized",
};

afterEach(() => vi.unstubAllGlobals());

describe("I02b-T02/T03 transform validation", () => {
    it("rejects malformed and over-limit frames and invalid fills before allocation", () => {
        const createElement = vi.fn();
        vi.stubGlobal("document", { createElement });
        const { signal } = new AbortController();
        const detached = new Uint8ClampedArray(8);
        structuredClone(detached, { transfer: [detached.buffer] });
        for (const input of [
            { ...frame, width: 1.5 }, { ...frame, rgba: detached },
            { ...frame, rgba: new Uint8ClampedArray(7) },
            { ...frame, orientation: "encoded" } as unknown as RasterFrame,
        ]) {
            expect(transformRaster(input, request, transparent, signal)).toMatchObject({ ok: false, code: "protocol-failed" });
        }
        expect(transformRaster({ ...frame, width: 6001, height: 5000 }, request, transparent, signal))
            .toMatchObject({ ok: false, code: "resource-limit" });
        expect(transformRaster(frame, request, { kind: "solid", color: { r: 7, g: 11.5, b: 19 } }, signal))
            .toMatchObject({ ok: false, code: "invalid-option" });
        expect(transformRaster(frame, { ...request, mode: "fit" }, { kind: "solid", color: { r: 7, g: 11, b: 19 } }, signal))
            .toMatchObject({ ok: false, code: "invalid-option" });
        expect(createElement).not.toHaveBeenCalled();
    });
});

describe("I02b-T04 negative Canvas doubles and cancellation", () => {
    it("does not allocate if pre-aborted and reports a missing runtime otherwise", () => {
        const createElement = vi.fn();
        vi.stubGlobal("document", { createElement });
        const controller = new AbortController();
        controller.abort();
        expect(transformRaster(frame, request, transparent, controller.signal)).toMatchObject({ ok: false, code: "cancelled" });
        expect(createElement).not.toHaveBeenCalled();
        vi.stubGlobal("document", undefined);
        expect(transformRaster(frame, request, transparent, new AbortController().signal))
            .toMatchObject({ ok: false, code: "runtime-unavailable" });
    });

    it.each(["missing-context", "read-error", "late-abort"] as const)("cleans up both canvases on %s", scenario => {
        const controller = new AbortController();
        const probe = () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]) });
        const drawProbe = { fillRect: vi.fn(), clearRect: vi.fn() };
        const source = {
            width: -1, height: -1,
            getContext: () => ({
                ...drawProbe, createImageData: () => ({ data: new Uint8ClampedArray(8) }),
                getImageData: probe, putImageData: vi.fn(),
            }),
        };
        const target = {
            width: -1, height: -1,
            getContext: () => scenario === "missing-context" ? null : ({
                ...drawProbe, drawImage: vi.fn(),
                getImageData: (_x: number, _y: number, width: number) => {
                    if (width === 1) return probe();
                    if (scenario === "read-error") throw Error("private message");
                    controller.abort();
                    return { data: new Uint8ClampedArray(48) };
                },
            }),
        };
        const createElement = vi.fn().mockReturnValueOnce(source).mockReturnValueOnce(target);
        vi.stubGlobal("document", { createElement });
        const result = transformRaster(frame, request, transparent, controller.signal);
        const expected = { "missing-context": "runtime-unavailable", "read-error": "protocol-failed", "late-abort": "cancelled" };
        expect(result).toEqual({ ok: false, code: expected[scenario], detail: { stage: "transform" } });
        expect(source).toMatchObject({ width: 0, height: 0 });
        expect(target).toMatchObject({ width: 0, height: 0 });
        expect([...frame.rgba]).toEqual([255, 0, 0, 128, 0, 0, 255, 255]);
    });

    it("rejects a backing store that silently drops draws and clears the source canvas", () => {
        const source = {
            width: -1, height: -1,
            getContext: () => ({
                fillRect: vi.fn(), clearRect: vi.fn(), getImageData: () => ({ data: new Uint8ClampedArray(4) }),
            }),
        };
        const createElement = vi.fn(() => source);
        vi.stubGlobal("document", { createElement });
        expect(transformRaster(frame, request, transparent, new AbortController().signal))
            .toEqual({ ok: false, code: "resource-limit", detail: { stage: "transform" } });
        expect(createElement).toHaveBeenCalledTimes(1);
        expect(source).toMatchObject({ width: 0, height: 0 });
    });
});
