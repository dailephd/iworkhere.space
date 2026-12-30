"use client";

import { ToolSurface } from "@/component/tool/ToolSurface";
import { formatFrameMilliseconds, type EditableGifFrame } from "./imageAnimation";

export const gifThumbnailPageSize = 12;

interface ImageAnimationFrameDelayProp {
    frame: EditableGifFrame;
    value: string;
    invalid: boolean;
    change: (id: string, value: string) => void;
}

export function ImageAnimationFrameDelay({ frame, value, invalid, change }: ImageAnimationFrameDelayProp) {
    return <label className="block space-y-2">
        <span className="block font-medium">Frame {frame.ordinal + 1} delay (ms)</span>
        <input className="tool-control" inputMode="numeric" value={value} aria-invalid={invalid}
            onChange={event => change(frame.id, event.target.value)} />
    </label>;
}

interface ImageAnimationTimelineProp {
    frames: readonly EditableGifFrame[];
    selected: number;
    page: number;
    thumbnail: Readonly<Record<string, string>>;
    disabled: boolean;
    select: (ordinal: number) => void;
    turn: (page: number) => void;
    move: (id: string, step: -1 | 1) => void;
    remove: (id: string) => void;
}

export function ImageAnimationTimeline({ frames, selected, page, thumbnail, disabled, select, turn, move, remove }: ImageAnimationTimelineProp) {
    const pages = Math.ceil(frames.length / gifThumbnailPageSize);
    const first = page * gifThumbnailPageSize;
    const frame = frames[selected];
    return <ToolSurface kind="work" title="Frame timeline" className="min-w-0">
        <ol aria-label="Output frame order" className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2">
            {frames.slice(first, first + gifThumbnailPageSize).map(item => <li key={item.id} className="min-w-0">
                <button type="button" aria-label={`Select frame ${item.ordinal + 1}, ${formatFrameMilliseconds(item)} ms`}
                    aria-pressed={selected === item.ordinal} disabled={disabled}
                    className={`h-full w-full flex-col gap-1 ${selected === item.ordinal ? "tool-action-primary" : "tool-action-secondary"}`}
                    onClick={() => select(item.ordinal)}>
                    <span className="flex h-[72px] w-full items-center justify-center">
                        {thumbnail[item.id] &&
                            // eslint-disable-next-line @next/next/no-img-element
                            <img alt="" src={thumbnail[item.id]} className="h-full w-full max-w-[96px] object-contain" />}
                    </span>
                    <span>{item.ordinal + 1}</span>
                    <span className="whitespace-nowrap text-xs">{formatFrameMilliseconds(item)} ms</span>
                </button>
            </li>)}
        </ol>
        {pages > 1 && <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="tool-action-secondary" disabled={disabled || page === 0}
                onClick={() => turn(page - 1)}>Previous thumbnails</button>
            <span className="text-sm text-text-muted">{page + 1} of {pages}</span>
            <button type="button" className="tool-action-secondary" disabled={disabled || page === pages - 1}
                onClick={() => turn(page + 1)}>Next thumbnails</button>
        </div>}
        {frame && <div className="flex flex-wrap gap-2" aria-label="Selected frame order">
            <button type="button" className="tool-action-secondary" disabled={disabled || selected === 0}
                aria-label={`Move up frame ${selected + 1}`} onClick={() => move(frame.id, -1)}>Move up</button>
            <button type="button" className="tool-action-secondary" disabled={disabled || selected === frames.length - 1}
                aria-label={`Move down frame ${selected + 1}`} onClick={() => move(frame.id, 1)}>Move down</button>
            <button type="button" className="tool-action-secondary" disabled={disabled || frames.length <= 1}
                aria-label={`Remove frame ${selected + 1}`} onClick={() => remove(frame.id)}>Remove</button>
        </div>}
    </ToolSurface>;
}
