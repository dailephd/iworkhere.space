import type { FailureCode, ImageResult } from "./imageFormatCapabilities";
import { mp4Limit, mp4Microseconds, type Mp4Inventory } from "./imageMp4";
import { sameMp4Identity, type Mp4Operation, type Mp4Request, type Mp4Response } from "./imageMp4Decode.workerType";
import type { RasterFrame } from "./imageRasterCodec.client";
import type { VideoClipPlan } from "./imageVideoClip";

export function validMp4Inventory(video: Mp4Inventory, file: File, sourceId: string) {
    if (!video || video.sourceId !== sourceId || video.byteLength !== file.size ||
        ![video.trackId, video.timescale, video.movieTimescale, video.movieDuration, video.width, video.height,
            video.codedWidth, video.codedHeight].every(n => Number.isSafeInteger(n) && n > 0) ||
        video.codedWidth > mp4Limit.axis || video.codedHeight > mp4Limit.axis ||
        video.width > video.codedWidth || video.height > video.codedHeight ||
        video.codedWidth * video.codedHeight > mp4Limit.area ||
        !Number.isSafeInteger(video.mediaStart) || video.mediaStart < 0 || typeof video.hasEdit !== "boolean" ||
        video.movieDuration > video.movieTimescale * mp4Limit.duration || !/^avc1\.[0-9a-f]{6}$/.test(video.codec) ||
        !Number.isInteger(video.audioTracks) || video.audioTracks < 0 || video.audioTracks > 4 ||
        !Array.isArray(video.samples) || !video.samples.length || video.samples.length > mp4Limit.samples) return false;
    let dts = 0;
    const timestamps = new Set<number>();
    return video.samples.every((sample, index) => {
        if (!sample || sample.index !== index || sample.dts !== dts || typeof sample.sync !== "boolean" ||
            (index === 0 && !sample.sync) ||
            ![sample.cts, sample.duration, sample.offset, sample.size, sample.timestamp].every(n => Number.isSafeInteger(n) && n >= 0) ||
            sample.duration <= 0 || sample.size <= 0 || sample.offset + sample.size > video.byteLength ||
            sample.timestamp !== mp4Microseconds(sample.cts, video.timescale) || timestamps.has(sample.timestamp)) return false;
        timestamps.add(sample.timestamp);
        dts += sample.duration;
        return Number.isSafeInteger(dts);
    });
}

function runMp4Worker<T>(file: File, sourceId: string, signal: AbortSignal, request: Mp4Operation,
    receive: (data: Mp4Response, reply: (sample: number) => void) => Promise<ImageResult<T> | undefined>): Promise<ImageResult<T>> {
    if (signal.aborted) return Promise.resolve({ ok: false, code: "cancelled" });
    if (file.size <= 0 || file.size > mp4Limit.bytes) return Promise.resolve({ ok: false, code: "resource-limit" });
    if (typeof Worker !== "function" || typeof crypto?.randomUUID !== "function") {
        return Promise.resolve({ ok: false, code: "runtime-unavailable" });
    }
    const identity = { sourceId, sessionId: crypto.randomUUID() };
    return new Promise(resolve => {
        let worker: Worker;
        try { worker = new Worker(new URL("./imageMp4Decode.worker.ts", import.meta.url), { type: "module" }); }
        catch { resolve({ ok: false, code: "runtime-unavailable" }); return; }
        let settled = false;
        let receiving = false;
        let draining: ImageResult<T> | undefined;
        function finish(result: ImageResult<T>) {
            if (settled) return;
            settled = true;
            signal.removeEventListener("abort", cancel);
            worker.terminate();
            // An in-flight PNG snapshot can still hold a raster after the
            // worker stops. Drain that consumer before releasing the work slot.
            if (receiving) draining = result;
            else resolve(result);
        }
        const fail = (code: FailureCode) => finish({ ok: false, code });
        const cancel = () => fail("cancelled");
        signal.addEventListener("abort", cancel, { once: true });
        worker.onmessageerror = () => fail("protocol-failed");
        worker.onerror = event => { event.preventDefault(); fail("runtime-unavailable"); };
        worker.onmessage = async ({ data }: MessageEvent<Mp4Response>) => {
            if (settled) return;
            if (!sameMp4Identity(data, identity) || receiving) { fail("protocol-failed"); return; }
            if (data.type === "failed") {
                const allowed: FailureCode[] = ["invalid-source", "unsupported-format", "unsupported-representation",
                    "resource-limit", "runtime-unavailable", "decode-failed", "protocol-failed"];
                fail(allowed.includes(data.code) ? data.code : "protocol-failed");
                return;
            }
            receiving = true;
            try {
                const result = await receive(data, sample => {
                    if (!settled) worker.postMessage({ ...identity, type: "received", sample } satisfies Mp4Request);
                });
                if (result) finish(result);
            } catch { fail("decode-failed"); }
            finally {
                receiving = false;
                if (draining) resolve(draining);
            }
        };
        try { worker.postMessage({ ...identity, ...request } satisfies Mp4Request); }
        catch { fail("protocol-failed"); }
    });
}

export function inspectMp4(file: File, sourceId: string, signal: AbortSignal) {
    return runMp4Worker<Mp4Inventory>(file, sourceId, signal, { type: "inspect", file }, async data =>
        data.type === "inspected" && validMp4Inventory(data.inventory, file, sourceId) ?
            { ok: true, value: data.inventory } : { ok: false, code: "protocol-failed" });
}

export function decodeMp4Clip(file: File, inventory: Mp4Inventory, plan: VideoClipPlan, signal: AbortSignal,
    consume: (sample: number, raster: RasterFrame) => Promise<ImageResult<unknown>>) {
    const selected = [...new Set(plan.frames.map(frame => frame.sample))]
        .sort((a, b) => inventory.samples[a].cts - inventory.samples[b].cts);
    let at = 0;
    return runMp4Worker<void>(file, inventory.sourceId, signal, { type: "decode", file, inventory, plan }, async (data, reply) => {
        if ((data.type !== "frame" && data.type !== "complete") || data.trackId !== inventory.trackId) {
            return { ok: false, code: "protocol-failed" };
        }
        if (data.type === "complete") {
            return at === selected.length && data.decoded === plan.decodeEnd - plan.decodeStart ?
                { ok: true, value: undefined } : { ok: false, code: "protocol-failed" };
        }
        const sample = inventory.samples[selected[at]];
        if (!sample || data.sample !== sample.index || data.timestamp !== sample.timestamp ||
            data.width !== inventory.width || data.height !== inventory.height ||
            !(data.rgba instanceof ArrayBuffer) || data.rgba.byteLength !== inventory.width * inventory.height * 4) {
            return { ok: false, code: "protocol-failed" };
        }
        const result = await consume(sample.index, { width: data.width, height: data.height, rgba: new Uint8ClampedArray(data.rgba),
            color: "srgb-8bit", orientation: "normalized" });
        if (!result.ok) return result;
        at++;
        reply(sample.index);
    });
}
