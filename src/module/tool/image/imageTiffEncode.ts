import { multipageLimit, validTiffCreationPages, type TiffCreationCompression, type TiffCreationPage } from "./imageMultipage";

type SampleCount = 1 | 3 | 4;

interface TiffField {
    tag: number;
    type: 3 | 4 | 5;
    values: readonly number[];
}

interface TiffDirectory {
    offset: number;
    bytes: Uint8Array<ArrayBuffer>;
    next: number;
}

export class TiffOutputLimitError extends Error {}
export class TiffDeflateUnavailableError extends Error {}

const padding = new Uint8Array(1);
const aligned = (value: number) => value + (value % 2);

function samplesPerPixel(rgba: Uint8ClampedArray): SampleCount {
    let gray = true;
    for (let offset = 0; offset < rgba.length; offset += 4) {
        if (rgba[offset + 3] !== 255) return 4;
        if (rgba[offset] !== rgba[offset + 1] || rgba[offset] !== rgba[offset + 2]) gray = false;
    }
    return gray ? 1 : 3;
}

function packStrip(rgba: Uint8ClampedArray, width: number, firstRow: number, rows: number,
    channels: SampleCount, differencing: boolean): Uint8Array<ArrayBuffer> {
    const packed = new Uint8Array(width * rows * channels);
    let target = 0;
    for (let row = firstRow; row < firstRow + rows; row++) {
        const first = row * width * 4;
        for (let column = 0; column < width; column++) {
            const pixel = first + column * 4;
            for (let channel = 0; channel < channels; channel++) {
                const previous = differencing && column > 0 ? rgba[pixel - 4 + channel] : 0;
                packed[target++] = rgba[pixel + channel] - previous;
            }
        }
    }
    return packed;
}

function directoryFields(page: TiffCreationPage, channels: SampleCount, compression: TiffCreationCompression, rows: number,
    offsets: readonly number[], lengths: readonly number[]): TiffField[] {
    const fields: TiffField[] = [
        { tag: 256, type: 4, values: [page.width] },
        { tag: 257, type: 4, values: [page.height] },
        { tag: 258, type: 3, values: Array<number>(channels).fill(8) },
        { tag: 259, type: 3, values: [compression] },
        { tag: 262, type: 3, values: [channels === 1 ? 1 : 2] },
        { tag: 273, type: 4, values: offsets },
        { tag: 274, type: 3, values: [1] },
        { tag: 277, type: 3, values: [channels] },
        { tag: 278, type: 4, values: [rows] },
        { tag: 279, type: 4, values: lengths },
        { tag: 282, type: 5, values: [1, 1] },
        { tag: 283, type: 5, values: [1, 1] },
        { tag: 284, type: 3, values: [1] },
        { tag: 296, type: 3, values: [1] },
        { tag: 317, type: 3, values: [compression === 8 ? 2 : 1] },
    ];
    if (channels === 4) fields.push({ tag: 338, type: 3, values: [2] });
    fields.push({ tag: 339, type: 3, values: Array<number>(channels).fill(1) });
    return fields;
}

function fieldBytes(field: TiffField) {
    return field.values.length * (field.type === 3 ? 2 : 4);
}

function writeDirectory(fields: readonly TiffField[], directory: TiffDirectory) {
    const view = new DataView(directory.bytes.buffer);
    view.setUint16(0, fields.length, true);
    let extra = directory.next + 4;
    for (const [index, field] of fields.entries()) {
        const entry = 2 + 12 * index;
        view.setUint16(entry, field.tag, true);
        view.setUint16(entry + 2, field.type, true);
        view.setUint32(entry + 4, field.type === 5 ? 1 : field.values.length, true);
        let valueOffset = entry + 8;
        const size = fieldBytes(field);
        if (size > 4) {
            valueOffset = extra;
            view.setUint32(entry + 8, directory.offset + extra, true);
            extra += size;
        }
        for (const value of field.values) {
            if (field.type === 3) view.setUint16(valueOffset, value, true);
            else view.setUint32(valueOffset, value, true);
            valueOffset += field.type === 3 ? 2 : 4;
        }
    }
}

