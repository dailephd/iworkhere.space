import { detectImageFileFormat, imageFileBasename, MAX_SOURCE_BYTES, validateImageFileDimension } from "./imageFile";

export type ExifErrorCode = "empty" | "size" | "not-jpeg" | "read" | "dimensions" | "structure" | "segment-limit" |
    "unsupported-coding" | "unsupported-app" | "mpf" | "trailing-data" | "orientation" | "icc" | "color-transform" |
    "start" | "runtime" | "protocol" | "deadline" | "output";
export type ExifResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly code: ExifErrorCode };
export type Orientation = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type RetainedOrientation = Exclude<Orientation, 1>;
export interface JpegRange { start: number; end: number }
export interface JpegMarker extends JpegRange { code: number; markerOffset: number; payload: JpegRange | null; classification: SegmentKind }
export type SegmentKind = "structural" | "jfif" | "jfxx" | "exif" | "xmp" | "xmp-extension" | "icc" | "mpf" | "fpxr" |
    "jumbf" | "ducky" | "photoshop" | "adobe" | "comment" | "unknown-app";
export interface JpegFrame { width: number; height: number; componentCount: 1 | 3; componentId: readonly number[] }
export type JpegToken = { kind: "marker"; marker: JpegMarker } | { kind: "entropy"; range: JpegRange };
export interface JpegWalk { readonly token: readonly JpegToken[]; readonly frame: JpegFrame; readonly eoiEnd: number; readonly zeroTrailerBytes: number }
export interface IccProfile { size: number; colorSpace: "GRAY" | "RGB "; chunkCount: number }
export interface ExifAdmission {
    walk: JpegWalk;
    orientation: Orientation;
    hasOrientation: boolean;
    icc: IccProfile | null;
    jfif: "absent" | "keep" | "strip-thumbnail";
    adobeTransform: 0 | 1 | null;
}
export type InspectionFamily = "EXIF" | "GPS (EXIF)" | "XMP" | "IPTC";
export interface MetadataField { family: InspectionFamily; label: string; value: string }
export interface ExifInspection {
    width: number;
    height: number;
    orientation: Orientation;
    presentFamily: readonly InspectionFamily[];
    fields: readonly MetadataField[];
    status: "read" | "partial" | "unreadable";
    hasValidatedIcc: boolean;
    hasJfifThumbnail: boolean;
    hasJfxxThumbnail: boolean;
    hasComment: boolean;
}
export type ExifParserPacket = { family: "tiff" | "xmp" | "iptc"; status: "parsed"; value: unknown } |
    { family: "tiff" | "xmp" | "iptc"; status: "failed" };
export interface ExifRetention { orientation: RetainedOrientation | null; icc: boolean; jfif: boolean; adobeApp14: boolean }
export interface ExifRemovalPlan { part: readonly Uint8Array[]; byteCount: number; retention: ExifRetention }

const SOI = 0xd8;
const EOI = 0xd9;
const SOF0 = 0xc0;
const SOS = 0xda;
const DQT = 0xdb;
const DHT = 0xc4;
const DRI = 0xdd;
const COMMENT = 0xfe;
const MAX_MARKER = 4096;
const MAX_ICC_BYTES = 4_194_304;
const baselineMarker = new Set([SOF0, SOS, DQT, DHT, DRI]);
const removeMarker = new Set<SegmentKind>(["jfxx", "exif", "xmp", "xmp-extension", "photoshop", "comment"]);

function fail(code: ExifErrorCode): ExifResult<never> {
    return { ok: false, code };
}

function success<T>(value: T): ExifResult<T> {
    return { ok: true, value };
}

function be16(bytes: Uint8Array, offset: number): number {
    return bytes[offset] * 256 + bytes[offset + 1];
}

function be32(bytes: Uint8Array, offset: number): number {
    return be16(bytes, offset) * 65_536 + be16(bytes, offset + 2);
}

function validRange(bytes: Uint8Array, range: JpegRange): boolean {
    return Number.isInteger(range.start) && Number.isInteger(range.end) &&
        range.start >= 0 && range.start <= range.end && range.end <= bytes.length;
}

function matchPrefix(bytes: Uint8Array, range: JpegRange, prefix: string): boolean {
    if (!validRange(bytes, range) || range.end - range.start < prefix.length) return false;
    for (let i = 0; i < prefix.length; i++) {
        if (bytes[range.start + i] !== prefix.charCodeAt(i)) return false;
    }
    return true;
}

export function detectExifJpeg(bytes: Uint8Array): ExifResult<true> {
    return detectImageFileFormat(bytes) === "jpeg" ? success(true) : fail("not-jpeg");
}

export function validateExifDimension(width: number, height: number): ExifResult<true> {
    return validateImageFileDimension({ width, height }) === null ? success(true) : fail("dimensions");
}

