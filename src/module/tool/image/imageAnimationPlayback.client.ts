import { editableFrameDelay, previewDelayFloor, validGifTimeline, type EditableGifFrame, type EditableGifSequence } from "./imageAnimation";

import { delayMilliseconds } from "./imageAnimationTiming";

export interface GifPlaybackState {
    readonly position: number;
    readonly completedPlays: number;
    readonly status: "paused" | "playing" | "complete";
    readonly slower: boolean;
}

interface PlaybackClock {
    now(): number;
    wait(milliseconds: number, signal: AbortSignal): Promise<void>;
}

const browserClock: PlaybackClock = {
    now: () => performance.now(),
    wait(milliseconds, signal) {
        return new Promise(resolve => {
            if (signal.aborted) { resolve(); return; }
            const timer = setTimeout(finish, milliseconds);
            function finish() {
                clearTimeout(timer);
                signal.removeEventListener("abort", finish);
                resolve();
            }
            signal.addEventListener("abort", finish, { once: true });
        });
    },
};

export function openGifPlayback(sequence: EditableGifSequence, position = 0, clock: PlaybackClock = browserClock) {
    const delay = (index: number) => Math.max(previewDelayFloor, delayMilliseconds(editableFrameDelay(sequence.frames[index])));
    const totalPlays = sequence.loop.kind === "finite" ? sequence.loop.totalPlays : sequence.loop.kind === "single" ? 1 : Infinity;
    let state: GifPlaybackState = { position, completedPlays: 0, status: "paused", slower: false };
    let remaining = sequence.frames[position] ? delay(position) : previewDelayFloor;
    let running = false;
    return {
        async play<T>(signal: AbortSignal, load: (frame: EditableGifFrame) => Promise<T>,
            show: (state: GifPlaybackState, frame?: T) => void) {
            if (signal.aborted || running || sequence.target !== "animated" || !validGifTimeline(sequence) ||
                !sequence.frames[state.position]) return;
            running = true;
            if (state.status === "complete") {
                state = { position: 0, completedPlays: 0, status: "paused", slower: false };
                remaining = delay(0);
            }
            let deadline: number | undefined;
            const schedule = new AbortController();
            const scheduleSignal = AbortSignal.any([signal, schedule.signal]);
            function pause() {
                if (deadline !== undefined) remaining = Math.max(0, deadline - clock.now());
                deadline = undefined;
                if (state.status === "playing") {
                    state = { ...state, status: "paused" };
                    show(state);
                }
            }
            signal.addEventListener("abort", pause, { once: true });
            try {
                state = { ...state, status: "playing" };
                show(state);
                const first = await load(sequence.frames[state.position]);
                if (signal.aborted) return;
                show(state, first);
                while (!signal.aborted) {
                    const wraps = state.position === sequence.frames.length - 1;
                    const completedPlays = state.completedPlays + Number(wraps);
                    const nextPosition = wraps ? 0 : state.position + 1;
                    const complete = completedPlays === totalPlays;
                    deadline = clock.now() + remaining;
                    const wait = clock.wait(remaining, scheduleSignal);
                    if (complete) {
                        await wait;
                        if (signal.aborted) return;
                        state = { ...state, completedPlays, status: "complete" };
                        show(state);
                        return;
                    }
                    // Preload at most one frame. A slow decode extends the
                    // current display instead of dropping the following frame.
                    const next = load(sequence.frames[nextPosition]).then(frame => ({ frame, at: clock.now() }));
                    const [, ready] = await Promise.all([wait, next]);
                    if (signal.aborted) return;
                    state = { position: nextPosition, completedPlays, status: "playing",
                        slower: state.slower || ready.at > deadline + 1 };
                    remaining = delay(nextPosition);
                    show(state, ready.frame);
                }
            } finally {
                schedule.abort();
                pause();
                signal.removeEventListener("abort", pause);
                running = false;
            }
        },
    };
}
