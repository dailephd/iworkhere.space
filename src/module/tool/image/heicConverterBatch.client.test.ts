import { beforeEach, expect, it, vi } from "vitest";
import { convertHeicBatch, type HeicBatchSource } from "./heicConverterBatch.client";
import type { HeicPhotoRequest } from "./heicConverter.workerType";

const worker = vi.hoisted(() => ({ inspect: vi.fn(), photo: vi.fn(), readback: vi.fn() }));
vi.mock("./heicConverter.client", () => ({ startHeicOperation: worker.inspect, startHeicPhotoOperation: worker.photo }));
vi.mock("./imageRasterCodec.client", () => ({ readNativeRasterOutput: worker.readback }));

beforeEach(() => { vi.resetAllMocks(); });

const signal = new AbortController().signal;
const options = { target: "png" } as const;
const source = (sourceId: string, bytes = 1): HeicBatchSource => ({ sourceId, file: new File([new Uint8Array(bytes)], "same.heic") });

it("rejects invalid, aborted and over-budget requests before worker startup", async () => {
    const input = source("photo");
    const result = (sources: HeicBatchSource[]) => convertHeicBatch({ sources, options, signal });
    await expect(result([])).resolves.toMatchObject({ code: "invalid-option" });
    await expect(result([input, input])).resolves.toMatchObject({ code: "invalid-source" });
    await expect(result(Array.from({ length: 21 }, (_, index) => source(String(index))))).resolves.toMatchObject({ code: "resource-limit" });
    await expect(result([source("large", 26_214_400), input])).resolves.toMatchObject({ code: "resource-limit" });
    await expect(convertHeicBatch({ sources: [input], options, signal: AbortSignal.abort() })).resolves.toMatchObject({ code: "cancelled" });
    expect(worker.inspect).not.toHaveBeenCalled();
    expect(worker.photo).not.toHaveBeenCalled();
});

it("admits the exact aggregate and queue limits and isolates empty sources", async () => {
    worker.inspect.mockImplementation(() => { throw new Error("worker unavailable"); });
    const sources = [source("large", 26_214_400), ...Array.from({ length: 19 }, (_, index) => source(String(index), 0))];
    const result = await convertHeicBatch({ sources, options, signal });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.code);
    expect(result.value.items).toHaveLength(20);
    expect(result.value.items.map(item => item.id)).toEqual(sources.map(item => item.sourceId));
    expect(result.value.items[1].outcome).toEqual({ ok: false, code: "invalid-source" });
    expect(worker.inspect).toHaveBeenCalledOnce();
    expect(worker.photo).not.toHaveBeenCalled();
});

it("checks native readback and retains exactly 25 MiB while refusing another byte", async () => {
    const dimensions = { width: 2, height: 1 };
    worker.inspect.mockImplementation(() => ({
        promise: Promise.resolve({ status: "inspected", sourceWidth: 2, sourceHeight: 1 }), cancel: vi.fn(),
    }));
    worker.photo.mockImplementation((request: HeicPhotoRequest) => ({
        promise: Promise.resolve({
            protocol: request.protocol, sourceId: request.sourceId, id: request.id, status: "converted",
            selection: request.selection, sourceWidth: 2, sourceHeight: 1,
            blob: new Blob([new Uint8Array(request.sourceId === "full" ? 26_214_400 : 1)], { type: "image/png" }),
        }),
        cancel: vi.fn(),
    }));
    worker.readback.mockResolvedValueOnce({ ok: true, value: { kind: "still-raster", format: "jpeg", dimensions } });
    worker.readback.mockResolvedValue({ ok: true, value: { kind: "still-raster", format: "png", dimensions } });
    const result = await convertHeicBatch({ sources: ["wrong", "full", "extra"].map(id => source(id)), options, signal });
    expect(result).toMatchObject({ ok: true, value: { status: "partial", retainedBytes: 26_214_400, items: [
        { id: "wrong", outcome: { code: "verification-failed" } },
        { id: "full", outcome: { ok: true, value: { filename: "same-converted.png", sourceId: "full", byteLength: 26_214_400 } } },
        { id: "extra", outcome: { code: "resource-limit" } },
    ] } });
    expect(worker.readback).toHaveBeenCalledTimes(3);
});
