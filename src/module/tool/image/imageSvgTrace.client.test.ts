import { afterEach, expect, it, vi } from "vitest";
import { traceRasterToSvg } from "./imageSvgTrace.client";

const frame = { width: 2, height: 1, rgba: Uint8ClampedArray.of(1, 2, 3, 4, 5, 6, 7, 8), color: "srgb-8bit", orientation: "normalized" } as const;
const options = { detail: "balanced", colors: 16, noise: "low", smoothing: "off" } as const;
const workers: FakeWorker[] = [];
class FakeWorker extends EventTarget {
    constructor() { super(); workers.push(this); }
    terminate = vi.fn();
    postMessage = vi.fn();
}

afterEach(() => { vi.unstubAllGlobals(); workers.length = 0; });

it("I05 transfers a copy, ignores a wrong id and terminates exactly once on cancel", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    const abort = new AbortController();
    const trace = traceRasterToSvg(frame, options, abort.signal);
    const worker = workers[0];
    const [request, transfers] = worker.postMessage.mock.calls[0];
    expect(request.rgba).toEqual(frame.rgba);
    expect(transfers).toEqual([request.rgba.buffer]);
    expect(request.rgba.buffer).not.toBe(frame.rgba.buffer);
    worker.dispatchEvent(new MessageEvent("message", { data: { id: 2, kind: "failed", code: "encode-failed" } }));
    expect(worker.terminate).not.toHaveBeenCalled();
    abort.abort();
    worker.dispatchEvent(new MessageEvent("message", { data: { id: 1, kind: "failed", code: "encode-failed" } }));
    expect(await trace).toMatchObject({ ok: false, code: "cancelled" });
    expect(worker.terminate).toHaveBeenCalledTimes(1);
});

it("I05 handles malformed replies and preabort without a new worker", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    const abort = new AbortController();
    const trace = traceRasterToSvg(frame, options, abort.signal);
    workers[0].dispatchEvent(new MessageEvent("message", { data: { id: 1, kind: "traced", svg: [] } }));
    expect(await trace).toMatchObject({ ok: false, code: "protocol-failed" });
    expect(workers[0].terminate).toHaveBeenCalledTimes(1);
    abort.abort();
    expect(await traceRasterToSvg(frame, options, abort.signal)).toMatchObject({ ok: false, code: "cancelled" });
    expect(workers).toHaveLength(1);
});
