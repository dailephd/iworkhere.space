import { deflateSync } from "node:zlib";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { packageImageArchive } from "./imageArchive.client";
import { readImageArchiveOutput } from "./imageArchiveReadback.client";
import type { ImageResult } from "./imageFormatCapabilities";
import { moveTiffPage, multipageLimit, tiffSelection, toggleTiffPage, validMultipageInventory } from "./imageMultipage";
import { inspectTiff } from "./imageTiff";
import { decodeTiffPage } from "./imageTiffDecode";
import { verifyTiffResponse } from "./imageTiff.client";
import type { TiffRequest } from "./imageTiff.workerType";
import { tiffFixture, type TiffFixturePage } from "./imageTiff.testFixture";
import { encodeTiffPng, verifyTiffPngSamples } from "./imageTiffPng.client";
import { verifyImageOutput } from "./imageOutputVerification.client";

const sourceId = "test-tiff";
const signal = () => new AbortController().signal;
const unpack = <T>(result: ImageResult<T>) => {
    if (!result.ok) throw Error(JSON.stringify(result));
    return result.value;
};
const sample = { width: 3, height: 2, channels: 1, color: 1, samples: Uint8Array.of(31, 31, 31, 5, 200, 60) } as const;

describe("B5 TIFF container and pixels", () => {
    it.each([true, false])("T70/T72 admits classic TIFF and mixed page dimensions, little endian %s", little => {
        const bytes = tiffFixture([sample, { ...sample, width: 2, height: 3 }], little);
        const { inventory } = unpack(inspectTiff(bytes, sourceId));
        expect(validMultipageInventory(inventory, sourceId, bytes.length)).toBe(true);
        expect(inventory.pages.map(({ id, original }) => [id, original])).toEqual([
            [sourceId + ":page:1", { width: 3, height: 2 }], [sourceId + ":page:2", { width: 2, height: 3 }],
        ]);
        const big = Buffer.from(bytes);
        if (little) big.writeUInt16LE(43, 2);
        else big.writeUInt16BE(43, 2);
        expect(inspectTiff(big, sourceId)).toMatchObject({ code: "unsupported-representation" });
        big[0] = 0;
        expect(inspectTiff(big, sourceId)).toMatchObject({ code: "invalid-source" });
    });

    it("T71/T73/T84 rejects cycles, invalid extents, duplicate and missing tags, invalid samples and unsupported layout", () => {
        const bytes = tiffFixture([sample]);
        const ifd = bytes.readUInt32LE(4);
        const cyclic = Buffer.from(bytes);
        cyclic.writeUInt32LE(ifd, ifd + 2 + bytes.readUInt16LE(ifd) * 12);
        expect(inspectTiff(cyclic, sourceId)).toMatchObject({ code: "invalid-source" });
        expect(inspectTiff(bytes.subarray(0, -1), sourceId)).toMatchObject({ code: "invalid-source" });
        const withoutWidth = Buffer.from(bytes);
        withoutWidth.writeUInt16LE(270, ifd + 2);
        withoutWidth.writeUInt16LE(2, ifd + 4);
        withoutWidth[ifd + 10] = 0;
        expect(inspectTiff(withoutWidth, sourceId)).toMatchObject({ code: "invalid-source" });
        expect(inspectTiff(tiffFixture([{ ...sample, tag: [256, 4, [3]] }]), sourceId)).toMatchObject({ code: "invalid-source" });
        for (const tag of [[330, 4, [8]], [34675, 1, [1]], [339, 3, [2]]] as const) {
            expect(inspectTiff(tiffFixture([{ ...sample, tag }]), sourceId)).toMatchObject({ code: "unsupported-representation" });
        }
        expect(inspectTiff(tiffFixture([{ ...sample, compression: 32946 }]), sourceId)).toMatchObject({ code: "unsupported-representation" });
        expect(inspectTiff(tiffFixture([{ ...sample, width: 8193 }]), sourceId)).toMatchObject({ code: "resource-limit" });
        expect(inspectTiff(tiffFixture(Array(21).fill(sample)), sourceId)).toMatchObject({ code: "resource-limit" });
        const oversized = new Uint8Array(multipageLimit.source + 1);
        oversized.set(bytes);
        expect(inspectTiff(oversized, sourceId)).toMatchObject({ code: "resource-limit" });
    });

    const sampleKinds = [
        { color: 0, channels: 1 }, { color: 1, channels: 1 }, { color: 2, channels: 3 }, { color: 2, channels: 4 },
    ] as const;
    const compressions = [[1, 1], [32773, 1], [5, 1], [5, 2], [8, 1], [8, 2]] as const;
    const matrix = [true, false].flatMap(little => sampleKinds.flatMap(({ color, channels }) =>
        compressions.map(([compression, predictor]) => ({ little, color, channels, compression, predictor }))));

    it.each(matrix)("T74–T77 validates $compression/$predictor, color $color, $channels samples, little endian $little",
        async ({ little, color, channels, compression, predictor }) => {
            const samples = Uint8Array.from({ length: 3 * 3 * channels }, (_, i) => i < 3 * channels ? 43 : (i * 67 + 243) & 255);
            const expected = Array.from({ length: 9 }, (_, pixel) => {
                const base = pixel * channels;
                const gray = color === 0 ? 255 - samples[base] : samples[base];
                return channels === 1 ? [gray, gray, gray, 255]
                    : [samples[base], samples[base + 1], samples[base + 2], channels === 4 ? samples[base + 3] : 255];
            }).flat();
            const bytes = tiffFixture([{ width: 3, height: 3, samples, compression, predictor, color, channels, stripRows: 2 }], little);
            const inspected = unpack(inspectTiff(bytes, sourceId));
            const decoded = unpack(await decodeTiffPage(bytes, sourceId, inspected.decoder[0], false, signal()));
            expect([...decoded.raster.rgba]).toEqual(expected);
        });

    it("T75 handles independent libtiff LZW dictionary growth and repeated strings", async () => {
        const width = 179;
        const height = 131;
        let random = 387127;
        const raw = Buffer.from(Array.from({ length: width * height * 3 }, (_, index) => {
            random = (Math.imul(random, 1664525) + 1013904223) | 0;
            return index > 9600 && index < 18200 ? index % 17 : random >>> 24;
        }));
        const data = await sharp(raw, { raw: { width, height, channels: 3 } }).tiff({ compression: "lzw", predictor: "horizontal" }).toBuffer();
        const inspected = unpack(inspectTiff(data, sourceId));
        expect(inspected.decoder[0].predictor).toBe(2);
        const decoded = unpack(await decodeTiffPage(data, sourceId, inspected.decoder[0], false, signal()));
        const independent = await sharp(data).ensureAlpha().raw().toBuffer();
        expect(Buffer.from(decoded.raster.rgba)).toEqual(independent);
    });

    const orientations = [
        [1, 3, 2, [31, 31, 31, 5, 200, 60]], [2, 3, 2, [31, 31, 31, 60, 200, 5]],
        [3, 3, 2, [60, 200, 5, 31, 31, 31]], [4, 3, 2, [5, 200, 60, 31, 31, 31]],
        [5, 2, 3, [31, 5, 31, 200, 31, 60]], [6, 2, 3, [5, 31, 200, 31, 60, 31]],
        [7, 2, 3, [60, 31, 200, 31, 5, 31]], [8, 2, 3, [31, 60, 31, 200, 31, 5]],
    ] as const;
    it.each(orientations)("T78 normalizes orientation %s", async (orientation, width, height, pixels) => {
        const bytes = tiffFixture([{ ...sample, orientation, stripRows: 1 }]);
        const inspected = unpack(inspectTiff(bytes, sourceId));
        const { raster } = unpack(await decodeTiffPage(bytes, sourceId, inspected.decoder[0], false, signal()));
        expect(raster).toMatchObject({ width, height });
        expect([...raster.rgba.filter((_, index) => index % 4 === 0)]).toEqual(pixels);
    });

    const malformed = [
        [1, () => Uint8Array.of(1)],
        [32773, () => Uint8Array.of(254)], [32773, () => Uint8Array.of(250, 42)],
        [32773, () => Uint8Array.of(255, 42)], [5, () => Uint8Array.of(128, 0)],
        [8, () => deflateSync(Uint8Array.of(1))], [8, () => deflateSync(new Uint8Array(7))],
        [8, () => deflateSync(new Uint8Array(6)).subarray(0, -1)],
        [8, () => Buffer.concat([deflateSync(new Uint8Array(6)), Buffer.from([4])])],
    ] as const;
    it.each(malformed)("T84 rejects malformed compression %s", async (compression, strip) => {
        const bytes = tiffFixture([{ ...sample, compression, strip }]);
        const inspected = inspectTiff(bytes, sourceId);
        if (compression === 1) expect(inspected).toMatchObject({ code: "invalid-source" });
        else expect(await decodeTiffPage(bytes, sourceId, unpack(inspected).decoder[0], false, signal())).toMatchObject({ code: "decode-failed" });
    });

    it("T79/T80 binds original page identities and rejects stale worker responses", async () => {
        const bytes = tiffFixture([sample, { ...sample, width: 2, height: 3 }]);
        const { inventory, decoder } = unpack(inspectTiff(bytes, sourceId));
        const [a, b] = inventory.pages;
        expect(tiffSelection(inventory, [b.id, a.id])).toEqual({ ok: true, value: [b, a] });
        expect(toggleTiffPage(inventory, [b.id], a.id)).toEqual([a.id, b.id]);
        expect(moveTiffPage(inventory, [a.id, b.id], b.id, -1)).toEqual([b.id, a.id]);
        expect(tiffSelection(inventory, [b.id, b.id]).ok).toBe(false);
        expect(tiffSelection(inventory, ["another-source:page:1"]).ok).toBe(false);
        const request: TiffRequest = { operation: "decode", sourceId, pageId: a.id, ordinal: 0,
            requestId: "d1fe729c-3ceb-4f02-a68e-5ed9cb8388a7", file: new Blob([bytes]) };
        const decoded = await decodeTiffPage(bytes, sourceId, decoder[0], false, signal());
        const response = { ...request, result: decoded };
        expect(verifyTiffResponse(request, response, a).ok).toBe(true);
        expect(verifyTiffResponse(request, { ...response, sourceId: "older" }, a).ok).toBe(false);
        expect(verifyTiffResponse(request, { ...response, requestId: "older" }, a).ok).toBe(false);
        expect(verifyTiffResponse(request, { ...response, ordinal: b.ordinal }, a).ok).toBe(false);
        expect(verifyTiffResponse(request, response, b).ok).toBe(false);
        expect(await decodeTiffPage(bytes, sourceId, decoder[0], false, AbortSignal.abort())).toMatchObject({ code: "cancelled" });
    });

    it("T81 verifies exact emitted RGBA including partial and zero alpha", async () => {
        const input: TiffFixturePage = { width: 2, height: 1, channels: 4, samples: Uint8Array.of(193, 19, 71, 124, 13, 55, 25, 0) };
        const bytes = tiffFixture([input], false);
        const { raster } = unpack(await decodeTiffPage(bytes, sourceId, unpack(inspectTiff(bytes, sourceId)).decoder[0], false, signal()));
        const png = unpack(await encodeTiffPng(raster, 200_000, signal()));
        const actual = await sharp(Buffer.from(await png.arrayBuffer())).raw().toBuffer();
        expect([...actual]).toEqual([...input.samples]);
        expect(await verifyTiffPngSamples(png, raster, signal())).toBe(true);
        const altered = { ...raster, rgba: raster.rgba.slice() };
        altered.rgba[4]++;
        expect(await verifyTiffPngSamples(png, altered, signal())).toBe(false);
    });

    it("T83 rejects a valid but differently ordered archive and an incomplete archive", async () => {
        const bytes = tiffFixture([sample, { ...sample, samples: Uint8Array.of(21, 17, 14, 93, 75, 128) }]);
        const { decoder } = unpack(inspectTiff(bytes, sourceId));
        const members = [];
        for (const page of decoder) {
            const decoded = unpack(await decodeTiffPage(bytes, sourceId, page, false, signal()));
            const blob = unpack(await encodeTiffPng(decoded.raster, 200_000, signal()));
            members.push({ blob, name: "book-page-000" + (page.page.ordinal + 1) + ".png" });
        }
        const archive = unpack(await packageImageArchive([members[1], members[0]], signal()));
        const wrongOrder = unpack(await packageImageArchive(members, signal()));
        const verify = (blob: Blob) => verifyImageOutput({ blob, artifactId: "tiff-zip", sourceId, filename: "book-pages.zip",
            expected: { kind: "archive", format: "zip", entries: archive.entries }, losses: [], signal: signal(),
        }, readImageArchiveOutput);
        expect((await verify(archive.blob)).ok).toBe(true);
        expect((await verify(wrongOrder.blob)).ok).toBe(false);
        expect((await verify(archive.blob.slice(0, -4, "application/zip"))).ok).toBe(false);
    });
});
