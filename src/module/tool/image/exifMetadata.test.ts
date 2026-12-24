import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
    admitExifJpeg, assembleExifOutput, classifyJpegSegment, detectExifJpeg, exifDownloadName, makeExifOrientationSegment,
    normalizeExifInspection, planExifRemoval, readExifOrientation, validateExifDimension, validateExifIcc, verifyExifOutput,
    walkExifJpeg, type ExifResult, type JpegMarker, type JpegWalk, type RetainedOrientation,
} from "./exifMetadata";
import { handleExifWorkerRequest } from "./exifMetadata.worker";

function bytes(...values: number[]) { return Uint8Array.from(values); }
function ascii(value: string) { return Uint8Array.from(value, char => char.charCodeAt(0)); }
function concat(...part: Uint8Array[]) { return Uint8Array.from(Buffer.concat(part)); }
function fixture(name: string) { return Uint8Array.from(readFileSync(new URL("../../../../test/fixtures/exif-metadata/" + name, import.meta.url))); }
function segment(code: number, payload = bytes()) {
    const length = payload.length + 2;
    return concat(bytes(255, code, length >> 8, length & 255), payload);
}
function frame(count = 3, width = 64, height = 32) {
    return segment(0xc0, bytes(8, height >> 8, height & 255, width >> 8, width & 255, count,
        ...Array.from({ length: count }, (_, index) => [index + 1, 0x11, 0]).flat()));
}
function scan(count = 3) {
    return segment(0xda, bytes(count, ...Array.from({ length: count }, (_, index) => [index + 1, 0]).flat(), 0, 63, 0));
}
const soi = bytes(255, 216);
const eoi = bytes(255, 217);
const quantizer = segment(0xdb, bytes(0, ...Array<number>(64).fill(1)));
const huffmanPayload = bytes(0, 1, ...Array<number>(15).fill(0), 0, 16, 1, ...Array<number>(15).fill(0), 0);
const huffman = segment(0xc4, huffmanPayload);
const baseline = () => concat(soi, quantizer, huffman, frame(), scan(), bytes(18, 52), eoi);
const jpeg = (count = 3, encodedFrame = frame(count), encodedScan = scan(count), entropy = bytes(18, 52)) =>
    concat(soi, quantizer, huffman, encodedFrame, encodedScan, entropy, eoi);
const inserted = (extra: Uint8Array, source = baseline(), offset = 2) =>
    concat(source.slice(0, offset), extra, source.slice(offset));

function ok<T>(result: ExifResult<T>) {
    if (!result.ok) throw new Error("Expected success, got " + result.code);
    return result.value;
}

function removed(source: Uint8Array) {
    return ok(assembleExifOutput(ok(planExifRemoval(source, ok(admitExifJpeg(source))))));
}

function change(source: Uint8Array, index: number, newByte: number) {
    const out = source.slice();
    out[index] = newByte;
    return out;
}

function marker(walk: JpegWalk, code: number) {
    for (const token of walk.token) if (token.kind === "marker" && token.marker.code === code) return token.marker;
    throw new Error("Fixture must contain marker " + code);
}

function tiff(value: number | null, little = true, count = value === null ? 0 : 1) {
    const payload = new Uint8Array(20 + 12 * count);
    payload.set(ascii("Exif\0\0"));
    const view = new DataView(payload.buffer, 6);
    view.setUint16(0, little ? 0x4949 : 0x4d4d);
    view.setUint16(2, 42, little);
    view.setUint32(4, 8, little);
    view.setUint16(8, count, little);
    if (count > 0 && value !== null) {
        view.setUint16(10, 0x0112, little);
        view.setUint16(12, 3, little);
        view.setUint32(14, 1, little);
        view.setUint16(18, value, little);
    }
    return payload;
}

function tiffThumbnail(image: Uint8Array): Uint8Array<ArrayBuffer> {
    const prefix = tiff(null);
    const tiffBytes = new Uint8Array(44 + image.length);
    tiffBytes.set(prefix.slice(6));
    const view = new DataView(tiffBytes.buffer);
    view.setUint32(10, 14, true);
    view.setUint16(14, 2, true);
    view.setUint16(16, 0x0201, true);
    view.setUint16(18, 4, true);
    view.setUint32(20, 1, true);
    view.setUint32(24, 44, true);
    view.setUint16(28, 0x0202, true);
    view.setUint16(30, 4, true);
    view.setUint32(32, 1, true);
    view.setUint32(36, image.length, true);
    tiffBytes.set(image, 44);
    return concat(prefix.slice(0, 6), tiffBytes);
}

function orientationOracle(value: number) {
    return Uint8Array.from(Buffer.from("ffe1002245786966000049492a000800000001001201030001000000" +
        value.toString(16).padStart(2, "0") + "00000000000000", "hex"));
}

const jfif = (version = 1, units = 0, x = 1, width = 0, height = 0, pixel = bytes()) =>
    segment(0xe0, concat(ascii("JFIF\0"), bytes(1, version, units, 0, x, 0, 1, width, height), pixel));
const jfxx = (kind: number, data: Uint8Array) => segment(0xe0, concat(ascii("JFXX\0"), bytes(kind), data));
const adobe = (transform: number, length = 12) => {
    const payload = new Uint8Array(length);
    payload.set(ascii("Adobe"));
    if (length > 11) payload[11] = transform;
    return segment(0xee, payload);
};

