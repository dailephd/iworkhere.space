export const MAX_MP4_BYTES = 26_214_400;
export const MAX_MP3_BYTES = 33_554_432;
export const MP4_DEADLINE_MS = 180_000;

export const mp4FailureCodes = [
    "empty", "input-too-large", "invalid-container", "unsupported-container", "no-audio", "unsupported-codec",
    "invalid-audio", "duration-limit", "output-limit", "read-input", "engine-load", "engine-run",
    "read-output", "invalid-output", "timeout", "protocol", "download-unavailable",
] as const;
export type Mp4FailureCode = typeof mp4FailureCodes[number];
export type Mp4Result<T> = { ok: true; value: T } | { ok: false; code: Mp4FailureCode };

export interface Mp4Span { start: number; payload: number; end: number; type: string }
export interface InputMp4Layout { movie: Mp4Span; media: readonly Mp4Span[] }
export interface FirstAudio {
    ordinal: 0;
    globalStreamIndex: number;
    codec: "aac";
    inputHz: number;
    inputChannels: number;
    inputLayout: "mono" | "stereo" | "5.1";
    ticks: bigint;
    timeScale: bigint;
    sampleCount: number;
}
export interface Mp3Encoding { channels: 1 | 2; hz: 44100; kbps: 192 }
export interface Mp3Info {
    bytes: number;
    frameCount: number;
    encodedSamples: bigint;
    delay: number;
    padding: number;
    channels: 1 | 2;
    hz: 44100;
    kbps: 192;
}
export interface DQualityProfile {
    brands: readonly string[];
    audioRates: readonly number[];
    audioChannels: readonly number[];
}
export const mp4QualityProfile: DQualityProfile = Object.freeze({
    brands: Object.freeze(["isom", "iso2", "mp41", "mp42"]),
    audioRates: Object.freeze([22050, 44100, 48000]),
    audioChannels: Object.freeze([1, 2, 6]),
});
export interface Mp3DurationProof { ticks: bigint; timeScale: bigint; encodedSamples: bigint }
export interface Mp3ForecastProfile { addedSamples: bigint; controlFrames: bigint; overheadBytes: bigint }

class Refusal extends Error {
    constructor(readonly code: Mp4FailureCode) { super(code); }
}
function requireProof(condition: unknown, code: Mp4FailureCode): asserts condition {
    if (!condition) throw new Refusal(code);
}
function checked<T>(operation: () => T): Mp4Result<T> {
    try { return { ok: true, value: operation() }; }
    catch (error) {
        if (!(error instanceof Refusal)) throw error;
        return { ok: false, code: error.code };
    }
}

export function validateMp4Size(size: number): Mp4Result<number> {
    if (!Number.isSafeInteger(size) || size < 0) return { ok: false, code: "invalid-container" };
    if (size === 0) return { ok: false, code: "empty" };
    if (size > MAX_MP4_BYTES) return { ok: false, code: "input-too-large" };
    return { ok: true, value: size };
}

function reader(bytes: Uint8Array, code: Mp4FailureCode = "invalid-container") {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const uint = (offset: number, end: number, width = 4): number => {
        requireProof(offset >= 0 && end <= bytes.length && offset + width <= end, code);
        if (width === 1) return view.getUint8(offset);
        if (width === 2) return view.getUint16(offset);
        if (width === 4) return view.getUint32(offset);
        const wide = view.getBigUint64(offset);
        requireProof(wide <= BigInt(Number.MAX_SAFE_INTEGER), code);
        return Number(wide);
    };
    const tag = (offset: number, end: number): string => {
        uint(offset, end);
        return String.fromCharCode(...bytes.subarray(offset, offset + 4));
    };
    function box(position: number, end: number, finalMdat: boolean): Mp4Span {
        const basicLength = uint(position, end);
        const type = tag(position + 4, end);
        requireProof(type !== "uuid", "unsupported-container");
        const header = basicLength === 1 ? 16 : 8;
        let length = basicLength === 1 ? uint(position + 8, end, 8) : basicLength;
        if (length === 0) {
            requireProof(finalMdat && type === "mdat", "invalid-container");
            length = end - position;
        }
        requireProof(length >= header && length <= end - position, code);
        return { type, start: position, payload: position + header, end: position + length };
    }
    function boxes(start: number, end: number, finalMdat = false): Mp4Span[] {
        const result: Mp4Span[] = [];
        for (let position = start; position < end;) {
            requireProof(result.length < 4096, "unsupported-container");
            const next = box(position, end, finalMdat);
            result.push(next);
            position = next.end;
        }
        return result;
    }
    return { uint, tag, box, boxes };
}
type Reader = ReturnType<typeof reader>;

