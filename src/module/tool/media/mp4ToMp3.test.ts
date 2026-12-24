import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
    checkMp4Lead, inspectMp3, inspectMp4Layout, makeMp3Arguments, normalizeMp3Progress, predictMp3Limit,
    readMp4Box, safeMp3Message, selectFirstAudio, selectMp3Encoding, validateMp4Size, verifyMp3Duration,
    type Mp3Encoding, type Mp3Info,
} from "./mp4ToMp3";

const u32 = (value: number) => Uint8Array.of(value >>> 24, value >>> 16, value >>> 8, value);
const chars = (value: string) => Uint8Array.from(value, char => char.charCodeAt(0));
function join(...parts: Uint8Array[]) {
    const bytes = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
    let offset = 0;
    for (const part of parts) { bytes.set(part, offset); offset += part.length; }
    return bytes;
}
function box(name: string, ...parts: Uint8Array[]) {
    const body = join(...parts);
    return join(u32(body.length + 8), chars(name), body);
}
const ftyp = (brand = "isom") => box("ftyp", chars(brand), u32(0), chars("isom"));
const fixture = (name: string) => new Uint8Array(readFileSync(`test/fixtures/mp4-to-mp3/${name}`));
const invalidContainer = { ok: false, code: "invalid-container" };
const invalidOutput = { ok: false, code: "invalid-output" };
const stereo: Mp3Encoding = { channels: 2, hz: 44100, kbps: 192 };
const mono: Mp3Encoding = { channels: 1, hz: 44100, kbps: 192 };

interface MovieOption {
    ticks?: number; rate?: number; channels?: number; codec?: string; scale?: number;
    repeatHandler?: boolean; local?: boolean; offset?: number; samplesDelta?: number;
    includeEsds?: boolean; emptyMedia?: boolean; splitExtents?: boolean;
}
function movie(option: MovieOption = {}) {
    const { ticks = 44100, rate = 44100, channels = 2, codec = "mp4a", scale = rate,
        repeatHandler, local = true, offset = 28, samplesDelta = 0, includeEsds = true, emptyMedia, splitExtents } = option;
    const packets = Math.max(1, Math.ceil(ticks / 1024));
    const media = box("mdat", new Uint8Array(emptyMedia ? 0 : splitExtents ? Math.ceil(packets / 2) : packets));
    const second = splitExtents ? box("mdat", new Uint8Array(packets)) : new Uint8Array();
    const index = new Map([[96000, 0], [48000, 3], [44100, 4], [22050, 7]]).get(rate) ?? 4;
    const audioConfig = (2 << 11) | (index << 7) | (channels << 3);
    const asc = Uint8Array.of(5, 2, audioConfig >> 8, audioConfig & 255);
    const decoder = join(Uint8Array.of(4, 17, 0x40), new Uint8Array(12), asc);
    const esds = box("esds", u32(0), Uint8Array.of(3, 22, 0, 1, 0), decoder);
    const entry = new Uint8Array(28);
    entry[7] = 1;
    const stsd = box("stsd", u32(0), u32(1), box(codec, entry, ...(includeEsds ? [esds] : [])));
    const timing = packets === 1 ? [u32(1), u32(ticks)] :
        [u32(packets - 1), u32(1024), u32(1), u32(ticks - 1024 * (packets - 1))];
    const stts = box("stts", u32(0), u32(timing.length / 2), ...timing);
    const stsc = box("stsc", u32(0), u32(1), u32(1), u32(packets), u32(1));
    const stsz = box("stsz", u32(0), u32(1), u32(packets + samplesDelta));
    const stco = box("stco", u32(0), u32(1), u32(offset));
    const ref = box("dinf", box("dref", u32(0), u32(1), box("url ", u32(local ? 1 : 0))));
    const minf = box("minf", ref, box("stbl", stsd, stts, stsc, stsz, stco));
    const hdlr = box("hdlr", u32(0), u32(0), chars("soun"));
    const mdhd = box("mdhd", new Uint8Array(12), u32(scale), u32(ticks));
    const track = box("trak", box("mdia", mdhd, hdlr, ...(repeatHandler ? [hdlr] : []), minf));
    return join(ftyp(), media, second, box("moov", box("udta", chars("moov")), track));
}

