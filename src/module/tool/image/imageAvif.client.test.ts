import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeAvifRaster, encodeAvifRaster, inspectAvifSource, readAvifOutput } from "./imageAvif.client";
import type { RasterFrame } from "./imageRasterCodec.client";

const settings = { format: "avif", quality: 90 } as const;
const frame: RasterFrame = { width: 2, height: 1, color: "srgb-8bit", orientation: "normalized", rgba: new Uint8ClampedArray(8) };

class TestWorker {
    static latest: TestWorker;
    onmessage: ((event: { data: unknown }) => void) | null = null;
    postMessage = vi.fn();
    terminate = vi.fn();
    constructor() { TestWorker.latest = this; }
}

function runtime() {
    vi.stubGlobal("document", {});
    vi.stubGlobal("createImageBitmap", vi.fn());
    vi.stubGlobal("Worker", TestWorker);
}

afterEach(() => vi.unstubAllGlobals());

describe("AVIF adapter lifecycle", () => {
    it("rejects preabort, unsupported runtime and invalid source/output without decode", async () => {
        runtime();
        vi.stubGlobal("Worker", undefined);
        expect(await encodeAvifRaster(frame, settings, AbortSignal.abort())).toMatchObject({ ok: false, code: "cancelled" });
        expect(await encodeAvifRaster(frame, settings, new AbortController().signal)).toMatchObject({ ok: false, code: "runtime-unavailable" });
        const signal = new AbortController().signal;
        expect((await inspectAvifSource(new File(["not AVIF"], "renamed.avif"), signal)).ok).toBe(false);
        expect((await readAvifOutput(new Blob(["not AVIF"], { type: "image/avif" }), signal)).ok).toBe(false);
        expect(await readAvifOutput(new Blob(["x"], { type: "image/png" }), signal)).toMatchObject({ ok: false, code: "verification-failed" });
        expect(createImageBitmap).not.toHaveBeenCalled();
    });

    it("copies the caller frame, aborts once, ignores late replies, and starts a fresh job", async () => {
        runtime();
        const controller = new AbortController();
        const cancelled = encodeAvifRaster(frame, settings, controller.signal);
        const worker = TestWorker.latest;
        const late = worker.onmessage!;
        const [request, transfer] = worker.postMessage.mock.calls[0];
        expect(request.rgba).not.toBe(frame.rgba.buffer);
        expect(transfer).toEqual([request.rgba]);
        controller.abort();
        late({ data: { id: 1, type: "result", bytes: new ArrayBuffer(3) } });
        expect(await cancelled).toMatchObject({ ok: false, code: "cancelled" });
        expect(worker.terminate).toHaveBeenCalledOnce();
        const retry = encodeAvifRaster(frame, settings, new AbortController().signal);
        const fresh = TestWorker.latest;
        const terminal = fresh.onmessage!;
        terminal({ data: { id: 1, type: "result", bytes: new ArrayBuffer(3) } });
        terminal({ data: { id: 1, type: "failed", code: "encode-failed" } });
        expect(await retry).toMatchObject({ ok: true, value: { size: 3 } });
        expect(fresh.terminate).toHaveBeenCalledOnce();
    });

    it("terminates on a terminal packet for the wrong request", async () => {
        runtime();
        const pending = encodeAvifRaster(frame, settings, new AbortController().signal);
        TestWorker.latest.onmessage!({ data: { id: 2, type: "result", bytes: new ArrayBuffer(3) } });
        expect(await pending).toMatchObject({ ok: false, code: "protocol-failed" });
        expect(TestWorker.latest.terminate).toHaveBeenCalledOnce();
    });
});


it("checks the bound descriptor and the decoded dimensions before using a canvas", async () => {
    runtime();
    const bytes = Buffer.from("AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAAA+gABAAAAAAAAAE8AAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAEAAAAAgAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAABXbWRhdBIACgk4FT/7SAhoNIAyQBECI1KAAPIAAO4hLiwn3xg0Io6yY05LyaluY/7nX+uO5hreli2zpN+hebVkqKcsQDXNUNibEtMy8kQOIUOSMsA=", "base64");
    const file = new File([bytes], "misleading.webp", { type: "image/webp" });
    const signal = new AbortController().signal;
    const descriptor = { sourceId: "local", kind: "still-raster", format: "avif", byteLength: file.size,
        dimensions: { width: 64, height: 32 }, alpha: "absent", orientation: "normalized", warnings: [] } as const;
    const createCanvas = vi.fn();
    vi.stubGlobal("document", { createElement: createCanvas });
    const close = vi.fn();
    const native = vi.fn().mockResolvedValue({ width: 32, height: 64, close });
    vi.stubGlobal("createImageBitmap", native);
    expect(await decodeAvifRaster({ file, descriptor: { ...descriptor, byteLength: file.size - 1 }, signal }))
        .toMatchObject({ ok: false, code: "invalid-source" });
    expect(await decodeAvifRaster({ file, descriptor: { ...descriptor, dimensions: { width: 1, height: 1 } }, signal }))
        .toMatchObject({ ok: false, code: "invalid-source" });
    expect(native).not.toHaveBeenCalled();
    expect(await decodeAvifRaster({ file, descriptor, signal })).toMatchObject({ ok: false, code: "invalid-source" });
    expect(native).toHaveBeenCalledExactlyOnceWith(file);
    expect(close).toHaveBeenCalledOnce();
    expect(createCanvas).not.toHaveBeenCalled();
});
