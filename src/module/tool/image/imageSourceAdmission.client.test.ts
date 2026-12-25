import { describe, expect, it, vi } from "vitest";
import {
    admitImageSource, validateSelectedImageItem, type AdmissionRequest, type FormatInspector, type SourceDescriptor,
} from "./imageSourceAdmission.client";
import type { ImageResult } from "./imageFormatCapabilities";

// Standalone PNG with red opaque and blue half-transparent pixels, generated with Node zlib and PNG chunk CRCs.
const pngBytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8AAQg0AD3oDfnfpf5cAAAAASUVORK5CYII=", "base64");
const pngFacts = {
    format: "png", kind: "still-raster", dimensions: { width: 2, height: 1 },
    orientation: "normalized", alpha: "present", warnings: [],
} as const;
const iconFacts = {
    format: "ico", kind: "image-collection", orientation: "unknown", alpha: "unknown", warnings: [],
    items: [{ itemId: "one", width: 16, height: 16, role: "primary" }, { itemId: "two", width: 32, height: 32, role: "alternate" }],
} as const;

function request(file: File, operation: AdmissionRequest["operation"] = "converter-raster"): AdmissionRequest {
    return { file, sourceId: "local-source", operation, signal: new AbortController().signal };
}

function fixtureInspector(): FormatInspector {
    return async file => {
        const bytes = Buffer.from(await file.arrayBuffer());
        if (!bytes.equals(pngBytes)) return { ok: false, code: "invalid-source" };
        return {
            ok: true,
            value: { ...pngFacts, dimensions: { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) } },
        };
    };
}

describe("I01-T02 source recognition and operation gate", () => {
    it("recognizes the same valid PNG under misleading and accurate metadata and forwards the exact local File", async () => {
        const inspect = vi.fn(fixtureInspector());
        for (const file of [
            new File([pngBytes], "misleading.jpg", { type: "image/jpeg" }),
            new File([pngBytes], "correct.png", { type: "image/png" }),
        ]) {
            const input = request(file);
            expect(await admitImageSource(input, { png: inspect })).toEqual({
                ok: true, value: { ...pngFacts, sourceId: "local-source", byteLength: pngBytes.length },
            });
            expect(inspect.mock.lastCall?.[0]).toBe(file);
            expect(inspect.mock.lastCall?.[1]).toBe(input.signal);
        }
    });

    it("requires inspection beyond PNG magic and rejects unknown content even with PNG metadata", async () => {
        const inspect = vi.fn(fixtureInspector());
        const signature = new File([pngBytes.subarray(0, 8)], "signature.png");
        expect(await admitImageSource(request(signature), { png: inspect })).toMatchObject({ ok: false, code: "invalid-source" });
        expect(await admitImageSource(request(new File(["unknown"], "fake.png", { type: "image/png" })), { png: inspect }))
            .toMatchObject({ ok: false, code: "unsupported-format" });
        expect(inspect).toHaveBeenCalledTimes(1);
    });

    it.each([
        ["BMP marker", "BM", "converter-raster"],
        ["SVG root", '\uFEFF<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"/>', "converter-icon"],
        ["SVG root after comments", '<!--local--><s:svg xmlns:s="http://www.w3.org/2000/svg"/>', "converter-raster"],
        ["SVG prelude crossing the header boundary", '<!--' + "x".repeat(4096) + '--><svg xmlns="http://www.w3.org/2000/svg"/>', "converter-raster"],
        ["ICO header", Uint8Array.of(0, 0, 1, 0, 2, 0), "converter-extract-frame"],
        ["AVIF major brand", "\x00\x00\x00\x10ftypavif\x00\x00\x00\x00", "converter-raster"],
        ["AVIF compatible brand", "\x00\x00\x00\x14ftypmif1\x00\x00\x00\x00avif", "converter-raster"],
        ["AVIF extended box size", "\x00\x00\x00\x01ftyp\x00\x00\x00\x00\x00\x00\x00\x18avif\x00\x00\x00\x00", "converter-raster"],
    ] as const)("recognizes %s as a candidate requiring a specialized inspector", async (_, bytes, operation) => {
        const file = new File([bytes], "misleading.jpg", { type: "image/jpeg" });
        expect(await admitImageSource(request(file, operation), {})).toMatchObject({ ok: false, code: "runtime-unavailable" });
        const inspect = vi.fn(fixtureInspector());
        expect(await admitImageSource(request(file, "resize"), { bmp: inspect, ico: inspect, avif: inspect, svg: inspect }))
            .toMatchObject({ ok: false, code: "unsupported-format" });
        expect(inspect).not.toHaveBeenCalled();
    });

    it.each([
        "\x00\x00\x00\x20ftypavif\x00\x00\x00\x00",
        "\x00\x00\x00\x0cftypavif",
        "\x00\x00\x00\x11ftypavif\x00\x00\x00\x00x",
        "\x00\x00\x00\x10ftypheic\x00\x00\x00\x00",
        "\x00\x00\x00\x14ftypmif1avifheic",
        "<root><svg/></root>",
        "<svgish/>",
        Uint8Array.of(0xff, 0x3c, 0x73, 0x76, 0x67, 0x3e),
    ])("fails closed for ambiguous or unsupported header %j", async bytes => {
        expect(await admitImageSource(request(new File([bytes], "candidate.avif")), {}))
            .toMatchObject({ ok: false, code: "unsupported-format" });
    });

    it("rejects an AVIF sequence brand without invoking the inspector", async () => {
        const inspect = vi.fn(fixtureInspector());
        const bytes = "\x00\x00\x00\x14ftypavif\x00\x00\x00\x00avis";
        expect(await admitImageSource(request(new File([bytes], "still.avif")), { avif: inspect }))
            .toMatchObject({ ok: false, code: "unsupported-representation" });
        expect(inspect).not.toHaveBeenCalled();
    });

    it.each(["animation", "multipage-document", "auxiliary-image", "unknown"] as const)(
        "rejects a legacy signature with an inspected %s representation in the new path", async kind => {
            const file = new File([pngBytes], "input");
            expect(await admitImageSource(request(file), { png: async () => ({ ok: true, value: { ...pngFacts, kind } }) }))
                .toMatchObject({ ok: false, code: "unsupported-representation" });
        },
    );
});