export function readMp4Box(bytes: Uint8Array, offset: number, end: number, allowFinalMdat: boolean): Mp4Result<Mp4Span> {
    return checked(() => {
        requireProof(Number.isSafeInteger(offset) && Number.isSafeInteger(end) &&
            offset >= 0 && offset < end && end <= bytes.length, "invalid-container");
        return reader(bytes).box(offset, end, allowFinalMdat);
    });
}

export function checkMp4Lead(prefix: Uint8Array, total: number, profile = mp4QualityProfile): Mp4Result<true> {
    const valid = validateMp4Size(total);
    if (!valid.ok) return valid;
    return checked(() => {
        const { uint, tag } = reader(prefix);
        const available = Math.min(prefix.length, total, 32);
        const basicLength = uint(0, available);
        requireProof(tag(4, available) === "ftyp", "invalid-container");
        const header = basicLength === 1 ? 16 : 8;
        const length = basicLength === 1 ? uint(8, available, 8) : basicLength;
        uint(header + 4, available);
        requireProof(length >= header + 8 && length <= total && (length - header) % 4 === 0, "invalid-container");
        requireProof(profile.brands.includes(tag(header, available)), "unsupported-container");
        return true;
    });
}

function one(boxes: readonly Mp4Span[], type: string): Mp4Span;
function one(boxes: readonly Mp4Span[], type: string, optional: true): Mp4Span | undefined;
function one(boxes: readonly Mp4Span[], type: string, optional = false): Mp4Span | undefined {
    const found = boxes.filter(box => box.type === type);
    requireProof(found.length === 1 || (optional && found.length === 0), "invalid-container");
    return found[0];
}
function supportedEntries(boxes: readonly Mp4Span[], admitted: readonly string[]) {
    requireProof(boxes.every(box => admitted.includes(box.type)), "unsupported-container");
}

function scanLayout(bytes: Uint8Array, r: Reader, profile: DQualityProfile): InputMp4Layout {
    const lead = checkMp4Lead(bytes, bytes.length, profile);
    requireProof(lead.ok, lead.ok ? "invalid-container" : lead.code);
    const top = r.boxes(0, bytes.length, true);
    supportedEntries(top, ["ftyp", "free", "skip", "mdat", "moov"]);
    one(top, "ftyp");
    const media = top.filter(box => box.type === "mdat");
    requireProof(media.length > 0 && media.every(box => box.payload < box.end), "invalid-container");
    return { media, movie: one(top, "moov") };
}

export function inspectMp4Layout(bytes: Uint8Array, profile = mp4QualityProfile): Mp4Result<InputMp4Layout> {
    return checked(() => scanLayout(bytes, reader(bytes), profile));
}

const aacRates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
function readAudioDescription(r: Reader, description: Mp4Span, profile: DQualityProfile):
    Pick<FirstAudio, "inputHz" | "inputChannels" | "inputLayout"> {
    const { uint, boxes } = r;
    requireProof(uint(description.payload, description.end) === 0 &&
        uint(description.payload + 4, description.end) === 1, "unsupported-container");
    const entries = boxes(description.payload + 8, description.end);
    requireProof(!entries.some(entry => entry.type === "enca"), "unsupported-container");
    const entry = one(entries, "mp4a", true);
    requireProof(entry && entries.length === 1, "unsupported-codec");
    requireProof(uint(entry.payload + 6, entry.end, 2) === 1 &&
        uint(entry.payload + 8, entry.end, 2) === 0, "unsupported-container");
    const items = boxes(entry.payload + 28, entry.end);
    supportedEntries(items, ["esds", "btrt", "chan"]);
    const esds = one(items, "esds", true);
    requireProof(esds, "unsupported-codec");
    requireProof(uint(esds.payload, esds.end) === 0, "unsupported-codec");
    function descriptor(start: number, end: number, expected: number) {
        requireProof(uint(start, end, 1) === expected, "unsupported-codec");
        let count = 0;
        for (let cursor = start + 1; cursor <= start + 4; cursor++) {
            const size = uint(cursor, end, 1);
            count = count * 128 + (size & 127);
            if ((size & 128) === 0) {
                requireProof(count <= end - cursor - 1, "invalid-container");
                return { payload: cursor + 1, end: cursor + 1 + count };
            }
        }
        throw new Refusal("invalid-container");
    }
    const es = descriptor(esds.payload + 4, esds.end, 3);
    requireProof(uint(es.payload + 2, es.end, 1) === 0, "unsupported-codec");
    const decoder = descriptor(es.payload + 3, es.end, 4);
    requireProof(uint(decoder.payload, decoder.end, 1) === 0x40, "unsupported-codec");
    const config = descriptor(decoder.payload + 13, decoder.end, 5);
    const word = uint(config.payload, config.end, 2);
    requireProof(word >>> 11 === 2, "unsupported-codec");
    const rate = aacRates[(word >>> 7) & 15];
    const channels = (word >>> 3) & 15;
    const inputLayout = channels === 1 ? "mono" : channels === 2 ? "stereo" : channels === 6 ? "5.1" : null;
    requireProof(profile.audioRates.includes(rate) && profile.audioChannels.includes(channels) && inputLayout, "invalid-audio");
    return { inputHz: rate, inputChannels: channels, inputLayout };
}

