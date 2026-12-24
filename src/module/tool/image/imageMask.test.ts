import { expect, it } from "vitest";
import { applyMaskStroke, createMaskSession, featherMask, featherMaskWithSignal, mapMaskPoint,
    MASK_HISTORY_BYTES, maskPatchBytes, subjectBounds, undoMaskPatch } from "./imageMask";

function fixture(width: number, height: number, initial = new Uint8Array(width * height).fill(255)) {
    const result = createMaskSession({ sourceId: "photo", width, height,
        sourceRgba: new Uint8ClampedArray(width * height * 4).fill(255), baseMask: initial });
    if (!result.ok) throw new Error(result.code);
    return result.value;
}

it("applies a pixel-center dab, preserves the original mask and undoes only its own patch", () => {
    const session = fixture(4, 4);
    const result = applyMaskStroke(session, [{ x: 0.5, y: 0.5 }], { mode: "erase", radius: 1, softness: 0 });
    expect(result.ok && result.value).toBeTruthy();
    expect(Array.from(session.current)).toEqual([0, 0, 255, 255, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255]);
    expect(session.base.every(value => value === 255)).toBe(true);
    if (!result.ok || !result.value) throw new Error("Missing patch");
    expect(undoMaskPatch(fixture(4, 4), result.value)).toEqual({ ok: false, code: "invalid-option" });
    expect(undoMaskPatch(session, result.value)).toEqual({ ok: true, value: null });
    expect(session.current).toEqual(session.base);
    expect(undoMaskPatch(session, result.value)).toEqual({ ok: false, code: "invalid-option" });
});

it("applies one soft weight and gives collinear paths identical coverage across event densities", () => {
    const first = fixture(8, 4, new Uint8Array(32).fill(200));
    const second = fixture(8, 4, new Uint8Array(32).fill(200));
    const brush = { mode: "erase", radius: 2, softness: 0.5 } as const;
    applyMaskStroke(first, [{ x: 0.5, y: 1 }, { x: 7.5, y: 1 }], brush);
    applyMaskStroke(second, [{ x: 0.5, y: 1 }, { x: 2.5, y: 1 }, { x: 4.5, y: 1 }, { x: 7.5, y: 1 }], brush);
    expect(first.current).toEqual(second.current);
    expect(first.current[2 * 8 + 2]).toBe(100);
});

it("distinguishes restoring the automatic mask from restoring foreground", () => {
    const session = fixture(4, 1, Uint8Array.of(0, 64, 128, 255));
    const points = [{ x: 0.5, y: 0.5 }, { x: 3.5, y: 0.5 }];
    expect(applyMaskStroke(session, points, { mode: "restore-auto", radius: 1, softness: 0 })).toEqual({ ok: true, value: null });
    expect(session.revision).toBe(0);
    applyMaskStroke(session, points, { mode: "restore-foreground", radius: 1, softness: 0 });
    expect([...session.current]).toEqual([255, 255, 255, 255]);
    applyMaskStroke(session, points, { mode: "restore-auto", radius: 1, softness: 0 });
    expect(session.current).toEqual(session.base);
});

it("feathers with clamped edges and gives an exact undo", async () => {
    const session = fixture(1, 3, Uint8Array.of(0, 255, 0));
    const aborted = await featherMaskWithSignal(session, 1, AbortSignal.abort());
    expect(aborted).toEqual({ ok: false, code: "cancelled" });
    expect([...session.current]).toEqual([0, 255, 0]);
    const filtered = featherMask(session, 1);
    expect([...session.current]).toEqual([85, 85, 85]);
    if (!filtered.ok || !filtered.value) throw new Error("Missing patch");
    undoMaskPatch(session, filtered.value);
    expect([...session.current]).toEqual([0, 255, 0]);
});

it("uses the actual visible content rectangle and counts effective alpha one", () => {
    const dimensions = { width: 4, height: 2 };
    const rect = { left: 20, top: 30, width: 200, height: 100 };
    expect(mapMaskPoint({ x: 145, y: 105 }, rect, dimensions)).toEqual({ x: 2.5, y: 1.5 });
    expect(mapMaskPoint({ x: 19, y: 105 }, rect, dimensions)).toBeNull();
    expect(mapMaskPoint({ x: 250, y: 170 }, { left: 0, top: 20, width: 400, height: 200 }, dimensions)).toEqual({ x: 2.5, y: 1.5 });
    const session = fixture(4, 2, Uint8Array.of(0, 0, 0, 0, 0, 1, 0, 0));
    expect(subjectBounds(session)).toEqual({ x: 1, y: 1, width: 1, height: 1 });
    expect(subjectBounds(fixture(1, 1, Uint8Array.of(0)))).toBeNull();
});

it("fits one 12MP patch including its accounting overhead", () => {
    const session = fixture(4000, 3000);
    session.current[0] = 0;
    const result = featherMask(session, 1);
    if (!result.ok || !result.value) throw new Error("Missing patch");
    expect(result.value.before.byteLength).toBe(12_000_000);
    expect(maskPatchBytes(result.value)).toBe(12_000_032);
    expect(maskPatchBytes(result.value)).toBeLessThanOrEqual(MASK_HISTORY_BYTES);
    expect(undoMaskPatch(session, result.value).ok).toBe(true);
    expect(session.current[0]).toBe(0);
});
