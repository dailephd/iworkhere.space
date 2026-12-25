import { detectImageFileFormat, type ImageFileFormat } from "./imageFile";

export interface BackgroundRemovalEnvelope {
    readonly maxSourceBytes: number;
    readonly maxPixels: number;
    readonly maxSide: number;
    readonly maxOutputBytes: number;
    readonly deadlineMs: number;
}

export interface BackgroundRemovalDimension { readonly width: number; readonly height: number }
export interface BackgroundRemovalMaskPolicy { readonly minimumRange: number; readonly minimumRawMaximum: number }
export interface BackgroundRemovalMask { readonly width: number; readonly height: number; readonly data: Float32Array }
export type BackgroundRemovalSourceResult = { kind: "source"; dimension: BackgroundRemovalDimension }
    | { kind: "failure"; code: "dimension" | "source-alpha" | "mask-invalid" };
export type BackgroundRemovalMaskResult = { kind: "mask"; mask: BackgroundRemovalMask }
    | { kind: "no-object" } | { kind: "failure"; code: "mask-invalid" };
export type BackgroundRemovalPngResult = { kind: "png"; blob: Blob }
    | { kind: "failure"; code: "encode" | "output-limit" | "output-invalid" };
interface BackgroundRemovalDeflateWriter {
    write(chunk: Uint8Array<ArrayBuffer>): Promise<void>;
    close(): Promise<void>;
    abort(): Promise<void>;
    releaseLock(): void;
}
export type BackgroundRemovalDeflateFactory = () => {
    readable: ReadableStream<Uint8Array>;
    writable: { getWriter(): BackgroundRemovalDeflateWriter };
};
export type BackgroundRemovalHeader = { kind: "header"; format: ImageFileFormat; dimension: BackgroundRemovalDimension }
    | { kind: "failure"; code: "empty" | "source-limit" | "format" | "dimension" };

export const BACKGROUND_REMOVAL_ENVELOPE: BackgroundRemovalEnvelope = Object.freeze({
    maxSourceBytes: 26_214_400, maxPixels: 12_000_000, maxSide: 8192,
    maxOutputBytes: 52_428_800, deadlineMs: 120_000,
});
export const BACKGROUND_REMOVAL_MASK_POLICY: BackgroundRemovalMaskPolicy = Object.freeze({
    minimumRange: 1e-6, minimumRawMaximum: 0.5,
});
export const BACKGROUND_REMOVAL_DECODE_OPTIONS: ImageBitmapOptions = {
    premultiplyAlpha: "none", colorSpaceConversion: "none",
};
export const MODEL_SIDE = 320;
export const MAX_IDAT_BYTES = 1_048_576;
const MODEL_PIXELS = MODEL_SIDE * MODEL_SIDE;
const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const PNG_IHDR = new Uint8Array([8, 6, 0, 0, 0]);
const PNG_FIXED_BYTES = 8 + 25 + 12;

export function validateBackgroundRemovalSource(dimension: BackgroundRemovalDimension, rgbaByteLength: number | null,
    envelope: BackgroundRemovalEnvelope): BackgroundRemovalSourceResult {
    const { width, height } = dimension;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1
        || width > envelope.maxSide || height > envelope.maxSide || width > Math.floor(envelope.maxPixels / height)) {
        return { kind: "failure", code: "dimension" };
    }
    if (rgbaByteLength !== null && rgbaByteLength !== width * height * 4) {
        return { kind: "failure", code: "source-alpha" };
    }
    return { kind: "source", dimension };
}

export function sameBackgroundRemovalDimension(a: BackgroundRemovalDimension, b: BackgroundRemovalDimension): boolean {
    return a.width === b.width && a.height === b.height;
}

function ascii(bytes: Uint8Array, at: number, text: string): boolean {
    if (at < 0 || text.length > bytes.length - at) return false;
    for (let i = 0; i < text.length; i++) if (bytes[at + i] !== text.charCodeAt(i)) return false;
    return true;
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
    let c = index;
    for (let bit = 0; bit < 8; bit++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    return c;
});

