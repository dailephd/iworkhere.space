import { expect, it } from "vitest";
import { planCutoutFrame, renderCutout } from "./imageComposition.client";
import type { MaskSession } from "./imageMask";

const signal = new AbortController().signal;
function session(width: number, height: number, samples: number[], alpha: number[]): MaskSession {
    return { sourceId: "photo", width, height, sourceRgba: new Uint8ClampedArray(samples),
        base: new Uint8Array(alpha), current: new Uint8Array(alpha), revision: 0 };
}

it("composes source alpha exactly once while preserving transparent source RGB", async () => {
    const source = session(3, 1, [200, 100, 50, 128, 200, 100, 50, 128, 17, 19, 23, 128], [128, 255, 0]);
    const render = (kind: "transparent" | "solid") => renderCutout(source, {
        framing: { kind: "source" }, background: kind === "solid" ? { kind, rgb: [0, 0, 255] } : { kind },
    }, signal);
    const transparent = await render("transparent");
    expect(transparent.ok && [...transparent.value.rgba]).toEqual([200, 100, 50, 64, 200, 100, 50, 128, 17, 19, 23, 0]);
    const opaque = await render("solid");
    expect(opaque.ok && [...opaque.value.rgba]).toEqual([50, 25, 204, 255, 100, 50, 152, 255, 0, 0, 255, 255]);
    expect([...source.sourceRgba]).toEqual([200, 100, 50, 128, 200, 100, 50, 128, 17, 19, 23, 128]);
});

it("fits and centers exact subject dimensions with margin and allowed upscale", () => {
    const source = session(4, 2, Array(32).fill(255), Array(8).fill(255));
    const framing = { kind: "box", width: 100, height: 100, margin: 0, allowUpscale: true } as const;
    expect(planCutoutFrame(source, framing)).toMatchObject({ value: { destination: { x: 0, y: 25, width: 100, height: 50 } } });
    expect(planCutoutFrame(source, { ...framing, margin: 0.1 })).toMatchObject({ value: { destination: { x: 10, y: 30, width: 80, height: 40 } } });
    expect(planCutoutFrame(source, { ...framing, allowUpscale: false })).toMatchObject({ value: { destination: { x: 48, y: 49, width: 4, height: 2 } } });
    expect(planCutoutFrame(source, { ...framing, width: 8193 })).toEqual({ ok: false, code: "resource-limit" });
    source.current.fill(0);
    expect(planCutoutFrame(source, framing)).toEqual({ ok: false, code: "no-object" });
});

it("resamples foreground by effective premultiplied alpha without a transparent color fringe", async () => {
    const source = session(2, 1, [255, 0, 0, 255, 0, 0, 255, 255], [255, 1]);
    const result = await renderCutout(source, { background: { kind: "transparent" },
        framing: { kind: "box", width: 3, height: 2, margin: 0, allowUpscale: true } }, signal);
    expect(result.ok && [...result.value.rgba.slice(4, 8)]).toEqual([254, 0, 1, 128]);
});
