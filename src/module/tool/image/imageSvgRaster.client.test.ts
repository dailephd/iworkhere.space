/** @vitest-environment jsdom */
import { expect, it, vi } from "vitest";
import { inspectSafeSvg, rasterizeSafeSvg, readTracedSvgOutput } from "./imageSvgRaster.client";

const signal = new AbortController().signal;
const svg = (content: string, attributes = 'viewBox="-2 -1 40 20"') =>
    new globalThis.Blob(['<svg xmlns="http://www.w3.org/2000/svg" ' + attributes + '>' + content + '</svg>']);

it("I05 canonicalizes detached shapes, comments, fractional geometry and actual vector paths", async () => {
    const original = svg('<title>title</title><g id="identifier" transform="translate(1,2) scale(2)"><path d="M0 0 Q 2 2 4 8 A3 2 0 0 1 6 8 Z" fill="#abc"/></g>');
    const result = await inspectSafeSvg(original, signal);
    if (!result.ok) throw new Error(result.code);
    expect(result.value.geometry).toEqual({ viewBox: [-2, -1, 40, 20] });
    expect(result.value.pathCount).toBe(1);
    expect(await result.value.blob.text()).not.toMatch(/identifier|<title/);
    expect(await readTracedSvgOutput(result.value.blob, signal)).toMatchObject({ ok: true, value: { pathCount: 1, embeddedRaster: false } });
    const intrinsic = await inspectSafeSvg(svg("<rect width='4' height='5'/>", 'width="4px" height="5"'), signal);
    expect(intrinsic).toMatchObject({ ok: true, value: { geometry: { viewBox: [0, 0, 4, 5], intrinsic: { width: 4, height: 5 } } } });
    expect(await readTracedSvgOutput(svg('<path d="M 0 0"/>'), signal)).toMatchObject({ ok: false, code: "verification-failed" });
});

it.each([
    "<path d='L 0 1'/>", "<path d='M 0 0 Z 3'/>", "<path d='M 0 0 A 1 1 0 2 1 2 3'/>",
    "<path d='M 0,,0 L 1 2'/>", "<path d='M 1e999 0 L 1 2'/>", "<g transform='matrix(1 2)'/>",
    "<g transform='translate(3)' fill='var(--color)'/>", "<g style='fill:red'/>", "<text>text</text>",
    "<foreignObject/>", "<filter/>", "<path onload='' d='M 0 0'/>", "<script/>", "<image href='https://example.invalid/image.png'/>",
    "<use href='#x'/>", "<image href='data:image/png;base64,AA=='/>", "<g xmlns='urn:test'/>", "<rect>",
])("I05 rejects unsupported markup %s", async content => {
    expect((await inspectSafeSvg(svg(content), signal)).ok).toBe(false);
});

it("I05 rejects unsupported geometry, DTD, oversized output and preaborted work", async () => {
    for (const attrs of ["", 'viewBox="0 0 0 10"', 'viewBox="0 0 1e999 2"', 'width="10%" height="10"']) {
        expect((await inspectSafeSvg(svg("<rect/>", attrs), signal)).ok).toBe(false);
    }
    const dtd = new Blob(['<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"/>']);
    expect((await inspectSafeSvg(dtd, signal)).ok).toBe(false);
    const create = vi.spyOn(document, "createElement");
    expect(await rasterizeSafeSvg(svg("<rect/>"), { width: 30_000_001, height: 1 }, signal)).toMatchObject({ ok: false, code: "resource-limit" });
    const abort = new AbortController(); abort.abort();
    expect(await rasterizeSafeSvg(svg("<rect/>"), { width: 2, height: 2 }, abort.signal)).toMatchObject({ ok: false, code: "cancelled" });
    expect(create).not.toHaveBeenCalled();
    create.mockRestore();
});

it("I05 rejects over 25 MiB before text parsing", async () => {
    const large = new Blob([new Uint8Array(25 * 1024 * 1024 + 1)]);
    const read = vi.spyOn(large, "arrayBuffer");
    expect(await inspectSafeSvg(large, signal)).toMatchObject({ ok: false, code: "resource-limit" });
    expect(read).not.toHaveBeenCalled();
});

it("I05 bounds a native Canvas allocation failure and revokes the temporary URL on failure and abort", async () => {
    const original = svg("<rect width='4' height='5'/>", 'width="4" height="5"');
    const create = vi.fn(() => "blob:svg-fixture");
    const revoke = vi.fn();
    let waiting!: () => void;
    const entered = vi.fn();
    class DecodedImage {
        naturalWidth = 4;
        naturalHeight = 5;
        decode() { entered(); return new Promise<void>(resolve => { waiting = resolve; }); }
    }
    vi.stubGlobal("Image", DecodedImage);
    vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: revoke });
    const context = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    try {
        const pending = rasterizeSafeSvg(original, { width: 4, height: 5 }, signal);
        await vi.waitFor(() => expect(entered).toHaveBeenCalledTimes(1));
        waiting();
        expect(await pending).toMatchObject({ ok: false, code: "resource-limit" });
        const abort = new AbortController();
        const next = rasterizeSafeSvg(original, { width: 4, height: 5 }, abort.signal);
        await vi.waitFor(() => expect(entered).toHaveBeenCalledTimes(2));
        abort.abort();
        waiting();
        expect(await next).toMatchObject({ ok: false, code: "cancelled" });
        expect(context).toHaveBeenCalledTimes(1);
        expect(revoke.mock.calls).toEqual([["blob:svg-fixture"], ["blob:svg-fixture"]]);
    } finally {
        context.mockRestore();
        vi.unstubAllGlobals();
    }
});