function crc32(...parts: Uint8Array[]): number {
    let crc = 0xffffffff;
    for (const part of parts) for (const byte of part) crc = CRC_TABLE[(crc ^ byte) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}

function readExifOrientation(bytes: Uint8Array): number | null {
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (data.byteLength < 8) return null;
    const little = data.getUint16(0) === 0x4949;
    if ((!little && data.getUint16(0) !== 0x4d4d) || data.getUint16(2, little) !== 42) return null;
    const start = data.getUint32(4, little);
    if (start < 8 || start > data.byteLength - 2) return null;
    const count = data.getUint16(start, little);
    if (count > Math.floor((data.byteLength - start - 2) / 12)) return null;
    let orientation: number | undefined;
    for (let i = 0; i < count; i++) {
        const at = start + 2 + i * 12;
        if (data.getUint16(at, little) !== 0x0112) continue;
        if (orientation !== undefined || data.getUint16(at + 2, little) !== 3 || data.getUint32(at + 4, little) !== 1) return null;
        orientation = data.getUint16(at + 8, little);
        if (orientation < 1 || orientation > 8) return null;
    }
    return orientation ?? 1;
}

function readJpegDimension(bytes: Uint8Array, data: DataView): BackgroundRemovalDimension | null {
    const sof = [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf];
    let dimension: BackgroundRemovalDimension | undefined;
    let orientation: number | undefined;
    let at = 2;
    while (at < bytes.length) {
        if (bytes[at++] !== 0xff) return null;
        while (bytes[at] === 0xff) at++;
        const marker = bytes[at++];
        if (!marker || marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) return null;
        if (marker === 0x01) continue;
        if (at > bytes.length - 2) return null;
        const length = data.getUint16(at);
        if (length < 2 || length > bytes.length - at) return null;
        const start = at + 2;
        if (marker === 0xda) {
            if (!dimension || length < 6) return null;
            return (orientation ?? 1) >= 5 ? { width: dimension.height, height: dimension.width } : dimension;
        }
        if (sof.includes(marker)) {
            if (dimension || length < 8 || bytes[start + 5] < 1 || length !== 8 + 3 * bytes[start + 5]) return null;
            dimension = { width: data.getUint16(start + 3), height: data.getUint16(start + 1) };
        }
        if (marker === 0xe1 && length >= 8 && ascii(bytes, start, "Exif\0\0")) {
            if (orientation !== undefined) return null;
            const parsed = readExifOrientation(bytes.subarray(start + 6, at + length));
            if (parsed === null) return null;
            orientation = parsed;
        }
        at += length;
    }
    return null;
}

function readPngDimension(bytes: Uint8Array, data: DataView): BackgroundRemovalDimension | null {
    if (bytes.length < 45 || data.getUint32(8) !== 13 || !ascii(bytes, 12, "IHDR")
        || crc32(bytes.subarray(12, 29)) !== data.getUint32(29)) return null;
    const depth = bytes[24];
    const color = bytes[25];
    const legalDepths: Record<number, readonly number[]> = {
        0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16],
    };
    if (!legalDepths[color]?.includes(depth) || bytes[26] !== 0 || bytes[27] !== 0 || bytes[28] > 1) return null;
    let sawImageData = false;
    for (let at = 33; at <= bytes.length - 12;) {
        const size = data.getUint32(at);
        const type = at + 4;
        if (size > bytes.length - at - 12 || ascii(bytes, type, "IHDR") || ascii(bytes, type, "acTL")
            || ascii(bytes, type, "fcTL") || ascii(bytes, type, "fdAT")) return null;
        if (ascii(bytes, type, "IDAT") && size > 0) sawImageData = true;
        if (ascii(bytes, type, "IEND")) {
            return size === 0 && sawImageData && at + 12 === bytes.length && data.getUint32(at + 8) === 0xae426082
                ? { width: data.getUint32(16), height: data.getUint32(20) } : null;
        }
        at += 12 + size;
    }
    return null;
}