export function classifyJpegSegment(bytes: Uint8Array, marker: JpegMarker): SegmentKind {
    if (marker.code === COMMENT) return "comment";
    if (marker.code < 0xe0 || marker.code > 0xef) return "structural";
    const payload = marker.payload;
    if (!payload) return "unknown-app";
    const matches = (prefix: string) => matchPrefix(bytes, payload, prefix);
    switch (marker.code) {
        case 0xe0:
            if (matches("JFIF\0")) return "jfif";
            if (matches("JFXX\0")) return "jfxx";
            break;
        case 0xe1:
            if (matches("Exif\0\0")) return "exif";
            if (matches("http://ns.adobe.com/xap/1.0/\0")) return "xmp";
            if (matches("http://ns.adobe.com/xmp/extension/\0")) return "xmp-extension";
            break;
        case 0xe2:
            if (matches("ICC_PROFILE\0")) return "icc";
            if (matches("MPF\0")) return "mpf";
            if (matches("FPXR\0")) return "fpxr";
            break;
        case 0xeb: if (matches("JP")) return "jumbf"; break;
        case 0xec: if (matches("Ducky")) return "ducky"; break;
        case 0xed: if (matches("Photoshop 3.0\0")) return "photoshop"; break;
        case 0xee: if (matches("Adobe")) return "adobe"; break;
    }
    return "unknown-app";
}

interface BaselineFrame extends JpegFrame { quantizer: ReadonlyMap<number, number> }

function readFrame(bytes: Uint8Array, { start, end }: JpegRange): ExifResult<BaselineFrame> {
    if (end - start < 6) return fail("structure");
    const componentCount = bytes[start + 5];
    if (end - start !== 6 + 3 * componentCount) return fail("structure");
    if (componentCount === 4) return fail("unsupported-coding");
    if (bytes[start] !== 8) return fail("structure");
    if (componentCount !== 1 && componentCount !== 3) return fail("structure");
    const width = be16(bytes, start + 3);
    const height = be16(bytes, start + 1);
    const dimension = validateExifDimension(width, height);
    if (!dimension.ok) return dimension;

    const quantizer = new Map<number, number>();
    let sampling = 0;
    for (let index = start + 6; index < end; index += 3) {
        const id = bytes[index];
        const h = bytes[index + 1] >> 4;
        const v = bytes[index + 1] & 15;
        const selector = bytes[index + 2];
        if (quantizer.has(id) || h < 1 || h > 4 || v < 1 || v > 4 || selector > 3) return fail("structure");
        sampling += h * v;
        quantizer.set(id, selector);
    }
    if (sampling > 10) return fail("structure");
    return success({ width, height, componentCount, componentId: [...quantizer.keys()], quantizer });
}

function readDqt(bytes: Uint8Array, { start, end }: JpegRange, table: Set<number>): boolean {
    if (end === start || (end - start) % 65 !== 0) return false;
    for (let index = start; index < end; index += 65) {
        if (bytes[index] > 3) return false;
        for (let coefficient = index + 1; coefficient < index + 65; coefficient++) {
            if (bytes[coefficient] === 0) return false;
        }
        table.add(bytes[index]);
    }
    return true;
}

function readDht(bytes: Uint8Array, { start, end }: JpegRange, table: Set<number>): boolean {
    if (end === start) return false;
    let index = start;
    while (index < end) {
        if (end - index < 17) return false;
        const id = bytes[index++];
        const kind = id >> 4;
        if (kind > 1 || (id & 15) > 3) return false;
        let slots = 1;
        let count = 0;
        for (let length = 0; length < 16; length++) {
            const atLength = bytes[index++];
            count += atLength;
            slots = 2 * slots - atLength;
            if (slots <= 0) return false;
        }
        if (count === 0 || count > 256 || end - index < count) return false;
        const symbolsEnd = index + count;
        for (; index < symbolsEnd; index++) {
            const symbol = bytes[index];
            const size = symbol & 15;
            if (kind === 0 ? symbol > 11 : (symbol !== 0 && symbol !== 0xf0 && (size < 1 || size > 10))) return false;
        }
        table.add(id);
    }
    return true;
}

function checkScan(bytes: Uint8Array, { start, end }: JpegRange, frame: BaselineFrame,
    quantizer: ReadonlySet<number>, huffman: ReadonlySet<number>): ExifResult<true> {
    if (start === end) return fail("structure");
    const count = bytes[start];
    if (count === 0 || count > frame.componentCount || end - start !== 4 + 2 * count) return fail("structure");
    if (bytes[end - 3] !== 0 || bytes[end - 2] !== 63 || bytes[end - 1] !== 0) return fail("structure");
    const used = new Set<number>();
    for (let index = start + 1; index < end - 3; index += 2) {
        const id = bytes[index];
        const selector = bytes[index + 1];
        const quantizerId = frame.quantizer.get(id);
        if (used.has(id) || quantizerId === undefined || !quantizer.has(quantizerId) ||
            !huffman.has(selector >> 4) || !huffman.has(16 + (selector & 15))) return fail("structure");
        used.add(id);
    }
    return count === frame.componentCount ? success(true) : fail("unsupported-coding");
}

