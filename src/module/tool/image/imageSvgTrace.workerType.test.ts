import { expect, it } from "vitest";
import { readSvgTraceReply, readSvgTraceRequest } from "./imageSvgTrace.workerType";

it("binds trace request keys, transfer dimensions and exact options", () => {
    const valid = { id: 1, width: 2, height: 1, rgba: new Uint8ClampedArray(8),
        options: { detail: "balanced", colors: 16, noise: "low", smoothing: "off" } };
    expect(readSvgTraceRequest(valid)).toEqual(valid);
    expect(readSvgTraceRequest({ ...valid, width: 30_000_001 })).toBeNull();
    expect(readSvgTraceRequest({ ...valid, rgba: new Uint8Array(8) })).toBeNull();
    expect(readSvgTraceRequest({ ...valid, id: 0 })).toBeNull();
    expect(readSvgTraceRequest({ ...valid, url: "other" })).toBeNull();
    expect(readSvgTraceRequest({ ...valid, options: { ...valid.options, colors: 65 } })).toBeNull();
});

it("requires the current reply ID, allowed code and own bounded data", () => {
    expect(readSvgTraceReply({ id: 1, kind: "traced", svg: "<svg/>" }, 1)).toMatchObject({ id: 1 });
    expect(readSvgTraceReply({ id: 2, kind: "traced", svg: "<svg/>" }, 1)).toBeNull();
    expect(readSvgTraceReply({ id: 1, kind: "failed", code: "encode-failed" }, 1)).toMatchObject({ kind: "failed" });
    expect(readSvgTraceReply({ id: 1, kind: "failed", code: "arbitrary" }, 1)).toBeNull();
    expect(readSvgTraceReply({ id: 1, kind: "traced", svg: "" }, 1)).toBeNull();
});
