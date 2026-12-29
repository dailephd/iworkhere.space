import { crc32 } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { decodeTiffPage } from "./imageTiffDecode";
import { inspectTiff } from "./imageTiff";
import { createTiffWriter, TiffOutputLimitError } from "./imageTiffEncode";
import { expectedTiffPage } from "./imageOutputVerification.client";
import { moveTiffCreationSource, validTiffCreationCount, validTiffCreationPages, type TiffCreationPage,
    type TiffCreationSource } from "./imageMultipage";
import { validTiffEncodeRequest, validTiffEncodeResponse } from "./imageTiffEncode.workerType";
import { preflightTiffCreationSource } from "./imageSourceAdmission.client";
import { apngFixture, vp8lAnimationFixture } from "./imageAnimationInterchange.testFixture";
import { admitTiffCreationSources } from "./imageMultipageConverter.client";

const signal = new AbortController().signal;
const identity = { id: 17, sourceId: "fixture", revision: 3 };
const page = { id: "first", ordinal: 0, width: 4, height: 1 };
const color = new Uint8ClampedArray([97, 81, 133, 0, 219, 1, 243, 37, 222, 111, 0, 255, 30, 32, 37, 90]);
const gray = new Uint8ClampedArray([38, 38, 38, 255, 170, 170, 170, 255]);

function unwrap<T>(result: { ok: true; value: T } | { ok: false }): T {
    if (!result.ok) throw new Error("Expected success");
    return result.value;
}

function pngHeaderFixture(width: number, height: number): File {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width);
    header.writeUInt32BE(height, 4);
    header.set([8, 0, 0, 0, 0], 8);
    const chunk = (kind: string, data: Buffer) => {
        const out = Buffer.alloc(12 + data.length);
        out.writeUInt32BE(data.length);
        out.write(kind, 4);
        data.copy(out, 8);
        out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
        return out;
    };
    // The encoded header and container are sufficient for a bound rejection before the image data is decoded.
    return new File([Buffer.of(137, 80, 78, 71, 13, 10, 26, 10), chunk("IHDR", header),
        chunk("IDAT", Buffer.of(1)), chunk("IEND", Buffer.alloc(0))], "header.png");
}

async function write(pages: readonly TiffCreationPage[], samples: readonly Uint8ClampedArray<ArrayBuffer>[], compression: 1 | 8) {
    const writer = createTiffWriter(pages, compression);
    for (const [index, source] of pages.entries()) await writer.append(source, samples[index], signal);
    return new Uint8Array(await writer.finish().arrayBuffer());
}