function readEntropy(bytes: Uint8Array, start: number): ExifResult<JpegRange> {
    let offset = start;
    while (offset < bytes.length) {
        if (bytes[offset++] !== 0xff) continue;
        const boundary = offset - 1;
        while (bytes[offset] === 0xff) offset++;
        if (offset === bytes.length) return fail("structure");
        const code = bytes[offset++];
        if (code === 0) {
            if (offset !== boundary + 2) return fail("structure");
            continue;
        }
        if (code >= 0xd0 && code <= 0xd7) return fail("unsupported-coding");
        return boundary > start ? success({ start, end: boundary }) : fail("structure");
    }
    return fail("structure");
}

export function walkExifJpeg(bytes: Uint8Array): ExifResult<JpegWalk> {
    if (bytes.length === 0) return fail("empty");
    if (bytes.length > MAX_SOURCE_BYTES) return fail("size");
    const signature = detectExifJpeg(bytes);
    if (!signature.ok) return signature;

    const token: JpegToken[] = [{ kind: "marker", marker: {
        code: SOI, start: 0, end: 2, markerOffset: 0, payload: null, classification: "structural",
    } }];
    const quantizer = new Set<number>();
    const huffman = new Set<number>();
    let frame: BaselineFrame | null = null;
    let scanned = false;
    let markerCount = 1;
    let offset = 2;
    while (offset < bytes.length) {
        const start = offset;
        if (bytes[offset++] !== 0xff) return fail("structure");
        while (bytes[offset] === 0xff) offset++;
        const markerOffset = offset - 1;
        if (offset >= bytes.length) return fail("structure");
        const code = bytes[offset++];
        if (++markerCount > MAX_MARKER) return fail("segment-limit");
        if (code === 0 || code === 1 || code === SOI || (code >= 0xd0 && code <= 0xd7)) return fail("structure");
        if (code === EOI) {
            if (!frame || !scanned) return fail("structure");
            token.push({ kind: "marker", marker: { code, start, end: offset, markerOffset, payload: null, classification: "structural" } });
            for (let trailer = offset; trailer < bytes.length; trailer++) {
                if (bytes[trailer] !== 0) return fail("trailing-data");
            }
            const { width, height, componentCount, componentId } = frame;
            return success({ token, frame: { width, height, componentCount, componentId }, eoiEnd: offset, zeroTrailerBytes: bytes.length - offset });
        }
        const metadata = (code >= 0xe0 && code <= 0xef) || code === COMMENT;
        if (!metadata && !baselineMarker.has(code)) return fail("unsupported-coding");
        if (bytes.length - offset < 2) return fail("structure");
        const length = be16(bytes, offset);
        if (length < 2 || length > bytes.length - offset) return fail("structure");
        const end = offset + length;
        const payload = { start: offset + 2, end };
        const marker: JpegMarker = { code, start, end, markerOffset, payload, classification: "structural" };
        marker.classification = classifyJpegSegment(bytes, marker);
        token.push({ kind: "marker", marker });
        offset = end;
        if (metadata) continue;

        if (code === SOS) {
            if (!frame) return fail("structure");
            const scan = checkScan(bytes, payload, frame, quantizer, huffman);
            if (!scan.ok) return scan;
            if (scanned) return fail("unsupported-coding");
            const entropy = readEntropy(bytes, offset);
            if (!entropy.ok) return entropy;
            token.push({ kind: "entropy", range: entropy.value });
            offset = entropy.value.end;
            scanned = true;
            continue;
        }
        if (scanned) return fail("unsupported-coding");
        if (code === SOF0) {
            if (frame) return fail("structure");
            const result = readFrame(bytes, payload);
            if (!result.ok) return result;
            frame = result.value;
        } else if (code === DQT && !readDqt(bytes, payload, quantizer)) {
            return fail("structure");
        } else if (code === DHT && !readDht(bytes, payload, huffman)) {
            return fail("structure");
        } else if (code === DRI) {
            if (length !== 4) return fail("structure");
            if (be16(bytes, payload.start) !== 0) return fail("unsupported-coding");
        }
    }
    return fail("structure");
}

export function isExifOrientation(value: unknown): value is Orientation {
    return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 8;
}

interface ExifIfd0 { orientation: Orientation | null; hasGpsDirectory: boolean }