async function deflate(strip: Uint8Array<ArrayBuffer>, remaining: number, signal: AbortSignal) {
    if (typeof CompressionStream !== "function") throw new TiffDeflateUnavailableError();
    const stream = new Blob([strip]).stream().pipeThrough(new CompressionStream("deflate"), { signal });
    const reader = stream.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let length = 0;
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            length += value.byteLength;
            if (aligned(length) > remaining) throw new TiffOutputLimitError();
            chunks.push(value);
        }
        return { chunks, length };
    } finally {
        await reader.cancel().catch(() => undefined);
        reader.releaseLock();
    }
}

export function createTiffWriter(pages: readonly TiffCreationPage[], compression: TiffCreationCompression) {
    if (!validTiffCreationPages(pages) || (compression !== 1 && compression !== 8)) throw new RangeError("Invalid TIFF sequence");
    const parts: BlobPart[] = [];
    let extent = 8;
    let stripCount = 0;
    let ordinal = 0;
    let firstIfd = 0;
    let previous: TiffDirectory | undefined;
    let busy = false;
    let finished = false;
    function reserve(size: number) {
        if (!Number.isSafeInteger(size) || size < 0 || size > multipageLimit.retained - extent || extent + size > 0xffff_ffff) {
            throw new TiffOutputLimitError();
        }
        const start = extent;
        extent += size;
        return start;
    }
    return {
        async append(page: TiffCreationPage, rgba: Uint8ClampedArray<ArrayBuffer>, signal: AbortSignal) {
            signal.throwIfAborted();
            const expected = pages[ordinal];
            if (busy || finished || !expected || page.ordinal !== ordinal || page.id !== expected.id ||
                page.width !== expected.width || page.height !== expected.height || rgba.length !== page.width * page.height * 4) {
                throw new RangeError("Invalid TIFF page");
            }
            busy = true;
            const channels = samplesPerPixel(rgba);
            const rowBytes = page.width * channels;
            const rows = Math.min(page.height, Math.max(1, Math.floor(65_536 / rowBytes)));
            const count = Math.ceil(page.height / rows);
            if ((stripCount += count) > multipageLimit.strips) throw new TiffOutputLimitError();
            const offsets = Array<number>(count).fill(0);
            const lengths = Array<number>(count).fill(0);
            const fields = directoryFields(page, channels, compression, rows, offsets, lengths);
            if (fields.length > multipageLimit.entries) throw new TiffOutputLimitError();
            const next = 2 + fields.length * 12;
            const metadata = next + 4 + fields.reduce((total, field) => total + (fieldBytes(field) > 4 ? fieldBytes(field) : 0), 0);
            const offset = reserve(metadata);
            if (compression === 1) {
                const lastRows = page.height - rows * (count - 1);
                if (aligned(rows * rowBytes) * (count - 1) + aligned(lastRows * rowBytes) > multipageLimit.retained - extent) {
                    throw new TiffOutputLimitError();
                }
            }
            const directory = { offset, bytes: new Uint8Array(metadata), next };
            if (previous) new DataView(previous.bytes.buffer).setUint32(previous.next, directory.offset, true);
            else firstIfd = directory.offset;
            parts.push(directory.bytes);
            for (let index = 0; index < count; index++) {
                signal.throwIfAborted();
                const firstRow = index * rows;
                const packed = packStrip(rgba, page.width, firstRow, Math.min(rows, page.height - firstRow), channels, compression === 8);
                const encoded = compression === 8 ? await deflate(packed, multipageLimit.retained - extent, signal)
                    : { chunks: [packed], length: packed.length };
                offsets[index] = reserve(aligned(encoded.length));
                lengths[index] = encoded.length;
                parts.push(...encoded.chunks);
                if (encoded.length % 2) parts.push(padding);
            }
            signal.throwIfAborted();
            writeDirectory(fields, directory);
            previous = directory;
            ordinal++;
            busy = false;
        },
        finish() {
            if (busy || finished || ordinal !== pages.length) throw new RangeError("Incomplete TIFF");
            finished = true;
            const header = Uint8Array.of(73, 73, 42, 0, 0, 0, 0, 0);
            new DataView(header.buffer).setUint32(4, firstIfd, true);
            const blob = new Blob([header, ...parts], { type: "image/tiff" });
            parts.length = 0;
            if (blob.size !== extent) throw new RangeError("Invalid TIFF extent");
            return blob;
        },
    };
}
