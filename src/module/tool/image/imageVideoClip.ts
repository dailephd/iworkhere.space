import { mp4Limit, type Mp4Inventory } from "./imageMp4";

export const videoFps = [2, 5, 10, 20] as const;
export type VideoFps = typeof videoFps[number];

export interface VideoClip {
    start: number;
    end: number;
    fps: VideoFps;
}

export interface VideoClipPlan extends VideoClip {
    sourceId: string;
    trackId: number;
    frames: { sample: number; centiseconds: number }[];
    decodeStart: number;
    decodeEnd: number;
    repeated: number;
}

export function maximumClipEnd(video: Mp4Inventory) {
    return Number(BigInt(video.movieDuration) * BigInt(100) / BigInt(video.movieTimescale));
}

export function parseClipTime(value: string) {
    if (!/^(?:\d{1,3}(?:\.\d{0,2})?|\.\d{1,2})$/.test(value)) return NaN;
    const [seconds, fraction = ""] = value.split(".");
    return Number(seconds) * 100 + Number(fraction.padEnd(2, "0"));
}

export function planVideoClip(video: Mp4Inventory, clip: VideoClip) {
    const { start, end, fps } = clip;
    if (!videoFps.includes(fps) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
        start < 0 || start >= end || end > maximumClipEnd(video)) return { ok: false, reason: "boundaries" } as const;
    const total = end - start;
    if (total > mp4Limit.clip) return { ok: false, reason: "duration" } as const;
    const step = 100 / fps;
    const count = Math.ceil(total / step);
    if (count < 2) return { ok: false, reason: "minimum" } as const;
    const area = video.width * video.height;
    if (count > mp4Limit.frames || count * area > mp4Limit.sampledArea) return { ok: false, reason: "sampling" } as const;
    const presentation = [...video.samples].sort((a, b) => a.cts - b.cts);
    const scale = BigInt(video.timescale);
    const origin = BigInt(video.mediaStart) * BigInt(100);
    let at = 0;
    const frames: VideoClipPlan["frames"] = [];
    for (let time = start; time < end; time += step) {
        const position = origin + BigInt(time) * scale;
        while (at + 1 < presentation.length && BigInt(presentation[at + 1].cts) * BigInt(100) <= position) at++;
        frames.push({ sample: presentation[at].index, centiseconds: Math.min(step, end - time) });
    }
    const selected = new Set(frames.map(frame => frame.sample));
    const first = Math.min(...selected);
    const last = Math.max(...selected);
    const decodeStart = video.samples.findLast(sample => sample.index <= first && sample.sync)?.index;
    // The final selected picture is indexed in decode order. Any future
    // presentation picture needed as its reference is already in this range.
    const decodeEnd = last + 1;
    if (decodeStart === undefined) return { ok: false, reason: "boundaries" } as const;
    const decoded = decodeEnd - decodeStart;
    if (decoded > mp4Limit.decoded || decoded * video.codedWidth * video.codedHeight > mp4Limit.decodedArea) {
        return { ok: false, reason: "decode-work" } as const;
    }
    const value: VideoClipPlan = { ...clip, sourceId: video.sourceId, trackId: video.trackId, frames,
        decodeStart, decodeEnd, repeated: frames.length - selected.size };
    return { ok: true, value } as const;
}

export function defaultVideoClip(video: Mp4Inventory): VideoClip {
    const fps = 5;
    const end = Math.min(300, maximumClipEnd(video));
    if (planVideoClip(video, { start: 0, end, fps }).ok) return { start: 0, end, fps };
    let low = 21;
    let high = end - 1;
    let admitted = 0;
    while (low <= high) {
        const boundary = Math.floor((low + high) / 2);
        const plan = planVideoClip(video, { start: 0, end: boundary, fps });
        if (plan.ok) {
            admitted = boundary;
            low = boundary + 1;
        } else high = boundary - 1;
    }
    return { start: 0, end: admitted || end, fps };
}
