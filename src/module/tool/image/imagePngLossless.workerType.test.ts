import { expect, it } from "vitest";
import { inspectPngLosslessRequest, isPngLosslessResponse, pngRasterByteLength,
    PNG_LOSSLESS_PROTOCOL } from "./imagePngLossless.workerType";

const request = { protocol: PNG_LOSSLESS_PROTOCOL, id: 1, width: 2, height: 1, rgba: new ArrayBuffer(8) };

it("R13-P01 validates the request and exact bounded RGBA length before allocation", () => {
    expect(inspectPngLosslessRequest(request)).toBeNull();
    expect(pngRasterByteLength(6000, 5000)).toBe(120_000_000);
    for (const width of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "2"]) {
        expect(inspectPngLosslessRequest({ ...request, width })).toBe("invalid-option");
    }
    expect(inspectPngLosslessRequest({ ...request, height: 0 })).toBe("invalid-option");
    expect(inspectPngLosslessRequest({ ...request, width: Number.MAX_SAFE_INTEGER, height: 9 })).toBe("resource-limit");
    expect(inspectPngLosslessRequest({ ...request, rgba: new ArrayBuffer(0) })).toBe("invalid-option");
    expect(inspectPngLosslessRequest({ ...request, rgba: new ArrayBuffer(9) })).toBe("invalid-option");
    expect(inspectPngLosslessRequest({ ...request, rgba: new Uint8Array(8) })).toBe("protocol-failed");
    expect(inspectPngLosslessRequest({ ...request, id: 0 })).toBe("protocol-failed");
    expect(inspectPngLosslessRequest({ ...request, extra: undefined })).toBe("protocol-failed");
});

it("R13-P01 allows only the exact current result or bounded failure", () => {
    const result = { protocol: PNG_LOSSLESS_PROTOCOL, id: 1, type: "result", png: new Blob(["png"]) };
    expect(isPngLosslessResponse(result, 1)).toBe(true);
    expect(isPngLosslessResponse(result, 2)).toBe(false);
    for (const malformed of [null, { ...result, protocol: "old" }, { ...result, code: "encode-failed" },
        { ...result, png: new Blob() }, { ...result, png: { size: 9 } }, { ...result, type: "progress" }]) {
        expect(isPngLosslessResponse(malformed, 1)).toBe(false);
    }
    const failure = { protocol: PNG_LOSSLESS_PROTOCOL, id: 1, type: "failed" };
    for (const code of ["invalid-option", "resource-limit", "encode-failed", "runtime-unavailable", "protocol-failed"]) {
        expect(isPngLosslessResponse({ ...failure, code }, 1)).toBe(true);
    }
    expect(isPngLosslessResponse({ ...failure, code: "cancelled" }, 1)).toBe(false);
});
