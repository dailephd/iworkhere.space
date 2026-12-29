import { readAvcConfiguration, validAvcSample } from "./imageMp4Avc";
import type { FailureCode } from "./imageFormatCapabilities";

export const mp4Limit = {
    bytes: 25 * 1024 * 1024, duration: 120, samples: 7200, axis: 1920, area: 2_073_600,
    clip: 3000, frames: 120, sampledArea: 30_000_000, decoded: 600, decodedArea: 240_000_000,
};

export interface Mp4Sample {
    index: number;
    offset: number;
    size: number;
    dts: number;
    cts: number;
    duration: number;
    sync: boolean;
    timestamp: number;
}

export interface Mp4Inventory {
    sourceId: string;
    byteLength: number;
    trackId: number;
    width: number;
    height: number;
    codedWidth: number;
    codedHeight: number;
    codec: string;
    timescale: number;
    mediaStart: number;
    movieTimescale: number;
    movieDuration: number;
    hasEdit: boolean;
    audioTracks: number;
    samples: readonly Mp4Sample[];
}

interface Box {
    type: string;
    start: number;
    body: number;
    end: number;
}

export class Mp4Failure extends Error {
    constructor(readonly code: FailureCode = "invalid-source") { super(code); }
}

function check(condition: unknown, code?: FailureCode): asserts condition {
    if (!condition) throw new Mp4Failure(code);
}

export function hasMp4Signature(header: Uint8Array, size: number) {
    if (header.length < 16) return false;
    const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
    const bytes = view.getUint32(0);
    return view.getUint32(4) === 0x66747970 && bytes >= 16 && bytes <= Math.min(size, 4096) && bytes % 4 === 0;
}

export function mp4Microseconds(units: number, timescale: number) {
    const n = BigInt(units) * BigInt(1_000_000);
    const d = BigInt(timescale);
    return Number(n < BigInt(0) ? -((-n + d / BigInt(2)) / d) : (n + d / BigInt(2)) / d);
}

