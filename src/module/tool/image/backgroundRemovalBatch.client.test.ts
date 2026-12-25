import { expect, it, vi } from "vitest";
import { runCutoutBatch } from "./backgroundRemovalBatch.client";
import type { CutoutExportOptions } from "./imageComposition.client";

const worker = vi.hoisted(() => vi.fn());
vi.mock("./backgroundRemoval.client", () => ({ startBackgroundRemovalEditable: worker }));
const options: CutoutExportOptions = { background: { kind: "transparent" }, framing: { kind: "source" } };
const signal = new AbortController().signal;
const source = (sourceId: string, size = 1) => ({ sourceId, file: new File([new Uint8Array(size)], "example.png") });

it("refuses excess source count, aggregate and duplicate IDs before inference", async () => {
    await expect(runCutoutBatch({ sources: Array.from({ length: 21 }, (_, i) => source(String(i))), options, signal }))
        .resolves.toEqual({ ok: false, code: "resource-limit" });
    await expect(runCutoutBatch({ sources: [source("one", 26_214_400), source("two")], options, signal }))
        .resolves.toEqual({ ok: false, code: "resource-limit" });
    await expect(runCutoutBatch({ sources: [source("one"), source("one")], options, signal }))
        .resolves.toEqual({ ok: false, code: "invalid-option" });
    expect(worker).not.toHaveBeenCalled();
});

it("admits the exact count and aggregate cap then isolates invalid image contents", async () => {
    const sources = [source("large", 26_214_400), ...Array.from({ length: 19 }, (_, index) => source(String(index), 0))];
    const result = await runCutoutBatch({ sources, options, signal });
    expect(result).toMatchObject({ ok: true, value: { status: "failed", retainedBytes: 0 } });
    if (!result.ok) throw new Error(result.code);
    expect(result.value.items.map(item => item.id)).toEqual(sources.map(source => source.sourceId));
    expect(worker).not.toHaveBeenCalled();
});
