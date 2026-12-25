import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { encodeLosslessPng } from "./imagePngLossless.client";
import { PNG_LOSSLESS_PROTOCOL, type PngLosslessRequest } from "./imagePngLossless.workerType";
import type { RasterFrame } from "./imageRasterCodec.client";

const pngBytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQg0AD3oDfnfpf5cAAAAASUVORK5CYII=", "base64");
const pixels = Uint8ClampedArray.of(240, 40, 12, 255, 24, 128, 232, 128);
const frame: RasterFrame = { width: 2, height: 1, rgba: pixels, color: "srgb-8bit", orientation: "normalized" };
const header = { protocol: PNG_LOSSLESS_PROTOCOL, id: 1 };
const closeBitmap = vi.fn();
const createBitmap = vi.fn();
const canvases: { width: number; height: number }[] = [];
let observed = pixels;

function canvas() {
    const instance = {
        width: 0, height: 0,
        getContext() {
            let current = Uint8ClampedArray.of();
            return {
                fillRect() {}, clearRect() {},
                createImageData: () => ({ data: new Uint8ClampedArray(8) }),
                putImageData: (image: ImageData) => { current = image.data; },
                drawImage: () => { current = observed; },
                getImageData: (_x: number, _y: number, width: number) => ({
                    data: width === 1 ? Uint8ClampedArray.of(0, 0, 0, 255) : current.slice(),
                }),
            };
        },
    };
    canvases.push(instance);
    return instance;
}

class TestWorker {
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onmessageerror: (() => void) | null = null;
    onerror: (() => void) | null = null;
    terminate = vi.fn();
    postMessage = vi.fn((request: PngLosslessRequest, transfer: ArrayBuffer[]) => {
        const copy = structuredClone(request, { transfer });
        expect(copy.rgba.byteLength).toBe(8);
        expect(request.rgba.byteLength).toBe(0);
    });
}

let worker: TestWorker;
const start = vi.fn();
beforeEach(() => {
    worker = new TestWorker();
    start.mockReset().mockImplementation(function () { return worker; });
    closeBitmap.mockClear();
    createBitmap.mockReset().mockResolvedValue({ width: 2, height: 1, close: closeBitmap });
    vi.stubGlobal("Worker", start);
    vi.stubGlobal("document", { createElement: canvas });
    vi.stubGlobal("createImageBitmap", createBitmap);
    observed = pixels;
    canvases.length = 0;
});
afterEach(() => vi.unstubAllGlobals());

it("R13-P01 preabort and invalid input never start a worker", async () => {
    await expect(encodeLosslessPng(frame, AbortSignal.abort())).resolves.toMatchObject({ code: "cancelled" });
    await expect(encodeLosslessPng({ ...frame, rgba: new Uint8ClampedArray(7) }, new AbortController().signal))
        .resolves.toMatchObject({ code: "invalid-option" });
    await expect(encodeLosslessPng({ ...frame, width: 6001, height: 5000 }, new AbortController().signal))
        .resolves.toMatchObject({ code: "resource-limit" });
    expect(start).not.toHaveBeenCalled();
});

it("R13-P01 transfers the owned copy and verifies pixel equality with a fresh reference", async () => {
    const signal = new AbortController().signal;
    const png = new Blob([pngBytes], { type: "image/png" });
    const result = encodeLosslessPng(frame, signal);
    worker.onmessage!({ data: { ...header, type: "result", png } });
    expect(await result).toEqual({ ok: true, value: png });
    expect(pixels).toEqual(Uint8ClampedArray.of(240, 40, 12, 255, 24, 128, 232, 128));
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(closeBitmap).toHaveBeenCalledOnce();
    expect(canvases).toHaveLength(3);
    expect(canvases.every(item => item.width === 0 && item.height === 0)).toBe(true);
});

it.each(["mime", "signature", "pixels"])("R13-P01 refuses wrong %s", async mismatch => {
    const bytes = Buffer.from(pngBytes);
    if (mismatch === "signature") bytes[0] = 0;
    if (mismatch === "pixels") observed = Uint8ClampedArray.of(240, 40, 12, 255, 24, 127, 232, 128);
    const png = new Blob([bytes], { type: mismatch === "mime" ? "image/jpeg" : "image/png" });
    const result = encodeLosslessPng(frame, new AbortController().signal);
    worker.onmessage!({ data: { ...header, type: "result", png } });
    expect(await result).toMatchObject({ code: "verification-failed" });
    expect(worker.terminate).toHaveBeenCalledOnce();
});

it("R13-P01 cancels the current worker once and ignores a late response", async () => {
    const controller = new AbortController();
    const result = encodeLosslessPng(frame, controller.signal);
    const late = worker.onmessage!;
    controller.abort();
    late({ data: { ...header, type: "result", png: new Blob([pngBytes], { type: "image/png" }) } });
    expect(await result).toMatchObject({ code: "cancelled" });
    expect(worker).toMatchObject({ onmessage: null, onmessageerror: null, onerror: null });
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(createBitmap).not.toHaveBeenCalled();
});

it.each(["startup", "runtime", "message", "wrong-id"])("R13-P01 bounds %s failure", async failure => {
    if (failure === "startup") start.mockImplementation(function () { throw new Error(); });
    const result = encodeLosslessPng(frame, new AbortController().signal);
    if (failure === "runtime") worker.onerror!();
    if (failure === "message") worker.onmessageerror!();
    if (failure === "wrong-id") worker.onmessage!({ data: { ...header, id: 2, type: "failed", code: "encode-failed" } });
    expect(await result).toMatchObject({ code: ["startup", "runtime"].includes(failure) ? "runtime-unavailable" : "protocol-failed" });
    expect(worker.terminate).toHaveBeenCalledTimes(failure === "startup" ? 0 : 1);
});