export function preflightMp4(bytes: ArrayBuffer, sourceId: string) {
    check(sourceId.length > 0 && sourceId.length <= 96 && bytes.byteLength > 0);
    check(bytes.byteLength <= mp4Limit.bytes, "resource-limit");
    check(hasMp4Signature(new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 16)), bytes.byteLength), "unsupported-format");
    const view = new DataView(bytes);
    const u = (at: number) => view.getUint32(at);
    const w = (at: number) => view.getUint16(at);
    const b = (at: number) => view.getUint8(at);
    const i = (at: number) => view.getInt32(at);
    const label = (at: number) => String.fromCharCode(b(at), b(at + 1), b(at + 2), b(at + 3));
    function wide(at: number, signed = false) {
        const n = Number(signed ? view.getBigInt64(at) : view.getBigUint64(at));
        check(Number.isSafeInteger(n));
        return n;
    }
    let boxCount = 0;
    function boxes(start: number, end: number, allowed: readonly string[]) {
        const out: Box[] = [];
        while (start < end) {
            check(++boxCount <= 256 && end - start >= 8);
            let size = u(start);
            const type = label(start + 4);
            const header = size === 1 ? 16 : 8;
            if (size === 1) { check(end - start >= 16); size = wide(start + 8); }
            check(size >= header && size <= end - start);
            check(allowed.includes(type), "unsupported-representation");
            out.push({ type, start, body: start + header, end: start + size });
            start += size;
        }
        check(start === end);
        return out;
    }
    function only(list: Box[], type: string, optional: true): Box | undefined;
    function only(list: Box[], type: string, optional?: false): Box;
    function only(list: Box[], type: string, optional = false) {
        const found = list.filter(box => box.type === type);
        check(found.length <= 1 && (optional || found.length === 1));
        return found[0];
    }
    function extent(box: Box, size: number, exact = true) {
        check(exact ? box.end - box.body === size : box.end - box.body >= size);
    }
    function header(box: Box, narrowLength: number, wideLength: number) {
        extent(box, 4, false);
        const version = b(box.body);
        check(version === 0 || version === 1, "unsupported-representation");
        extent(box, version === 1 ? wideLength : narrowLength);
        return version === 1;
    }
    function times(box: Box, narrowLength: number, wideLength: number) {
        const long = header(box, narrowLength, wideLength);
        const at = box.body + (long ? 20 : 12);
        const scale = u(at);
        const duration = long ? wide(at + 4) : u(at + 4);
        check(scale > 0 && duration > 0);
        return { scale, duration };
    }
    function table(box: Box, stride: number, max: number, version1 = false) {
        extent(box, 8, false);
        const version = u(box.body);
        check(version === 0 || (version1 && version === 0x1000000));
        const count = u(box.body + 4);
        check(count > 0 && count <= max, "resource-limit");
        extent(box, 8 + count * stride);
        return { count, at: box.body + 8, signed: version !== 0 };
    }
    const top = boxes(0, bytes.byteLength, ["ftyp", "moov", "mdat", "free", "skip", "wide"]);
    const ftyp = only(top, "ftyp");
    const brands = ["isom", "iso2", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1"];
    check(brands.includes(label(ftyp.body)), "unsupported-representation");
    const media = top.filter(box => box.type === "mdat");
    check(media.length > 0);
    const moov = only(top, "moov");
    check(moov.end - moov.start <= 2 * 1024 * 1024, "resource-limit");
    const movieBoxes = boxes(moov.body, moov.end, ["mvhd", "trak", "udta", "free", "meta"]);
    const movie = times(only(movieBoxes, "mvhd"), 100, 112);
    const trackBoxes = movieBoxes.filter(box => box.type === "trak");
    check(trackBoxes.length > 0 && trackBoxes.length <= 5, "unsupported-representation");
    const ignored = movieBoxes.filter(box => box.type === "udta" || box.type === "meta");
    const ids = new Set<number>();
    const extents: { offset: number; size: number }[] = [];
    let audioTracks = 0;
    let selected: { inventory: Mp4Inventory; description: Uint8Array<ArrayBuffer> } | undefined;
    for (const track of trackBoxes) {
        const children = boxes(track.body, track.end, ["tkhd", "mdia", "edts", "udta", "free"]);
        ignored.push(...children.filter(box => box.type === "udta"));
        const tkhd = only(children, "tkhd");
        const long = header(tkhd, 84, 96);
        const trackId = u(tkhd.body + (long ? 20 : 12));
        check(trackId > 0 && !ids.has(trackId));
        ids.add(trackId);
        const mdia = only(children, "mdia");
        const md = boxes(mdia.body, mdia.end, ["mdhd", "hdlr", "minf"]);
        const hdlr = only(md, "hdlr");
        extent(hdlr, 24, false);
        check(hdlr.end - hdlr.body <= 1024 && u(hdlr.body) === 0);
        const handler = label(hdlr.body + 8);
        check(handler === "vide" || handler === "soun", "unsupported-representation");
        const video = handler === "vide";
        const clock = times(only(md, "mdhd"), 24, 36);
        const minf = only(md, "minf");
        const mi = boxes(minf.body, minf.end, [video ? "vmhd" : "smhd", "dinf", "stbl"]);
        extent(only(mi, video ? "vmhd" : "smhd"), video ? 12 : 8);
        const dinf = only(mi, "dinf");
        const dref = only(boxes(dinf.body, dinf.end, ["dref"]), "dref");
        extent(dref, 8, false);
        check(u(dref.body) === 0 && u(dref.body + 4) === 1);
        const location = only(boxes(dref.body + 8, dref.end, ["url "]), "url ");
        extent(location, 4);
        check(u(location.body) === 1, "unsupported-representation");
        const stbl = only(mi, "stbl");
        const tables = boxes(stbl.body, stbl.end, ["stsd", "stts", "ctts", "stsc", "stsz", "stco", "co64", "stss",
            ...(video ? ["sdtp"] : ["sgpd", "sbgp"])]);
        const stsd = only(tables, "stsd");
        extent(stsd, 8, false);
        check(u(stsd.body) === 0 && u(stsd.body + 4) === 1, "unsupported-representation");
        const description = only(boxes(stsd.body + 8, stsd.end, [video ? "avc1" : "mp4a"]), video ? "avc1" : "mp4a");
        extent(description, video ? 78 : 28, false);
        check(w(description.body + 6) === 1, "unsupported-representation");
        const limit = video ? mp4Limit.samples : 24_000;
        const stsz = only(tables, "stsz");
        extent(stsz, 12, false);
        check(u(stsz.body) === 0);
        const commonSize = u(stsz.body + 4);
        const count = u(stsz.body + 8);
        check(count > 0 && count <= limit, "resource-limit");
        extent(stsz, 12 + (commonSize ? 0 : 4 * count));
        const stco = only(tables, "stco", true);
        const co64 = only(tables, "co64", true);
        check(Boolean(stco) !== Boolean(co64));
        const chunks = table(stco ?? co64!, stco ? 4 : 8, count);
        const mapping = table(only(tables, "stsc"), 12, chunks.count);
        const samples: { offset: number; size: number }[] = [];
        let readChunk = 0;
        for (let r = 0; r < mapping.count; r++) {
            const at = mapping.at + r * 12;
            const first = u(at) - 1;
            const perChunk = u(at + 4);
            const next = r + 1 < mapping.count ? u(at + 12) - 1 : chunks.count;
            check(first === readChunk && next > first && next <= chunks.count && perChunk > 0 && u(at + 8) === 1);
            check(perChunk <= Math.floor((count - samples.length) / (next - first)));
            for (; readChunk < next; readChunk++) {
                let offset = stco ? u(chunks.at + 4 * readChunk) : wide(chunks.at + 8 * readChunk);
                const data = media.find(box => offset >= box.body && offset < box.end);
                check(data);
                for (let n = 0; n < perChunk; n++) {
                    const size = commonSize || u(stsz.body + 12 + samples.length * 4);
                    check(size > 0 && size <= data.end - offset);
                    samples.push({ offset, size });
                    offset += size;
                }
            }
        }
        check(samples.length === count);
        extents.push(...samples);
        const dur = table(only(tables, "stts"), 8, count);
        const offsetBox = only(tables, "ctts", true);
        const offsets = offsetBox && table(offsetBox, 8, count, true);
        function timeRuns(run: ReturnType<typeof table>, positive: boolean) {
            const result: number[] = [];
            for (let r = 0; r < run.count; r++) {
                const at = run.at + r * 8;
                const n = u(at);
                const value = run.signed ? i(at + 4) : u(at + 4);
                check(n > 0 && n <= count - result.length && (!positive || value > 0));
                for (let k = 0; k < n; k++) result.push(value);
            }
            check(result.length === count);
            return result;
        }
        const duration = timeRuns(dur, true);
        const composition = offsets ? timeRuns(offsets, false) : undefined;
        const decodeDuration = duration.reduce((sum, delta) => sum + delta, 0);
        if (!video) {
            // Only the video track enters the general-purpose parser. The
            // audio sample storage, tables and self-contained reference were checked above.
            check(decodeDuration === clock.duration);
            check(w(description.body + 8) === 0, "unsupported-representation");
            boxes(description.body + 28, description.end, ["esds", "btrt"]);
            ignored.push(track);
            audioTracks++;
            continue;
        }
        check(!selected, "unsupported-representation");
        const matrix = tkhd.body + (long ? 52 : 40);
        check([65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824].every((value, index) => i(matrix + 4 * index) === value),
            "unsupported-representation");
        const entry = boxes(description.body + 78, description.end, ["avcC", "pasp", "colr", "btrt"]);
        const pasp = only(entry, "pasp", true);
        if (pasp) {
            extent(pasp, 8);
            check(u(pasp.body) > 0 && u(pasp.body) === u(pasp.body + 4), "unsupported-representation");
        }
        const colr = only(entry, "colr", true);
        if (colr) {
            const nclx = colr.end - colr.body === 11 && label(colr.body) === "nclx";
            check(nclx && w(colr.body + 4) === 1 && w(colr.body + 6) === 1 && w(colr.body + 8) === 1 &&
                b(colr.body + 10) === 0, "unsupported-representation");
        }
        const bitrate = only(entry, "btrt", true);
        if (bitrate) extent(bitrate, 12);
        const avc = only(entry, "avcC");
        let config: ReturnType<typeof readAvcConfiguration>;
        try { config = readAvcConfiguration(new Uint8Array(bytes.slice(avc.body, avc.end))); }
        catch { throw new Mp4Failure("unsupported-representation"); }
        const { width, height, codedWidth, codedHeight, codec } = config;
        check(w(description.body + 24) === width && w(description.body + 26) === height &&
            u(matrix + 36) === width * 65536 && u(matrix + 40) === height * 65536, "unsupported-representation");
        check(codedWidth <= mp4Limit.axis && codedHeight <= mp4Limit.axis && codedWidth * codedHeight <= mp4Limit.area,
            "resource-limit");
        const stss = only(tables, "stss", true);
        const sync = new Set<number>();
        if (stss) {
            const rap = table(stss, 4, count);
            let prev = 0;
            for (let n = 0; n < rap.count; n++) {
                const next = u(rap.at + n * 4);
                check(next > prev && next <= count);
                sync.add(next - 1);
                prev = next;
            }
            check(sync.has(0), "unsupported-representation");
        }
        const sdtp = only(tables, "sdtp", true);
        if (sdtp) { extent(sdtp, 4 + count); check(u(sdtp.body) === 0); }
        let dts = 0;
        const pictures = samples.map((sample, index): Mp4Sample => {
            const cts = dts + (composition?.[index] ?? 0);
            const isSync = !stss || sync.has(index);
            check(validAvcSample(view, sample.offset, sample.size, isSync), "unsupported-representation");
            check(cts >= 0 && cts <= clock.scale * (mp4Limit.duration + 2), "unsupported-representation");
            const result = { ...sample, index, cts, dts, duration: duration[index], sync: isSync, timestamp: mp4Microseconds(cts, clock.scale) };
            dts += result.duration;
            return result;
        });
        const ordered = [...pictures].sort((a, b) => a.cts - b.cts);
        const last = ordered[ordered.length - 1];
        check(clock.duration >= decodeDuration && clock.duration <= Math.max(decodeDuration, last.cts + last.duration));
        check(ordered.every((sample, index) => index === 0 || sample.timestamp > ordered[index - 1].timestamp),
            "unsupported-representation");
        let group = pictures[0].cts;
        let maximum = group;
        for (const sample of pictures) {
            if (sample.sync && sample.index) {
                check(sample.cts > maximum, "unsupported-representation");
                group = sample.cts;
            }
            check(sample.cts >= group, "unsupported-representation");
            maximum = Math.max(maximum, sample.cts);
        }
        const durationAt = tkhd.body + (long ? 28 : 20);
        const movieDuration = long ? wide(durationAt) : u(durationAt);
        check(movieDuration > 0 && movieDuration <= movie.scale * mp4Limit.duration && movieDuration <= movie.duration, "resource-limit");
        let mediaStart = 0;
        const edts = only(children, "edts", true);
        if (edts) {
            const edit = only(boxes(edts.body, edts.end, ["elst"]), "elst");
            const wideEdit = header(edit, 20, 28);
            const at = edit.body + 8;
            check(u(edit.body + 4) === 1 && (wideEdit ? wide(at) : u(at)) === movieDuration &&
                u(edit.end - 4) === 65536, "unsupported-representation");
            mediaStart = wideEdit ? wide(at + 8, true) : i(at + 4);
        }
        check(edts || clock.duration === decodeDuration);
        check(mediaStart >= ordered[0].cts && mediaStart <= last.cts && (edts || ordered[0].cts === 0), "unsupported-representation");
        const lastCovered = BigInt(last.cts + last.duration - mediaStart) * BigInt(movie.scale);
        const presented = BigInt(movieDuration) * BigInt(clock.scale);
        check(presented <= lastCovered && (edts || lastCovered - presented < BigInt(clock.scale)), "unsupported-representation");
        selected = { description: config.description, inventory: { sourceId, byteLength: bytes.byteLength, trackId, width, height,
            codedWidth, codedHeight, codec, timescale: clock.scale, mediaStart, movieTimescale: movie.scale, movieDuration,
            hasEdit: Boolean(edts), audioTracks: 0, samples: pictures } };
    }
    check(selected, "unsupported-representation");
    extents.sort((a, b) => a.offset - b.offset);
    check(extents.every((item, index) => index === 0 || item.offset >= extents[index - 1].offset + extents[index - 1].size));
    selected.inventory.audioTracks = audioTracks;
    return { ...selected, ignoredBoxTypes: ignored.map(box => box.start + 4) };
}
