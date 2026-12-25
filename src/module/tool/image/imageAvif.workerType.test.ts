import { describe, expect, it } from "vitest";
import { inspectAvifWorkerRequest, isAvifWorkerResponse } from "./imageAvif.workerType";

describe("AVIF worker message bounds", () => {
    const request = { id: 1, type: "encode", width: 2, height: 2, quality: 90, rgba: new ArrayBuffer(16) };
    it("accepts only the owned frame shape and measured dimensions", () => {
        expect(inspectAvifWorkerRequest(request)).toBeUndefined();
        expect(inspectAvifWorkerRequest({ ...request, width: 1921 })).toBe("resource-limit");
        expect(inspectAvifWorkerRequest({ ...request, width: 1920, height: 1081 })).toBe("resource-limit");
        expect(inspectAvifWorkerRequest({ ...request, quality: 91 })).toBe("invalid-option");
        expect(inspectAvifWorkerRequest({ ...request, rgba: new ArrayBuffer(15) })).toBe("protocol-failed");
        expect(inspectAvifWorkerRequest({ ...request, id: 0 })).toBe("protocol-failed");
        expect(inspectAvifWorkerRequest({ ...request, name: "private" })).toBe("protocol-failed");
    });

    it("requires the matching terminal ID and exact result or failure fields", () => {
        expect(isAvifWorkerResponse({ id: 1, type: "result", bytes: new ArrayBuffer(3) }, 1)).toBe(true);
        expect(isAvifWorkerResponse({ id: 1, type: "failed", code: "runtime-unavailable" }, 1)).toBe(true);
        expect(isAvifWorkerResponse({ id: 2, type: "result", bytes: new ArrayBuffer(3) }, 1)).toBe(false);
        expect(isAvifWorkerResponse({ id: 1, type: "result", bytes: new ArrayBuffer(0) }, 1)).toBe(false);
        expect(isAvifWorkerResponse({ id: 1, type: "failed", code: "encode-failed", message: "private" }, 1)).toBe(false);
    });
});
