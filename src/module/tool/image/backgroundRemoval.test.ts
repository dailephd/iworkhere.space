import { readFileSync } from "node:fs";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import {
    BACKGROUND_REMOVAL_ENVELOPE as envelope, BACKGROUND_REMOVAL_MASK_POLICY as policy, MAX_IDAT_BYTES,
    composeBackgroundRemovalAlpha, encodeBackgroundRemovalPng, makeU2netpTensor, readBackgroundRemovalHeader,
    readU2netpMask, validateBackgroundRemovalSource, verifyBackgroundRemovalPng,
} from "./backgroundRemoval";

const signal = () => new AbortController().signal;
const frame = (width: number, height: number) => ({ width, height });
const check = (width: number, height: number, bytes: number | null = null) =>
    validateBackgroundRemovalSource(frame(width, height), bytes, envelope).kind;
const dimension = frame(1, 2);
const alpha = [17, 19, 23, 0, 101, 203, 251, 1];
const createDeflate = () => new CompressionStream("deflate");
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function chunk(type: string, payload: Uint8Array) {
    const tag = Buffer.from(type, "ascii");
    const data = Buffer.alloc(12 + payload.length);
    data.writeUInt32BE(payload.length);
    data.set(tag, 4);
    data.set(payload, 8);
    data.writeUInt32BE(crc32(payload, crc32(tag)), 8 + payload.length);
    return data;
}

function ihdr(width = 1, height = 2, flags = [8, 6, 0, 0, 0]) {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width);
    header.writeUInt32BE(height, 4);
    header.set(flags, 8);
    return chunk("IHDR", header);
}

const scanline = Buffer.from([0, 17, 19, 23, 0, 0, 101, 203, 251, 1]);
const idat = chunk("IDAT", deflateSync(scanline));
const end = chunk("IEND", Buffer.alloc(0));
const known = () => new Blob([signature, ihdr(), idat, end], { type: "image/png" });
const verify = (parts: BlobPart[], type = "image/png") =>
    verifyBackgroundRemovalPng(new Blob(parts, { type }), dimension, envelope, signal());

function rawMask(min: number, max: number) {
    const data = new Float32Array(102_400).fill(min);
    data[102_399] = max;
    return { type: "float32", dims: [1, 1, 320, 320], data };
}

function compressedPacket(size: number, hooks?: { readCancel: () => void; writeAbort: () => void }) {
    return () => ({
        readable: new ReadableStream<Uint8Array>({
            start(controller) { controller.enqueue(new Uint8Array(size)) },
            pull(controller) { if (!hooks) controller.close() },
            cancel() { hooks?.readCancel() },
        }),
        writable: new WritableStream<Uint8Array>({
            abort() { hooks?.writeAbort() },
        }),
    });
}

function rgba(width: number, height: number, value = 255) {
    return Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) => [17, 255, 83, value][i % 4]);
}

function frameData(bytes: Uint8Array) {
    const buffer = Buffer.from(bytes);
    const payload: Buffer[] = [];
    const sizes: number[] = [];
    expect(buffer.subarray(0, 8)).toEqual(signature);
    let count = 0;
    for (let at = 8; at < buffer.length;) {
        const length = buffer.readUInt32BE(at);
        const tag = buffer.toString("ascii", at + 4, at + 8);
        const contents = buffer.subarray(at + 8, at + 8 + length);
        expect(crc32(buffer.subarray(at + 4, at + 8 + length))).toBe(buffer.readUInt32BE(at + 8 + length));
        if (count++ === 0) expect(tag).toBe("IHDR");
        if (tag === "IDAT") { payload.push(contents); sizes.push(length) }
        if (tag === "IEND") expect(at + length + 12).toBe(buffer.length);
        at += length + 12;
    }
    return { payload: Buffer.concat(payload), sizes };
}