describe("B6 TIFF writer and creation sequence", () => {
    it("checks both explicit page counts and preserves source identity during edits", () => {
        expect([0, 1, 2, 20, 21].map(count => validTiffCreationCount("single", count))).toEqual([false, true, false, false, false]);
        expect([0, 1, 2, 20, 21].map(count => validTiffCreationCount("multipage", count))).toEqual([false, false, true, true, false]);
        const file = new File(["source"], "image.png");
        const first: TiffCreationSource = { id: "first", file, display: { width: 2, height: 1 },
            descriptor: { byteLength: file.size, sourceId: "first", format: "png", kind: "still-raster",
                dimensions: { width: 2, height: 1 }, alpha: "unknown", orientation: "normalized", warnings: [] } };
        const second = { ...first, id: "second", descriptor: { ...first.descriptor, sourceId: "second" } };
        const selection = [first, second];
        expect(moveTiffCreationSource(selection, "first", -1)).toBe(selection);
        const reordered = moveTiffCreationSource(selection, "first", 1);
        expect(reordered[1]).toBe(first);
        expect(reordered[0]).toBe(second);
        expect(selection[0].file).toBe(file);
    });

    it.each([
        ["animated.png", apngFixture()],
        ["animated.webp", vp8lAnimationFixture],
    ])("rejects %s before browser decoding", async (name, bytes) => {
        const file = new File([Uint8Array.from(bytes)], name);
        expect(await preflightTiffCreationSource(file, signal)).toMatchObject({ ok: false, code: "unsupported-representation" });
    });

    it("rejects excessive axes and cumulative area before requesting a native raster", async () => {
        const nativeDecode = vi.fn();
        vi.stubGlobal("createImageBitmap", nativeDecode);
        try {
            const overAxis = pngHeaderFixture(8193, 1);
            const withinPage = pngHeaderFixture(3600, 3000);
            expect(await admitTiffCreationSources([], [overAxis], signal)).toMatchObject({ ok: false, code: "resource-limit" });
            expect(await admitTiffCreationSources([], [withinPage, withinPage, withinPage], signal))
                .toMatchObject({ ok: false, code: "resource-limit" });
            expect(nativeDecode).not.toHaveBeenCalled();
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it.each([1, 8] as const)("writes exact mixed pages with compression %i and a short final strip", async compression => {
        const wide = { id: "rgb", width: 8192, height: 3, ordinal: 2 };
        const opaque = new Uint8ClampedArray(wide.width * wide.height * 4);
        for (let index = 0; index < opaque.length; index += 4) opaque.set([(index * 17) % 256, 23, 231, 255], index);
        const pages = [page, { id: "gray", width: 1, height: 2, ordinal: 1 }, wide];
        const samples = [color, gray, opaque];
        const bytes = await write(pages, samples, compression);
        const readback = unwrap(inspectTiff(bytes, "written"));
        expect(readback.decoder.map(reference => [reference.channels, reference.predictor])).toEqual(
            [[4, compression === 8 ? 2 : 1], [1, compression === 8 ? 2 : 1], [3, compression === 8 ? 2 : 1]]);
        expect(readback.decoder[2].strips.map(strip => strip.rows)).toEqual([2, 1]);
        const view = new DataView(bytes.buffer);
        let ifd = view.getUint32(4, true);
        for (const [ordinal, reference] of readback.decoder.entries()) {
            expect(ifd % 2).toBe(0);
            const count = view.getUint16(ifd, true);
            const tags = Array.from({ length: count }, (_, index) => view.getUint16(ifd + 2 + index * 12, true));
            expect(tags).toEqual([...tags].sort((a, b) => a - b));
            for (const strip of reference.strips) expect(strip.offset % 2).toBe(0);
            const decoded = unwrap(await decodeTiffPage(bytes, "written", reference, false, signal));
            expect(Buffer.from(decoded.raster.rgba)).toEqual(Buffer.from(samples[ordinal]));
            ifd = view.getUint32(ifd + 2 + count * 12, true);
        }
        expect(ifd).toBe(0);
    });

    it("derives proof from the normalized raster and includes hidden colors", async () => {
        const raster = { width: 4, height: 1, color: "srgb-8bit", orientation: "normalized", rgba: color } as const;
        const expected = await expectedTiffPage(raster, 8);
        expect(expected).toMatchObject({ color: "rgb", alpha: "straight", predictor: 2, compression: 8 });
        const changed = new Uint8ClampedArray(color);
        changed[0]++;
        expect((await expectedTiffPage({ ...raster, rgba: changed }, 8)).pixels).not.toBe(expected.pixels);
    });

    it("blocks excessive pages, areas and strip resources before emitting a file", () => {
        expect(validTiffCreationPages([page, { ...page, id: "large", ordinal: 1, width: 8193 }])).toBe(false);
        expect(validTiffCreationPages(Array.from({ length: 21 }, (_, ordinal) => ({ ...page, id: String(ordinal), ordinal })))).toBe(false);
        expect(validTiffCreationPages(Array.from({ length: 3 }, (_, ordinal) => ({
            id: String(ordinal), ordinal, width: 3900, height: 3000,
        })))).toBe(false);
        expect(() => createTiffWriter([{ ...page, width: 8192, height: 8192 }], 1)).toThrow(RangeError);
    });

    it.each([1, 8] as const)("caps high-entropy TIFF output during writing with compression %i", async compression => {
        const large = { ...page, width: 3100, height: 2300 };
        const noise = new Uint8ClampedArray(large.width * large.height * 4);
        let seed = 92173;
        for (let index = 0; index < noise.length; index++) {
            seed ^= seed << 13;
            seed ^= seed >>> 17;
            seed ^= seed << 5;
            noise[index] = seed & 255;
        }
        const writer = createTiffWriter([large], compression);
        await expect(writer.append(large, noise, signal)).rejects.toBeInstanceOf(TiffOutputLimitError);
        expect(() => writer.finish()).toThrow(RangeError);
    }, 30_000);

    it("accepts one transfer per ordinal and rejects stale responses and mismatched extents", async () => {
        const sequence = { operation: "single", compression: 1, pages: [page] } as const;
        const payload = { ...identity, type: "page", page, rgba: color.buffer };
        const blob = new Blob([await write([page], [color], 1)], { type: "image/tiff" });
        expect(validTiffEncodeRequest({ ...identity, type: "start", sequence })).toBe(true);
        expect(validTiffEncodeRequest(payload)).toBe(true);
        expect(validTiffEncodeRequest({ ...payload, rgba: new ArrayBuffer(4) })).toBe(false);
        const response = { ...identity, type: "encoded", page, blob, byteLength: blob.size };
        expect(validTiffEncodeResponse(response, identity, sequence, page)).toBe(true);
        expect(validTiffEncodeResponse({ ...response, revision: identity.revision - 1 }, identity, sequence, page)).toBe(false);
        expect(validTiffEncodeResponse({ ...response, page: { ...page, ordinal: 1 } }, identity, sequence, page)).toBe(false);
        expect(validTiffEncodeResponse({ ...response, page: { ...page, width: 6 } }, identity, sequence, page)).toBe(false);
        expect(validTiffEncodeResponse({ ...response, byteLength: blob.size + 1 }, identity, sequence, page)).toBe(false);
    });

    it("never completes a cancelled writer", async () => {
        const abort = new AbortController();
        const writer = createTiffWriter([page], 8);
        const encoding = writer.append(page, color, abort.signal);
        abort.abort();
        await expect(encoding).rejects.toThrow();
        expect(() => writer.finish()).toThrow(RangeError);
    });
});
