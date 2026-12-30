import { createFile, MP4BoxBuffer } from "mp4box";
import { Mp4Failure, mp4Limit, mp4Microseconds, preflightMp4 } from "./imageMp4";
import { sameMp4Identity, type Mp4Identity, type Mp4Request, type Mp4Response } from "./imageMp4Decode.workerType";
import { planVideoClip, type VideoClipPlan } from "./imageVideoClip";

let identity: Mp4Identity | undefined;
let acknowledge: ((sample: number) => void) | undefined;
const send = (message: Mp4Response, transfer: Transferable[] = []) => self.postMessage(message, { transfer });

function requireMatch(condition: unknown): asserts condition {
    if (!condition) throw new Mp4Failure("protocol-failed");
}

async function inspect(file: File, sourceId: string) {
    requireMatch(file instanceof File && file.size > 0 && file.size <= mp4Limit.bytes);
    const bytes = await file.arrayBuffer();
    const { inventory, description, ignoredBoxTypes } = preflightMp4(bytes, sourceId);
    const data = MP4BoxBuffer.fromArrayBuffer(bytes, 0);
    const view = new DataView(data);
    for (const at of ignoredBoxTypes) view.setUint32(at, 0x66726565); // Preserve original media offsets.
    const container = createFile(true);
    container.onError = () => { throw new Mp4Failure("invalid-source"); };
    container.appendBuffer(data, true);
    const info = container.getInfo();
    const track = info.videoTracks[0];
    requireMatch(info.videoTracks.length === 1 && track.id === inventory.trackId && track.timescale === inventory.timescale &&
        track.codec.toLowerCase() === inventory.codec && track.video?.width === inventory.width && track.video.height === inventory.height &&
        track.movie_timescale === inventory.movieTimescale && track.movie_duration === inventory.movieDuration);
    const indexed = container.getTrackSamplesInfo(track.id);
    requireMatch(indexed?.length === inventory.samples.length);
    for (const [index, expected] of inventory.samples.entries()) {
        const sample = indexed[index];
        // MP4Box calculates the terminal decode duration from mdhd. The
        // validated stts duration remains authoritative for submitted chunks.
        const duration = index === indexed.length - 1 ? track.duration - expected.dts : expected.duration;
        requireMatch(sample.number === index && sample.track_id === track.id && sample.description_index === 0 &&
            sample.timescale === inventory.timescale && sample.offset === expected.offset && sample.size === expected.size &&
            sample.dts === expected.dts && sample.cts === expected.cts && sample.duration === duration && sample.is_sync === expected.sync);
    }
    if (typeof VideoDecoder !== "function" || typeof OffscreenCanvas !== "function") throw new Mp4Failure("runtime-unavailable");
    const config = { codec: inventory.codec, codedWidth: inventory.codedWidth, codedHeight: inventory.codedHeight, description };
    const capability = await VideoDecoder.isConfigSupported(config);
    if (!capability.supported) throw new Mp4Failure("runtime-unavailable");
    return { container, inventory, config };
}