function readTime(r: Reader, box: Mp4Span) {
    const version = r.uint(box.payload, box.end, 1);
    requireProof(version === 0 || version === 1, "unsupported-container");
    const base = box.payload + (version === 0 ? 12 : 20);
    return { scale: r.uint(base, box.end), ticks: r.uint(base + 4, box.end, version === 0 ? 4 : 8) };
}
function tableReader(r: Reader, box: Mp4Span, stride: number, cap: number) {
    requireProof(r.uint(box.payload, box.end) === 0, "unsupported-container");
    const count = r.uint(box.payload + 4, box.end);
    const base = box.payload + 8;
    requireProof(count > 0 && count <= cap && base + count * stride === box.end, "invalid-container");
    return { count, entry: (index: number) => base + index * stride };
}

function readSelectedTrack(r: Reader, movie: Mp4Span) {
    const boxes = r.boxes(movie.payload, movie.end);
    supportedEntries(boxes, ["mvhd", "trak", "udta", "meta", "free"]);
    const tracks = boxes.filter(box => box.type === "trak");
    requireProof(tracks.length > 0 && tracks.length <= 32, "unsupported-container");
    const fields = tracks.map(track => {
        const items = r.boxes(track.payload, track.end);
        supportedEntries(items, ["tkhd", "edts", "mdia", "tref", "udta", "free"]);
        const reference = one(items, "tref", true);
        if (reference) {
            const refs = r.boxes(reference.payload, reference.end);
            const chapter = one(refs, "chap");
            requireProof(refs.length === 1 && chapter.end - chapter.payload === 4 &&
                r.uint(chapter.payload, chapter.end) > 0, "unsupported-container");
        }
        const media = one(items, "mdia");
        const mediaFields = r.boxes(media.payload, media.end);
        supportedEntries(mediaFields, ["mdhd", "hdlr", "minf"]);
        const handler = one(mediaFields, "hdlr");
        requireProof(r.uint(handler.payload, handler.end) === 0, "unsupported-container");
        return { audio: r.tag(handler.payload + 8, handler.end) === "soun", items, mediaFields };
    });
    const index = fields.findIndex(track => track.audio);
    requireProof(index >= 0, "no-audio");
    return { index, selected: fields[index], movieFields: boxes };
}

function sampleTables(r: Reader, minimum: Mp4Span) {
    const { uint, boxes } = r;
    const fields = boxes(minimum.payload, minimum.end);
    supportedEntries(fields, ["smhd", "dinf", "stbl"]);
    const information = one(fields, "dinf");
    const references = boxes(information.payload, information.end);
    supportedEntries(references, ["dref"]);
    const dref = one(references, "dref");
    requireProof(uint(dref.payload, dref.end) === 0 && uint(dref.payload + 4, dref.end) === 1, "unsupported-container");
    const urls = boxes(dref.payload + 8, dref.end);
    requireProof(urls.length === 1 && urls[0].type === "url " && urls[0].end - urls[0].payload === 4 &&
        uint(urls[0].payload, urls[0].end) === 1, "unsupported-container");
    const table = one(fields, "stbl");
    const tables = boxes(table.payload, table.end);
    supportedEntries(tables, ["stsd", "stts", "stsc", "stsz", "stco", "co64", "sgpd", "sbgp"]);
    return tables;
}

