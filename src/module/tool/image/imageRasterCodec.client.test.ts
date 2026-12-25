import { afterEach, describe, expect, it, vi } from "vitest";
import { encodeNativeRaster, encodeNativeResizerRaster, readNativeRasterOutput, type RasterEncodeOptions, type RasterFrame } from "./imageRasterCodec.client";

const frame: RasterFrame = {
    width: 2, height: 1, color: "srgb-8bit", orientation: "normalized",
    rgba: new Uint8ClampedArray([255, 0, 0, 128, 0, 0, 255, 255]),
};
const png = new Blob([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)], { type: "image/png" });
const jpeg = new Blob([Uint8Array.of(255, 216, 255)], { type: "image/jpeg" });

function canvasDouble(toBlob = vi.fn()) {
    return {
        width: -1, height: -1, toBlob,
        getContext: () => ({
            createImageData: () => ({ data: new Uint8ClampedArray(8) }),
            putImageData: vi.fn(), fillRect: vi.fn(), drawImage: vi.fn(),
        }),
    };
}

afterEach(() => vi.unstubAllGlobals());

it("I09-T05 Resizer passes exactly 0.92 for JPEG/WebP and no PNG quality", async () => {
    const webp = new Blob([Buffer.from("RIFFxxxxWEBP")], { type: "image/webp" });
    for (const [format, blob, expected] of [
        ["jpeg", jpeg, ["image/jpeg", 0.92]], ["webp", webp, ["image/webp", 0.92]], ["png", png, ["image/png"]],
    ] as const) {
        const toBlob = vi.fn((callback: BlobCallback) => callback(blob));
        vi.stubGlobal("document", { createElement: () => canvasDouble(toBlob) });
        expect(await encodeNativeResizerRaster(frame, format, new AbortController().signal)).toEqual({ ok: true, value: blob });
        expect(toBlob.mock.calls[0]).toEqual([expect.any(Function), ...expected]);
    }
    expect(await encodeNativeRaster(frame, { format: "webp", quality: 92 }, new AbortController().signal))
        .toMatchObject({ ok: false, code: "invalid-option" });
});

describe("I07a-T02 native encode rejection", () => {
    it.each([
        [{ format: "webp", quality: 9 }, "invalid-option"],
        [{ format: "jpeg", quality: 91, background: { r: 255, g: 255, b: 255 } }, "invalid-option"],
        [{ format: "webp", quality: NaN }, "invalid-option"],
        [{ format: "jpeg", quality: 90, background: { r: 1.2, g: 0, b: 0 } }, "invalid-option"],
        [{ format: "avif", quality: 90 }, "unsupported-format"],
        [{ format: "bmp", variant: "rgb24" }, "unsupported-format"],
    ] satisfies [RasterEncodeOptions, string][])("rejects %j without allocating", async (options, code) => {
        const createElement = vi.fn();
        vi.stubGlobal("document", { createElement });
        expect(await encodeNativeRaster(frame, options, new AbortController().signal)).toMatchObject({ ok: false, code });
        expect(createElement).not.toHaveBeenCalled();
    });

    it("rejects malformed, detached and oversized frames before allocating", async () => {
        const createElement = vi.fn();
        vi.stubGlobal("document", { createElement });
        const detached = new Uint8ClampedArray(8);
        structuredClone(detached, { transfer: [detached.buffer] });
        for (const input of [{ ...frame, height: NaN }, { ...frame, rgba: detached }]) {
            expect(await encodeNativeRaster(input, { format: "png" }, new AbortController().signal))
                .toMatchObject({ ok: false, code: "protocol-failed" });
        }
        expect(await encodeNativeRaster({ ...frame, width: 6001, height: 5000 }, { format: "png" }, new AbortController().signal))
            .toMatchObject({ ok: false, code: "resource-limit" });
        expect(createElement).not.toHaveBeenCalled();
    });

    it.each([null, new Blob([], { type: "image/png" }), jpeg, new Blob([jpeg], { type: "image/png" })])(
        "rejects null, empty, wrong MIME and disguised bytes and releases Canvas", async blob => {
            const native = canvasDouble(vi.fn((callback: BlobCallback) => callback(blob)));
            vi.stubGlobal("document", { createElement: () => native });
            expect(await encodeNativeRaster(frame, { format: "png" }, new AbortController().signal))
                .toEqual({ ok: false, code: "encode-failed", detail: { stage: "encode" } });
            expect(native).toMatchObject({ width: 0, height: 0 });
            expect(native.toBlob.mock.calls[0]).toEqual([expect.any(Function), "image/png"]);
        },
    );
});