describe("Background removal raster admission", () => {
    it.each([0, -1, 1.5, NaN, Infinity, 2 ** 53])("C-T01-14 rejects either bad axis %s", axis => {
        expect(check(axis, 1)).toBe("failure");
        expect(check(1, axis)).toBe("failure");
    });
    it.each([8191, 8192, 8193])("C-T01-15 C-R1-T02 checks axis neighbors %i in both orientations", limit => {
        const expected = limit > 8192 ? "failure" : "source";
        expect(check(limit, 1)).toBe(expected);
        expect(check(1, limit)).toBe(expected);
    });
    it("C-T01-16 C-R1-T01 checks the exact area boundary independently of side limit", () => {
        const wide = { ...envelope, maxSide: 12_000_001 };
        for (const [pixels, expected] of [[11_999_999, "source"], [12_000_000, "source"], [12_000_001, "failure"]] as const) {
            expect(validateBackgroundRemovalSource(frame(pixels, 1), null, wide).kind).toBe(expected);
        }
        expect(check(4000, 3000)).toBe("source");
        expect(check(4000, 3001)).toBe("failure");
    });
    it("C-T01-17 C-T01-18 accepts exact buffer size and dimension-only validation", () => {
        expect([7, 8, 9].map(length => check(2, 1, length))).toEqual(["failure", "source", "failure"]);
        expect(check(1, 1)).toBe("source");
        expect(check(1, 1, 4)).toBe("source");
    });
    it("C-SUP-01 refuses APNG, malformed IHDR, truncated chunks and repeated IHDR before decode", async () => {
        for (const parts of [[signature, ihdr(), chunk("acTL", new Uint8Array(8)), idat, end],
            [signature, ihdr(1, 2, [4, 6, 0, 0, 0]), idat, end],
            [signature, ihdr(), idat.subarray(0, idat.length - 1)],
            [signature, ihdr(), ihdr(), idat, end]]) {
            expect(await readBackgroundRemovalHeader(new Blob(parts), envelope, signal())).toEqual({ kind: "failure", code: "format" });
        }
    });
    it("C-SUP-02 rejects animated or contradicting WebP flags and exact RIFF boundaries", async () => {
        const source = readFileSync("test/fixtures/background-removal/opaque.webp");
        const animation = Buffer.alloc(18);
        animation.write("VP8X");
        animation.writeUInt32LE(10, 4);
        animation[8] = 2;
        animation[12] = 3;
        animation[15] = 2;
        const variants = [Buffer.concat([source.subarray(0, 12), animation, source.subarray(12)]),
            Buffer.concat([source.subarray(0, 12), Buffer.from(animation), source.subarray(12)]), Buffer.from(source)];
        variants[0].writeUInt32LE(variants[0].length - 8, 4);
        variants[1].writeUInt32LE(variants[1].length - 8, 4);
        variants[1][20] = 0;
        variants[1][24] = 5;
        variants[2].writeUInt32LE(source.length - 9, 4);
        for (const variant of variants) {
            expect(await readBackgroundRemovalHeader(new Blob([variant]), envelope, signal())).toEqual({ kind: "failure", code: "format" });
        }
    });
});

