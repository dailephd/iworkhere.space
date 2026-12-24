import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { compressAdvancedImage, type AdvancedCompressionOptions } from "./imageCompressorAdvanced.client";
import type { RasterEncodeOptions, RasterFrame } from "./imageRasterCodec.client";

const hooks = vi.hoisted(() => ({ decode: vi.fn(), encode: vi.fn(), read: vi.fn(), transform: vi.fn(), lossless: vi.fn() }));
vi.mock("./imageFile.client", () => ({ decodeImageFile: hooks.decode }));
vi.mock("./imageRasterCodec.client", () => ({ encodeNativeRaster: hooks.encode, readNativeRasterOutput: hooks.read }));
vi.mock("./imageGeometry.client", () => ({ transformRaster: hooks.transform }));
vi.mock("./imagePngLossless.client", () => ({ encodeLosslessPng: hooks.lossless }));

const validPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQg0AD3oDfnfpf5cAAAAASUVORK5CYII=", "base64");
const input = new File([validPng], "fixture.jpeg", { type: "image/jpeg" });
const close = vi.fn();
const canvas = { width: 0, height: 0, getContext: () => ({
    fillRect: vi.fn(), clearRect: vi.fn(), drawImage: vi.fn(),
    getImageData: (_x: number, _y: number, width: number, height: number) => ({
        data: width === 1 && height === 1 ? Uint8ClampedArray.of(0, 0, 0, 255) : new Uint8ClampedArray(width * height * 4),
    }),
}) };
function run(options: AdvancedCompressionOptions, file = input, signal = new AbortController().signal) {
    return compressAdvancedImage({ sourceId: "local", variantId: "example", file, options, signal });
}
function stubOutput(size: (frame: RasterFrame, options: RasterEncodeOptions) => number, fallback: (frame: RasterFrame) => number = () => 70) {
    const facts = new Map<Blob, { kind: "still-raster"; format: string; dimensions: { width: number; height: number } }>();
    hooks.encode.mockImplementation(async (frame: RasterFrame, options: RasterEncodeOptions) => {
        const blob = new Blob([new Uint8Array(size(frame, options))]);
        facts.set(blob, { kind: "still-raster", format: options.format, dimensions: { width: frame.width, height: frame.height } });
        return { ok: true, value: blob };
    });
    hooks.read.mockImplementation(async blob => ({ ok: true, value: facts.get(blob) }));
    hooks.lossless.mockImplementation(async (frame: RasterFrame) => {
        const blob = new Blob([new Uint8Array(fallback(frame))]);
        facts.set(blob, { kind: "still-raster", format: "png", dimensions: { width: frame.width, height: frame.height } });
        return { ok: true, value: blob };
    });
}
beforeEach(() => {
    hooks.decode.mockResolvedValue({ width: 400, height: 200, close });
    vi.stubGlobal("document", { createElement: () => canvas });
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); close.mockReset(); });

it("I10-T02 rejects invalid settings and animated or ambiguous still candidates before native decode", async () => {
    expect(await run({ mode: "quality", format: "webp", quality: 92 })).toMatchObject({ code: "invalid-option" });
    expect(await run({ mode: "quality", format: "png", quality: 80 })).toMatchObject({ code: "invalid-option" });
    expect(await run({ mode: "target", format: "jpeg", maxBytes: 0, qualityFloor: 80, allowResize: false }))
        .toMatchObject({ code: "invalid-option" });
    const animation = Buffer.concat([validPng.subarray(0, 33), Buffer.of(0, 0, 0, 0), Buffer.from("acTL"),
        Buffer.alloc(4), validPng.subarray(33)]);
    expect(await run({ mode: "quality", format: "png", quality: null }, new File([animation], "animated.png")))
        .toMatchObject({ code: "unsupported-representation" });
    expect(await run({ mode: "quality", format: "jpeg", quality: 80 }, new File([validPng.subarray(0, 31)], "truncated.png")))
        .toMatchObject({ code: "unsupported-representation" });
    expect(hooks.decode).not.toHaveBeenCalled();
});

