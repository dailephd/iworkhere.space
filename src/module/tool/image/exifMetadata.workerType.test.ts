import { expect, it } from "vitest";
import { readExifWorkerRequest, readExifWorkerResponse } from "./exifMetadata.workerType";

const input = { id: 2, operation: "inspect", bytes: new ArrayBuffer(8) };
const field = { family: "EXIF", label: "Camera make", value: "local camera" };
const inspection = {
    width: 64, height: 32, orientation: 1, status: "read", presentFamily: ["EXIF"], fields: [field],
    hasValidatedIcc: false, hasJfifThumbnail: false, hasJfxxThumbnail: false, hasComment: false,
};
const inspected = { id: 2, status: "inspected", inspection };
const removed = {
    id: 2, status: "removed", mime: "image/jpeg", bytes: new ArrayBuffer(8),
    retention: { orientation: 6, icc: false, jfif: true, adobeApp14: false },
};

it("A-T12.03 validates exact shape, types, size, IDs and allowed inspection text", () => {
    for (const data of [input, { ...input, operation: "remove" }]) expect(readExifWorkerRequest(data)).toEqual(data);
    for (const reply of [inspected, removed, { id: 2, status: "failed", code: "icc" }]) {
        expect(readExifWorkerResponse(reply)).toEqual(reply);
    }
    for (const data of [null, [], { ...input, id: undefined }, ...[0, -1, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1].map(id => ({ ...input, id })),
        { ...input, operation: "other" }, { ...input, bytes: new Uint8Array(8) }, { ...input, bytes: new ArrayBuffer(26_214_401) },
        Object.create(input), { ...input, diagnostic: "private" }]) {
        expect(readExifWorkerRequest(data)).toBeNull();
    }
    for (const data of [null, [], { ...inspected, id: -1 }, { ...inspected, status: "other" },
        { ...removed, mime: "image/png" }, { ...removed, bytes: new ArrayBuffer(0) },
        { ...removed, retention: { ...removed.retention, orientation: 1 } },
        { ...inspected, inspection: { ...inspection, width: 65536 } },
        { ...inspected, inspection: { ...inspection, fields: Array.from({ length: 49 }, () => field) } },
        { ...inspected, inspection: { ...inspection, fields: [{ ...field, label: "Private arbitrary key" }] } },
        { ...inspected, inspection: { ...inspection, fields: [{ ...field, value: "x".repeat(513) }] } },
        { ...inspected, inspection: { ...inspection, fields: [{ ...field, raw: "private" }] } },
        { ...inspected, inspection: { ...inspection, fields: new Array(1) } },
        { ...inspected, inspection: { ...inspection, presentFamily: ["XMP"] } },
        { ...inspected, inspection: Object.create(inspection) },
        { ...removed, diagnostic: { gps: "private" } }, { id: 1, status: "failed", code: "arbitrary" }]) {
        expect(readExifWorkerResponse(data)).toBeNull();
    }
});

it("A-SUP-04 rejects own getters, symbol extras and sparse arrays without reading diagnostics", () => {
    const access = Object.defineProperty({ id: 1, status: "inspected" }, "inspection", {
        get() { throw new Error("No evaluation of an accessor"); },
    });
    expect(readExifWorkerResponse(access)).toBeNull();
    expect(readExifWorkerResponse({ ...removed, [Symbol("extra")]: true })).toBeNull();
    expect(readExifWorkerResponse({ ...inspected, inspection: { ...inspection, fields: new Array(1) } })).toBeNull();
    expect(readExifWorkerResponse({ ...inspected, inspection: { ...inspection, fields: [{ ...field, value: "🚀".repeat(512) }] } }))
        .toMatchObject({ status: "inspected" });
});