it.each([
    ["D-T01-01", 0, "empty"], ["D-T01-03", 26_214_401, "input-too-large"], ["D-R1-T07 D08", 26_601_114, "input-too-large"],
    ["D-T01-12 NaN", NaN, "invalid-container"], ["D-T01-12 Infinity", Infinity, "invalid-container"],
    ["D-T01-12 negative", -1, "invalid-container"], ["D-T01-12 fractional", 2.5, "invalid-container"],
])("%s refuses an invalid size before parsing", (_, size, code) => {
    expect(validateMp4Size(size)).toEqual({ ok: false, code });
    expect(checkMp4Lead(new Uint8Array(), size)).toEqual({ ok: false, code });
});

it.each([["D-T01-02", 26_214_400], ["D-T01-04", 26_214_399], ["D-T01-06", 20]])("%s recognizes a legal lead", (_, size) => {
    expect(validateMp4Size(size)).toEqual({ ok: true, value: size });
    expect(checkMp4Lead(ftyp(), size)).toEqual({ ok: true, value: true });
});

it.each([
    ["D-T01-05 single byte", Uint8Array.of(0)], ["D-T01-07 PNG", Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)],
    ["D-T01-08 playlist", fixture("DS1-hls-playlist-named-mp4.mp4")],
    ["D-T01-09 mdat first", join(box("mdat"), ftyp())], ["D-T01-11 short", ftyp().slice(0, 15)],
    ["D-T01-11 trailing", box("ftyp", chars("isom"), u32(0), Uint8Array.of(1))],
])("%s rejects nonadmitted leading bytes", (_, bytes) => {
    expect(checkMp4Lead(bytes, bytes.length)).toEqual(invalidContainer);
});

it.each(["qt  ", "M4A ", "avc1"])("D-T01-10 refuses extended ftyp major %s", brand => {
    const bytes = join(u32(1), chars("ftyp"), u32(0), u32(28), chars(brand), u32(0), chars("isom"));
    expect(checkMp4Lead(bytes, bytes.length)).toEqual({ ok: false, code: "unsupported-container" });
});

it("D-T02-01 returns exact normal half-open spans", () => {
    const bytes = join(u32(0), box("free"), box("skip"));
    expect(readMp4Box(bytes, 4, 20, false)).toEqual({ ok: true, value: { start: 4, payload: 12, end: 12, type: "free" } });
    expect(readMp4Box(bytes, 12, 20, false)).toEqual({ ok: true, value: { start: 12, payload: 20, end: 20, type: "skip" } });
});

it("D-T02-03 D-T02-04 distinguishes extended header bounds", () => {
    const empty = join(u32(1), chars("free"), u32(0), u32(16));
    expect(readMp4Box(empty, 0, 15, false)).toEqual(invalidContainer);
    expect(readMp4Box(empty, 0, 16, false)).toEqual({ ok: true, value: { start: 0, payload: 16, end: 16, type: "free" } });
    const bytes = join(new Uint8Array(5), u32(1), chars("free"), u32(0), u32(24), new Uint8Array(8));
    expect(readMp4Box(bytes, 5, 29, false)).toEqual({ ok: true, value: { start: 5, payload: 21, end: 29, type: "free" } });
});

it.each([
    ["D-T02-02 seven bytes", box("free").slice(0, 7), 7],
    ["D-T02-05 unsafe extended", join(u32(1), chars("free"), u32(0x200000), u32(0)), 16],
    ["D-T02-05 oversize extended", join(u32(1), chars("free"), u32(0x1fffff), u32(0xffffffff)), 16],
    ...[2, 7, 0xffffffff].map(size => [`D-T02-06 invalid length ${size}`, join(u32(size), chars("free")), 8] as const),
    ["D-T02-08 crossing enclosing bound", box("free", u32(0)), 8],
] as const)("%s refuses the span", (_, bytes, end) => {
    expect(readMp4Box(bytes, 0, end, false)).toEqual(invalidContainer);
});

it("D-T02-07 permits only terminal zero-length mdat", () => {
    const zero = join(u32(0), chars("mdat"), Uint8Array.of(2));
    expect(readMp4Box(zero, 0, 9, true)).toEqual({ ok: true, value: { start: 0, payload: 8, end: 9, type: "mdat" } });
    expect(readMp4Box(zero, 0, 9, false)).toEqual(invalidContainer);
    expect(readMp4Box(join(u32(0), chars("free")), 0, 8, true)).toEqual(invalidContainer);
});