function verifyTiming(r: Reader, tables: readonly Mp4Span[], sampleCount: number, expected: number) {
    const stts = one(tables, "stts");
    const time = tableReader(r, stts, 8, sampleCount);
    let ticks = 0;
    let timedSamples = 0;
    for (let run = 0; run < time.count; run++) {
        const item = time.entry(run);
        const packets = r.uint(item, stts.end);
        const delta = r.uint(item + 4, stts.end);
        requireProof(packets > 0 && delta > 0 && delta <= 1024 && packets <= sampleCount - timedSamples, "invalid-container");
        timedSamples += packets;
        ticks += packets * delta;
    }
    requireProof(timedSamples === sampleCount && ticks === expected, "invalid-container");
}

function verifyCoverage(r: Reader, tables: readonly Mp4Span[], media: readonly Mp4Span[], size: Mp4Span, fixed: number, sampleCount: number) {
    const stsc = one(tables, "stsc");
    const chunkSpec = tableReader(r, stsc, 12, sampleCount);
    const stco = one(tables, "stco", true);
    const co64 = one(tables, "co64", true);
    requireProof((stco || co64) && !(stco && co64), "invalid-container");
    const offsets = stco ?? co64!;
    const stride = stco ? 4 : 8;
    const chunks = tableReader(r, offsets, stride, sampleCount);
    let previousFirst = 0;
    for (let run = 0; run < chunkSpec.count; run++) {
        const item = chunkSpec.entry(run);
        const first = r.uint(item, stsc.end);
        const samples = r.uint(item + 4, stsc.end);
        requireProof((run !== 0 || first === 1) && first > previousFirst && first <= chunks.count &&
            samples > 0 && samples <= sampleCount && r.uint(item + 8, stsc.end) === 1, "invalid-container");
        previousFirst = first;
    }
    let selectedSamples = 0;
    let lastExtentEnd = 0;
    let run = 0;
    let mediaIndex = 0;
    for (let chunk = 0; chunk < chunks.count; chunk++) {
        if (run + 1 < chunkSpec.count && r.uint(chunkSpec.entry(run + 1), stsc.end) === chunk + 1) run++;
        const start = r.uint(chunks.entry(chunk), offsets.end, stride);
        while (mediaIndex < media.length && start >= media[mediaIndex].end) mediaIndex++;
        const extent = media[mediaIndex];
        const packets = r.uint(chunkSpec.entry(run) + 4, stsc.end);
        requireProof(extent && start >= extent.payload && start >= lastExtentEnd &&
            packets <= sampleCount - selectedSamples, "invalid-container");
        let end = start;
        for (let packet = 0; packet < packets; packet++) {
            const bytes = fixed || r.uint(size.payload + 12 + selectedSamples * 4, size.end);
            requireProof(bytes > 0 && bytes <= extent.end - end, "invalid-container");
            end += bytes;
            selectedSamples++;
        }
        lastExtentEnd = end;
    }
    requireProof(selectedSamples === sampleCount, "invalid-container");
}

function effectiveTime(r: Reader, track: readonly Mp4Span[], movie: readonly Mp4Span[], time: { scale: number; ticks: number }) {
    const edit = one(track, "edts", true);
    if (!edit) return { ticks: BigInt(time.ticks), timeScale: BigInt(time.scale) };
    const children = r.boxes(edit.payload, edit.end);
    const list = one(children, "elst");
    const { uint } = r;
    requireProof(children.length === 1 && list.end - list.payload === 20 && uint(list.payload, list.end) === 0 &&
        uint(list.payload + 4, list.end) === 1 && uint(list.payload + 16, list.end) === 0x00010000, "unsupported-container");
    const movieTime = readTime(r, one(movie, "mvhd"));
    requireProof(movieTime.scale > 0, "invalid-container");
    const priming = uint(list.payload + 12, list.end);
    const selected = uint(list.payload + 8, list.end);
    const ticks = BigInt(selected);
    const timeScale = BigInt(movieTime.scale);
    const delta = BigInt(time.ticks - priming) * timeScale - ticks * BigInt(time.scale);
    requireProof(priming <= 2048 && selected > 0 && time.ticks > priming &&
        delta >= -BigInt(time.scale) && delta <= BigInt(time.scale), "invalid-audio");
    return { ticks, timeScale };
}