describe("U2NETP tensor, confidence and composition", () => {
    it("C-T02-01 uses planar ordering, image maximum and separate channels", () => {
        const pixels = new Uint8ClampedArray(409_600);
        pixels.set([16, 32, 64, 255]);
        pixels.set([64, 16, 32, 255], 409_596);
        const result = makeU2netpTensor(pixels);
        expect(result.kind).toBe("tensor");
        if (result.kind !== "tensor") return;
        expect(result.data[0]).toBeCloseTo((0.25 - 0.485) / 0.229);
        expect(result.data[102_400]).toBeCloseTo((0.5 - 0.456) / 0.224);
        expect(result.data[204_800]).toBeCloseTo((1 - 0.406) / 0.225);
        expect(result.data[102_399]).toBeCloseTo((1 - 0.485) / 0.229);
        expect(result.data[204_799]).toBeCloseTo((0.25 - 0.456) / 0.224);
        expect(result.data[307_199]).toBeCloseTo((0.5 - 0.406) / 0.225);
    });
    it.each([0, 1, 2])("C-T02-02 maximum channel %i is independent of alpha", channel => {
        const pixels = new Uint8ClampedArray(409_600);
        pixels[409_596 + channel] = 63;
        pixels[409_599] = 255;
        const result = makeU2netpTensor(pixels);
        if (result.kind !== "tensor") throw new Error("tensor expected");
        expect(result.data[channel * 102_400 + 102_399]).toBeCloseTo([2.2489, 2.4286, 2.64][channel]);
    });
    it("C-T02-03 C-T02-04 all-black finite and uniformly nonblack scale to one even with varied alpha", () => {
        for (const intensity of [0, 128, 255]) {
            const pixels = new Uint8ClampedArray(409_600).fill(intensity);
            for (let i = 3; i < pixels.length; i += 4) pixels[i] = (i % 8 === 3 ? 0 : 255);
            const result = makeU2netpTensor(pixels);
            if (result.kind !== "tensor") throw new Error("tensor expected");
            expect(result.data.every(Number.isFinite)).toBe(true);
            expect(result.data[1]).toBeCloseTo(intensity ? 2.2489 : -2.1179);
        }
    });
    it("C-T02-05 refuses wrong buffer representation and adjacent lengths", () => {
        for (const pixels of [new Uint8ClampedArray(409_599), new Uint8ClampedArray(409_601), new Float32Array(409_600)]) {
            expect(makeU2netpTensor(pixels as Uint8ClampedArray)).toEqual({ kind: "failure", code: "source-alpha" });
        }
    });
    it("C-T03-01 C-T04-01 normalizes independent low, high and interior values", () => {
        const input = rawMask(0.125, 0.875);
        input.data[1] = 0.25;
        input.data[2] = 0.5;
        const result = readU2netpMask(input, policy);
        if (result.kind !== "mask") throw new Error("mask expected");
        expect(Array.from(result.mask.data.slice(0, 3))).toEqual([0, Math.fround(1 / 6), 0.5]);
        expect(result.mask.data.at(-1)).toBe(1);
    });
    it("C-T03-02 C-T03-03 C-T03-04 refuses wrong shape, type, representation and length", () => {
        const input = rawMask(0, 1);
        const shapes = [[1, 1, 320], [1, 1, 320, 320, 1], [1, 2, 320, 320], [1, 1, 319, 320], [1, 1, 320, 321], undefined];
        const stores = [new Uint8Array(102_400), [], new Float64Array(102_400), new Float32Array(102_399), new Float32Array(102_401)];
        for (const variant of [null, [], { ...input, type: "float64" }, ...shapes.map(dims => ({ ...input, dims })),
            ...stores.map(data => ({ ...input, data }))]) {
            expect(readU2netpMask(variant, policy)).toEqual({ kind: "failure", code: "mask-invalid" });
        }
    });
    it.each([NaN, Infinity, -Infinity, -(2 ** -149), 1.000001])("C-T03-05 C-R1-T04 C-R1-T07 rejects malformed value %s before confidence", value => {
        for (const at of [0, 102_399]) {
            const input = rawMask(0, 0.125);
            input.data[at] = value;
            expect(readU2netpMask(input, policy)).toEqual({ kind: "failure", code: "mask-invalid" });
        }
    });
    it("C-T04-02 C-T04-05 C-R1-T07 recognizes uniform and low nonconstant masks without normalization", () => {
        for (const [min, max] of [[0, 0], [0.5, 0.5], [1, 1], [0, 0.058139503], [0, 0.0022391975], [0, 0.0034351349]]) {
            expect(readU2netpMask(rawMask(min, max), policy)).toEqual({ kind: "no-object" });
        }
    });
    it("C-T04-03 C-R1-T06 checks representable adjacent ranges and an exact custom threshold", () => {
        expect(readU2netpMask(rawMask(0.5 - 33 * 2 ** -25, 0.5), policy).kind).toBe("no-object");
        expect(readU2netpMask(rawMask(0.5 - 34 * 2 ** -25, 0.5), policy).kind).toBe("mask");
        const custom = { ...policy, minimumRange: 0.125 };
        for (const [min, expected] of [[0.75 + 2 ** -24, "no-object"], [0.75, "no-object"], [0.75 - 2 ** -24, "mask"]] as const) {
            expect(readU2netpMask(rawMask(min, 0.875), custom).kind).toBe(expected);
        }
    });
    it("C-T04-04 C-R1-T05 checks Float32 neighbors of the inclusive exact confidence edge", () => {
        for (const [max, kind] of [[0.5 - 2 ** -25, "no-object"], [0.5, "mask"], [0.5 + 2 ** -24, "mask"]] as const) {
            expect(readU2netpMask(rawMask(0, max), policy).kind).toBe(kind);
        }
    });
    it("C-T04-06 refuses absent and invalid policy", () => {
        for (const minimumRange of [NaN, -0.1, 1.1, Infinity]) {
            expect(readU2netpMask(rawMask(0, 1), { ...policy, minimumRange }).kind).toBe("failure");
        }
        expect(readU2netpMask(rawMask(0, 1), undefined as never).kind).toBe("failure");
    });
    const interpolation = [
        ["C-T05-01", 2, 2, [0, 0.25, 0.5, 1], 2, 2, [0, 64, 128, 255]],
        ["C-T05-02", 2, 1, [0, 1], 4, 1, [0, 64, 191, 255]],
        ["C-T05-03", 2, 1, [0, 1], 3, 1, [0, 128, 255]],
        ["C-T05-03", 1, 2, [0, 1], 1, 3, [0, 128, 255]],
        ["C-T05-04", 4, 1, [0, 0.2, 0.6, 1], 2, 1, [26, 204]],
        ["C-T05-05", 2, 2, [0, 0, 0, 1], 1, 1, [64]],
        ["C-T05-06", 1, 1, [0.5], 3, 2, [128, 128, 128, 128, 128, 128]],
        ["C-T05-06", 1, 1, [0.5], 1, 3, [128, 128, 128]],
        ["C-T05-06", 1, 1, [0.5], 3, 1, [128, 128, 128]],
    ] as const;
    for (const [id, maskWidth, maskHeight, data, width, height, alphas] of interpolation) {
        it(id + " C-R1-T08 independent center weights for " + width + "x" + height, () => {
            const pixels = rgba(width, height);
            expect(composeBackgroundRemovalAlpha(pixels, frame(width, height),
                { width: maskWidth, height: maskHeight, data: Float32Array.from(data) }, envelope).kind).toBe("source");
            expect(pixels).toEqual(Uint8ClampedArray.from(alphas.flatMap(value => [17, 255, 83, value])));
        });
    }
    it("C-T05-07 rejects invalid masks before mutating any raster byte", () => {
        for (const data of [[NaN], [-0.25], [1.25], []]) {
            const pixels = rgba(2, 1);
            expect(composeBackgroundRemovalAlpha(pixels, frame(2, 1),
                { width: 1, height: 1, data: Float32Array.from(data) }, envelope).kind).toBe("failure");
            expect(pixels).toEqual(rgba(2, 1));
        }
    });
    it("C-T06-01 C-T06-02 C-R1-T09 preserves every alpha product and catches replacement alpha", () => {
        const exact = [[0, 0, 0, 0, 0], [0, 0, 1, 1, 1], [0, 32, 64, 95, 127],
            [0, 32, 64, 96, 128], [0, 64, 127, 191, 254], [0, 64, 128, 191, 255]];
        [0, 1, 127, 128, 254, 255].forEach((value, i) => [0, 0.25, 0.5, 0.75, 1].forEach((multiplier, j) => {
            const pixels = rgba(1, 1, value);
            composeBackgroundRemovalAlpha(pixels, frame(1, 1), { width: 1, height: 1, data: Float32Array.of(multiplier) }, envelope);
            expect(Array.from(pixels)).toEqual([17, 255, 83, exact[i][j]]);
        }));
        expect(Math.round(255 / 2)).not.toBe(exact[1][2]);
    });
    it("C-T06-03 invariant under 80 seeded RGBA pixels", () => {
        let random = 0xc09a;
        const pixels = Uint8ClampedArray.from({ length: 320 }, () => {
            random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
            return random >>> 24;
        });
        const original = pixels.slice();
        const mask = Float32Array.from({ length: 80 }, (_, i) => (i % 5) / 4);
        composeBackgroundRemovalAlpha(pixels, frame(80, 1), { width: 80, height: 1, data: mask }, envelope);
        for (let i = 0; i < 80; i++) {
            expect(pixels.slice(i * 4, i * 4 + 3)).toEqual(original.slice(i * 4, i * 4 + 3));
            expect(pixels[i * 4 + 3]).toBe(Math.floor((original[i * 4 + 3] * (i % 5) + 2) / 4));
        }
    });
});

