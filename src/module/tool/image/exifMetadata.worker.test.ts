import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { parse } from "exifr";
import * as metadata from "./exifMetadata";
import { attachExifWorker, handleExifWorkerRequest, inspectExifMetadata } from "./exifMetadata.worker";
import type { ExifWorkerResponse } from "./exifMetadata.workerType";

function fixture(name: string) {
    return Uint8Array.from(readFileSync(new URL("../../../../test/fixtures/exif-metadata/" + name, import.meta.url)));
}
function admitted(bytes: Uint8Array) {
    const result = metadata.admitExifJpeg(bytes);
    if (!result.ok) throw new Error("Fixture refused " + result.code);
    return result.value;
}

it.each([-360, 120])("A-T11.01 keeps the original timezone-free date at test-time offset %i", async offset => {
    const bytes = fixture("A02-camera-exposure.jpg");
    const raw = "2026:01:02 03:04:05";
    const fake = vi.fn<typeof parse>(async (_input, options) => ({
        exif: { DateTimeOriginal: typeof options === "object" && !Array.isArray(options) && options?.reviveValues
            ? new Date(Date.UTC(2026, 0, 2, 3, 4, 5) - offset * 60_000) : raw },
    }));
    const inspection = await inspectExifMetadata(bytes, admitted(bytes), fake);
    expect(inspection.fields).toEqual([{ family: "EXIF", label: "Original date and time", value: raw }]);
    expect(fake).toHaveBeenCalledExactlyOnceWith(bytes, expect.objectContaining({
        tiff: true, exif: true, gps: true, xmp: false, iptc: false,
        ifd1: false, interop: false, makerNote: false, userComment: false,
        jfif: false, icc: false, ihdr: false, mergeOutput: false, multiSegment: true,
        translateKeys: true, translateValues: false, reviveValues: false, sanitize: true,
    }));
});

it("A-T11.02 keeps namespaced XMP coordinates out of a separate EXIF GPS pass", async () => {
    const raw = fixture("A09-multiple-segments.jpg");
    const bytes = Uint8Array.from(Buffer.concat([raw.slice(0, 2744), raw.slice(2774)]));
    const fake = vi.fn<typeof parse>(async (_input, options) => {
        if (typeof options !== "object" || Array.isArray(options) || !options) throw new Error("Invalid options");
        if (options.tiff && options.xmp) return { exif: { GPSLatitude: "collision" } };
        if (options.tiff) return { exif: { DateTimeOriginal: "2026:01:02 03:04:05" }, gps: { latitude: 10, longitude: 12 } };
        if (options.xmp) return { exif: { GPSLatitude: "12,34.946333N", GPSLongitude: "12,34.9W" } };
        return { iptc: { Byline: "independent IPTC" } };
    });
    const inspection = await inspectExifMetadata(bytes, admitted(bytes), fake);
    expect(inspection.presentFamily).toEqual(["EXIF", "GPS (EXIF)", "XMP", "IPTC"]);
    expect(inspection.fields).toEqual([
        { family: "EXIF", label: "Original date and time", value: "2026:01:02 03:04:05" },
        { family: "GPS (EXIF)", label: "Latitude", value: "10" },
        { family: "GPS (EXIF)", label: "Longitude", value: "12" },
        { family: "XMP", label: "Latitude", value: "12,34.946333N" },
        { family: "XMP", label: "Longitude", value: "12,34.9W" },
        { family: "IPTC", label: "Byline", value: "independent IPTC" },
    ]);
    expect(inspection.status).toBe("partial");
    expect(fake).toHaveBeenCalledTimes(3);
    expect(fake.mock.calls.map(([, options]) => options)).toEqual([
        expect.objectContaining({ tiff: true, xmp: false, iptc: false, mergeOutput: false }),
        expect.objectContaining({ tiff: false, xmp: true, iptc: false, mergeOutput: false }),
        expect.objectContaining({ tiff: false, xmp: false, iptc: true, mergeOutput: false }),
    ]);
});

