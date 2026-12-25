import { expect, it, vi } from "vitest";
import { decodeIcoFrame, inspectIcoSource, readIcoOutput } from "./imageIco.client";

it("I06 rejects a source without PNG entries and refuses absent and stale selections", async () => {
    const bytes = new Uint8Array(26);
    bytes.set([0, 0, 1, 0, 1, 0, 16, 16, 0, 0, 1, 0, 32, 0, 4, 0, 0, 0, 22, 0, 0, 0, 40, 0, 0, 0]);
    const file = new File([bytes], "only-dib.ico");
    const signal = new AbortController().signal;
    expect(await inspectIcoSource(file, signal)).toMatchObject({ ok: false, code: "unsupported-representation" });
    const descriptor = { sourceId: "icon", format: "ico", kind: "image-collection", byteLength: file.size,
        orientation: "unknown", alpha: "unknown", warnings: [], items: [{ itemId: "ico-frame-1", width: 16, height: 16, role: "unknown" }] } as const;
    expect(await decodeIcoFrame({ file, descriptor, signal })).toMatchObject({ ok: false, code: "invalid-option" });
    expect(await decodeIcoFrame({ file, descriptor, signal, itemId: "ico-frame-0" })).toMatchObject({ ok: false, code: "invalid-option" });
    expect(await readIcoOutput(file, signal)).toMatchObject({ ok: false, code: "verification-failed" });
});

it("does not read preaborted inputs and discards a late read", async () => {
    const file = new File([new Uint8Array(40)], "late.ico");
    const read = vi.spyOn(file, "arrayBuffer");
    const live = new AbortController();
    const result = inspectIcoSource(file, live.signal);
    live.abort();
    expect(await result).toMatchObject({ ok: false, code: "cancelled" });
    expect(await inspectIcoSource(file, live.signal)).toMatchObject({ ok: false, code: "cancelled" });
    expect(read).toHaveBeenCalledTimes(1);
});