function readWebpDimension(bytes: Uint8Array, data: DataView): BackgroundRemovalDimension | null {
    if (data.getUint32(4, true) !== bytes.length - 8) return null;
    let extended: BackgroundRemovalDimension | undefined;
    let primary: BackgroundRemovalDimension | undefined;
    let at = 12;
    for (; at <= bytes.length - 8;) {
        const size = data.getUint32(at + 4, true);
        const start = at + 8;
        if (size + (size % 2) > bytes.length - start || (size % 2 && bytes[start + size] !== 0)) return null;
        if (ascii(bytes, at, "ANIM") || ascii(bytes, at, "ANMF")) return null;
        if (ascii(bytes, at, "VP8X")) {
            if (at !== 12 || size !== 10 || bytes[start] & 0xc3 || bytes[start + 1] || bytes[start + 2] || bytes[start + 3]) return null;
            extended = {
                width: 1 + data.getUint16(start + 4, true) + bytes[start + 6] * 65536,
                height: 1 + data.getUint16(start + 7, true) + bytes[start + 9] * 65536,
            };
        } else if (ascii(bytes, at, "VP8L")) {
            if (primary || size < 5 || bytes[start] !== 0x2f) return null;
            const packed = data.getUint32(start + 1, true);
            if (packed >>> 29) return null;
            primary = { width: 1 + (packed & 0x3fff), height: 1 + ((packed >>> 14) & 0x3fff) };
        } else if (ascii(bytes, at, "VP8 ")) {
            if (primary || size < 10 || bytes[start] & 1
                || bytes[start + 3] !== 0x9d || bytes[start + 4] !== 1 || bytes[start + 5] !== 0x2a) return null;
            primary = { width: data.getUint16(start + 6, true) & 0x3fff, height: data.getUint16(start + 8, true) & 0x3fff };
        }
        at = start + size + size % 2;
    }
    if (at !== bytes.length || !primary || (extended && !sameBackgroundRemovalDimension(extended, primary))) return null;
    return primary;
}

export async function readBackgroundRemovalHeader(source: Blob, envelope: BackgroundRemovalEnvelope,
    signal: AbortSignal, sniff?: (source: File) => Promise<ImageFileFormat>): Promise<BackgroundRemovalHeader> {
    if (source.size < 1) return { kind: "failure", code: "empty" };
    if (source.size > envelope.maxSourceBytes) return { kind: "failure", code: "source-limit" };
    try {
        signal.throwIfAborted();
        const format = sniff && source instanceof File
            ? await sniff(source) : detectImageFileFormat(new Uint8Array(await source.slice(0, 12).arrayBuffer()));
        signal.throwIfAborted();
        if (!format) return { kind: "failure", code: "format" };
        const bytes = new Uint8Array(await source.arrayBuffer());
        signal.throwIfAborted();
        if (detectImageFileFormat(bytes) !== format) return { kind: "failure", code: "format" };
        const data = new DataView(bytes.buffer);
        const dimension = format === "jpeg" ? readJpegDimension(bytes, data)
            : format === "png" ? readPngDimension(bytes, data) : readWebpDimension(bytes, data);
        if (!dimension) return { kind: "failure", code: "format" };
        if (validateBackgroundRemovalSource(dimension, null, envelope).kind === "failure") return { kind: "failure", code: "dimension" };
        return { kind: "header", format, dimension };
    } catch {
        return { kind: "failure", code: "format" };
    }
}

export function makeU2netpTensor(rgba320: Uint8ClampedArray):
    { kind: "tensor"; data: Float32Array } | { kind: "failure"; code: "source-alpha" } {
    if (!(rgba320 instanceof Uint8ClampedArray) || rgba320.length !== 4 * MODEL_PIXELS) return { kind: "failure", code: "source-alpha" };
    let max = 0;
    for (let i = 0; i < rgba320.length; i += 4) max = Math.max(max, rgba320[i], rgba320[i + 1], rgba320[i + 2]);
    const denominator = Math.max(max, 1e-6);
    const mean = [0.485, 0.456, 0.406];
    const std = [0.229, 0.224, 0.225];
    const data = new Float32Array(3 * MODEL_PIXELS);
    for (let channel = 0; channel < 3; channel++) {
        for (let pixel = 0; pixel < MODEL_PIXELS; pixel++) {
            data[channel * MODEL_PIXELS + pixel] = (rgba320[pixel * 4 + channel] / denominator - mean[channel]) / std[channel];
        }
    }
    return { kind: "tensor", data };
}

function validProbability(value: number): boolean { return Number.isFinite(value) && value >= 0 && value <= 1 }