async function decode(session: Mp4Identity, video: Awaited<ReturnType<typeof inspect>>, plan: VideoClipPlan) {
    const { inventory, config, container } = video;
    const { trackId, width, height, codedWidth, codedHeight, samples, timescale } = inventory;
    const selected = new Set(plan.frames.map(frame => frame.sample));
    const range = samples.slice(plan.decodeStart, plan.decodeEnd);
    const timestamp = new Map(range.map(sample => [sample.timestamp, sample]));
    // Chromium's software AVC decoder can expose buffer padding beyond the SPS height:
    // 32-row alignment plus two chroma overread rows. The visible raster must still
    // match the admitted picture exactly, and decode budgets use the admitted SPS area.
    const maxDecoderHeight = Math.ceil(codedHeight / 32) * 32 + 2;
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d", { alpha: false, colorSpace: "srgb", willReadFrequently: true });
    if (!context) throw new Mp4Failure("runtime-unavailable");
    const queued: { index: number; frame: VideoFrame }[] = [];
    let inFlight: number | undefined;
    let decoded = 0;
    let submitted = plan.decodeStart;
    let lastTimestamp = -1;
    let wake: (() => void) | undefined;
    let failed: Mp4Failure | undefined;
    function fault(code: Mp4Failure["code"]) {
        failed ??= new Mp4Failure(code);
        wake?.();
    }
    function dispatch() {
        if (inFlight !== undefined || failed) return;
        const next = queued.shift();
        if (!next) return;
        try {
            context!.drawImage(next.frame, 0, 0);
            const rgba = context!.getImageData(0, 0, width, height).data.buffer;
            inFlight = next.index;
            send({ ...session, type: "frame", trackId, sample: next.index, timestamp: next.frame.timestamp, width, height, rgba }, [rgba]);
        } catch { fault("decode-failed"); }
        finally { next.frame.close(); }
    }
    const decoder = new VideoDecoder({
        error: () => fault("decode-failed"),
        output(frame) {
            const sample = timestamp.get(frame.timestamp);
            const color = frame.colorSpace;
            const visible = frame.visibleRect;
            const valid = sample && sample.index < submitted && frame.timestamp > lastTimestamp &&
                frame.displayWidth === width && frame.displayHeight === height &&
                frame.codedWidth >= width && frame.codedWidth <= codedWidth &&
                frame.codedHeight >= height && frame.codedHeight <= maxDecoderHeight &&
                visible?.x === 0 && visible.y === 0 && visible.width === width && visible.height === height &&
                color.primaries === "bt709" && color.transfer === "bt709" && color.matrix === "bt709" && color.fullRange === false;
            decoded++;
            if (!valid || decoded > range.length || decoded > mp4Limit.decoded ||
                decoded * codedWidth * codedHeight > mp4Limit.decodedArea) {
                frame.close();
                fault(valid ? "resource-limit" : "decode-failed");
                return;
            }
            lastTimestamp = frame.timestamp;
            if (!failed && selected.has(sample.index)) {
                // The codec can emit delayed pictures during flush. Bound this
                // queue even if the consumer is still encoding its previous PNG.
                if (queued.length >= 20) { frame.close(); fault("resource-limit"); }
                else { queued.push({ index: sample.index, frame }); dispatch(); }
            } else frame.close();
        },
    });
    acknowledge = sample => {
        if (sample !== inFlight) { fault("protocol-failed"); return; }
        inFlight = undefined;
        dispatch();
        wake?.();
    };
    decoder.addEventListener("dequeue", () => wake?.());
    const wait = () => new Promise<void>(resolve => { wake = resolve; });
    try {
        decoder.configure(config);
        for (const expected of range) {
            while (!failed && (decoder.decodeQueueSize >= 4 || inFlight !== undefined)) await wait();
            if (failed) throw failed;
            const sample = container.getTrackSample(trackId, expected.index);
            requireMatch(sample?.number === expected.index && sample.data?.byteLength === expected.size &&
                sample.alreadyRead === expected.size && sample.cts === expected.cts);
            submitted++;
            decoder.decode(new EncodedVideoChunk({ type: expected.sync ? "key" : "delta", timestamp: expected.timestamp,
                duration: mp4Microseconds(expected.duration, timescale), data: sample.data }));
            container.releaseUsedSamples(trackId, expected.index + 1);
        }
        await decoder.flush();
        while (!failed && inFlight !== undefined) await wait();
        if (failed) throw failed;
        requireMatch(decoded === range.length && queued.length === 0);
        return decoded;
    } finally {
        acknowledge = undefined;
        if (decoder.state !== "closed") decoder.close();
        for (const { frame } of queued) frame.close();
    }
}

self.addEventListener("message", ({ data }: MessageEvent<Mp4Request>) => {
    if (identity) {
        if (sameMp4Identity(data, identity) && data.type === "received" && acknowledge) acknowledge(data.sample);
        else send({ ...identity, type: "failed", code: "protocol-failed" });
        return;
    }
    if (!data || (data.type !== "inspect" && data.type !== "decode") ||
        typeof data.sourceId !== "string" || typeof data.sessionId !== "string") return;
    const session = { sourceId: data.sourceId, sessionId: data.sessionId };
    identity = session;
    void (async () => {
        try {
            const video = await inspect(data.file, session.sourceId);
            const { inventory } = video;
            if (data.type === "inspect") send({ ...session, type: "inspected", inventory });
            else {
                requireMatch(JSON.stringify(inventory) === JSON.stringify(data.inventory));
                const checked = planVideoClip(inventory, data.plan);
                requireMatch(checked.ok && JSON.stringify(checked.value) === JSON.stringify(data.plan));
                const decoded = await decode(session, video, checked.value);
                send({ ...session, type: "complete", trackId: inventory.trackId, decoded });
            }
        } catch (error) {
            send({ ...session, type: "failed", code: error instanceof Mp4Failure ? error.code : "decode-failed" });
        }
    })();
});
