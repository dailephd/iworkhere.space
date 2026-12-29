"use client";

import type { Mp4Inventory } from "./imageMp4";
import { maximumClipEnd, videoFps, type VideoFps } from "./imageVideoClip";

export interface VideoClipDraft {
    start: string;
    end: string;
    fps: VideoFps;
}

interface VideoClipSettingsProp {
    video: Mp4Inventory;
    draft: VideoClipDraft;
    change: (draft: VideoClipDraft) => void;
    frames?: number;
    error?: string;
    disabled: boolean;
    prepare: () => void;
}

export function ImageVideoClipSettings({ video, draft, change, frames, error, disabled, prepare }: VideoClipSettingsProp) {
    const max = (maximumClipEnd(video) / 100).toFixed(2);
    return <fieldset className="space-y-3">
        <legend className="tool-heading">Video clip</legend>
        <p className="text-sm text-text-muted">
            {Number((video.movieDuration / video.movieTimescale).toFixed(3))} seconds · {video.width} × {video.height} px
        </p>
        {(["start", "end"] as const).map(boundary => <label key={boundary} className="block space-y-2">
            <span className="block font-medium">{boundary === "start" ? "Clip start (seconds)" : "Clip end (seconds)"}</span>
            <input type="number" className="tool-control" min={0} max={max} step="0.01"
                value={draft[boundary]} onChange={event => change({ ...draft, [boundary]: event.target.value })} />
        </label>)}
        <label className="block space-y-2">
            <span className="block font-medium">Sampling FPS</span>
            <select className="tool-control" value={draft.fps}
                onChange={event => change({ ...draft, fps: Number(event.target.value) as VideoFps })}>
                {videoFps.map(fps => <option key={fps} value={fps}>{fps} fps</option>)}
            </select>
        </label>
        {frames !== undefined && <p className="text-sm text-text-muted">Estimated output · {frames} frames</p>}
        {error && <p role="alert" data-tone="error" className="tool-feedback">{error}</p>}
        <button type="button" className="tool-action-primary" disabled={disabled || frames === undefined}
            onClick={prepare}>Prepare clip</button>
    </fieldset>;
}