function profile(size = 132, space = "RGB ") {
    const data = new Uint8Array(size);
    new DataView(data.buffer).setUint32(0, size);
    data.set(ascii(space), 16);
    data.set(ascii("acsp"), 36);
    return data;
}
const icc = (part: Uint8Array, index: number, count: number) => segment(0xe2, concat(ascii("ICC_PROFILE\0"), bytes(index, count), part));
function iccChunks(data: Uint8Array, max = 65000) {
    const count = Math.ceil(data.length / max);
    return Array.from({ length: count }, (_, i) => icc(data.slice(i * max, (i + 1) * max), i + 1, count));
}
function irb(id: number, data = bytes(42), name = bytes(0, 0)) {
    return concat(ascii("8BIM"), bytes(id >> 8, id & 255), name,
        bytes(0, 0, data.length >> 8, data.length & 255), data, new Uint8Array(data.length % 2));
}
const photoshop = (resource: Uint8Array) => segment(0xed, concat(ascii("Photoshop 3.0\0"), resource));

describe("baseline JPEG envelope", () => {
    it("A-T01.08 A-T01.09 A-T01.10 bounds helper and encoded dimensions", () => {
        for (const [area, expected] of [[29_999_999, true], [30_000_000, true], [30_000_001, false]] as const) {
            expect(validateExifDimension(1, area).ok).toBe(expected);
        }
        for (const [w, h, expected] of [[717, 41841, true], [6000, 5000, true], [527, 56926, false]] as const) {
            expect(walkExifJpeg(jpeg(3, frame(3, w, h))).ok).toBe(expected);
        }
        for (const [w, h] of [[0, 1], [1, 0], [0, 0], [NaN, 1], [1, Infinity], [1, -1], [1, 1.5]]) {
            expect(validateExifDimension(w, h)).toEqual({ ok: false, code: "dimensions" });
        }
        for (const [w, h] of [[0, 1], [1, 0], [0, 0]]) {
            expect(walkExifJpeg(jpeg(3, frame(3, w, h)))).toEqual({ ok: false, code: "dimensions" });
        }
    });

    it("A-T02.01 inventories exact independent encoder boundaries", () => {
        for (const [name, expectedCode] of [
            ["A01-no-exif.jpg", [216, 224, 219, 196, 192, 218, 217]],
            ["base-encoder-output.jpg", [216, 219, 196, 192, 218, 217]],
        ] as const) {
            const result = ok(walkExifJpeg(fixture(name)));
            expect(result.frame).toEqual({ width: 64, height: 32, componentCount: 3, componentId: [1, 2, 3] });
            expect(result.token.flatMap(token => token.kind === "marker" ? [token.marker.code] : [])).toEqual(expectedCode);
            expect(result.token.filter(token => token.kind === "entropy")).toHaveLength(1);
        }
    });

    it("A-T02.02 A-T02.03 A-T02.04 distinguishes signature, truncation, and exact length", () => {
        expect(walkExifJpeg(bytes())).toEqual({ ok: false, code: "empty" });
        for (const input of [bytes(255), bytes(255, 217), baseline().slice(2)]) {
            expect(walkExifJpeg(input)).toEqual({ ok: false, code: "not-jpeg" });
        }
        for (const input of [soi, inserted(soi), concat(soi, bytes(255)), concat(soi, bytes(255, 225)),
            concat(soi, bytes(255, 225, 0)), inserted(bytes(255, 225, 0, 0)), inserted(bytes(255, 225, 0, 1)),
            concat(soi, bytes(255, 225, 0, 5, 0)), concat(soi, bytes(255, 225, 0, 3, 0)),
            inserted(bytes(255, 225, 255, 255, 0))]) {
            expect(walkExifJpeg(input)).toEqual({ ok: false, code: "structure" });
        }
        expect(ok(walkExifJpeg(inserted(segment(0xe1)))).token[1]).toMatchObject({
            marker: { classification: "unknown-app", payload: { start: 6, end: 6 } },
        });
    });

    it("A-T02.05 A-T02.06 A-T02.08 distinguishes coding, frame and sampling partitions", () => {
        const original = baseline();
        const frameStart = 2 + quantizer.length + huffman.length;
        expect(walkExifJpeg(inserted(frame(), original, frameStart))).toEqual({ ok: false, code: "structure" });
        expect(walkExifJpeg(inserted(scan(), original, frameStart))).toEqual({ ok: false, code: "structure" });
        for (const code of [0xc1, 0xc2, 0xc3, 0xc9, 0xde, 0xdf, 0xcc]) {
            expect(walkExifJpeg(jpeg(3, change(frame(), 1, code)))).toEqual({ ok: false, code: "unsupported-coding" });
        }
        for (const [count, code] of [[0, "structure"], [2, "structure"], [4, "unsupported-coding"], [5, "structure"]] as const) {
            expect(walkExifJpeg(jpeg(count))).toEqual({ ok: false, code });
        }
        expect(ok(walkExifJpeg(jpeg(1))).frame.componentCount).toBe(1);
        expect(ok(walkExifJpeg(jpeg(3))).frame.componentCount).toBe(3);
        for (const invalid of [change(frame(), 3, 9), change(frame(), 4, 12), change(frame(), 13, 1),
            change(frame(), 11, 0x01), change(frame(), 11, 0x15), change(frame(), 11, 0x44), change(frame(), 12, 4)]) {
            expect(walkExifJpeg(jpeg(3, invalid))).toEqual({ ok: false, code: "structure" });
        }
        const dnl = inserted(segment(0xdc, bytes(0, 32)), jpeg(3, frame(3, 64, 0)), frameStart + frame().length);
        expect(walkExifJpeg(dnl)).toEqual({ ok: false, code: "dimensions" });
        expect(walkExifJpeg(inserted(bytes(255, 1)))).toEqual({ ok: false, code: "structure" });
    });

    it("A-T02.07 counts actual marker tokens, including filled markers", () => {
        const encodedComment = bytes(255, 255, 254, 0, 2);
        const baseMarkerCount = 6;
        for (const count of [4095, 4096, 4097]) {
            const input = inserted(concat(...Array<Uint8Array>(count - baseMarkerCount).fill(encodedComment)));
            const result = walkExifJpeg(input);
            if (count === 4097) expect(result).toEqual({ ok: false, code: "segment-limit" });
            else expect(ok(result).token.filter(token => token.kind === "marker")).toHaveLength(count);
        }
    });

    it("A-T02.09 A-T02.10 validates tables, slots and declared selectors", () => {
        const body = concat(frame(), scan(), bytes(42), eoi);
        const check = (q: Uint8Array, h: Uint8Array) =>
            expect(walkExifJpeg(concat(soi, q, h, body))).toEqual({ ok: false, code: "structure" });
        for (const payload of [bytes(), bytes(0, ...Array<number>(63).fill(1)),
            bytes(0, 0, ...Array<number>(63).fill(1)), bytes(16, ...Array<number>(64).fill(1)),
            bytes(4, ...Array<number>(64).fill(1)), bytes(1, ...Array<number>(64).fill(1))]) check(segment(0xdb, payload), huffman);
        for (const payload of [bytes(0), huffmanPayload.slice(0, -1), change(huffmanPayload, 1, 0),
            change(huffmanPayload, 1, 2), change(huffmanPayload, 0, 32), change(huffmanPayload, 0, 4),
            change(huffmanPayload, 17, 12), change(huffmanPayload, 35, 11), change(huffmanPayload, 18, 17)]) check(quantizer, segment(0xc4, payload));
        expect(walkExifJpeg(jpeg(3, frame(), change(scan(), 6, 0x11)))).toEqual({ ok: false, code: "structure" });
    });

    it("A-T02.11 rejects malformed and noninterleaved scans", () => {
        for (const invalid of [change(scan(), 3, 2), change(scan(), 7, 1), change(scan(), 7, 8),
            change(scan(), 11, 1), change(scan(), 12, 62), change(scan(), 13, 1)]) {
            expect(walkExifJpeg(jpeg(3, frame(), invalid))).toEqual({ ok: false, code: "structure" });
        }
        expect(walkExifJpeg(jpeg(3, frame(), scan(1)))).toEqual({ ok: false, code: "unsupported-coding" });
    });

    it("A-T03.01 A-T03.02 preserves stuffed bytes without consuming following marker fill", () => {
        const encoded = bytes(8, 52, 255, 0, 145, 238);
        const input = concat(jpeg(3, frame(), scan(), encoded).slice(0, -2), bytes(255), eoi);
        const walked = ok(walkExifJpeg(input));
        const entropy = walked.token.find(token => token.kind === "entropy");
        expect(entropy?.kind === "entropy" && input.slice(entropy.range.start, entropy.range.end)).toEqual(encoded);
        expect(marker(walked, 217)).toMatchObject({ start: input.length - 3, markerOffset: input.length - 2 });
        for (const variant of [jpeg(3, frame(), scan(), bytes(255, 255, 0)),
            concat(jpeg().slice(0, -2), bytes(255)), jpeg(3, frame(), scan(), bytes())]) {
            expect(walkExifJpeg(variant)).toEqual({ ok: false, code: "structure" });
        }
    });

    it("A-T03.03 A-T03.04 A-T03.05 refuses restarts, additional scans and truncation", () => {
        for (let code = 0xd0; code <= 0xd7; code++) {
            expect(walkExifJpeg(jpeg(3, frame(), scan(), bytes(42, 255, code, 42)))).toEqual({ ok: false, code: "unsupported-coding" });
            expect(walkExifJpeg(inserted(bytes(255, code)))).toEqual({ ok: false, code: "structure" });
        }
        expect(walkExifJpeg(inserted(segment(0xdd, bytes(0, 1))))).toEqual({ ok: false, code: "unsupported-coding" });
        expect(walkExifJpeg(inserted(segment(0xdd, bytes(0, 0)))).ok).toBe(true);
        expect(walkExifJpeg(concat(jpeg().slice(0, -2), scan(), bytes(42), eoi))).toEqual({ ok: false, code: "unsupported-coding" });
        expect(walkExifJpeg(concat(jpeg(3, change(frame(), 1, 0xc2)).slice(0, -2), scan(), bytes(42), eoi))).toEqual({ ok: false, code: "unsupported-coding" });
        const comment = segment(254, bytes(255, 217, 255, 216));
        const input = inserted(comment);
        expect(marker(ok(walkExifJpeg(input)), 254)).toMatchObject({ start: 2, end: 2 + comment.length });
        for (const name of ["A08a-truncated-in-scan.jpg", "A08c-eoi-missing-only.jpg"]) {
            expect(walkExifJpeg(fixture(name))).toEqual({ ok: false, code: "structure" });
        }
    });
});