export function readU2netpMask(value: unknown, policy: BackgroundRemovalMaskPolicy): BackgroundRemovalMaskResult {
    const tensor = value as { type?: unknown; dims?: unknown; data?: unknown } | null;
    const dims = tensor?.dims;
    if (!tensor || tensor.type !== "float32" || !Array.isArray(dims) || dims.length !== 4
        || ![1, 1, MODEL_SIDE, MODEL_SIDE].every((n, index) => n === dims[index])
        || !(tensor.data instanceof Float32Array) || tensor.data.length !== MODEL_PIXELS
        || !validBackgroundRemovalMaskPolicy(policy)) {
        return { kind: "failure", code: "mask-invalid" };
    }
    let min = Infinity;
    let max = -Infinity;
    for (const sample of tensor.data) {
        if (!validProbability(sample)) return { kind: "failure", code: "mask-invalid" };
        min = Math.min(min, sample);
        max = Math.max(max, sample);
    }
    const range = max - min;
    if (max < policy.minimumRawMaximum || range <= policy.minimumRange) return { kind: "no-object" };
    const data = Float32Array.from(tensor.data, sample => (sample - min) / range);
    return { kind: "mask", mask: { width: MODEL_SIDE, height: MODEL_SIDE, data } };
}

export function validBackgroundRemovalMaskPolicy(policy: BackgroundRemovalMaskPolicy | undefined): boolean {
    return !!policy && validProbability(policy.minimumRange) && validProbability(policy.minimumRawMaximum);
}

function samplePosition(index: number, origin: number, destination: number): number {
    return Math.min(origin - 1, Math.max(0, (index + 0.5) * origin / destination - 0.5));
}

function prepareComposition(rgba: Uint8ClampedArray, dimension: BackgroundRemovalDimension, mask: BackgroundRemovalMask,
    envelope: BackgroundRemovalEnvelope) {
    const failure = { kind: "failure", code: "source-alpha" } as const;
    if (!(rgba instanceof Uint8ClampedArray)) return failure;
    const source = validateBackgroundRemovalSource(dimension, rgba.length, envelope);
    if (source.kind === "failure") return source;
    const interpolate = prepareMaskInterpolation(dimension, mask);
    if (!interpolate) return { kind: "failure", code: "mask-invalid" } as const;
    return {
        kind: "composition" as const,
        applyRow(y: number) {
            interpolate(y, (x, opacity) => {
                const i = (y * dimension.width + x) * 4 + 3;
                rgba[i] = Math.round(rgba[i] * opacity);
            });
        },
    };
}

function prepareMaskInterpolation(dimension: BackgroundRemovalDimension, mask: BackgroundRemovalMask) {
    if (!Number.isSafeInteger(mask.width) || !Number.isSafeInteger(mask.height) || mask.width < 1 || mask.height < 1
        || mask.width > MODEL_SIDE || mask.height > MODEL_SIDE || !(mask.data instanceof Float32Array)
        || mask.data.length !== mask.width * mask.height || !mask.data.every(validProbability)) {
        return null;
    }
    const { width, height } = dimension;
    const left = new Uint16Array(width);
    const right = new Uint16Array(width);
    const fraction = new Float32Array(width);
    for (let x = 0; x < width; x++) {
        const sample = samplePosition(x, mask.width, width);
        left[x] = Math.floor(sample);
        right[x] = Math.min(left[x] + 1, mask.width - 1);
        fraction[x] = sample - left[x];
    }
    return (y: number, setOpacity: (x: number, opacity: number) => void) => {
            const sample = samplePosition(y, mask.height, height);
            const top = Math.floor(sample) * mask.width;
            const bottom = Math.min(Math.floor(sample) + 1, mask.height - 1) * mask.width;
            const fractionY = sample - Math.floor(sample);
            for (let x = 0; x < width; x++) {
                const a = mask.data[top + left[x]];
                const b = mask.data[bottom + left[x]];
                const upper = a + (mask.data[top + right[x]] - a) * fraction[x];
                const lower = b + (mask.data[bottom + right[x]] - b) * fraction[x];
                const opacity = Math.min(1, Math.max(0, upper + (lower - upper) * fractionY));
                setOpacity(x, opacity);
            }
    };
}