describe("bounded straight RGBA PNG", () => {
    it("C-T07-01 C-T07-02 C-R1-T13 independently inflates ordinary and low-alpha output", async () => {
        for (const [dimensions, input, expected] of [[dimension, alpha, [...scanline]], [frame(2, 1), [1, 2, 3, 255, 4, 5, 6, 255], [0, 1, 2, 3, 255, 4, 5, 6, 255]]] as const) {
            const result = await encodeBackgroundRemovalPng(Uint8ClampedArray.from(input), dimensions, envelope, createDeflate, signal());
            if (result.kind !== "png") throw new Error("PNG expected");
            expect(await verifyBackgroundRemovalPng(result.blob, dimensions, envelope, signal())).toMatchObject({ kind: "png" });
            const decoded = frameData(new Uint8Array(await result.blob.arrayBuffer()));
            expect(decoded.sizes).toHaveLength(1);
            expect([...inflateSync(decoded.payload)]).toEqual(expected);
        }
    });
    it.each([MAX_IDAT_BYTES - 1, MAX_IDAT_BYTES, MAX_IDAT_BYTES + 1, 8_388_607, 8_388_608, 8_388_609])(
        "C-T07-03 C-R1-T10 frames a compressed size of %i without overlarge chunks", async size => {
            const result = await encodeBackgroundRemovalPng(Uint8ClampedArray.from(alpha), dimension, envelope, compressedPacket(size), signal());
            if (result.kind !== "png") throw new Error("framed output expected");
            const { sizes } = frameData(new Uint8Array(await result.blob.arrayBuffer()));
            expect(sizes).toHaveLength(Math.ceil(size / MAX_IDAT_BYTES));
            expect(sizes.every(length => length > 0 && length <= MAX_IDAT_BYTES)).toBe(true);
            expect(sizes.reduce((a, b) => a + b, 0)).toBe(size);
        });
    it("C-T07-04 independently inflates seeded real high-entropy multiple IDATs", async () => {
        let seed = 0xc07001;
        const input = Uint8ClampedArray.from({ length: 600 * 600 * 4 }, () => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed >>> 24;
        });
        const result = await encodeBackgroundRemovalPng(input, frame(600, 600), envelope, createDeflate, signal());
        if (result.kind !== "png") throw new Error("PNG expected");
        const { payload, sizes } = frameData(new Uint8Array(await result.blob.arrayBuffer()));
        expect(sizes).toHaveLength(2);
        const decoded = inflateSync(payload);
        const bytes = Buffer.alloc(input.length);
        for (let row = 0; row < 600; row++) {
            const at = row * 2401;
            if (decoded[at] !== 0) throw new Error("Unexpected PNG row filter");
            decoded.copy(bytes, row * 2400, at + 1, at + 2401);
        }
        expect(bytes.equals(Buffer.from(input))).toBe(true);
    });
    it("C-T07-05 imposes exact byte caps independently on encode and verify", async () => {
        const blob = known();
        const bytes = deflateSync(scanline).length;
        for (const adjustment of [-1, 0, 1]) {
            const limits = { ...envelope, maxOutputBytes: blob.size + adjustment };
            expect((await verifyBackgroundRemovalPng(blob, dimension, limits, signal())).kind).toBe(adjustment < 0 ? "failure" : "png");
            const output = await encodeBackgroundRemovalPng(Uint8ClampedArray.from(alpha), dimension, limits, compressedPacket(bytes), signal());
            expect(output.kind).toBe(adjustment < 0 ? "failure" : "png");
        }
    });
    it("C-R1-T11 admits exactly 50 MiB including fifty chunk wrappers, refuses one more byte", async () => {
        const exact = 52_428_800 - 45 - 50 * 12;
        const output = await encodeBackgroundRemovalPng(Uint8ClampedArray.from(alpha), dimension, envelope, compressedPacket(exact), signal());
        expect(output).toMatchObject({ kind: "png", blob: { size: 52_428_800 } });
        expect(await encodeBackgroundRemovalPng(Uint8ClampedArray.from(alpha), dimension, envelope, compressedPacket(exact + 1), signal()))
            .toEqual({ kind: "failure", code: "output-limit" });
    });
    it("C-T07-06 C-T07-07 C-T07-08 rejects independent framing, CRC, cutoff, ordering and MIME mutants", async () => {
        const badCrc = Buffer.from(idat);
        badCrc[8] ^= 1;
        const changedChecksum = Buffer.from(idat);
        changedChecksum[changedChecksum.length - 1] ^= 1;
        const badLength = Buffer.from(idat);
        badLength.writeUInt32BE(0xffffffff);
        const badSignature = Buffer.from(signature);
        badSignature[0] = 0;
        for (const parts of [[badSignature, ihdr(), idat, end], [signature, ihdr(2, 2), idat, end],
            [signature, ihdr(1, 2, [8, 2, 0, 0, 0]), idat, end], [signature, ihdr(1, 2, [8, 6, 0, 0, 1]), idat, end],
            [signature, ihdr(), ihdr(), idat, end], [signature, ihdr(), badLength, end], [signature, ihdr(), end],
            [signature, ihdr(), chunk("IDAT", Buffer.alloc(0)), end],
            [signature, ihdr(), idat, chunk("tEXt", Buffer.from("canary")), idat, end],
            [signature, ihdr(), badCrc, end], [signature, ihdr(), changedChecksum, end], [signature, ihdr(), idat, end.subarray(0, 11)],
            [signature, ihdr(), idat, end, end], [signature, ihdr(), idat, end, Uint8Array.of(0)], []]) {
            expect(await verify(parts)).toEqual({ kind: "failure", code: "output-invalid" });
        }
        expect((await verify([signature, ihdr(), idat, end], "image/jpeg")).kind).toBe("failure");
    });
    it("C-T07-09 C-R1-T12 fails closed on faults and cancels peer stream ownership", async () => {
        const call = (make: Parameters<typeof encodeBackgroundRemovalPng>[3], abort = signal()) =>
            encodeBackgroundRemovalPng(Uint8ClampedArray.from(alpha), dimension, envelope, make, abort);
        expect((await call(() => { throw new Error("private data") })).kind).toBe("failure");
        const readCancel = vi.fn();
        expect((await call(() => ({
            readable: new ReadableStream({ cancel: readCancel }),
            writable: new WritableStream({ write() { throw new Error("write") } }),
        }))).kind).toBe("failure");
        expect(readCancel).toHaveBeenCalledOnce();
        const writeAbort = vi.spyOn(WritableStreamDefaultWriter.prototype, "abort");
        expect((await call(() => ({
            readable: new ReadableStream({ start(controller) { controller.error(new Error("read")) } }),
            writable: new WritableStream(),
        }))).kind).toBe("failure");
        expect(writeAbort).toHaveBeenCalledOnce();
        writeAbort.mockRestore();
        const controller = new AbortController();
        const cancel = vi.fn();
        const abort = vi.fn();
        const result = call(() => ({
            readable: new ReadableStream({ cancel }),
            writable: new WritableStream({ write() { controller.abort() }, abort }),
        }), controller.signal);
        expect((await result).kind).toBe("failure");
        expect(cancel).toHaveBeenCalledOnce();
        expect(abort).toHaveBeenCalledOnce();
    });
});

