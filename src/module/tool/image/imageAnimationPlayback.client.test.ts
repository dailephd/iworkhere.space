import { afterEach, describe, expect, it, vi } from "vitest";
import { createGifSequence, gifLoop } from "./imageAnimation";
import { openGifPlayback } from "./imageAnimationPlayback.client";

const frames = [0, 1].map(sourceOrdinal => ({ sourceId: "s", sourceOrdinal, centiseconds: sourceOrdinal * 20 }));
const sequence = createGifSequence("s", "animated", 1, 1, frames, gifLoop("finite", "2"));
afterEach(() => vi.useRealTimers());

describe("GIF preview playback clock", () => {
    it("applies the floor, pauses with time remaining, completes the requested plays and restarts", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
        const show = vi.fn();
        const load = vi.fn(async frame => frame.ordinal);
        const playback = openGifPlayback(sequence);
        const first = new AbortController();
        const initial = playback.play(first.signal, load, show);
        await vi.advanceTimersByTimeAsync(60);
        expect(show.mock.calls.filter(call => call.length === 2).map(call => call[1])).toEqual([0]);
        first.abort();
        await initial;
        expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ position: 0, status: "paused" }));
        const second = new AbortController();
        const resumed = playback.play(second.signal, load, show);
        await vi.advanceTimersByTimeAsync(39);
        expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ position: 0 }), 0);
        await vi.advanceTimersByTimeAsync(1);
        expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ position: 1 }), 1);
        await vi.advanceTimersByTimeAsync(500);
        await resumed;
        expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ position: 1, completedPlays: 2, status: "complete" }));
        expect(vi.getTimerCount()).toBe(0);
        const third = new AbortController();
        const restarted = playback.play(third.signal, load, show);
        await vi.advanceTimersByTimeAsync(0);
        expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ position: 0, completedPlays: 0 }), 0);
        third.abort();
        await restarted;
        expect(vi.getTimerCount()).toBe(0);
    });

    it("starts from a selected frame, exposes slow decode, and shows each next frame", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
        const source = { ...sequence, loop: gifLoop("infinite", "")! };
        const abort = new AbortController();
        const show = vi.fn();
        const playback = openGifPlayback(source, 1);
        const running = playback.play(abort.signal, frame => new Promise(resolve => {
            setTimeout(() => resolve(frame.ordinal), frame.ordinal === 0 ? 260 : 0);
        }), show);
        await vi.advanceTimersByTimeAsync(201);
        expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ position: 1, slower: false }), 1);
        await vi.advanceTimersByTimeAsync(60);
        expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ position: 0, slower: true }), 0);
        await vi.advanceTimersByTimeAsync(100);
        expect(show).toHaveBeenLastCalledWith(expect.objectContaining({ position: 1, slower: true }), 1);
        abort.abort();
        await vi.runAllTimersAsync();
        await running;
    });
});