export async function quantizeBackgroundRemovalMask(mask: BackgroundRemovalMask, dimension: BackgroundRemovalDimension,
    envelope: BackgroundRemovalEnvelope, signal: AbortSignal) {
    signal.throwIfAborted();
    const validated = validateBackgroundRemovalSource(dimension, null, envelope);
    if (validated.kind === "failure") return validated;
    const interpolate = prepareMaskInterpolation(dimension, mask);
    if (!interpolate) return { kind: "failure", code: "mask-invalid" } as const;
    const output = new Uint8Array(dimension.width * dimension.height);
    for (let y = 0; y < dimension.height; y++) {
        if (y % 128 === 0) {
            if (y !== 0) await yieldBackgroundRemovalTask();
            signal.throwIfAborted();
        }
        interpolate(y, (x, opacity) => { output[y * dimension.width + x] = Math.round(255 * opacity); });
    }
    return { kind: "quantized", mask: output } as const;
}

export function composeBackgroundRemovalAlpha(rgba: Uint8ClampedArray, dimension: BackgroundRemovalDimension,
    mask: BackgroundRemovalMask, envelope: BackgroundRemovalEnvelope): BackgroundRemovalSourceResult {
    const ready = prepareComposition(rgba, dimension, mask, envelope);
    if (ready.kind === "failure") return ready;
    for (let y = 0; y < dimension.height; y++) ready.applyRow(y);
    return { kind: "source", dimension };
}

export async function composeBackgroundRemovalAlphaInWorker(rgba: Uint8ClampedArray, dimension: BackgroundRemovalDimension,
    mask: BackgroundRemovalMask, envelope: BackgroundRemovalEnvelope, signal: AbortSignal): Promise<BackgroundRemovalSourceResult> {
    const ready = prepareComposition(rgba, dimension, mask, envelope);
    if (ready.kind === "failure") return ready;
    for (let y = 0; y < dimension.height; y++) {
        if (y % 128 === 0) {
            if (y !== 0) await yieldBackgroundRemovalTask();
            signal.throwIfAborted();
        }
        ready.applyRow(y);
    }
    return { kind: "source", dimension };
}

export function yieldBackgroundRemovalTask(): Promise<void> { return new Promise(resolve => setTimeout(resolve, 0)) }

function pngChunk(type: string, input: Uint8Array): Uint8Array<ArrayBuffer> {
    const chunk = new Uint8Array(12 + input.length);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, input.length);
    for (let i = 0; i < 4; i++) chunk[i + 4] = type.charCodeAt(i);
    chunk.set(input, 8);
    view.setUint32(8 + input.length, crc32(chunk.subarray(4, 8), input));
    return chunk;
}

function pngHeader({ width, height }: BackgroundRemovalDimension): Uint8Array<ArrayBuffer> {
    const data = new Uint8Array(13);
    const view = new DataView(data.buffer);
    view.setUint32(0, width);
    view.setUint32(4, height);
    data.set(PNG_IHDR, 8);
    return data;
}