function readExifIfd0(bytes: Uint8Array, payload: JpegRange): ExifResult<ExifIfd0> {
    if (!matchPrefix(bytes, payload, "Exif\0\0") || payload.end - payload.start < 14) return fail("orientation");
    const start = payload.start + 6;
    const byteOrder = be16(bytes, start);
    if (byteOrder !== 0x4949 && byteOrder !== 0x4d4d) return fail("orientation");
    const tiff = new DataView(bytes.buffer, bytes.byteOffset + start, payload.end - start);
    const little = byteOrder === 0x4949;
    if (tiff.getUint16(2, little) !== 42) return fail("orientation");
    const ifd = tiff.getUint32(4, little);
    if (ifd < 8 || ifd % 2 !== 0 || ifd > tiff.byteLength - 2) return fail("orientation");
    const count = tiff.getUint16(ifd, little);
    if (count > 1024 || tiff.byteLength - ifd < 6 + 12 * count) return fail("orientation");
    let orientation: Orientation | null = null;
    let hasGpsDirectory = false;
    for (let index = ifd + 2; index < ifd + 2 + 12 * count; index += 12) {
        const tag = tiff.getUint16(index, little);
        hasGpsDirectory ||= tag === 0x8825;
        if (tag !== 0x0112) continue;
        const value = tiff.getUint16(index + 8, little);
        if (orientation !== null || tiff.getUint16(index + 2, little) !== 3 ||
            tiff.getUint32(index + 4, little) !== 1 || !isExifOrientation(value)) return fail("orientation");
        orientation = value;
    }
    return success({ orientation, hasGpsDirectory });
}

export function readExifOrientation(bytes: Uint8Array, payload: JpegRange): ExifResult<Orientation | null> {
    const ifd0 = readExifIfd0(bytes, payload);
    return ifd0.ok ? success(ifd0.value.orientation) : ifd0;
}

export function hasExifGpsDirectory(bytes: Uint8Array, admission: ExifAdmission): boolean {
    return admission.walk.token.some(token => {
        if (token.kind !== "marker" || token.marker.classification !== "exif" || !token.marker.payload) return false;
        // A directory tag is evidence of attempted GPS metadata even when its pointer is invalid.
        const ifd0 = readExifIfd0(bytes, token.marker.payload);
        return ifd0.ok && ifd0.value.hasGpsDirectory;
    });
}

export function validateExifIcc(bytes: Uint8Array, chunk: readonly JpegMarker[], frame: JpegFrame): ExifResult<IccProfile | null> {
    if (chunk.length === 0) return success(null);
    if (chunk.length > 255) return fail("icc");
    const range = new Map<number, JpegRange>();
    let size = 0;
    for (const { payload, code } of chunk) {
        if (code !== 0xe2 || !payload || !matchPrefix(bytes, payload, "ICC_PROFILE\0") || payload.end - payload.start < 15) return fail("icc");
        const seq = bytes[payload.start + 12];
        const count = bytes[payload.start + 13];
        if (count !== chunk.length || seq === 0 || seq > count || range.has(seq)) return fail("icc");
        const start = payload.start + 14;
        if (payload.end - start > MAX_ICC_BYTES - size) return fail("icc");
        range.set(seq, { start, end: payload.end });
        size += payload.end - start;
    }
    if (size < 132) return fail("icc");
    const profile = new Uint8Array(size);
    let position = 0;
    for (let index = 1; index <= chunk.length; index++) {
        const span = range.get(index);
        if (!span) return fail("icc");
        profile.set(bytes.subarray(span.start, span.end), position);
        position += span.end - span.start;
    }
    const colorSpace = frame.componentCount === 1 ? "GRAY" : "RGB ";
    if (be32(profile, 0) !== size || !matchPrefix(profile, { start: 36, end: 40 }, "acsp") ||
        !matchPrefix(profile, { start: 16, end: 20 }, colorSpace)) return fail("icc");
    const tagCount = be32(profile, 128);
    if (tagCount > Math.floor((size - 132) / 12)) return fail("icc");
    const tagTableEnd = 132 + 12 * tagCount;
    const signature = new Set<number>();
    const data: JpegRange[] = [];
    for (let entry = 132; entry < tagTableEnd; entry += 12) {
        const name = be32(profile, entry);
        const start = be32(profile, entry + 4);
        const length = be32(profile, entry + 8);
        if (signature.has(name) || start < tagTableEnd || start % 4 !== 0 || length < 8 || length > size - start) return fail("icc");
        signature.add(name);
        data.push({ start, end: start + length });
    }
    data.sort((a, b) => a.start - b.start);
    for (let index = 1; index < data.length; index++) {
        const previous = data[index - 1];
        const next = data[index];
        if (next.start < previous.end && (next.start !== previous.start || next.end !== previous.end)) return fail("icc");
    }
    return success({ size, colorSpace, chunkCount: chunk.length });
}

function readJfif(bytes: Uint8Array, { start, end }: JpegRange): ExifResult<"keep" | "strip-thumbnail"> {
    const length = end - start;
    if (length < 14 || bytes[start + 5] !== 1 || bytes[start + 6] > 2 || bytes[start + 7] > 2 ||
        be16(bytes, start + 8) === 0 || be16(bytes, start + 10) === 0) return fail("structure");
    const w = bytes[start + 12];
    const h = bytes[start + 13];
    if (w === 0 && h === 0 && length === 14) return success("keep");
    if (w > 0 && h > 0 && length === 14 + 3 * w * h) return success("strip-thumbnail");
    return fail("structure");
}