describe("admitted metadata containers", () => {
    it("A-T04.01 A-T04.02 A-T04.03 matches exact marker and bounded prefix", () => {
        const pairs = [
            [0xe0, "JFIF\0", "jfif"], [0xe0, "JFXX\0", "jfxx"], [0xe1, "Exif\0\0", "exif"],
            [0xe1, "http://ns.adobe.com/xap/1.0/\0", "xmp"], [0xe1, "http://ns.adobe.com/xmp/extension/\0", "xmp-extension"],
            [0xe2, "ICC_PROFILE\0", "icc"], [0xe2, "MPF\0", "mpf"], [0xe2, "FPXR\0", "fpxr"],
            [0xeb, "JP", "jumbf"], [0xec, "Ducky", "ducky"], [0xed, "Photoshop 3.0\0", "photoshop"], [0xee, "Adobe", "adobe"],
        ] as const;
        for (const [code, prefix, expected] of pairs) {
            const payload = ascii(prefix);
            const token: JpegMarker = { classification: "structural", code, start: 0, end: payload.length,
                markerOffset: 0, payload: { start: 0, end: payload.length } };
            expect(classifyJpegSegment(payload, token)).toBe(expected);
            for (const unqualified of [segment(0xe4, payload), segment(code, payload.slice(0, -1))]) {
                expect(admitExifJpeg(inserted(unqualified))).toEqual({ ok: false, code: "unsupported-app" });
            }
        }
        expect(marker(ok(walkExifJpeg(inserted(segment(0xfe, ascii("Exif\0\0"))))), 254).classification).toBe("comment");
        for (const [code, prefix] of [[0xe4, "unknown"], [0xeb, "JP"], [0xeb, "unknown"], [0xec, "Ducky"], [0xe2, "FPXR\0"]] as const) {
            expect(admitExifJpeg(inserted(segment(code, ascii(prefix))))).toEqual({ ok: false, code: "unsupported-app" });
        }
    });

    it("A-T04.04 enforces complete Photoshop IRB envelope and resource allowlist", () => {
        expect(admitExifJpeg(fixture("A06c-iptc-only.jpg")).ok).toBe(true);
        for (const id of [0x0404, 0x0425, 0x0409, 0x040c]) expect(admitExifJpeg(inserted(photoshop(irb(id)))).ok).toBe(true);
        expect(admitExifJpeg(inserted(photoshop(irb(0x0405))))).toEqual({ ok: false, code: "unsupported-app" });
        const valid = irb(0x0404);
        for (const malformed of [concat(ascii("8BIM"), bytes(4, 4, 9)), valid.slice(0, -1), change(valid, 11, 20)]) {
            expect(admitExifJpeg(inserted(photoshop(malformed)))).toEqual({ ok: false, code: "structure" });
        }
    });

    it("A-T04.05 A-T04.06 checks leading JFIF and each JFXX thumbnail encoding", () => {
        for (const input of [jfif(), jfif(0), jfif(2), jfif(1, 2)]) expect(admitExifJpeg(inserted(input)).ok).toBe(true);
        for (const input of [concat(jfif(), jfif()), concat(segment(0xfe), jfif()), jfif(1, 3), jfif(1, 1, 0),
            jfif(3), jfif(1, 0, 1, 1, 0), jfif(1, 0, 1, 0, 0, bytes(0))]) {
            expect(admitExifJpeg(inserted(input))).toEqual({ ok: false, code: "structure" });
        }
        const valid = [jfxx(0x10, concat(soi, eoi)), jfxx(0x11, concat(bytes(1, 1), new Uint8Array(769))), jfxx(0x13, bytes(1, 1, 1, 2, 3))];
        for (const input of valid) expect(admitExifJpeg(inserted(concat(jfif(), input))).ok).toBe(true);
        for (const input of [valid[0], concat(jfif(), jfxx(0x10, soi)), concat(jfif(), jfxx(0x13, bytes(0, 1, 0))),
            concat(jfif(), jfxx(0x11, bytes(1, 1, 0)))]) {
            expect(admitExifJpeg(inserted(input))).toEqual({ ok: false, code: "structure" });
        }
        expect(admitExifJpeg(inserted(concat(jfif(), jfxx(0x12, bytes(1, 1)))))).toEqual({ ok: false, code: "unsupported-app" });
    });

    it("A-T05.01 A-T05.02 reads both TIFF orders and bounds the complete IFD0 table", () => {
        for (const little of [true, false]) {
            for (const value of [1, 2, 3, 4, 5, 6, 7, 8, null]) {
                const input = tiff(value, little);
                expect(readExifOrientation(input, { start: 0, end: input.length })).toEqual({ ok: true, value });
            }
        }
        for (const [count, succeeds] of [[1023, true], [1024, true], [1025, false]] as const) {
            const input = tiff(6, true, count);
            expect(readExifOrientation(input, { start: 0, end: input.length })).toEqual(
                succeeds ? { ok: true, value: 6 } : { ok: false, code: "orientation" });
        }
    });

    it("A-T05.03 A-T05.04 refuses invalid TIFF offsets, type, count and duplicate orientation", () => {
        const original = tiff(6);
        const badOffset = (offset: number) => {
            const input = original.slice();
            new DataView(input.buffer).setUint32(10, offset, true);
            return input;
        };
        const duplicate = (value: number) => {
            const input = tiff(6, true, 2);
            input.set(tiff(value).slice(16, 28), 28);
            return input;
        };
        for (const input of [change(original, 6, 88), change(original, 8, 41), badOffset(7), badOffset(9), badOffset(0xffffffff),
            badOffset(26), original.slice(0, 21), original.slice(0, -1), tiff(0), tiff(9), change(original, 18, 4),
            change(original, 20, 0), change(original, 20, 2), duplicate(6), duplicate(8)]) {
            expect(readExifOrientation(input, { start: 0, end: input.length })).toEqual({ ok: false, code: "orientation" });
        }
    });

    it("A-T05.05 A-T05.06 applies cross-segment precedence and avoids unrelated pointers", () => {
        for (const [a, b, result] of [[null, null, 1], [1, null, 1], [6, 6, 6], [6, 3, null], [6, null, null]] as const) {
            for (const pair of [[a, b], [b, a]]) {
                const admission = admitExifJpeg(inserted(concat(...pair.map(value => segment(225, tiff(value))))));
                if (result === null) expect(admission).toEqual({ ok: false, code: "orientation" });
                else expect(ok(admission).orientation).toBe(result);
            }
        }
        for (const name of ["A07a-ifd0-count-overflow.jpg", "A10c-conflicting-orientation.jpg"]) {
            expect(admitExifJpeg(fixture(name))).toEqual({ ok: false, code: "orientation" });
        }
        expect(ok(admitExifJpeg(fixture("A07b-gps-pointer-out-of-range.jpg"))).orientation).toBe(6);
        expect(ok(admitExifJpeg(fixture("A07c-value-offset-out-of-range.jpg"))).orientation).toBe(1);
    });

    it("A-T06.01 A-T06.02 admits complete ICC sequences regardless of file order", () => {
        const part = iccChunks(profile(), 44);
        for (const group of [[icc(profile(), 1, 1)], part, [part[2], part[0], part[1]]]) {
            expect(ok(admitExifJpeg(inserted(concat(...group)))).icc).toEqual({ size: 132, colorSpace: "RGB ", chunkCount: group.length });
        }
        for (const broken of [part.slice(1), [part[0], part[0], part[1]], [icc(profile(), 0, 1)], [icc(profile(), 2, 1)],
            [icc(profile(), 1, 0)], [part[0], part[1], icc(profile().slice(0, 44), 3, 4)],
            ...[0, 1, 2].map(count => [segment(226, concat(ascii("ICC_PROFILE\0"), new Uint8Array(count)))])]) {
            expect(admitExifJpeg(inserted(concat(...broken)))).toEqual({ ok: false, code: "icc" });
        }
    });

    it("A-T06.03 A-T06.04 checks ICC identity, color space and exact profile allocation bounds", () => {
        const rgb = profile();
        const grey = profile(132, "GRAY");
        for (const [p, count] of [[rgb, 3], [grey, 1]] as const) {
            expect(ok(admitExifJpeg(inserted(icc(p, 1, 1), jpeg(count)))).icc?.size).toBe(132);
        }
        for (const [p, count] of [[profile(131), 3], [change(rgb, 36, 0), 3], [change(rgb, 3, 129), 3],
            [change(rgb, 3, 133), 3], [grey, 3], [rgb, 1]] as const) {
            expect(admitExifJpeg(inserted(icc(p, 1, 1), jpeg(count)))).toEqual({ ok: false, code: "icc" });
        }
        for (const size of [4_194_303, 4_194_304, 4_194_305]) {
            const result = admitExifJpeg(inserted(concat(...iccChunks(profile(size)))));
            if (size <= 4_194_304) expect(ok(result).icc?.size).toBe(size);
            else expect(result).toEqual({ ok: false, code: "icc" });
        }
    });

    it("A-T06.05 validates tag bounds and distinguishes exact aliases from partial overlap", () => {
        const tagged = (offset = 160, length = 16, signature = 2, count = 2) => {
            const input = profile(184);
            const data = new DataView(input.buffer);
            [count, 1, 160, 16, signature, offset, length].forEach((entry, index) => data.setUint32(128 + 4 * index, entry));
            return input;
        };
        expect(ok(admitExifJpeg(inserted(icc(tagged(), 1, 1)))).icc?.size).toBe(184);
        for (const profile of [tagged(153), tagged(161), tagged(160, 7), tagged(176, 12), tagged(164, 16), tagged(160, 12), tagged(160, 16, 1),
            tagged(160, 16, 2, 99)]) {
            expect(admitExifJpeg(inserted(icc(profile, 1, 1)))).toEqual({ ok: false, code: "icc" });
        }
        expect(validateExifIcc(baseline(), [], { width: 64, height: 32, componentCount: 3, componentId: [1, 2, 3] }))
            .toEqual({ ok: true, value: null });
    });
});