it("I04-T05 verifies exact bytes and actual format/dimensions before returning the first locked match", async () => {
    stubOutput((_, options) => options.format === "webp" && options.quality === 95 ? 100 : 140);
    const result = await run({ mode: "target", format: "webp", maxBytes: 100, qualityFloor: 90, allowResize: false });
    expect(result).toMatchObject({ ok: true, value: { format: "webp", filename: "fixture-compressed.webp",
        sourceId: "local", variantId: "example", byteLength: 100 } });
    expect(hooks.decode).toHaveBeenCalledExactlyOnceWith(input);
    expect(close).toHaveBeenCalledOnce();
    expect(canvas).toMatchObject({ width: 0, height: 0 });
    expect(hooks.encode.mock.calls.map(([, option]) => option)).toEqual([{ format: "webp", quality: 100 }, { format: "webp", quality: 95 }]);
    expect(hooks.read).toHaveBeenCalledTimes(2);
    expect(hooks.transform).not.toHaveBeenCalled();
});

it.each([
    { kind: "still-raster", format: "jpeg", dimensions: { width: 400, height: 200 } },
    { kind: "still-raster", format: "webp", dimensions: { width: 200, height: 400 } },
])("I04-T05 terminally rejects false readback facts %j", async facts => {
    stubOutput(() => 100);
    hooks.read.mockResolvedValueOnce({ ok: true, value: facts });
    expect(await run({ mode: "target", format: "webp", maxBytes: 100, qualityFloor: 95, allowResize: true }))
        .toMatchObject({ code: "verification-failed" });
    expect(hooks.encode).toHaveBeenCalledOnce();
});

it("I04-T04 visits the full-size quality ladder first and transforms the original once at each reduced geometry", async () => {
    hooks.transform.mockImplementation((source, { target }) => ({ ok: true, value: { ...source, ...target } }));
    stubOutput((frame, options) => frame.width === 300 && options.format === "jpeg" && options.quality === 95 ? 100 : 140);
    const result = await run({ mode: "target", format: "jpeg", maxBytes: 100, qualityFloor: 95, allowResize: true });
    expect(hooks.encode.mock.calls.map(([frame, options]) => [frame.width, frame.height, options.quality]))
        .toEqual([[400, 200, 100], [400, 200, 95], [300, 150, 100], [300, 150, 95]]);
    expect(hooks.transform).toHaveBeenCalledOnce();
    expect(hooks.transform.mock.calls[0][0]).toBe(hooks.encode.mock.calls[0][0]);
    expect(hooks.encode.mock.calls[2][0]).toBe(hooks.encode.mock.calls[3][0]);
    expect(hooks.encode.mock.calls[0][1].background).toEqual({ r: 255, g: 255, b: 255 });
    expect(result).toMatchObject({ value: { facts: { dimensions: { width: 300, height: 150 } } } });
});

it("I10-T02 returns only the smallest verified facts when the floored target cannot be met", async () => {
    stubOutput((_, options) => "quality" in options && options.quality === 95 ? 101 : 120);
    expect(await run({ mode: "target", format: "webp", maxBytes: 100, qualityFloor: 95, allowResize: false }))
        .toEqual({ ok: false, code: "target-not-met", detail: { stage: "encode", reason: "smallest-verified-candidate",
            observedBytes: 101, dimensions: { width: 400, height: 200 }, limitBytes: 100 } });
});

it("I04-T06 discards a delayed encode after abort and never reads or starts another candidate", async () => {
    const controller = new AbortController();
    const entered = Promise.withResolvers<void>();
    const pending = Promise.withResolvers<unknown>();
    hooks.encode.mockImplementationOnce(() => { entered.resolve(); return pending.promise; });
    const result = run({ mode: "target", format: "png", maxBytes: 1, qualityFloor: null, allowResize: true }, input, controller.signal);
    await entered.promise;
    controller.abort();
    pending.resolve({ ok: true, value: new Blob(["x"]) });
    expect(await result).toEqual({ ok: false, code: "cancelled" });
    expect(hooks.encode).toHaveBeenCalledOnce();
    expect(hooks.read).not.toHaveBeenCalled();
});

it("admits AVIF only as a compare candidate and reports an unavailable worker before decoding", async () => {
    const request = { sourceId: "local", variantId: "avif", file: input, signal: new AbortController().signal };
    vi.stubGlobal("Worker", undefined);
    expect(await compressAdvancedImage({ ...request, options: { mode: "compare", format: "avif", quality: 80 } }))
        .toMatchObject({ ok: false, code: "runtime-unavailable" });
    expect(await compressAdvancedImage({ ...request, variantId: "batch", options: { mode: "compare", format: "avif", quality: 80 } }))
        .toMatchObject({ ok: false, code: "invalid-option" });
    expect(await compressAdvancedImage({ ...request, options: { mode: "compare", format: "avif", quality: 81 } }))
        .toMatchObject({ ok: false, code: "invalid-option" });
    expect(hooks.decode).not.toHaveBeenCalled();
});