function checkJfxx(bytes: Uint8Array, { start, end }: JpegRange): ExifResult<true> {
    const length = end - start;
    if (length < 6) return fail("structure");
    const extension = bytes[start + 5];
    if (extension !== 0x10 && extension !== 0x11 && extension !== 0x13) return fail("unsupported-app");
    if (extension === 0x10) {
        return length >= 10 && be16(bytes, start + 6) === 0xffd8 && be16(bytes, end - 2) === 0xffd9
            ? success(true) : fail("structure");
    }
    if (length < 8) return fail("structure");
    const width = bytes[start + 6];
    const height = bytes[start + 7];
    if (width === 0 || height === 0) return fail("structure");
    const expected = extension === 0x11 ? 8 + 768 + width * height : 8 + 3 * width * height;
    return length === expected ? success(true) : fail("structure");
}

function checkPhotoshop(bytes: Uint8Array, { start, end }: JpegRange): ExifResult<true> {
    const permitted = new Set([0x0404, 0x0425, 0x0409, 0x040c]);
    let cursor = start + 14;
    while (cursor < end) {
        if (end - cursor < 7 || !matchPrefix(bytes, { start: cursor, end }, "8BIM")) return fail("structure");
        const id = be16(bytes, cursor + 4);
        const nameLength = 1 + bytes[cursor + 6];
        cursor += 6 + nameLength + nameLength % 2;
        if (end - cursor < 4) return fail("structure");
        const count = be32(bytes, cursor);
        cursor += 4;
        if (count + count % 2 > end - cursor) return fail("structure");
        if (!permitted.has(id)) return fail("unsupported-app");
        cursor += count + count % 2;
    }
    return success(true);
}

export function admitExifJpeg(bytes: Uint8Array): ExifResult<ExifAdmission> {
    const walked = walkExifJpeg(bytes);
    if (!walked.ok) return walked;
    const walk = walked.value;
    let jfif: ExifAdmission["jfif"] = "absent";
    let adobeTransform: ExifAdmission["adobeTransform"] = null;
    let orientation: Orientation | null = null;
    let orientationAbsent = false;
    const chunk: JpegMarker[] = [];
    for (const [index, token] of walk.token.entries()) {
        if (token.kind === "entropy" || !token.marker.payload) continue;
        const marker = token.marker;
        const payload = token.marker.payload;
        switch (marker.classification) {
            case "mpf": return fail("mpf");
            case "unknown-app":
            case "fpxr":
            case "jumbf":
            case "ducky": return fail("unsupported-app");
            case "jfif": {
                if (index !== 1) return fail("structure");
                const info = readJfif(bytes, payload);
                if (!info.ok) return info;
                jfif = info.value;
                break;
            }
            case "jfxx": {
                if (jfif === "absent") return fail("structure");
                const result = checkJfxx(bytes, payload);
                if (!result.ok) return result;
                break;
            }
            case "exif": {
                const read = readExifOrientation(bytes, payload);
                if (!read.ok) return read;
                if (read.value === null) {
                    orientationAbsent = true;
                } else {
                    if (orientation !== null && orientation !== read.value) return fail("orientation");
                    orientation = read.value;
                }
                if (orientationAbsent && orientation !== null && orientation !== 1) return fail("orientation");
                break;
            }
            case "icc": chunk.push(marker); break;
            case "photoshop": {
                const result = checkPhotoshop(bytes, payload);
                if (!result.ok) return result;
                break;
            }
            case "adobe": {
                if (adobeTransform !== null || payload.end - payload.start !== 12) return fail("color-transform");
                const value = bytes[payload.start + 11];
                if ((value !== 0 && value !== 1) || (walk.frame.componentCount === 1 && value !== 0) ||
                    (walk.frame.componentCount === 3 && jfif !== "absent" && value !== 1)) return fail("color-transform");
                adobeTransform = value;
                break;
            }
        }
    }
    const icc = validateExifIcc(bytes, chunk, walk.frame);
    if (!icc.ok) return icc;
    return success({ walk, orientation: orientation ?? 1, hasOrientation: orientation !== null, icc: icc.value, jfif, adobeTransform });
}

export function makeExifOrientationSegment(orientation: RetainedOrientation): Uint8Array<ArrayBuffer> {
    return new Uint8Array([
        0xff, 0xe1, 0, 0x22, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x49, 0x49, 0x2a, 0, 8, 0, 0, 0,
        1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0, 0, 0, 0, 0,
    ]);
}