describe("lossless metadata editing and its independent verifier", () => {
    it("A-T07.01 A-T07.02 A-T07.03 removes EXIF, thumbnail, GPS, XMP, IPTC and COM carriers", () => {
        const golden = fixture("A01-no-exif.jpg");
        for (const file of ["A02-camera-exposure.jpg", "A02b-camera-exposure-bigendian.jpg", "A03-gps.jpg",
            "A06-xmp-iptc.jpg", "A06b-xmp-only.jpg", "A06c-iptc-only.jpg"]) expect(removed(fixture(file))).toEqual(golden);
        const hidden = segment(225, tiffThumbnail(fixture("A01b-no-app-at-all.jpg")));
        const extended = segment(225, ascii("http://ns.adobe.com/xmp/extension/\0data"));
        const comment = segment(254, concat(ascii("GPS canary"), soi, eoi));
        for (const discarded of [hidden, comment, concat(segment(225, ascii("http://ns.adobe.com/xap/1.0/\0x")), extended)]) {
            expect(removed(inserted(discarded, golden, 20))).toEqual(golden);
        }
        const rotated = fixture("A04-o6-orientation-6.jpg");
        expect(removed(rotated)).toEqual(inserted(orientationOracle(6), golden, 20));
        const colored = fixture("A05b-icc-with-exif-orientation-6.jpg");
        const { start, end } = marker(ok(walkExifJpeg(colored)), 226);
        expect(removed(colored)).toEqual(inserted(concat(orientationOracle(6), colored.slice(start, end)), golden, 20));
    });

    it("A-T07.04 A-T09.03 preserves exact ordered source spans and logical ICC sequence", () => {
        const all = fixture("A09-multiple-segments.jpg");
        const source = concat(all.slice(0, 1960), all.slice(2396, 2482), all.slice(1960, 2396),
            all.slice(2482, 2744), all.slice(2774));
        const golden = concat(all.slice(0, 20), orientationOracle(6), all.slice(2396, 2482), all.slice(1960, 2396), all.slice(2774));
        expect(removed(source)).toEqual(golden);
        expect(verifyExifOutput(source, golden)).toEqual({
            ok: true, value: { orientation: 6, icc: true, jfif: true, adobeApp14: true },
        });
    });

    it("A-T07.05 A-T07.06 normalizes thumbnail JFIF, removes padding, and permits exact idempotence", () => {
        const golden = fixture("A01-no-exif.jpg");
        const base = fixture("A01b-no-app-at-all.jpg");
        const untrimmed = inserted(concat(jfif(1, 0, 1, 1, 1, bytes(1, 2, 3)),
            jfxx(0x10, concat(soi, eoi)), jfxx(0x11, concat(bytes(1, 1), new Uint8Array(769))),
            jfxx(0x13, bytes(1, 1, 1, 2, 3)), segment(225, tiffThumbnail(base))), base);
        expect(removed(untrimmed)).toEqual(golden);
        expect(verifyExifOutput(untrimmed, golden).ok).toBe(true);
        expect(removed(golden)).toEqual(golden);
        expect(removed(base)).toEqual(base);
        expect(removed(fixture("A10d-zero-padding-trailer.jpg"))).toEqual(golden);
        const canonical = inserted(orientationOracle(6), golden, 20);
        expect(removed(canonical)).toEqual(canonical);
    });

    it("A-T07.07 bounds allocation and rejects incorrect assembled coverage", () => {
        const retention = { orientation: null, icc: false, jfif: false, adobeApp14: false };
        for (const byteCount of [-1, 0, 1, 3, 26_214_401]) {
            expect(assembleExifOutput({ byteCount, part: [bytes(1, 2)], retention })).toEqual({ ok: false, code: "output" });
        }
        expect(assembleExifOutput({ byteCount: 2, part: [], retention })).toEqual({ ok: false, code: "output" });
    });

    it("A-T08.01 A-T08.02 refuses ambiguous APP and appended images without producing removal bytes", async () => {
        const refusalCase = [
            { id: "A-R1-01", input: concat(baseline(), baseline()), code: "trailing-data" },
            { id: "A-R1-02", input: inserted(segment(226, ascii("MPF\0"))), code: "mpf" },
            { id: "A-R1-03", input: fixture("A10a-mpf-with-secondary-image.jpg"), code: "trailing-data" },
        ] as const;
        const inspect = vi.fn(async () => undefined);
        for (const { id, input, code } of refusalCase) {
            const original = input.slice();
            expect(admitExifJpeg(input), id).toStrictEqual({ ok: false, code });
            const outcome = await handleExifWorkerRequest({ id: 1, operation: "remove", bytes: input.buffer }, inspect);
            expect(outcome, id).toStrictEqual({ id: 1, status: "failed", code });
            expect(inspect, id).not.toHaveBeenCalled();
            expect(input, id).toEqual(original);
        }
        expect(admitExifJpeg(fixture("A10b-trailing-nonzero-data.jpg"))).toEqual({ ok: false, code: "trailing-data" });
        expect(ok(admitExifJpeg(fixture("A10d-zero-padding-trailer.jpg"))).walk.zeroTrailerBytes).toBeGreaterThan(0);
        for (const path of ["A09-multiple-segments.jpg", "A10e-jumbf-app11.jpg", "A10f-unrecognized-app4.jpg"]) {
            expect(admitExifJpeg(fixture(path))).toEqual({ ok: false, code: "unsupported-app" });
        }
    });

    it("A-T08.03 A-T08.04 rejects invalid transform, malformed EXIF and ICC, and wrong signatures", () => {
        for (const [components, leading, transform, accepted] of [
            [1, false, 0, true], [1, false, 1, false], [3, false, 0, true], [3, false, 1, true],
            [3, true, 0, false], [3, true, 1, true], [3, false, 2, false], [3, false, 3, false],
        ] as const) {
            const result = admitExifJpeg(inserted(leading ? concat(jfif(), adobe(transform)) : adobe(transform), jpeg(components)));
            expect(result).toMatchObject(accepted ? { ok: true } : { ok: false, code: "color-transform" });
        }
        for (const input of [adobe(1, 11), adobe(1, 13), concat(adobe(1), adobe(1))]) {
            expect(admitExifJpeg(inserted(input))).toEqual({ ok: false, code: "color-transform" });
        }
        const gps = fixture("A03-gps.jpg");
        expect(admitExifJpeg(inserted(icc(profile(131), 1, 1), gps, 20))).toEqual({ ok: false, code: "icc" });
        expect(admitExifJpeg(inserted(concat(icc(profile(), 1, 1), segment(225, tiff(9))), gps, 20)))
            .toEqual({ ok: false, code: "orientation" });
        for (const input of [fixture("A10h-png-exif-chunk.png"), fixture("A10i-webp-vp8x-exif-chunk.webp"),
            bytes(73, 73, 42, 0), bytes(0, 0, 0, 12, 102, 116, 121, 112, 104, 101, 105, 99)]) {
            expect(detectExifJpeg(input)).toEqual({ ok: false, code: "not-jpeg" });
            expect(admitExifJpeg(input)).toEqual({ ok: false, code: "not-jpeg" });
        }
    });

    it("A-T09.01 A-T09.02 emits literal canonical orientation only in its permitted slot", () => {
        for (const value of [2, 3, 4, 5, 6, 7, 8] as RetainedOrientation[]) {
            expect(makeExifOrientationSegment(value)).toEqual(orientationOracle(value));
            for (const [lead, offset] of [[bytes(), 2], [jfif(), 20]] as const) {
                const clean = inserted(lead);
                expect(removed(inserted(segment(225, tiff(value, false)), clean, offset)))
                    .toEqual(inserted(orientationOracle(value), clean, offset));
            }
        }
        expect(removed(fixture("A04-o1-orientation-1-explicit.jpg"))).toEqual(fixture("A01-no-exif.jpg"));
    });

    it("A-T10.01 A-T10.02 A-T10.03 A-T10.04 A-T10.05 A-T10.06 verifier detects deliberate mutations", () => {
        const iccProfile = fixture("icc-swapped-rg.icc");
        const chunk = iccChunks(iccProfile, 234);
        const source = inserted(concat(jfif(), segment(225, tiff(6, false)), segment(254, ascii("private")),
            ...chunk, adobe(1)));
        const canonical = orientationOracle(6);
        const untouched = baseline();
        const header = concat(soi, jfif(), canonical, ...chunk, adobe(1));
        const candidate = concat(header, untouched.slice(2));
        expect(verifyExifOutput(source, candidate).ok).toBe(true);
        const structuralMutation = change(candidate, header.length + 5, 2);
        const entropyMutation = change(candidate, candidate.length - 4, 19);
        const movedTables = concat(header, huffman, quantizer, untouched.slice(2 + quantizer.length + huffman.length));
        const movedChunks = concat(soi, jfif(), canonical, chunk[1], chunk[0], adobe(1), untouched.slice(2));
        const shiftedOrientation = concat(soi, jfif(), ...chunk, adobe(1), canonical, untouched.slice(2));
        const profileText = Buffer.from(iccProfile).indexOf("CANARY-ICC-DESC", 0, "ascii");
        expect(profileText).toBeGreaterThanOrEqual(0);
        const iccTextByte = 20 + canonical.length + (profileText < 234 ? 0 : chunk[0].length) +
            18 + profileText % 234;
        const adobeFlag = header.length - 3;
        const eligibleMutations = [structuralMutation, entropyMutation, movedTables, movedChunks, shiftedOrientation,
            change(candidate, 20 + 28, 8), inserted(canonical, candidate, 20),
            change(candidate, iccTextByte, 42), change(candidate, adobeFlag, 42), change(candidate, 15, 2),
            inserted(segment(254, ascii("GPS canary")), candidate, 20), inserted(segment(225, tiff(6, false)), candidate, 20),
            inserted(jfxx(0x10, concat(soi, eoi)), candidate, 20), concat(candidate, bytes(0))];
        for (const mutation of eligibleMutations) {
            expect(admitExifJpeg(mutation).ok).toBe(true);
            expect(verifyExifOutput(source, mutation)).toEqual({ ok: false, code: "output" });
        }
        for (const mutation of [inserted(segment(228, ascii("unknown")), candidate, 20), concat(candidate, bytes(1))]) {
            expect(admitExifJpeg(mutation).ok).toBe(false);
            expect(verifyExifOutput(source, mutation)).toEqual({ ok: false, code: "output" });
        }
    });

    it("A-SUP-01 validates deliberately inconsistent plan figures and fixed fallback basename", () => {
        expect(exifDownloadName("  .jpg")).toBe("image-metadata-removed.jpg");
        expect(exifDownloadName(" private.name.png ")).toBe("private.name-metadata-removed.jpg");
        expect(planExifRemoval(bytes(0), ok(admitExifJpeg(baseline())))).toEqual({ ok: false, code: "output" });
    });

    it("A-SUP-06 removes metadata after the scan without changing stuffing or EOI fill", () => {
        const encoded = bytes(42, 255, 0, 19);
        const envelope = jpeg(3, frame(), scan(), encoded).slice(0, -2);
        const source = concat(envelope, segment(254, concat(ascii("after-scan"), eoi)), bytes(255), eoi);
        const expected = concat(envelope, bytes(255), eoi);
        expect(removed(source)).toEqual(expected);
        expect(verifyExifOutput(source, expected).ok).toBe(true);
        expect(verifyExifOutput(source, source)).toEqual({ ok: false, code: "output" });
    });
});