it("rejects an AVIF comparison over the measured axes before allocating its pixel buffer", async () => {
    vi.stubGlobal("Worker", vi.fn());
    vi.stubGlobal("createImageBitmap", vi.fn());
    const createCanvas = vi.fn(() => canvas);
    vi.stubGlobal("document", { createElement: createCanvas });
    hooks.decode.mockResolvedValueOnce({ width: 1921, height: 1080, close });
    expect(await compressAdvancedImage({ sourceId: "local", variantId: "avif", file: input,
        options: { mode: "compare", format: "avif", quality: 80 }, signal: new AbortController().signal,
    })).toMatchObject({ ok: false, code: "resource-limit" });
    expect(createCanvas).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
});

const pngTarget = { mode: "target", format: "png", maxBytes: 100, qualityFloor: null, allowResize: false } as const;

it("R13-P03 stops at a fitting native candidate and keeps unset and unchecked native-only", async () => {
    stubOutput(() => 100);
    const native = await run({ ...pngTarget, losslessPngFallback: true });
    expect(native).toMatchObject({ ok: true, value: { byteLength: 100 } });
    expect(native.ok && native.value).not.toHaveProperty("losslessPng");
    stubOutput(() => 101);
    for (const options of [pngTarget, { ...pngTarget, losslessPngFallback: false }]) {
        expect(await run(options)).toMatchObject({ code: "target-not-met", detail: { observedBytes: 101 } });
    }
    expect(hooks.encode.mock.calls.map(([, options]) => options)).toEqual(Array(3).fill({ format: "png" }));
    expect(hooks.lossless).not.toHaveBeenCalled();
});

it("R13-P03 accepts a verified exact-cap fallback at the same frame", async () => {
    stubOutput(() => 125, () => 100);
    expect(await run({ ...pngTarget, losslessPngFallback: true, allowResize: true }))
        .toMatchObject({ ok: true, value: { byteLength: 100, losslessPng: true, facts: { dimensions: { width: 400, height: 200 } } } });
    expect(hooks.encode).toHaveBeenCalledOnce();
    expect(hooks.lossless).toHaveBeenCalledOnce();
    expect(hooks.lossless.mock.calls[0][0]).toBe(hooks.encode.mock.calls[0][0]);
    expect(hooks.encode.mock.invocationCallOrder[0]).toBeLessThan(hooks.lossless.mock.invocationCallOrder[0]);
    expect(hooks.read).toHaveBeenCalledTimes(2);
    expect(hooks.transform).not.toHaveBeenCalled();
    expect(await run({ ...pngTarget, qualityFloor: 80, losslessPngFallback: true })).toMatchObject({ code: "invalid-option" });
});

it("R13-P03 visits only authorized geometry and retains the first equal smallest facts", async () => {
    stubOutput(frame => frame.width === 400 ? 130 : 110, frame => frame.width === 400 ? 110 : 140);
    hooks.transform.mockImplementation((source, { target }) => ({ ok: true, value: { ...source, ...target } }));
    expect(await run({ ...pngTarget, losslessPngFallback: true, allowResize: true }))
        .toMatchObject({ code: "target-not-met", detail: { observedBytes: 110, dimensions: { width: 400, height: 200 } } });
    const order = [...hooks.encode.mock.calls.map(([frame], i) => [hooks.encode.mock.invocationCallOrder[i], "native", frame.width]),
        ...hooks.lossless.mock.calls.map(([frame], i) => [hooks.lossless.mock.invocationCallOrder[i], "fallback", frame.width])];
    expect(order.sort((a, b) => Number(a[0]) - Number(b[0])).map(([, ...facts]) => facts)).toEqual(
        [400, 300, 200, 140, 100].flatMap(width => [["native", width], ["fallback", width]]));
    expect(hooks.read).toHaveBeenCalledTimes(10);
});

it.each(["verification-failed", "runtime-unavailable", "resource-limit", "cancelled"])(
    "R13-P03 stops after a fallback %s without asserting target impossibility", async code => {
        const controller = new AbortController();
        stubOutput(() => 125);
        hooks.lossless.mockImplementationOnce(async () => {
            if (code === "cancelled") controller.abort();
            return { ok: false, code };
        });
        expect(await run({ ...pngTarget, allowResize: true, losslessPngFallback: true }, input, controller.signal)).toMatchObject({ code });
        expect(hooks.encode).toHaveBeenCalledOnce();
        expect(hooks.lossless).toHaveBeenCalledOnce();
        expect(hooks.transform).not.toHaveBeenCalled();
    },
);