function retentionFrom(admission: ExifAdmission): ExifRetention {
    return { orientation: admission.orientation === 1 ? null : admission.orientation, icc: admission.icc !== null,
        jfif: admission.jfif !== "absent", adobeApp14: admission.adobeTransform !== null };
}

export function planExifRemoval(bytes: Uint8Array, admission: ExifAdmission): ExifResult<ExifRemovalPlan> {
    const part: Uint8Array[] = [];
    const retention = retentionFrom(admission);
    for (const token of admission.walk.token) {
        const range = token.kind === "entropy" ? token.range : token.marker;
        if (!validRange(bytes, range)) return fail("output");
        if (token.kind === "entropy") {
            part.push(bytes.subarray(range.start, range.end));
            continue;
        }
        const marker = token.marker;
        if (removeMarker.has(marker.classification)) continue;
        if (marker.classification === "jfif" && admission.jfif === "strip-thumbnail" && marker.payload) {
            part.push(bytes.subarray(marker.start, marker.markerOffset + 2), new Uint8Array([0, 16]),
                bytes.subarray(marker.payload.start, marker.payload.start + 12), new Uint8Array(2));
        } else {
            part.push(bytes.subarray(range.start, range.end));
        }
        if (retention.orientation !== null &&
            ((marker.code === SOI && !retention.jfif) || marker.classification === "jfif")) {
            part.push(makeExifOrientationSegment(retention.orientation));
        }
    }
    let byteCount = 0;
    for (const span of part) {
        if (span.length > bytes.length - byteCount) return fail("output");
        byteCount += span.length;
    }
    return byteCount > 0 ? success({ part, byteCount, retention }) : fail("output");
}

export function assembleExifOutput(plan: ExifRemovalPlan): ExifResult<Uint8Array<ArrayBuffer>> {
    if (!Number.isSafeInteger(plan.byteCount) || plan.byteCount <= 0 || plan.byteCount > MAX_SOURCE_BYTES) return fail("output");
    try {
        const result = new Uint8Array(plan.byteCount);
        let cursor = 0;
        for (const span of plan.part) {
            if (!(span instanceof Uint8Array) || span.length > result.length - cursor) return fail("output");
            result.set(span, cursor);
            cursor += span.length;
        }
        return cursor === result.length ? success(result) : fail("output");
    } catch {
        return fail("output");
    }
}

function equalRange(a: Uint8Array, x: JpegRange, b: Uint8Array, y: JpegRange): boolean {
    if (x.end - x.start !== y.end - y.start) return false;
    for (let offset = 0; offset < x.end - x.start; offset++) {
        if (a[x.start + offset] !== b[y.start + offset]) return false;
    }
    return true;
}

export function verifyExifOutput(input: Uint8Array, output: Uint8Array): ExifResult<ExifRetention> {
    const source = admitExifJpeg(input);
    const candidate = admitExifJpeg(output);
    if (!source.ok || !candidate.ok || output.length > input.length || candidate.value.walk.zeroTrailerBytes !== 0 ||
        source.value.orientation !== candidate.value.orientation ||
        source.value.walk.frame.width !== candidate.value.walk.frame.width ||
        source.value.walk.frame.height !== candidate.value.walk.frame.height) return fail("output");
    const original = source.value;
    const verified = candidate.value;
    const allowed = verified.walk.token;
    let index = 0;
    for (const token of original.walk.token) {
        if (token.kind === "marker" && removeMarker.has(token.marker.classification)) continue;
        const actual = allowed[index++];
        if (!actual || actual.kind !== token.kind) return fail("output");
        if (token.kind === "entropy" && actual.kind === "entropy") {
            if (!equalRange(input, token.range, output, actual.range)) return fail("output");
            continue;
        }
        if (token.kind !== "marker" || actual.kind !== "marker") return fail("output");
        const expected = token.marker;
        const observed = actual.marker;
        if (expected.code !== observed.code) return fail("output");
        if (expected.classification === "jfif" && original.jfif === "strip-thumbnail") {
            if (verified.jfif !== "keep" || !expected.payload || !observed.payload ||
                !equalRange(input, { start: expected.start, end: expected.markerOffset + 2 },
                    output, { start: observed.start, end: observed.markerOffset + 2 }) ||
                !equalRange(input, { start: expected.payload.start, end: expected.payload.start + 12 },
                    output, { start: observed.payload.start, end: observed.payload.start + 12 })) return fail("output");
        } else if (!equalRange(input, expected, output, observed)) {
            return fail("output");
        }
        if (original.orientation !== 1 && (expected.classification === "jfif" || (expected.code === SOI && original.jfif === "absent"))) {
            const orientation = allowed[index++];
            const canonical = makeExifOrientationSegment(original.orientation);
            if (orientation?.kind !== "marker" || orientation.marker.classification !== "exif" ||
                !equalRange(canonical, { start: 0, end: 36 }, output, orientation.marker)) return fail("output");
        }
    }
    return index === allowed.length ? success(retentionFrom(verified)) : fail("output");
}