it.each([
    ["D-T02-09 fragment", join(ftyp(), box("moof"), box("mdat", u32(0)), box("moov")), "unsupported-container"],
    ["D-T02-09 fragment metadata", join(ftyp(), box("mdat", u32(0)), box("moov", box("mvex"))), "unsupported-container"],
    ["D-T02-09 UUID", join(ftyp(), box("uuid"), box("mdat", u32(0)), box("moov")), "unsupported-container"],
    ["D-T02-10 pssh", join(ftyp(), box("pssh"), box("mdat", u32(0)), box("moov")), "unsupported-container"],
    ["D-T02-10 encrypted", movie({ codec: "enca" }), "unsupported-container"],
    ["D-T02-10 external dref", movie({ local: false }), "unsupported-container"],
    ["D-T02-11 duplicate moov", join(movie(), box("moov")), "invalid-container"],
    ["D-T02-11 duplicate hdlr", movie({ repeatHandler: true }), "invalid-container"],
    ...Array.from({ length: 7 }, (_, i) => [`D-T02-11 ${i + 1} trailing bytes`, join(movie(), new Uint8Array(i + 1)), "invalid-container"] as const),
    ["D-T02-13 short last box", movie().slice(0, -1), "invalid-container"],
    ["D-T02-14 empty mdat", movie({ emptyMedia: true }), "invalid-container"],
    ["D-T02-14 no mdat", join(ftyp(), box("moov")), "invalid-container"],
    ["D-T03-08 sample outside mdat", movie({ offset: 10 }), "invalid-container"],
    ["D-T03-08 sample spans two mdats", movie({ splitExtents: true }), "invalid-container"],
    ["D-T03-08 sample count disagrees", movie({ samplesDelta: -1 }), "invalid-container"],
] as const)("%s refuses before the engine", (_, bytes, code) => {
    expect(selectFirstAudio(bytes)).toEqual({ ok: false, code });
});

it("D-T02-12 finds moov by box boundaries despite opaque text", () => {
    const bytes = movie();
    expect(inspectMp4Layout(bytes)).toEqual({ ok: true, value: {
        media: [{ type: "mdat", start: 20, payload: 28, end: 72 }],
        movie: { type: "moov", start: 72, payload: 80, end: bytes.length },
    } });
});

it.each([
    ["D-T03-01", "D02-no-audio.mp4", "no-audio"], ["D-T03-04", "D07-unknown-audio-codec.mp4", "unsupported-codec"],
    ["D-T08-01", "D06a-truncated-no-moov.mp4", "invalid-container"], ["D-T08-03", "D06b-truncated-faststart.mp4", "invalid-container"],
])("%s retained refusal on %s", (_, name, code) => {
    expect(selectFirstAudio(fixture(name))).toEqual({ ok: false, code });
});

it.each([
    ["D-T03-02 D-T06-03", "D01-aac-short.mp4", 1, 44100, 2, BigInt(5)],
    ["D-T03-03 D-T04-04 D-R1-T05", "D03-two-audio.mp4", 1, 48000, 2, BigInt(4)],
    ["D-T06-02", "D04-mono.mp4", 1, 44100, 1, null],
    ["D-T06-04 stereo", "D05-stereo.mp4", 1, 48000, 2, null],
    ["D-T06-04 surround", "D10-surround51.mp4", 1, 48000, 6, null],
] as const)("%s selects format from %s", (_, name, index, rate, channels, duration) => {
    const selected = selectFirstAudio(fixture(name));
    expect(selected.ok && selected.value).toMatchObject({ ordinal: 0, globalStreamIndex: index, inputHz: rate, inputChannels: channels });
    if (!selected.ok) throw new Error(selected.code);
    if (duration !== null) expect(selected.value.ticks).toBe(duration * selected.value.timeScale);
    expect(selectMp3Encoding(selected.value)).toEqual(channels === 1 ? mono : stereo);
});

it.each([
    ["D-T03-05 descriptor absent", { includeEsds: false }, "unsupported-codec"],
    ["D-T03-06 zero scale", { scale: 0 }, "invalid-audio"],
    ["D-T03-06 unknown duration", { ticks: 0 }, "invalid-audio"],
    ["D-T03-10 zero channels", { channels: 0 }, "invalid-audio"],
    ["D-T06-05 unadmitted rate", { rate: 96000 }, "invalid-audio"],
    ["D-T06-05 unadmitted layout", { channels: 5 }, "invalid-audio"],
] as const)("%s rejects selected audio", (_, option, code) => {
    expect(selectFirstAudio(movie(option))).toEqual({ ok: false, code });
});

it.each([[1, "D-T06-01"], [2, "D-T06-06"]] as const)("retains layout %s under explicit resampling %s", (channels, _requirement) => {
    const selected = selectFirstAudio(movie({ rate: 22050, ticks: 22050, channels }));
    if (!selected.ok) throw new Error(selected.code);
    expect(selected.value, _requirement).toMatchObject({ globalStreamIndex: 0, inputHz: 22050 });
    expect(selectMp3Encoding(selected.value)).toEqual(channels === 1 ? mono : stereo);
});