describe("bounded source reports", () => {
    const exifOnly = () => ok(admitExifJpeg(inserted(segment(225, tiff(1)))));

    it("A-T11.03 validates numerical GPS pairs and literal DMS boundaries", () => {
        const pairs = [
            [{ latitude: 12.5824388889, longitude: -98.1184722222 }, ["12.5824388889", "-98.1184722222"]],
            [{ latitude: -90, longitude: 180 }, ["-90", "180"]],
            [{ latitude: 90, longitude: -180 }, ["90", "-180"]],
            [{ GPSLatitude: [12, 30, 0], GPSLatitudeRef: "S", GPSLongitude: [98, 15, 0], GPSLongitudeRef: "E" }, ["-12.5", "98.25"]],
        ] as const;
        for (const [gps, values] of pairs) {
            const report = normalizeExifInspection(exifOnly(), [{ family: "tiff", status: "parsed", value: { gps } }]);
            expect(report.fields.map(field => field.value)).toEqual(values);
        }
        for (const gps of [{ latitude: 1 }, { latitude: 91, longitude: 0 }, { latitude: 0, longitude: 181 },
            { latitude: NaN, longitude: 1 }, { latitude: 1, longitude: Infinity },
            { GPSLatitude: [-12, 30, 0], GPSLatitudeRef: "N", GPSLongitude: [98, 15, 0], GPSLongitudeRef: "E" },
            { GPSLatitude: [12, 60, 0], GPSLatitudeRef: "N", GPSLongitude: [98, 15, 0], GPSLongitudeRef: "E" }]) {
            const report = normalizeExifInspection(exifOnly(), [{ family: "tiff", status: "parsed", value: { gps } }]);
            expect(report.fields).toEqual([]);
            expect(report.status).toBe("partial");
        }
        const absent = normalizeExifInspection(exifOnly(), [{ family: "tiff", status: "parsed", value: { ifd0: {} } }]);
        expect(absent.presentFamily).toEqual(["EXIF"]);
        expect(absent.status).toBe("read");
    });

    it("A-T11.05 A-SUP-02 accepts bounded own values and flags duplicated or post-scan carriers", () => {
        const nested = Object.assign(Object.create({
            get Model() { throw new Error("Inherited getter must not run."); },
        }), { Make: "🚀".repeat(513), Artist: { invalid: true }, Copyright: new Uint8Array(1) });
        const xmp = segment(225, ascii("http://ns.adobe.com/xap/1.0/\0x"));
        const tiffPacket = { family: "tiff", status: "parsed", value: { ifd0: nested, exif: { ISO: 200 } } } as const;
        const xmpPacket = { family: "xmp", status: "parsed", value: { dc: { creator: Array<string>(17).fill("Author") } } } as const;
        const start = inserted(concat(segment(225, tiff(1)), segment(225, tiff(1))));
        const input = concat(start.slice(0, -2), xmp, eoi);
        const report = normalizeExifInspection(ok(admitExifJpeg(input)), [tiffPacket, xmpPacket]);
        expect(report.status).toBe("partial");
        expect(report.fields).toEqual([
            { family: "EXIF", label: "Camera make", value: "🚀".repeat(512) },
            { family: "EXIF", label: "ISO", value: "200" },
            { family: "XMP", label: "Creator", value: Array<string>(16).fill("Author").join(", ") },
        ]);
        const accessor = Object.defineProperty({}, "Make", { get() { throw new Error("Own accessor must not run."); } });
        const guarded = normalizeExifInspection(exifOnly(), [{ family: "tiff", status: "parsed", value: { ifd0: accessor } }]);
        expect(guarded).toMatchObject({ fields: [], status: "partial" });
    });
});