export function selectFirstAudio(bytes: Uint8Array, profile = mp4QualityProfile): Mp4Result<FirstAudio> {
    return checked(() => {
        const r = reader(bytes);
        const { movie, media } = scanLayout(bytes, r, profile);
        const { index, selected, movieFields } = readSelectedTrack(r, movie);
        const time = readTime(r, one(selected.mediaFields, "mdhd"));
        const tables = sampleTables(r, one(selected.mediaFields, "minf"));
        const audio = readAudioDescription(r, one(tables, "stsd"), profile);
        requireProof(audio.inputHz === time.scale && time.ticks > 0, "invalid-audio");
        const duration = effectiveTime(r, selected.items, movieFields, time);
        requireProof(duration.ticks <= BigInt(1200) * duration.timeScale, "duration-limit");
        const size = one(tables, "stsz");
        requireProof(r.uint(size.payload, size.end) === 0, "unsupported-container");
        const fixed = r.uint(size.payload + 4, size.end);
        const sampleCount = r.uint(size.payload + 8, size.end);
        requireProof(sampleCount > 0 && sampleCount <= 2_000_000 &&
            size.payload + 12 + (fixed ? 0 : sampleCount * 4) === size.end, "invalid-container");
        verifyTiming(r, tables, sampleCount, time.ticks);
        verifyCoverage(r, tables, media, size, fixed, sampleCount);
        return { ordinal: 0, globalStreamIndex: index, codec: "aac", ...audio, ...duration, sampleCount };
    });
}

export function selectMp3Encoding(audio: FirstAudio): Mp3Encoding {
    return { channels: audio.inputChannels === 1 ? 1 : 2, hz: 44100, kbps: 192 };
}

export function makeMp3Arguments(encoding: Mp3Encoding): readonly string[] {
    return [
        "-nostdin", "-y", "-xerror", "-err_detect", "explode", "-f", "mov", "-protocol_whitelist", "file",
        "-i", "input.mp4", "-map", "0:a:0", "-vn", "-sn", "-dn", "-c:a", "libmp3lame", "-ar", "44100",
        "-ac", encoding.channels === 1 ? "1" : "2", "-b:a", "192k", "-map_metadata", "-1", "-map_chapters",
        "-1", "-id3v2_version", "0", "output.mp3",
    ];
}

const defaultForecast: Mp3ForecastProfile = { addedSamples: BigInt(8190) + BigInt(4410), controlFrames: BigInt(1), overheadBytes: BigInt(0) };

export function predictMp3Limit(audio: Pick<FirstAudio, "ticks" | "timeScale">, forecast = defaultForecast): Mp4Result<number> {
    const { ticks, timeScale } = audio;
    if (typeof ticks !== "bigint" || typeof timeScale !== "bigint" || ticks <= BigInt(0) || timeScale <= BigInt(0)) {
        return { ok: false, code: "invalid-audio" };
    }
    if (ticks > timeScale * BigInt(1200)) return { ok: false, code: "duration-limit" };
    if (forecast.addedSamples < BigInt(0) || forecast.controlFrames < BigInt(0) || forecast.overheadBytes < BigInt(0)) {
        return { ok: false, code: "invalid-audio" };
    }
    const samples = (ticks * BigInt(44100) + timeScale - BigInt(1)) / timeScale;
    // Allow both 12-bit delay/padding fields, the full duration tolerance, and the Info frame.
    const frames = (samples + forecast.addedSamples + BigInt(1151)) / BigInt(1152) + forecast.controlFrames;
    const bytes = frames * BigInt(627) + forecast.overheadBytes;
    if (bytes > BigInt(MAX_MP3_BYTES)) return { ok: false, code: "output-limit" };
    return { ok: true, value: Number(bytes) };
}