it("D-T03-04 D-T03-09 rejects an unsupported first codec with later AAC and accepts a single AAC track", () => {
    const bytes = Buffer.from(fixture("D03-two-audio.mp4"));
    const first = bytes.indexOf("mp4a");
    expect(first).toBeGreaterThan(0);
    expect(bytes.indexOf("mp4a", first + 4)).toBeGreaterThan(first);
    bytes.write(".mp3", first, "ascii");
    expect(selectFirstAudio(bytes)).toEqual({ ok: false, code: "unsupported-codec" });
    expect(selectFirstAudio(movie())).toMatchObject({ ok: true, value: { globalStreamIndex: 0, codec: "aac" } });
});

it("D-T08-02 refuses ordinary mdat with its final physical byte missing", () => {
    const complete = join(ftyp(), box("moov"), box("mdat", Uint8Array.of(1, 2, 3)));
    expect(inspectMp4Layout(complete).ok).toBe(true);
    expect(inspectMp4Layout(complete.slice(0, -1))).toEqual(invalidContainer);
});

it.each([[1, true], [52_919_999, true], [52_920_000, true], [52_920_001, false]] as const)(
    "D-T04-01/02 D-R1-T06 applies exact selected cap at %i", (ticks, admitted) => {
        const result = selectFirstAudio(movie({ ticks }));
        expect(result).toEqual(admitted ? { ok: true, value: expect.objectContaining({ ticks: BigInt(ticks), timeScale: BigInt(44100) }) }
            : { ok: false, code: "duration-limit" });
    },
);

it("D-T04-03/05/06 forecasts exact cap neighbors with an independent profile", () => {
    const audio = { ticks: BigInt(44100), timeScale: BigInt(44100) };
    const profile = { addedSamples: BigInt(1152), controlFrames: BigInt(0), overheadBytes: BigInt(0) };
    for (const invalid of [{ ...audio, ticks: BigInt(0) }, { ...audio, ticks: -BigInt(1) }, { ...audio, timeScale: -BigInt(1) }]) {
        expect(predictMp3Limit(invalid)).toEqual({ ok: false, code: "invalid-audio" });
    }
    expect(predictMp3Limit(audio, profile)).toEqual({ ok: true, value: 25080 });
    expect(predictMp3Limit(audio, { ...profile, overheadBytes: BigInt(33_529_352) })).toEqual({ ok: true, value: 33_554_432 });
    expect(predictMp3Limit(audio, { ...profile, overheadBytes: BigInt(33_529_353) })).toEqual({ ok: false, code: "output-limit" });
});

it.each([mono, stereo])("D-T05-01/02 D-R1-T08 exact arguments %s", encoding => {
    expect(makeMp3Arguments(encoding)).toEqual([
        "-nostdin", "-y", "-xerror", "-err_detect", "explode", "-f", "mov", "-protocol_whitelist", "file",
        "-i", "input.mp4", "-map", "0:a:0", "-vn", "-sn", "-dn", "-c:a", "libmp3lame", "-ar", "44100",
        "-ac", String(encoding.channels), "-b:a", "192k", "-map_metadata", "-1", "-map_chapters", "-1",
        "-id3v2_version", "0", "output.mp3",
    ]);
});

function encoded(channels: 1 | 2 = 2) {
    const bytes = new Uint8Array(1879);
    for (const [index, offset] of [0, 626, 1253].entries()) {
        bytes.set([255, 251, index === 1 ? 178 : 176, channels === 1 ? 192 : 0], offset);
    }
    const offset = channels === 1 ? 21 : 36;
    bytes.set(chars("Info"), offset);
    bytes.set(u32(15), offset + 4);
    bytes.set(u32(2), offset + 8);
    bytes.set(u32(bytes.length), offset + 12);
    bytes.set(chars("Lavc"), offset + 120);
    bytes.set([0x24, 0, 0x20], offset + 141);
    return bytes;
}

it("D-T09-01/09/12 validates padding, structured Info and permits coincidental text", () => {
    const bytes = encoded();
    bytes.set(chars("ID3TAGAPELAME"), 1000);
    expect(inspectMp3(bytes, stereo)).toEqual({ ok: true, value: {
        ...stereo, bytes: 1879, frameCount: 3, delay: 576, padding: 32, encodedSamples: BigInt(1696),
    } });
    expect(inspectMp3(encoded(1), mono)).toMatchObject({ ok: true, value: { channels: 1 } });
});

