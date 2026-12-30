import type { ImageResult } from "./imageFormatCapabilities";
import {
    displayDimensions, multipageFailure, multipageLimit, tiffCompression, tiffPageId, tiffSignature, tiffWarnings, validTiffDimensions,
    validTiffSourceId, type MultipageInventory, type MultipagePage,
} from "./imageMultipage";

interface Extent { offset: number; length: number }
interface Field { type: number; count: number; offset: number }
export interface TiffStrip extends Extent { rows: number; samples: number }
export interface TiffPageReference {
    readonly page: MultipagePage;
    readonly channels: number;
    readonly predictor: 1 | 2;
    readonly strips: readonly TiffStrip[];
}
export interface InspectedTiff {
    readonly inventory: MultipageInventory;
    readonly decoder: readonly TiffPageReference[];
}

const typeSize: Readonly<Record<number, number>> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
const imageTags = new Set([254, 255, 256, 257, 258, 259, 262, 266, 273, 274, 277, 278, 279, 284, 317, 338, 339]);
const textTags = new Set([269, 270, 271, 272, 285, 305, 306, 315, 316, 33432]);
const rationalTags = new Set([282, 283, 286, 287]);

class TiffInspectionError extends Error {
    constructor(readonly code: "invalid-source" | "unsupported-representation" | "resource-limit", readonly reason: string) {
        super(reason);
    }
}

function invalid(): never { throw new TiffInspectionError("invalid-source", "tiff-container"); }
function unsupported(reason: string): never { throw new TiffInspectionError("unsupported-representation", reason); }
function limit(reason: string): never { throw new TiffInspectionError("resource-limit", reason); }

export function inspectTiff(bytes: Uint8Array, sourceId: string): ImageResult<InspectedTiff> {
    try {
        return { ok: true, value: readTiff(bytes, sourceId) };
    } catch (error) {
        if (error instanceof TiffInspectionError) return multipageFailure(error.code, "admit", error.reason);
        throw error;
    }
}