describe("I01-T03 size, decoded dimensions and inspector facts", () => {
    it("rejects empty and oversize files before reading and sends exactly 25 MiB to the bounded signature check", async () => {
        const inspect = vi.fn(fixtureInspector());
        const exactBytes = 26_214_400;
        const bytes = new Uint8Array(exactBytes);
        bytes.set(pngBytes);
        const exact = new File([bytes], "boundary.png");
        const oversize = new File([exact, "x"], "oversize.png");
        const empty = new File([], "empty.png");
        const exactSlice = vi.spyOn(exact, "slice");
        const oversizeSlice = vi.spyOn(oversize, "slice");
        const emptySlice = vi.spyOn(empty, "slice");
        expect(await admitImageSource(request(empty), { png: inspect })).toMatchObject({ ok: false, code: "invalid-source" });
        expect(await admitImageSource(request(oversize), { png: inspect })).toMatchObject({ ok: false, code: "resource-limit" });
        expect(oversizeSlice).not.toHaveBeenCalled();
        expect(emptySlice).not.toHaveBeenCalled();
        expect(inspect).not.toHaveBeenCalled();
        const boundaryInspector = vi.fn<FormatInspector>(async () => ({ ok: false, code: "decode-failed" }));
        expect(await admitImageSource(request(exact), { png: boundaryInspector })).toMatchObject({ ok: false, code: "decode-failed" });
        expect(exactSlice).toHaveBeenCalledWith(0, 4096);
        expect(boundaryInspector).toHaveBeenCalledTimes(1);
    });

    it.each([
        [{ width: 6000, height: 5000 }, undefined],
        [{ width: 6001, height: 5000 }, "resource-limit"],
        [{ width: 0, height: 2 }, "invalid-source"],
        [{ width: 2, height: -1 }, "invalid-source"],
        [{ width: 2.5, height: 2 }, "invalid-source"],
        [{ width: 2, height: Infinity }, "invalid-source"],
        [{ width: NaN, height: 2 }, "invalid-source"],
        [{ width: Number.MAX_SAFE_INTEGER + 1, height: 2 }, "invalid-source"],
        [{ width: Number.MAX_SAFE_INTEGER, height: Number.MAX_SAFE_INTEGER }, "resource-limit"],
        [undefined, "invalid-source"],
    ])("checks the decoded dimensions %j", async (dimensions, code) => {
        const result = await admitImageSource(request(new File([pngBytes], "input")), {
            png: async () => ({ ok: true, value: { ...pngFacts, dimensions } }),
        });
        if (code) expect(result).toMatchObject({ ok: false, code });
        else expect(result).toMatchObject({ ok: true, value: { dimensions } });
    });

    it("takes identity and byte length from the caller and rejects mismatch or unbounded warnings", async () => {
        const input = request(new File([pngBytes], "input"));
        const overrides = { ...pngFacts, sourceId: "untrusted", byteLength: 42 };
        expect(await admitImageSource(input, { png: async () => ({ ok: true, value: overrides }) }))
            .toMatchObject({ ok: true, value: { sourceId: input.sourceId, byteLength: input.file.size } });

        for (const badFacts of [
            { ...pngFacts, format: "jpeg" },
            { ...pngFacts, items: iconFacts.items },
            { ...pngFacts, alpha: "invalid" },
            { ...pngFacts, warnings: ["private path/file"] },
            { ...pngFacts, warnings: ["metadata-removed\n"] },
            { ...pngFacts, warnings: Array.from({ length: 17 }, () => "metadata-removed") },
        ]) {
            expect(await admitImageSource(input, { png: async () => ({ ok: true, value: badFacts as typeof pngFacts }) }))
                .toMatchObject({ ok: false, code: "invalid-source" });
        }
    });
});