function coverageOracle(reference: readonly number[], alpha: readonly number[]) {
    let overlap = 0;
    let union = 0;
    for (const [index, expected] of reference.entries()) {
        const actual = alpha[index] >= 128;
        if (expected && actual) overlap++;
        if (expected || actual) union++;
    }
    return { overlap, union, iou: union ? overlap / union : 1 };
}

function referenceMask(name: string): number[] {
    const data = readFileSync("test/fixtures/background-removal/" + name);
    expect(data[24]).toBe(8);
    expect(data[25]).toBe(0);
    const width = data.readUInt32BE(16);
    const height = data.readUInt32BE(20);
    const scanlines = inflateSync(frameData(data).payload);
    const result: number[] = [];
    for (let row = 0; row < height; row++) {
        const at = row * (width + 1);
        expect(scanlines[at]).toBe(0);
        for (let x = 1; x <= width; x++) result.push(scanlines[at + x] === 255 ? 1 : 0);
    }
    return result;
}

describe("independent synthetic quality oracles", () => {
    it("C-T12-01 C-T12-02 handles threshold equality, union and empty cases", () => {
        expect(coverageOracle([1, 1, 0, 0], [255, 0, 128, 16])).toEqual({ overlap: 1, union: 3, iou: 1 / 3 });
        expect(coverageOracle([0, 0], [0, 0])).toEqual({ overlap: 0, union: 0, iou: 1 });
        expect(coverageOracle([0, 0], [128, 0])).toEqual({ overlap: 0, union: 1, iou: 0 });
    });
    it("C-T12-03 C-T12-04 reports per-label loss separately from object-wide scores", () => {
        const labelRecall = (labels: string[], output: number[], id: string) => {
            const indices = labels.flatMap((label, i) => label === id ? [i] : []);
            return indices.filter(i => output[i] >= 128).length / indices.length;
        };
        const strand = ["core", "core", "strand", "strand", "background"];
        expect(["core", "strand"].map(label => labelRecall(strand, [255, 255, 0, 0, 0], label))).toEqual([1, 0]);
        const several = ["A", "A", "B", "B", "C", "C"];
        expect(["A", "B", "C"].map(label => labelRecall(several, [255, 255, 255, 0, 0, 0], label))).toEqual([1, 0.5, 0]);
    });
    it("C-T12-05 transparency comparison catches alpha increases even when threshold labels match", () => {
        const source = [0, 128, 255];
        const valid = (output: number[]) => output.every((value, index) => value >= 0 && value <= source[index]);
        expect(valid([0, 64, 255])).toBe(true);
        expect(valid([1, 64, 255])).toBe(false);
        expect(valid([0, 129, 255])).toBe(false);
    });
    it.each([
        ["c01-isolated.ref.png", 70_688], ["c02-complex-bg.ref.png", 64_104], ["c05-multi.ref.png", 83_046],
    ] as const)("C-T12-06 rejects trivial masks with reference %s", (name, expectedForeground) => {
        const reference = referenceMask(name);
        expect(reference.reduce((total, value) => total + value, 0)).toBe(expectedForeground);
        expect(coverageOracle(reference, reference.map(value => value * 255)).iou).toBe(1);
        expect(coverageOracle(reference, reference.map(() => 255)).iou).toBeLessThan(0.98);
        expect(coverageOracle(reference, reference.map(() => 0)).iou).toBe(0);
    });
});