export function exifDownloadName(name: string): string {
    return imageFileBasename(name) + "-metadata-removed.jpg";
}

// Keep the renderer and packet guard on the same fixed field vocabulary.
export const EXIF_FIELD_LABEL = {
    EXIF: ["Camera make", "Camera model", "Software", "Artist", "Copyright", "Date and time", "Exposure time",
        "Aperture", "ISO", "Original date and time", "Focal length", "Body serial number", "Lens model"],
    "GPS (EXIF)": ["Latitude", "Longitude", "Altitude", "GPS date"],
    XMP: ["Creator", "City", "Instructions", "Creator tool", "Latitude", "Longitude"],
    IPTC: ["Byline", "Keywords", "City", "Copyright notice", "Caption"],
} as const;

const ifd0Field = ["Make", "Model", "Software", "Artist", "Copyright", "DateTime"] as const;
const exifField = ["ExposureTime", "FNumber", "ISO", "DateTimeOriginal", "FocalLength", "BodySerialNumber", "LensModel"] as const;
const iptcField = ["Byline", "Keywords", "City", "CopyrightNotice", "Caption"] as const;

export function ownExifValue(record: unknown, key: string): unknown {
    if (typeof record !== "object" || record === null) return undefined;
    return Object.getOwnPropertyDescriptor(record, key)?.value;
}

function dictionary(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value) &&
        !ArrayBuffer.isView(value) && !(value instanceof ArrayBuffer) && !(value instanceof Date);
}

function hasOwn(record: object, key: string): boolean {
    return Object.getOwnPropertyDescriptor(record, key) !== undefined;
}

function finiteNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
}

function coordinate(value: unknown, limit: number): value is number {
    return finiteNumber(value) && Math.abs(value) <= limit;
}

function fromDms(values: unknown, ref: unknown, positive: string, negative: string, limit: number): number | null {
    if (!Array.isArray(values) || values.length !== 3 || (ref !== positive && ref !== negative)) return null;
    const d = ownExifValue(values, "0");
    const m = ownExifValue(values, "1");
    const s = ownExifValue(values, "2");
    if (!finiteNumber(d) || !finiteNumber(m) || !finiteNumber(s) ||
        d < 0 || d > limit || m < 0 || m >= 60 || s < 0 || s >= 60) return null;
    const value = d + m / 60 + s / 3600;
    if (value > limit) return null;
    return ref === negative ? -value : value;
}

function textValue(value: unknown): { text: string; truncated: boolean } | null {
    if (finiteNumber(value)) return { text: String(value), truncated: false };
    if (typeof value !== "string") return null;
    let text = "";
    let count = 0;
    for (const point of value) {
        if (count++ === 512) return { text, truncated: true };
        text += point;
    }
    return { text, truncated: false };
}

function inspectionCarrier(admission: ExifAdmission) {
    let afterScan = false;
    let hidden = false;
    let exifCount = 0;
    let xmpCount = 0;
    let extension = false;
    let iptc = false;
    let jfxx = false;
    let comment = false;
    for (const token of admission.walk.token) {
        if (token.kind === "entropy") {
            afterScan = true;
            continue;
        }
        switch (token.marker.classification) {
            case "exif": exifCount++; hidden ||= afterScan; break;
            case "xmp": xmpCount++; hidden ||= afterScan; break;
            case "xmp-extension": extension = true; hidden ||= afterScan; break;
            case "photoshop": iptc = true; hidden ||= afterScan; break;
            case "jfxx": jfxx = true; break;
            case "comment": comment = true; break;
        }
    }
    return { exifCount, xmpCount, extension, iptc, jfxx, comment, hidden };
}

