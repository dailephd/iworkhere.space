import { expect, it, vi } from "vitest";
import { MAX_SOURCE_BYTES } from "./imageFile";
import { encodeBmpRaster, inspectBmpSource, readBmpOutput } from "./imageBmp.client";

it("bounds the source before reading, returns decoded BMP facts, and cancels a pending read", async () => {
    const controller = new AbortController();
    const oversized = new File([new Uint8Array(MAX_SOURCE_BYTES + 1)], "large.bmp");
    const read = vi.spyOn(oversized, "arrayBuffer");
    expect(await inspectBmpSource(oversized, controller.signal)).toMatchObject({ ok: false, code: "resource-limit" });
    expect(read).not.toHaveBeenCalled();
    const result = await encodeBmpRaster({ width: 1, height: 1, rgba: Uint8ClampedArray.of(80, 160, 200, 128),
        orientation: "normalized", color: "srgb-8bit" }, { format: "bmp", variant: "rgba32" }, controller.signal);
    if (!result.ok) throw new Error(result.code);
    expect(await readBmpOutput(result.value, controller.signal)).toMatchObject({ ok: true, value: { format: "bmp", dimensions: { width: 1, height: 1 } } });
    const next = readBmpOutput(result.value, controller.signal);
    controller.abort();
    expect(await next).toMatchObject({ ok: false, code: "cancelled" });
});