export function inspectMp3(bytes: Uint8Array, encoding: Mp3Encoding): Mp4Result<Mp3Info> {
    if (bytes.length > MAX_MP3_BYTES) return { ok: false, code: "output-limit" };
    return checked(() => {
        requireProof(bytes.length > 0 &&
            (encoding.channels === 1 || encoding.channels === 2) && encoding.hz === 44100 && encoding.kbps === 192, "invalid-output");
        const { uint, tag } = reader(bytes, "invalid-output");
        let frameCount = 0;
        let declaredFrames = 0;
        let declaredBytes = 0;
        let delay = 0;
        let padding = 0;
        const side = encoding.channels === 1 ? 17 : 32;
        for (let position = 0; position < bytes.length;) {
            const header = uint(position, bytes.length);
            requireProof((header >>> 21) === 2047 && ((header >>> 17) & 15) === 13 &&
                ((header >>> 16) & 1) === 1 && ((header >>> 12) & 15) === 11 &&
                ((header >>> 10) & 3) === 0 && (header & 3) !== 2 &&
                (((header >>> 6) & 3) === 3) === (encoding.channels === 1), "invalid-output");
            const end = position + 626 + ((header >>> 9) & 1);
            requireProof(end <= bytes.length, "invalid-output");
            const offset = position + 4 + side;
            if (frameCount === 0) {
                requireProof(tag(offset, end) === "Info" && uint(offset + 4, end) === 15, "invalid-output");
                declaredFrames = uint(offset + 8, end);
                declaredBytes = uint(offset + 12, end);
                const encoder = offset + 120;
                requireProof(["Lavc", "LAME"].includes(tag(encoder, end)), "invalid-output");
                const middle = uint(encoder + 22, end, 1);
                delay = uint(encoder + 21, end, 1) * 16 + (middle >>> 4);
                padding = (middle & 15) * 256 + uint(encoder + 23, end, 1);
            } else if (tag(offset, end) === "Info" && uint(offset + 4, end) === 15) {
                requireProof(!["Lavc", "LAME"].includes(tag(offset + 120, end)), "invalid-output");
            }
            position = end;
            frameCount++;
        }
        const encodedSamples = BigInt(frameCount - 1) * BigInt(1152) - BigInt(delay + padding);
        requireProof(declaredFrames === frameCount - 1 && declaredBytes === bytes.length && delay > 0 &&
            encodedSamples > BigInt(0), "invalid-output");
        return { bytes: bytes.length, frameCount, encodedSamples, delay, padding, ...encoding };
    });
}

export function verifyMp3Duration(info: Mp3Info, audio: Pick<FirstAudio, "ticks" | "timeScale">, proof: Mp3DurationProof): Mp4Result<true> {
    const { ticks, timeScale } = audio;
    if (ticks !== proof.ticks || timeScale !== proof.timeScale || proof.encodedSamples !== info.encodedSamples ||
        ticks <= BigInt(0) || timeScale <= BigInt(0) || ticks > timeScale * BigInt(1200) || info.encodedSamples <= BigInt(0)) {
        return { ok: false, code: "invalid-output" };
    }
    const delta = info.encodedSamples * timeScale - ticks * BigInt(44100);
    const tolerance = timeScale * BigInt(4410);
    return delta >= -tolerance && delta <= tolerance ? { ok: true, value: true } : { ok: false, code: "invalid-output" };
}

export function normalizeMp3Progress(previous: number | null, value: unknown): number | null {
    return typeof value === "number" && Number.isFinite(value) && value >= 0 && value < 1 &&
        (previous === null || value >= previous) ? value : previous;
}

const sourceFeedback = "Choose a complete supported MP4 file.";
const outputFeedback = "A complete MP3 could not be verified. Try processing the file again.";
const sizeFeedback = "Choose one non-empty MP4 file up to 25 MiB.";
const feedback: Record<Mp4FailureCode, string> = {
    empty: sizeFeedback,
    "input-too-large": sizeFeedback,
    "invalid-container": sourceFeedback,
    "unsupported-container": sourceFeedback,
    "no-audio": "This MP4 has no audio stream.",
    "unsupported-codec": "The first audio stream must use AAC.",
    "invalid-audio": "The first audio stream cannot be processed. Choose another MP4.",
    "duration-limit": "Choose an MP4 with up to 20 minutes of audio.",
    "output-limit": "The MP3 would exceed the 32 MiB output limit. Use a shorter input.",
    "read-input": "The file could not be read. Select it again.",
    "engine-load": "The converter could not start. Try again.",
    "engine-run": "Conversion did not finish. Try a complete MP4 with AAC audio.",
    "read-output": outputFeedback,
    "invalid-output": outputFeedback,
    timeout: "Conversion took too long. Try a shorter file.",
    protocol: "Conversion could not finish. Try again.",
    "download-unavailable": "The MP3 download could not be prepared. Try converting again.",
};
export function safeMp3Message(code: Mp4FailureCode): string { return feedback[code]; }