export function normalizeExifInspection(admission: ExifAdmission, packet: readonly ExifParserPacket[]): ExifInspection {
    const carrier = inspectionCarrier(admission);
    const presentFamily: InspectionFamily[] = [];
    const fields: MetadataField[] = [];
    let partial = carrier.hidden || carrier.exifCount > 1 || carrier.xmpCount > 1;
    let unreadable = false;

    function add(record: Record<string, unknown>, key: string, family: InspectionFamily, label: string, list = false) {
        if (!hasOwn(record, key)) return;
        const raw = ownExifValue(record, key);
        let value: ReturnType<typeof textValue>;
        if (list && Array.isArray(raw)) {
            let truncated = raw.length > 16;
            const item: string[] = [];
            for (let index = 0; index < Math.min(raw.length, 16); index++) {
                const entry = ownExifValue(raw, String(index));
                if (typeof entry !== "string") {
                    truncated = true;
                    continue;
                }
                const bounded = textValue(entry);
                if (bounded) {
                    item.push(bounded.text);
                    truncated ||= bounded.truncated;
                }
            }
            value = textValue(item.join(", "));
            partial ||= truncated;
        } else {
            value = textValue(raw);
        }
        if (!value || fields.length >= 48) {
            partial = true;
            return;
        }
        if (value.text.length !== 0) fields.push({ family, label, value: value.text });
        partial ||= value.truncated;
    }

    function familyResult(name: ExifParserPacket["family"]): Record<string, unknown> | null {
        const response = packet.find(entry => entry.family === name);
        if (response?.status !== "parsed" || !dictionary(response.value)) {
            partial = true;
            unreadable = true;
            return null;
        }
        const value = response.value;
        if (hasOwn(value, "errors")) {
            const errors = ownExifValue(value, "errors");
            if (!Array.isArray(errors) || errors.length > 0) {
                partial = true;
                unreadable = true;
            }
        }
        return value;
    }

    function block(value: Record<string, unknown>, name: string): Record<string, unknown> | null {
        if (!hasOwn(value, name)) return null;
        const result = ownExifValue(value, name);
        if (dictionary(result)) return result;
        partial = true;
        unreadable = true;
        return null;
    }

    if (carrier.exifCount > 0) {
        presentFamily.push("EXIF");
        const value = familyResult("tiff");
        if (value) {
            const ifd0 = block(value, "ifd0");
            const exif = block(value, "exif");
            const gps = block(value, "gps");
            if (!ifd0 && !exif && !gps) {
                partial = true;
                unreadable = true;
            }
            if (ifd0) ifd0Field.forEach((key, index) => add(ifd0, key, "EXIF", EXIF_FIELD_LABEL.EXIF[index]));
            if (exif) exifField.forEach((key, index) => {
                // exifr names the standard TIFF BodySerialNumber tag SerialNumber.
                const actualKey = key === "BodySerialNumber" && !hasOwn(exif, key) ? "SerialNumber" : key;
                add(exif, actualKey, "EXIF", EXIF_FIELD_LABEL.EXIF[ifd0Field.length + index]);
            });
            if (gps) {
                presentFamily.push("GPS (EXIF)");
                const lat = ownExifValue(gps, "latitude");
                const lon = ownExifValue(gps, "longitude");
                const knownPair = coordinate(lat, 90) && coordinate(lon, 180);
                const actualLat = knownPair ? lat : fromDms(ownExifValue(gps, "GPSLatitude"), ownExifValue(gps, "GPSLatitudeRef"), "N", "S", 90);
                const actualLon = knownPair ? lon : fromDms(ownExifValue(gps, "GPSLongitude"), ownExifValue(gps, "GPSLongitudeRef"), "E", "W", 180);
                if (actualLat !== null && actualLon !== null) {
                    fields.push({ family: "GPS (EXIF)", label: "Latitude", value: String(actualLat) },
                        { family: "GPS (EXIF)", label: "Longitude", value: String(actualLon) });
                } else if (Object.keys(gps).length > 0) {
                    partial = true;
                }
                if (finiteNumber(ownExifValue(gps, "GPSAltitude"))) add(gps, "GPSAltitude", "GPS (EXIF)", "Altitude");
                else if (hasOwn(gps, "GPSAltitude")) partial = true;
                add(gps, "GPSDateStamp", "GPS (EXIF)", "GPS date");
            }
        }
    }
    if (carrier.xmpCount > 0 || carrier.extension) {
        presentFamily.push("XMP");
        const value = familyResult("xmp");
        if (value) {
            const dc = block(value, "dc");
            const photoshop = block(value, "photoshop");
            const xmp = block(value, "xmp");
            const exif = block(value, "exif");
            if (Object.keys(value).every(key => key === "errors")) {
                partial = true;
                unreadable = true;
            }
            if (dc) add(dc, "creator", "XMP", "Creator", true);
            if (photoshop) {
                add(photoshop, "City", "XMP", "City");
                add(photoshop, "Instructions", "XMP", "Instructions");
            }
            if (xmp) add(xmp, "CreatorTool", "XMP", "Creator tool");
            if (exif) {
                add(exif, "GPSLatitude", "XMP", "Latitude");
                add(exif, "GPSLongitude", "XMP", "Longitude");
            }
        }
    }
    if (carrier.iptc) {
        presentFamily.push("IPTC");
        const value = familyResult("iptc");
        const iptc = value && block(value, "iptc");
        if (iptc) iptcField.forEach((key, index) => add(iptc, key, "IPTC", EXIF_FIELD_LABEL.IPTC[index], key === "Keywords"));
        else {
            partial = true;
            unreadable = true;
        }
    }
    return {
        width: admission.walk.frame.width, height: admission.walk.frame.height, orientation: admission.orientation,
        presentFamily, fields, status: unreadable && fields.length === 0 ? "unreadable" : partial ? "partial" : "read",
        hasValidatedIcc: admission.icc !== null, hasJfifThumbnail: admission.jfif === "strip-thumbnail",
        hasJfxxThumbnail: carrier.jfxx, hasComment: carrier.comment,
    };
}