function readTiff(bytes: Uint8Array, sourceId: string): InspectedTiff {
    if (!validTiffSourceId(sourceId) || !tiffSignature(bytes) || bytes.length < 8) invalid();
    if (bytes.length > multipageLimit.source) limit("tiff-source");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const little = bytes[0] === 73;
    const short = (offset: number) => view.getUint16(offset, little);
    const long = (offset: number) => view.getUint32(offset, little);
    if (short(2) !== 42) unsupported("bigtiff");
    const extents: Extent[] = [{ offset: 0, length: 8 }];
    const visited = new Set<number>();
    const decoder: TiffPageReference[] = [];
    let area = 0;
    let stripCount = 0;

    function addExtent(offset: number, length: number) {
        if (offset < 8 || length <= 0 || length > bytes.length - offset) invalid();
        extents.push({ offset, length });
    }

    function fieldsAt(offset: number): { fields: Map<number, Field>; next: number } {
        if (offset < 8 || offset % 2 || offset > bytes.length - 2 || visited.has(offset)) invalid();
        visited.add(offset);
        const count = short(offset);
        if (!count) invalid();
        if (count > multipageLimit.entries) limit("tiff-ifd-entries");
        addExtent(offset, 6 + count * 12);
        const fields = new Map<number, Field>();
        for (let index = 0; index < count; index++) {
            const entry = offset + 2 + index * 12;
            const tag = short(entry);
            const type = short(entry + 2);
            const count = long(entry + 4);
            const size = typeSize[type];
            if (fields.has(tag) || !size || !count) invalid();
            const length = count * size;
            const value = length <= 4 ? entry + 8 : long(entry + 8);
            if (length > 4) {
                if (value % 2) invalid();
                addExtent(value, length);
            }
            const field = { type, count, offset: value };
            if (!imageTags.has(tag)) {
                if (textTags.has(tag)) {
                    if (type !== 2 || bytes[value + length - 1] !== 0) invalid();
                } else if (rationalTags.has(tag)) {
                    if (type !== 5 || count !== 1 || long(value + 4) === 0) invalid();
                } else if (tag === 296 || tag === 297) {
                    if (type !== 3 || count !== (tag === 296 ? 1 : 2)) invalid();
                } else {
                    unsupported(tag === 34675 ? "tiff-profile" : "tiff-tags");
                }
            }
            fields.set(tag, field);
        }
        return { fields, next: long(offset + 2 + count * 12) };
    }

    let offset = long(4);
    if (offset === 0) invalid();
    while (offset !== 0) {
        if (decoder.length === multipageLimit.pages) limit("tiff-pages");
        const { fields, next } = fieldsAt(offset);
        const field = (tag: number, types: readonly number[], count: number) => {
            const value = fields.get(tag);
            if (!value || !types.includes(value.type) || value.count !== count) invalid();
            return value;
        };
        const sample = (value: Field, index: number) =>
            value.type === 3 ? short(value.offset + index * 2) : long(value.offset + index * 4);
        const scalar = (tag: number, types: readonly number[], fallback?: number) =>
            !fields.has(tag) && fallback !== undefined ? fallback : sample(field(tag, types, 1), 0);
        const newerType = scalar(254, [4], 0);
        const olderType = scalar(255, [3], 1);
        if ((newerType !== 0 && newerType !== 2) || (olderType !== 1 && olderType !== 3)) unsupported("tiff-auxiliary-page");
        const width = scalar(256, [3, 4]);
        const height = scalar(257, [3, 4]);
        if (!width || !height) invalid();
        if (!validTiffDimensions(width, height) || (area += width * height) > multipageLimit.documentArea) limit("tiff-page-area");
        const compression = scalar(259, [3], 1);
        if (!tiffCompression(compression)) unsupported("tiff-compression");
        const orientation = scalar(274, [3], 1);
        if (orientation < 1 || orientation > 8) invalid();
        const color = scalar(262, [3]);
        const channels = scalar(277, [3], 1);
        const extra = fields.has(338);
        if (!((color === 0 || color === 1) && channels === 1 && !extra) &&
            !(color === 2 && ((channels === 3 && !extra) || (channels === 4 && extra && scalar(338, [3]) === 2)))) {
            unsupported("tiff-samples");
        }
        if (scalar(284, [3], 1) !== 1 || scalar(266, [3], 1) !== 1) unsupported("tiff-layout");
        const bits = field(258, [3], channels);
        const format = fields.has(339) ? field(339, [3], channels) : undefined;
        for (let channel = 0; channel < channels; channel++) {
            if (sample(bits, channel) !== 8 || (format && sample(format, channel) !== 1)) unsupported("tiff-samples");
        }
        const predictor = scalar(317, [3], 1);
        if (predictor !== 1 && !(predictor === 2 && (compression === 5 || compression === 8))) unsupported("tiff-predictor");

        const stripRows = scalar(278, [3, 4], 0xffff_ffff);
        if (!stripRows) invalid();
        const count = Math.ceil(height / stripRows);
        if ((stripCount += count) > multipageLimit.strips) limit("tiff-strips");
        const offsets = field(273, [3, 4], count);
        const lengths = field(279, [3, 4], count);
        const strips: TiffStrip[] = [];
        for (let index = 0; index < count; index++) {
            const rows = Math.min(stripRows, height - index * stripRows);
            const samples = rows * width * channels;
            const offset = sample(offsets, index);
            const length = sample(lengths, index);
            addExtent(offset, length);
            if (compression === 1 && length !== samples) invalid();
            strips.push({ offset, length, rows, samples });
        }
        const ordinal = decoder.length;
        decoder.push({ channels, predictor, strips, page: {
            id: tiffPageId(sourceId, ordinal), ordinal, original: { width, height },
            display: displayDimensions(width, height, orientation), depth: 8, compression, orientation,
            color: color === 0 ? "white-is-zero" : color === 1 ? "black-is-zero" : "rgb",
            alpha: channels === 4 ? "straight" : "opaque",
        } });
        offset = next;
    }

    extents.sort((a, b) => a.offset - b.offset);
    for (let index = 1; index < extents.length; index++) {
        if (extents[index].offset < extents[index - 1].offset + extents[index - 1].length) invalid();
    }
    return { decoder, inventory: { sourceId, format: "tiff", byteLength: bytes.length, pageCount: decoder.length,
        pages: decoder.map(reference => reference.page), warnings: tiffWarnings } };
}