it("A-T11.04 keeps partial usable fields and drops vendor diagnostics entirely", async () => {
    const camera = fixture("A02-camera-exposure.jpg");
    const additional = fixture("A06-xmp-iptc.jpg");
    // A02 contains only EXIF; the fixed A06 spans add the isolated XMP and IPTC families.
    const source = Uint8Array.from(Buffer.concat([camera.slice(0, 20), additional.slice(20, 880), camera.slice(20)]));
    const fake = vi.fn<typeof parse>()
        .mockResolvedValueOnce({ exif: { ISO: 100 }, errors: [new Error("private diagnostics")] })
        .mockResolvedValueOnce({ dc: { creator: "Local XMP" } })
        .mockResolvedValueOnce({ iptc: { City: "Local City" } });
    const inspection = await inspectExifMetadata(source, admitted(source), fake);
    expect(inspection).toMatchObject({ status: "partial" });
    expect(inspection.fields).toEqual([
        { family: "EXIF", label: "ISO", value: "100" },
        { family: "XMP", label: "Creator", value: "Local XMP" },
        { family: "IPTC", label: "City", value: "Local City" },
    ]);
    expect(inspection.presentFamily).not.toContain("GPS (EXIF)");
    expect(JSON.stringify(inspection)).not.toContain("private diagnostics");

    const tiff = fixture("A02-camera-exposure.jpg");
    fake.mockReset().mockRejectedValue(new Error("secret raw failure"));
    const broken = await inspectExifMetadata(tiff, admitted(tiff), fake);
    expect(broken).toMatchObject({ status: "unreadable", presentFamily: ["EXIF"], fields: [] });
    expect(JSON.stringify(broken)).not.toContain("secret");
});

it("A-T11.07 A-T12.13 validates before using exifr and bypasses parser for removal", async () => {
    const inspect = vi.fn<typeof parse>().mockResolvedValue({ ifd0: { Orientation: 6 } });
    const rejected = fixture("A10e-jumbf-app11.jpg");
    expect(await handleExifWorkerRequest({ id: 1, operation: "inspect", bytes: rejected.buffer }, inspect))
        .toEqual({ id: 1, status: "failed", code: "unsupported-app" });
    expect(inspect).not.toHaveBeenCalled();
    const original = fixture("A04-o6-orientation-6.jpg");
    const result = await handleExifWorkerRequest({ id: 4, operation: "remove", bytes: original.buffer }, inspect);
    expect(result).toMatchObject({ id: 4, status: "removed", mime: "image/jpeg",
        retention: { orientation: 6, icc: false, jfif: true, adobeApp14: false } });
    expect(inspect).not.toHaveBeenCalled();
    if (result?.status === "removed") {
        const encoded = Uint8Array.from(Buffer.from("ffe1002245786966000049492a0008000000010012010300010000000600000000000000", "hex"));
        const base = fixture("A01-no-exif.jpg");
        const expected = Uint8Array.from(Buffer.concat([base.slice(0, 20), encoded, base.slice(20)]));
        expect(new Uint8Array(result.bytes)).toEqual(expected);
        expect(result.bytes).not.toBe(original.buffer);
    }
    const seen = await handleExifWorkerRequest({ id: 5, operation: "inspect", bytes: original.buffer }, inspect);
    expect(seen).toMatchObject({ id: 5, status: "inspected", inspection: { orientation: 6 } });
    expect(seen).not.toHaveProperty("bytes");
    expect(inspect).toHaveBeenCalledTimes(1);
});

it("A-T12.06 posts at most one terminal response and rejects a verifier fault without transfer", async () => {
    const source = fixture("A04-o6-orientation-6.jpg");
    const fake = vi.fn<typeof parse>().mockRejectedValue(new Error("private sentinel"));
    expect(await handleExifWorkerRequest({ id: 3, operation: "invalid", bytes: source.buffer }, fake))
        .toEqual({ id: 3, status: "failed", code: "protocol" });
    expect(await handleExifWorkerRequest({ id: 0, operation: "remove", bytes: source.buffer }, fake)).toBeNull();
    expect(await handleExifWorkerRequest({ id: 3, operation: "inspect", bytes: source.buffer }, fake))
        .toMatchObject({ id: 3, status: "inspected", inspection: { status: "unreadable", fields: [] } });

    const posted = Promise.withResolvers<ExifWorkerResponse>();
    const postMessage = vi.fn((response: ExifWorkerResponse) => posted.resolve(response));
    const scope: { onmessage: ((event: MessageEvent<unknown>) => void) | null; postMessage: typeof postMessage } =
        { onmessage: null, postMessage };
    const verify = vi.spyOn(metadata, "verifyExifOutput").mockReturnValueOnce({ ok: false, code: "output" });
    try {
        attachExifWorker(scope, fake);
        const listener = scope.onmessage;
        expect(listener).toBeTypeOf("function");
        listener?.(new MessageEvent("message", { data: { id: 1, operation: "remove", bytes: source.buffer } }));
        listener?.(new MessageEvent("message", { data: { id: 2, operation: "remove", bytes: source.buffer } }));
        expect(await posted.promise).toEqual({ id: 1, status: "failed", code: "output" });
        expect(postMessage).toHaveBeenCalledExactlyOnceWith({ id: 1, status: "failed", code: "output" });
        expect(scope.onmessage).toBeNull();
    } finally {
        verify.mockRestore();
    }
});

