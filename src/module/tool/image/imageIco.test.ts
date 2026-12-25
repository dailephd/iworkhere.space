import { deflateSync, crc32 } from "node:zlib";
import { expect, it } from "vitest";
import { encodePngIco, parseIcoDirectory } from "./imageIco";

function png(size: number) {
    function chunk(name: string, data: Buffer) {
        const type = Buffer.from(name);
        const framed = Buffer.alloc(data.length + 12);
        framed.writeUInt32BE(data.length);
        type.copy(framed, 4);
        data.copy(framed, 8);
        framed.writeUInt32BE(crc32(Buffer.concat([type, data])), data.length + 8);
        return framed;
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(size);
    header.writeUInt32BE(size, 4);
    header[8] = 8;
    header[9] = 6;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header),
        chunk("IDAT", deflateSync(Buffer.alloc(size * (size * 4 + 1)))), chunk("IEND", Buffer.alloc(0))]);
}

function independentlyPackage(payloads: readonly Buffer[]) {
    const directory = Buffer.alloc(6 + payloads.length * 16);
    directory.writeUInt16LE(1, 2);
    directory.writeUInt16LE(payloads.length, 4);
    let offset = directory.length;
    payloads.forEach((bytes, index) => {
        const item = 6 + index * 16;
        directory[item] = directory[item + 1] = 16;
        directory.writeUInt32LE(bytes.length, item + 8);
        directory.writeUInt32LE(offset, item + 12);
        offset += bytes.length;
    });
    return Buffer.concat([directory, ...payloads]);
}

it("I06 parses twenty duplicate-size entries by identity, marks unadmitted payload, and rejects count and malformed fields", () => {
    const frame = png(16);
    const mixed = independentlyPackage([frame, Buffer.from([40, 0, 0, 0]), ...Array<Buffer>(18).fill(frame)]);
    const entries = parseIcoDirectory(mixed);
    if (!entries.ok) throw new Error(entries.code);
    expect(entries.value.map(x => x.itemId)).toEqual(Array.from({ length: 20 }, (_, index) => "ico-frame-" + index));
    expect(entries.value[1].encoding).toBe("unsupported");
    expect(parseIcoDirectory(independentlyPackage(Array<Buffer>(21).fill(frame)))).toMatchObject({ ok: false, code: "resource-limit" });
    for (const [offset, value] of [[0, 1], [2, 2], [9, 1], [18, 0], [34, 70], [6, 32]]) {
        const bytes = Buffer.from(mixed);
        bytes[offset] = value;
        expect(parseIcoDirectory(bytes).ok).toBe(false);
    }
    const corrupt = Buffer.from(frame);
    corrupt[21] ^= 1;
    expect(parseIcoDirectory(independentlyPackage([corrupt])).ok).toBe(false);
});

it("I06 writes contiguous ordered PNG members and 256 zero directory bytes", () => {
    const frames = [16, 32, 256].map(width => ({ dimensions: { width, height: width }, bytes: png(width) }));
    const packed = encodePngIco(frames);
    if (!packed.ok) throw new Error(packed.code);
    const bytes = Buffer.from(packed.value);
    expect(bytes.readUInt16LE(4)).toBe(3);
    let cursor = 54;
    for (const [index, frame] of frames.entries()) {
        const at = 6 + index * 16;
        expect(bytes[at]).toBe(index === 2 ? 0 : frame.dimensions.width);
        expect(bytes.readUInt32LE(at + 12)).toBe(cursor);
        expect(bytes.subarray(cursor, cursor + bytes.readUInt32LE(at + 8))).toEqual(frame.bytes);
        cursor += frame.bytes.length;
    }
    expect(cursor).toBe(bytes.length);
    expect(encodePngIco([frames[0], frames[0]]).ok).toBe(false);
});
