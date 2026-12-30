import { deflateSync } from "node:zlib";

export interface TiffFixturePage {
    width: number;
    height: number;
    samples: Uint8Array;
    color?: 0 | 1 | 2;
    channels?: 1 | 3 | 4;
    orientation?: number;
    compression?: number;
    predictor?: number;
    stripRows?: number;
    tag?: readonly [number, number, readonly number[]];
    strip?: (input: Uint8Array, rowBytes: number) => Uint8Array;
}

function lzwLiteral(input: Uint8Array): Uint8Array {
    // A literal-only witness keeps the TIFF encoder independent of the production dictionary decoder.
    const codes = [256];
    for (const byte of input) {
        if (codes.length % 211 === 210) codes.push(256);
        codes.push(byte);
    }
    codes.push(257);
    const compressed = new Uint8Array(Math.ceil(codes.length * 9 / 8));
    codes.forEach((code, index) => {
        const bit = index * 9;
        const shift = 7 - bit % 8;
        compressed[bit >> 3] |= code >> (9 - (shift + 1));
        compressed[(bit >> 3) + 1] |= (code << shift) & 255;
    });
    return compressed;
}

function encodeStrip(input: Uint8Array, rowBytes: number, compression: number) {
    if (compression === 8) return deflateSync(input);
    if (compression === 5) return lzwLiteral(input);
    if (compression !== 32773) return input;
    const output: number[] = [];
    for (let row = 0; row < input.length; row += rowBytes) {
        for (let offset = row; offset < row + rowBytes; offset += 128) {
            const part = input.subarray(offset, Math.min(offset + 128, row + rowBytes));
            if (part.length >= 2 && part.every(value => value === part[0])) output.push(257 - part.length, part[0]);
            else output.push(part.length - 1, ...part);
        }
    }
    return Uint8Array.from(output);
}

export function tiffFixture(pages: readonly TiffFixturePage[], little = true): Buffer<ArrayBuffer> {
    // Store the strips before the IFDs and reverse their physical placement.
    const encoded = pages.map(page => {
        const { width, height, samples, channels = 3, stripRows = height, compression = 1, predictor = 1 } = page;
        const rowBytes = width * channels;
        const strips = [];
        for (let row = 0; row < height; row += stripRows) {
            const samplesInStrip = Uint8Array.from(samples.subarray(row * rowBytes, Math.min(row + stripRows, height) * rowBytes));
            if (predictor === 2) {
                for (let line = 0; line < samplesInStrip.length; line += rowBytes) {
                    for (let index = line + rowBytes - 1; index >= line + channels; index--) {
                        samplesInStrip[index] = (samplesInStrip[index] - samplesInStrip[index - channels]) & 255;
                    }
                }
            }
            const data = page.strip ? page.strip(samplesInStrip, rowBytes) : encodeStrip(samplesInStrip, rowBytes, compression);
            strips.push({ data, offset: 0 });
        }
        return { page, strips };
    });
    const parts: Buffer[] = [Buffer.alloc(8)];
    let cursor = 8;
    const add = (data: Uint8Array) => {
        const start = cursor;
        parts.push(Buffer.from(data));
        cursor += data.length;
        if (cursor % 2) { cursor++; parts.push(Buffer.alloc(1)); }
        return start;
    };
    const short = (view: DataView, offset: number, value: number) => view.setUint16(offset, value, little);
    const long = (view: DataView, offset: number, value: number) => view.setUint32(offset, value, little);
    for (const { strips } of [...encoded].reverse()) for (const strip of [...strips].reverse()) strip.offset = add(strip.data);

    const directories: { bytes: Buffer; offset: number }[] = [];
    for (const { page, strips } of encoded) {
        const { width, height, channels = 3, color = 2, stripRows = height, compression = 1, predictor = 1, orientation = 1 } = page;
        const tags: [number, number, readonly number[]][] = [
            [256, 4, [width]], [257, 4, [height]], [258, 3, Array<number>(channels).fill(8)],
            [259, 3, [compression]], [262, 3, [color]], [273, 4, strips.map(strip => strip.offset)],
            [274, 3, [orientation]], [277, 3, [channels]], [278, 4, [stripRows]],
            [279, 4, strips.map(strip => strip.data.length)], [284, 3, [1]], [317, 3, [predictor]],
        ];
        if (channels === 4) tags.push([338, 3, [2]]);
        if (page.tag) tags.push([...page.tag]);
        tags.sort(([a], [b]) => a - b);
        const bytes = Buffer.alloc(6 + tags.length * 12);
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        short(view, 0, tags.length);
        tags.forEach(([tag, type, values], index) => {
            const offset = 2 + index * 12;
            const size = type === 3 ? 2 : type === 4 ? 4 : 1;
            short(view, offset, tag);
            short(view, offset + 2, type);
            long(view, offset + 4, values.length);
            const data = new Uint8Array(values.length * size);
            const field = new DataView(data.buffer);
            values.forEach((value, i) => size === 2 ? short(field, i * size, value)
                : size === 4 ? long(field, i * size, value) : field.setUint8(i, value));
            if (data.length > 4) long(view, offset + 8, add(data));
            else bytes.set(data, offset + 8);
        });
        const offset = add(bytes);
        const copy = parts.at(-1);
        if (!copy || copy.length !== bytes.length) throw Error("Missing test directory");
        directories.push({ bytes: copy, offset });
    }
    const header = parts[0];
    header.fill(little ? 73 : 77, 0, 2);
    const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
    short(view, 2, 42);
    long(view, 4, directories[0].offset);
    directories.forEach(({ bytes, offset }, index) => {
        if (offset === directories[index + 1]?.offset) throw Error("Duplicate test directory");
        long(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), bytes.length - 4, directories[index + 1]?.offset ?? 0);
    });
    return Buffer.concat(parts);
}