it.each([
    ["D-T09-02 sync", 626, 0], ["D-T09-03 layer", 627, 253], ["D-T09-03 MPEG2", 627, 243],
    ["D-T09-04 48k", 628, 182], ["D-T09-04 reserved rate", 628, 190], ["D-T09-05 mono", 629, 192],
    ["D-T09-06 160k", 628, 162], ["D-T09-06 free", 628, 2], ["D-T09-06 forbidden", 628, 242],
    ["D-T09-09 flags", 43, 7], ["D-T09-09 count", 47, 1], ["D-T09-11 CRC", 1, 250],
    ["D-T09-09 encoder", 156, 88], ["D-R1-T14 reserved emphasis", 629, 2],
] as const)("%s rejected with unchanged total length", (_, offset, value) => {
    const bytes = encoded();
    bytes[offset] = value;
    expect(inspectMp3(bytes, stereo)).toEqual(invalidOutput);
});

it.each([
    ["D-T08-07 whole final frame", encoded().slice(0, -626)],
    ["D-T09-07 short", encoded().slice(0, -1)], ["D-T09-07 head only", encoded().slice(0, 3)],
    ["D-T09-07 tail", join(encoded(), Uint8Array.of(42))], ["D-T09-08 ID3", join(chars("ID3"), encoded())],
    ["D-T09-08 TAG", join(encoded(), chars("TAG"), new Uint8Array(125))],
    ["D-T09-08 APE", join(encoded(), chars("APETAGEX"))], ["D-T09-10 empty", new Uint8Array()],
    ["D-T09-05 stereo expected", encoded(1)],
] as const)("%s cannot yield a usable file", (_, bytes) => {
    expect(inspectMp3(bytes, stereo)).toEqual(invalidOutput);
});

it("D-T09-10 refuses over the output cap", () => {
    expect(inspectMp3(new Uint8Array(33_554_433), stereo)).toEqual({ ok: false, code: "output-limit" });
});

it("D-T09-05 D-T09-08 refuses wrong mono output and duplicate structured Info", () => {
    expect(inspectMp3(encoded(), mono)).toEqual(invalidOutput);
    const bytes = encoded();
    bytes.set(bytes.slice(36, 36 + 160), 626 + 36);
    expect(inspectMp3(bytes, stereo)).toEqual(invalidOutput);
});

it.each([BigInt(39689), BigInt(39690), BigInt(39691), BigInt(48509), BigInt(48510), BigInt(48511)])("D-T08-05/06 compares exact integer sample %s", encodedSamples => {
    const audio = { ticks: BigInt(1000), timeScale: BigInt(1000) };
    const info: Mp3Info = { ...stereo, bytes: 200, frameCount: 3, delay: 1, padding: 1, encodedSamples };
    const proof = { ...audio, encodedSamples };
    const expected = encodedSamples >= BigInt(39690) && encodedSamples <= BigInt(48510);
    expect(verifyMp3Duration(info, audio, proof)).toEqual(expected ? { ok: true, value: true } : invalidOutput);
    expect(verifyMp3Duration(info, audio, { ...proof, ticks: BigInt(999) })).toEqual(invalidOutput);
});

it.each([
    ["D-T10-01 negative", null, -0.1, null], ["D-T10-02 NaN", 0.4, NaN, 0.4],
    ["D-T10-03 positive infinity", 0.4, Infinity, 0.4], ["D-T10-03 negative infinity", 0.4, -Infinity, 0.4],
    ["D-T10-04 above range", 0.4, 1.01, 0.4], ["D-T10-05 raw engine value", null, 1e12, null],
    ["D-T10-06 undefined", null, undefined, null], ["D-T10-06 nonnumeric", null, "0.2", null],
    ["D-T10-09 zero", null, 0, 0], ["D-T10-09 step", 0, 0.25, 0.25],
    ["D-T10-09 same", 0.25, 0.25, 0.25], ["D-T10-09 decrease", 0.25, 0.12, 0.25],
    ["D-T10-10 premature 100%", 0.85, 1, 0.85],
] as const)("%s checked by monotonic ownership", (_, prior, value, expected) => {
    expect(normalizeMp3Progress(prior, value)).toBe(expected);
});

it("D-T13-03 uses fixed recovery copy", () => {
    expect(safeMp3Message("unsupported-container")).toBe("Choose a complete supported MP4 file.");
    expect(safeMp3Message("engine-load")).toBe("The converter could not start. Try again.");
});