it("A-T12.06 A-T12.13 the entry sends only the single verified JPEG as its transfer", async () => {
    const source = fixture("A04-o6-orientation-6.jpg");
    const parser = vi.fn<typeof parse>();
    const posted = Promise.withResolvers<ExifWorkerResponse>();
    const postMessage = vi.fn<(message: ExifWorkerResponse, transfer?: Transferable[]) => void>(message => posted.resolve(message));
    const scope: { onmessage: ((event: MessageEvent<unknown>) => void) | null; postMessage: typeof postMessage } =
        { onmessage: null, postMessage };
    attachExifWorker(scope, parser);
    const listener = scope.onmessage;
    expect(listener).toBeTypeOf("function");
    listener?.(new MessageEvent("message", { data: { id: 2, operation: "remove", bytes: source.buffer } }));
    listener?.(new MessageEvent("message", { data: { id: 3, operation: "remove", bytes: source.buffer } }));
    const message = await posted.promise;
    expect(message).toMatchObject({ id: 2, status: "removed", mime: "image/jpeg" });
    if (message.status !== "removed") throw new Error("Expected verified JPEG");
    expect(Object.keys(message).sort()).toEqual(["bytes", "id", "mime", "retention", "status"]);
    expect(postMessage).toHaveBeenCalledExactlyOnceWith(message, [message.bytes]);
    expect(parser).not.toHaveBeenCalled();
});

it("A-SUP-05 checks actual installed pinned exifr field shapes on local fixtures", async () => {
    const files = [
        ["A02-camera-exposure.jpg", [["EXIF", "Camera make", "CANARY-MAKE"], ["EXIF", "Original date and time", "2026:01:02 03:04:05"]]],
        ["A03-gps.jpg", [["GPS (EXIF)", "Latitude", "12.58243888888889"]]],
        ["A06b-xmp-only.jpg", [["XMP", "Latitude", "12,34.946333N"]]],
    ] as const;
    for (const [name, expected] of files) {
        const bytes = fixture(name);
        const value = await inspectExifMetadata(bytes, admitted(bytes), parse);
        for (const [family, label, text] of expected) {
            if (name === "A03-gps.jpg") {
                const actual = value.fields.find(field => field.family === family && field.label === label)?.value;
                expect(Number(actual)).toBeCloseTo(Number(text), 10);
            } else {
                expect(value.fields).toContainEqual({ family, label, value: text });
            }
        }
    }
});

it.each([
    ["A07b-gps-pointer-out-of-range.jpg", 6, "partial", true],
    ["A07c-value-offset-out-of-range.jpg", 1, "unreadable", false],
] as const)("A-SUP-07 warns when the installed parser cannot inspect %s and still independently scrubs it",
    async (file, orientation, status, gps) => {
        const input = fixture(file);
        const result = await handleExifWorkerRequest({ id: 7, operation: "inspect", bytes: input.buffer }, parse);
        expect(result).toMatchObject({ id: 7, status: "inspected", inspection: { status, orientation } });
        if (result?.status !== "inspected") throw new Error("Expected a bounded inspection result");
        expect(result.inspection.presentFamily.includes("GPS (EXIF)")).toBe(gps);
        expect(result.inspection.fields.filter(field => field.family === "GPS (EXIF)")).toEqual([]);
        const output = await handleExifWorkerRequest({ id: 8, operation: "remove", bytes: input.buffer }, parse);
        expect(output).toMatchObject({ id: 8, status: "removed", retention: { orientation: orientation === 1 ? null : 6 } });
        if (output?.status === "removed") {
            const untagged = fixture("A01-no-exif.jpg");
            const canonical = Uint8Array.from(Buffer.from("ffe1002245786966000049492a0008000000010012010300010000000600000000000000", "hex"));
            expect(new Uint8Array(output.bytes)).toEqual(orientation === 1 ? untagged
                : Uint8Array.from(Buffer.concat([untagged.slice(0, 20), canonical, untagged.slice(20)])));
        }
    });