describe("I01-T04 collection selection", () => {
    it("admits inspected ICO item facts and requires an explicit unique item within the same source", async () => {
        const file = new File([Uint8Array.of(0, 0, 1, 0, 2, 0)], "input");
        const result = await admitImageSource(request(file, "converter-extract-frame"), {
            ico: async () => ({ ok: true, value: iconFacts }),
        });
        expect(result).toEqual({ ok: true, value: { ...iconFacts, sourceId: "local-source", byteLength: 6 } });
        if (!result.ok) throw Error("Expected the ICO inspector fixture to admit");
        const descriptor = result.value;
        expect(validateSelectedImageItem(descriptor, { sourceId: "local-source", itemId: "two" }))
            .toEqual({ ok: true, value: iconFacts.items[1] });
        for (const selection of [
            { sourceId: "local-source", itemId: "" },
            { sourceId: "local-source", itemId: "missing" },
            { sourceId: "foreign", itemId: "two" },
        ]) {
            expect(validateSelectedImageItem(descriptor, selection)).toMatchObject({ ok: false, code: "invalid-option" });
        }
        const duplicate = { ...descriptor, items: [iconFacts.items[1], iconFacts.items[1]] };
        expect(validateSelectedImageItem(duplicate, { sourceId: "local-source", itemId: "two" }))
            .toMatchObject({ ok: false, code: "invalid-option" });
        expect(validateSelectedImageItem({ ...descriptor, items: undefined }, { sourceId: "local-source", itemId: "two" }))
            .toMatchObject({ ok: false, code: "invalid-source" });
    });

    it("rejects malformed or duplicate inspected item records before admission", async () => {
        const file = new File([Uint8Array.of(0, 0, 1, 0, 2, 0)], "input");
        for (const items of [
            [],
            [iconFacts.items[0], iconFacts.items[0]],
            [{ ...iconFacts.items[0], width: 0 }],
            [{ ...iconFacts.items[0], itemId: " " }],
        ]) {
            expect(await admitImageSource(request(file, "converter-extract-frame"), {
                ico: async () => ({ ok: true, value: { ...iconFacts, items } }),
            })).toMatchObject({ ok: false, code: "invalid-source" });
        }
    });

    it("leaves unresolved SVG dimensions absent", async () => {
        const file = new File(["<svg/>"], "input");
        const svg: FormatInspector = async () => ({
            ok: true,
            value: { format: "svg", kind: "vector-document", orientation: "unknown", alpha: "unknown", warnings: [] },
        });
        const result = await admitImageSource(request(file), { svg });
        expect(result).toMatchObject({ ok: true, value: { format: "svg", kind: "vector-document" } });
        if (!result.ok) throw Error("Expected the SVG inspector fixture to admit");
        expect(result.value).not.toHaveProperty("dimensions");
    });
});

describe("I01-T07 admission cancellation and exception handling", () => {
    it("performs no header read or inspection if already aborted", async () => {
        const controller = new AbortController();
        controller.abort();
        const input = request(new File([pngBytes], "input"));
        const inspect = vi.fn(fixtureInspector());
        const slice = vi.spyOn(input.file, "slice");
        expect(await admitImageSource({ ...input, signal: controller.signal }, { png: inspect }))
            .toMatchObject({ ok: false, code: "cancelled" });
        expect(slice).not.toHaveBeenCalled();
        expect(inspect).not.toHaveBeenCalled();
    });

    it("drops a header result if the source was replaced during the read", async () => {
        const controller = new AbortController();
        const input = { ...request(new File([pngBytes], "input")), signal: controller.signal };
        const inspect = vi.fn(fixtureInspector());
        const pending = admitImageSource(input, { png: inspect });
        controller.abort();
        expect(await pending).toMatchObject({ ok: false, code: "cancelled" });
        expect(inspect).not.toHaveBeenCalled();
    });

    it("drops a late successful inspection after cancellation", async () => {
        const controller = new AbortController();
        const completed = Promise.withResolvers<ImageResult<Omit<SourceDescriptor, "sourceId" | "byteLength">>>();
        const entered = Promise.withResolvers<void>();
        const input = { ...request(new File([pngBytes], "input")), signal: controller.signal };
        const pending = admitImageSource(input, { png: () => { entered.resolve(); return completed.promise; } });
        await entered.promise;
        controller.abort();
        completed.resolve({ ok: true, value: pngFacts });
        expect(await pending).toMatchObject({ ok: false, code: "cancelled" });
    });

    it("bounds thrown and callback-supplied errors without revealing private details", async () => {
        const input = request(new File([pngBytes], "input"));
        const expected = { ok: false, code: "decode-failed", detail: { stage: "decode" } };
        expect(await admitImageSource(input, { png: async () => { throw Error("private path and metadata"); } })).toEqual(expected);
        expect(await admitImageSource(input, {
            png: async () => ({ ok: false, code: "decode-failed", detail: { stage: "decode", reason: "private metadata" } }),
        })).toEqual(expected);
    });
});