export async function encodeBackgroundRemovalPng(rgba: Uint8ClampedArray, dimension: BackgroundRemovalDimension,
    envelope: BackgroundRemovalEnvelope, makeDeflate: BackgroundRemovalDeflateFactory, signal: AbortSignal): Promise<BackgroundRemovalPngResult> {
    if (!(rgba instanceof Uint8ClampedArray) || validateBackgroundRemovalSource(dimension, rgba.length, envelope).kind === "failure"
        || signal.aborted) return { kind: "failure", code: "encode" };
    if (envelope.maxOutputBytes < PNG_FIXED_BYTES + 13) return { kind: "failure", code: "output-limit" };

    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let writer: BackgroundRemovalDeflateWriter | undefined;
    let status: "encode" | "output-limit" = "encode";
    let stopping: Promise<unknown> | undefined;
    function stop() {
        stopping ??= Promise.allSettled([reader?.cancel(), writer?.abort()]);
        return stopping;
    }
    try {
        const deflate = makeDeflate();
        reader = deflate.readable.getReader();
        writer = deflate.writable.getWriter();
        signal.addEventListener("abort", stop, { once: true });
        if (signal.aborted) throw new Error();
        const output: BlobPart[] = [PNG_SIGNATURE, pngChunk("IHDR", pngHeader(dimension))];
        const { width, height } = dimension;
        const scanline = width * 4 + 1;
        const batchRows = Math.max(1, Math.floor(4_194_304 / scanline));
        const readDeflate = async (stream: ReadableStreamDefaultReader<Uint8Array>) => {
            let collected = 0;
            const chunk = new Uint8Array(MAX_IDAT_BYTES);
            while (true) {
                const packet = await stream.read();
                signal.throwIfAborted();
                if (packet.done) break;
                const nextSize = collected + packet.value.byteLength;
                if (PNG_FIXED_BYTES + nextSize + 12 * Math.ceil(nextSize / MAX_IDAT_BYTES) > envelope.maxOutputBytes) {
                    status = "output-limit";
                    throw new Error();
                }
                for (let at = 0; at < packet.value.length;) {
                    const offset = collected % MAX_IDAT_BYTES;
                    const count = Math.min(packet.value.length - at, MAX_IDAT_BYTES - offset);
                    chunk.set(packet.value.subarray(at, at + count), offset);
                    at += count;
                    collected += count;
                    if (collected % MAX_IDAT_BYTES === 0) output.push(pngChunk("IDAT", chunk));
                }
            }
            if (!collected) throw new Error();
            if (collected % MAX_IDAT_BYTES) output.push(pngChunk("IDAT", chunk.subarray(0, collected % MAX_IDAT_BYTES)));
        };
        const writeDeflate = async (stream: BackgroundRemovalDeflateWriter) => {
            for (let y = 0; y < height; y += batchRows) {
                signal.throwIfAborted();
                const rows = Math.min(batchRows, height - y);
                const bytes = new Uint8Array(rows * scanline);
                for (let row = 0; row < rows; row++) {
                    const start = (y + row) * width * 4;
                    bytes.set(rgba.subarray(start, start + width * 4), row * scanline + 1);
                }
                await stream.write(bytes);
            }
            signal.throwIfAborted();
            await stream.close();
        };
        const sides = [readDeflate(reader), writeDeflate(writer)];
        try {
            await Promise.all(sides);
        } catch {
            await Promise.allSettled([stop(), ...sides]);
            return { kind: "failure", code: status };
        }
        signal.throwIfAborted();
        output.push(pngChunk("IEND", new Uint8Array(0)));
        return { kind: "png", blob: new Blob(output, { type: "image/png" }) };
    } catch {
        await stop();
        return { kind: "failure", code: status };
    } finally {
        signal.removeEventListener("abort", stop);
        reader?.releaseLock();
        writer?.releaseLock();
    }
}

export async function verifyBackgroundRemovalPng(blob: Blob, dimension: BackgroundRemovalDimension,
    envelope: BackgroundRemovalEnvelope, signal: AbortSignal): Promise<BackgroundRemovalPngResult> {
    const fail = { kind: "failure", code: "output-invalid" } as const;
    if (blob.type !== "image/png" || blob.size < PNG_FIXED_BYTES + 13 || blob.size > envelope.maxOutputBytes
        || validateBackgroundRemovalSource(dimension, null, envelope).kind === "failure") return fail;
    try {
        const read = async (at: number, length: number) => {
            signal.throwIfAborted();
            const bytes = new Uint8Array(await blob.slice(at, at + length).arrayBuffer());
            signal.throwIfAborted();
            return bytes;
        };
        const signature = await read(0, 8);
        if (signature.length !== 8 || !PNG_SIGNATURE.every((byte, index) => signature[index] === byte)) return fail;
        let seenIdat = false;
        for (let at = 8; at <= blob.size - 12;) {
            const prefix = await read(at, 8);
            const length = new DataView(prefix.buffer).getUint32(0);
            const first = at === 8;
            const last = ascii(prefix, 4, "IEND");
            if (length > blob.size - at - 12
                || (first ? !ascii(prefix, 4, "IHDR") || length !== 13
                    : last ? !seenIdat || length !== 0 || at + 12 !== blob.size
                    : !ascii(prefix, 4, "IDAT") || length < 1 || length > MAX_IDAT_BYTES)) return fail;
            const payload = await read(at + 8, length + 4);
            const raw = payload.subarray(0, length);
            if (crc32(prefix.subarray(4), raw) !== new DataView(payload.buffer).getUint32(length)) return fail;
            if (first && !pngHeader(dimension).every((byte, index) => raw[index] === byte)) return fail;
            if (last) return { kind: "png", blob };
            if (!first) seenIdat = true;
            at += length + 12;
        }
    } catch {
        return fail;
    }
    return fail;
}