describe("I02b-T04/I07a native callback and readback failure doubles", () => {
    it("does not allocate or decode when already aborted", async () => {
        const controller = new AbortController();
        controller.abort();
        const createElement = vi.fn();
        const decode = vi.fn();
        vi.stubGlobal("document", { createElement });
        vi.stubGlobal("createImageBitmap", decode);
        expect(await encodeNativeRaster(frame, { format: "png" }, controller.signal)).toMatchObject({ code: "cancelled" });
        expect(await readNativeRasterOutput(png, controller.signal)).toMatchObject({ code: "cancelled" });
        expect(createElement).not.toHaveBeenCalled();
        expect(decode).not.toHaveBeenCalled();
    });

    it("drops a late JPEG callback and clears both canvases", async () => {
        const controller = new AbortController();
        const source = canvasDouble();
        const flattened = canvasDouble(vi.fn<(callback: BlobCallback) => void>());
        vi.stubGlobal("document", { createElement: vi.fn().mockReturnValueOnce(source).mockReturnValueOnce(flattened) });
        const operation = encodeNativeRaster(frame, { format: "jpeg", quality: 90, background: { r: 1, g: 2, b: 3 } },
            controller.signal);
        const call = flattened.toBlob.mock.calls[0];
        expect(call).toEqual([expect.any(Function), "image/jpeg", 0.9]);
        controller.abort();
        call[0](jpeg);
        expect(await operation).toEqual({ ok: false, code: "cancelled", detail: { stage: "encode" } });
        expect(source).toMatchObject({ width: 0, height: 0 });
        expect(flattened).toMatchObject({ width: 0, height: 0 });
        expect([...frame.rgba]).toEqual([255, 0, 0, 128, 0, 0, 255, 255]);
    });

    it("closes bitmaps returned after cancellation or with invalid dimensions", async () => {
        for (const abort of [true, false]) {
            const controller = new AbortController();
            const close = vi.fn();
            vi.stubGlobal("createImageBitmap", vi.fn(async () => {
                if (abort) controller.abort();
                return { width: abort ? 2 : 0, height: 1, close };
            }));
            expect(await readNativeRasterOutput(png, controller.signal))
                .toMatchObject({ ok: false, code: abort ? "cancelled" : "verification-failed" });
            expect(close).toHaveBeenCalledTimes(1);
        }
    });

    it("bounds thrown errors and rejects unknown content without decoding", async () => {
        vi.stubGlobal("document", { createElement: () => { throw Error("private allocation message"); } });
        expect(await encodeNativeRaster(frame, { format: "png" }, new AbortController().signal))
            .toEqual({ ok: false, code: "encode-failed", detail: { stage: "encode" } });
        const decode = vi.fn(async () => { throw Error("private decode message"); });
        vi.stubGlobal("createImageBitmap", decode);
        const { signal } = new AbortController();
        expect(await readNativeRasterOutput(new Blob(["not an image"]), signal)).toMatchObject({ code: "unsupported-format" });
        expect(decode).not.toHaveBeenCalled();
        expect(await readNativeRasterOutput(png, signal)).toEqual({ ok: false, code: "decode-failed", detail: { stage: "verify" } });
    });
});
