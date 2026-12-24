import { expect, it, vi } from "vitest";
import { runImageBatch, type ImageBatchEntry } from "./imageBatch.client";
import type { ImageResult } from "./imageFormatCapabilities";
import type { VerifiedArtifact } from "./imageOutputVerification.client";

const list = ["A", "B", "C"].map((id, ordinal) => ({ id, ordinal, sourceId: "source", variantId: id, request: id }));
const settings = () => ({ signal: new AbortController().signal, maxItems: 20, maxRetainedBytes: 26_214_400 });
function artifact(entry: ImageBatchEntry<string>, bytes = 1): ImageResult<VerifiedArtifact> {
    const blob = new Blob([new Uint8Array(bytes)]);
    return { ok: true, value: { artifactId: entry.id, sourceId: entry.sourceId, variantId: entry.variantId,
        filename: entry.id + ".png", blob, byteLength: bytes, format: "png", losses: [],
        facts: { kind: "still-raster", format: "png", dimensions: { width: 1, height: 1 } } } };
}

it("I03-T01 processes in order, waits for cleanup, emits one verifying transition and retains A/C", async () => {
    const order: string[] = [];
    const progress = vi.fn();
    let active = 0;
    const result = await runImageBatch(list, { ...settings(), onProgress: progress, async run(entry, _, verify) {
        expect(++active).toBe(1);
        order.push(entry.id);
        verify();
        verify();
        await Promise.resolve();
        active--;
        return entry.id === "B" ? { ok: false, code: "decode-failed" } : artifact(entry);
    } });
    expect(order).toEqual(["A", "B", "C"]);
    expect(progress.mock.calls.slice(0, 3).map(([event]) => event.state)).toEqual(["queued", "queued", "queued"]);
    expect(progress.mock.calls.filter(([event]) => event.state === "verifying")).toHaveLength(3);
    expect(result).toMatchObject({ ok: true, value: { status: "partial", retainedBytes: 2,
        items: [{ outcome: { ok: true } }, { outcome: { ok: false, code: "decode-failed" } }, { outcome: { ok: true } }] } });
});

it("I03-T02 cancels B after its deferred callback and never invokes C", async () => {
    const controller = new AbortController();
    const entered = Promise.withResolvers<void>();
    const pending = Promise.withResolvers<void>();
    const run = vi.fn(async (entry: ImageBatchEntry<string>) => {
        if (entry.id === "B") { entered.resolve(); await pending.promise; }
        return artifact(entry);
    });
    const result = runImageBatch(list, { ...settings(), signal: controller.signal, run });
    await entered.promise;
    controller.abort();
    pending.resolve();
    expect((await result)).toMatchObject({ ok: true, value: { status: "cancelled", retainedBytes: 1,
        items: [{ outcome: { ok: true } }, { outcome: { code: "cancelled" } }, { outcome: { code: "cancelled" } }] } });
    expect(run.mock.calls.map(([entry]) => entry.id)).toEqual(["A", "B"]);
    run.mockClear();
    expect(await runImageBatch(list, { ...settings(), signal: controller.signal, run })).toMatchObject({ value: { status: "cancelled" } });
    expect(run).not.toHaveBeenCalled();
});

it("I03-T05 checks contiguous IDs/count and exact retained bytes before adoption", async () => {
    const many = Array.from({ length: 21 }, (_, ordinal) => ({ ...list[0], id: String(ordinal), ordinal }));
    const run = vi.fn(async (entry: ImageBatchEntry<string>) => artifact(entry));
    expect(await runImageBatch(many, { ...settings(), run })).toEqual({ ok: false, code: "resource-limit" });
    expect(await runImageBatch([list[1]], { ...settings(), run })).toEqual({ ok: false, code: "invalid-option" });
    expect(run).not.toHaveBeenCalled();
    expect(await runImageBatch(many.slice(0, 20), { ...settings(), run })).toMatchObject({ value: { status: "completed", retainedBytes: 20 } });
    expect(await runImageBatch(list, { ...settings(), maxRetainedBytes: 2, run: async entry => {
        const res = artifact(entry);
        if (!res.ok) return res;
        if (entry.id === "B") return { ok: true, value: { ...res.value, sourceId: "foreign", byteLength: 2 } };
        return res;
    } })).toMatchObject({ value: { retainedBytes: 2, status: "partial", items: [
        { outcome: { ok: true } }, { outcome: { code: "protocol-failed" } }, { outcome: { ok: true } },
    ] } });
    expect(await runImageBatch(list, { ...settings(), maxRetainedBytes: 2, run })).toMatchObject({ value: {
        retainedBytes: 2, items: [{ outcome: { ok: true } }, { outcome: { ok: true } }, { outcome: { code: "resource-limit" } }],
    } });
});
