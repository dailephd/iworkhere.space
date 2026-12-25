import { afterEach, expect, it, vi } from "vitest";
import { resizeImageVariants, type ResizerVariantRequest } from "./imageResizerVariants.client";

const calls = vi.hoisted(() => ({ decode: vi.fn(), transform: vi.fn(), encode: vi.fn(), read: vi.fn() }));
vi.mock("./imageFile.client", () => ({ decodeImageFile: calls.decode }));
vi.mock("./imageGeometry.client", () => ({ transformRaster: calls.transform }));
vi.mock("./imageRasterCodec.client", () => ({ encodeNativeResizerRaster: calls.encode, readNativeRasterOutput: calls.read }));

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQg0AD3oDfnfpf5cAAAAASUVORK5CYII=", "base64");
const makeRequest = (file = new File([png], "misleading.jpg", { type: "image/jpeg" })): ResizerVariantRequest => ({
    sourceId: "source-id", file, format: "png", signal: new AbortController().signal, variants: [
        { id: "first", geometry: { mode: "fit", target: { width: 2, height: 2 }, noUpscale: false }, fill: { kind: "transparent" } },
        { id: "second", geometry: { mode: "resize", target: { width: 2, height: 1 }, noUpscale: false }, fill: { kind: "transparent" } },
    ],
});

afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

it("I09-T06 rejects animation, MPF, disguised format and malformed bounds before native decode", async () => {
    const animation = Buffer.concat([png.subarray(0, 33), Buffer.of(0, 0, 0, 0), Buffer.from("acTL"),
        Buffer.alloc(4), png.subarray(33)]);
    expect(await resizeImageVariants(makeRequest(new File([animation], "anim.png")))).toMatchObject({ code: "unsupported-representation" });
    const animatedWebp = new File([Buffer.from("RIFF\x16\x00\x00\x00WEBPVP8X\x0a\x00\x00\x00\x02\x00\x00\x00\x00\x00\x00\x00\x00\x00", "latin1")], "anim.webp");
    expect(await resizeImageVariants({ ...makeRequest(animatedWebp), format: "webp" })).toMatchObject({ code: "unsupported-representation" });
    const mpf = new File([Buffer.of(255, 216, 255, 226, 0, 6, 77, 80, 70, 0, 255, 217)], "mp.jpg");
    expect(await resizeImageVariants({ ...makeRequest(mpf), format: "jpeg" })).toMatchObject({ code: "unsupported-representation" });
    expect(await resizeImageVariants(makeRequest(mpf))).toMatchObject({ code: "invalid-source" });
    expect(await resizeImageVariants(makeRequest(new File([png.subarray(0, 45)], "truncated.png"))))
        .toMatchObject({ code: "unsupported-representation" });
    expect(calls.decode).not.toHaveBeenCalled();
});

it("I09-T02 rejects unattainable geometry before source Canvas allocation", async () => {
    const close = vi.fn();
    calls.decode.mockResolvedValue({ width: 2, height: 1, close });
    const createElement = vi.fn();
    vi.stubGlobal("document", { createElement });
    const req = makeRequest();
    const variant = { ...req.variants[0], geometry: { mode: "crop", target: { width: 2, height: 2 }, noUpscale: true } as const };
    expect(await resizeImageVariants({ ...req, variants: [variant] })).toMatchObject({ ok: false, code: "invalid-option" });
    expect(createElement).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
    expect(calls.transform).not.toHaveBeenCalled();
});

it("I09-T03 binds one decoded File to both variants and verifies actual fitted dimensions and names", async () => {
    const bitmapClose = vi.fn();
    calls.decode.mockResolvedValue({ width: 2, height: 1, close: bitmapClose });
    const canvas = { width: 2, height: 1, getContext: () => ({ fillRect: vi.fn(), clearRect: vi.fn(), drawImage: vi.fn(),
        getImageData: (_x: number, _y: number, w: number) => ({ data: w === 1 ? Uint8ClampedArray.of(0, 0, 0, 255) : new Uint8ClampedArray(8) }),
    }) };
    vi.stubGlobal("document", { createElement: () => canvas });
    calls.transform.mockImplementation(frame => ({ ok: true, value: frame }));
    calls.encode.mockResolvedValue({ ok: true, value: new Blob([png], { type: "image/png" }) });
    calls.read.mockResolvedValue({ ok: true, value: { kind: "still-raster", format: "png", dimensions: { width: 2, height: 1 } } });
    const req = makeRequest();
    const result = await resizeImageVariants(req);
    expect(calls.decode).toHaveBeenCalledExactlyOnceWith(req.file);
    expect(bitmapClose).toHaveBeenCalledOnce();
    expect(canvas).toMatchObject({ width: 0, height: 0 });
    expect(result).toMatchObject({ ok: true, value: { status: "completed", retainedBytes: png.length * 2, items: [
        { outcome: { value: { sourceId: "source-id", variantId: "first", filename: "misleading-2x1.png" } } },
        { outcome: { value: { sourceId: "source-id", variantId: "second", filename: "misleading-2x1-2.png" } } },
    ] } });
});
