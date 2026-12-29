import { afterEach, describe, expect, it, vi } from "vitest";
import { hasMp4Signature, preflightMp4 } from "./imageMp4";
import { inspectMp4, decodeMp4Clip, validMp4Inventory } from "./imageMp4Decode.client";
import { videoFixture } from "./imageMp4.testFixture";
import type { Mp4Request, Mp4Response } from "./imageMp4Decode.workerType";
import { admitMp4Source } from "./imageSourceAdmission.client";
import { defaultVideoClip, parseClipTime, planVideoClip } from "./imageVideoClip";

const bytes = (data: Uint8Array) => Uint8Array.from(data).buffer;
const source = (id: Parameters<typeof videoFixture>[0]) => preflightMp4(bytes(videoFixture(id)), "fixture").inventory;

describe("MP4 container admission", () => {
    it("admits local identity, extents, video, audio and the bounded AVC configuration", () => {
        const file = videoFixture("reordered-edit-audio");
        expect(hasMp4Signature(file.subarray(0, 16), file.length)).toBe(true);
        const result = preflightMp4(bytes(file), "fixture");
        expect(result.inventory).toMatchObject({ sourceId: "fixture", trackId: 1, byteLength: file.length,
            width: 64, height: 48, timescale: 1000, movieDuration: 1200, mediaStart: 200, audioTracks: 1, hasEdit: true });
        expect(result.description[0]).toBe(1);
        expect(result.inventory.samples.map(({ cts }) => cts)).toEqual([200, 500, 300, 400, 700, 600, 800, 1100, 900, 1000, 1300, 1200]);
        expect(result.inventory.samples.filter(frame => frame.sync).map(frame => frame.index)).toEqual([0, 6]);
    });

    it.each([
        ["extended box size outside the source", "moov", -4, 0xffff_ffff],
        ["fragmented source", "mdat", 0, 0x6d6f6f66],
        ["unsupported codec", "stsd", 16, 0x68766331],
        ["malformed configuration", "avcC", 4, 0],
        ["out-of-file sample chunk", "stco", 12, 0xffff_ffff],
        ["unbounded timing count", "stts", 8, 0xffff_ffff],
        ["duplicate picture timestamps", "ctts", 16, 300],
        ["invalid sync ordinal", "stss", 12, 2],
        ["unsupported edit rate", "elst", 20, 0],
        ["unsupported transform", "tkhd", 44, 0],
        ["external data reference", "url ", 4, 0],
    ] as const)("rejects %s", (_name, label, offset, value) => {
        const file = videoFixture("reordered-edit-audio");
        const at = file.indexOf(label);
        expect(at).toBeGreaterThan(0);
        file.writeUInt32BE(value, at + offset);
        expect(() => preflightMp4(bytes(file), "fixture")).toThrow();
    });

    it("prechecks source size and signature before opening a worker", async () => {
        const signal = new AbortController().signal;
        expect(await admitMp4Source(new File(["not video"], "fake.mp4"), "fixture", signal, inspectMp4)).toMatchObject({ ok: false, code: "unsupported-format" });
        expect(await admitMp4Source(new File([new Uint8Array(25 * 1024 * 1024 + 1)], "large.mp4"), "fixture", signal, inspectMp4))
            .toMatchObject({ ok: false, code: "resource-limit" });
        expect(() => preflightMp4(bytes(videoFixture("cfr")), "")).toThrow();
    });
});

describe("exact clip schedule", () => {
    it("maps VFR containing pictures and keeps repeats and the short final delay", () => {
        const video = source("vfr");
        const plan = planVideoClip(video, { start: 15, end: 38, fps: 20 });
        expect(plan).toMatchObject({ ok: true, value: { sourceId: "fixture", trackId: 1, repeated: 3, decodeStart: 0, decodeEnd: 3,
            frames: [{ sample: 1, centiseconds: 5 }, { sample: 1, centiseconds: 5 }, { sample: 1, centiseconds: 5 },
                { sample: 2, centiseconds: 5 }, { sample: 2, centiseconds: 3 }] } });
    });

    it("keeps original composition units and starts from a preceding IDR for reordered pictures", () => {
        const video = source("reordered-edit-audio");
        expect(planVideoClip(video, { start: 73, end: 94, fps: 20 })).toMatchObject({ ok: true, value: {
            decodeStart: 6, decodeEnd: 10, frames: [{ sample: 8, centiseconds: 5 }, { sample: 8, centiseconds: 5 },
                { sample: 9, centiseconds: 5 }, { sample: 9, centiseconds: 5 }, { sample: 7, centiseconds: 1 }],
        } });
    });

    it("checks boundaries, output count, sampled area and preroll before decode", () => {
        const video = source("long-preroll");
        expect(parseClipTime("1.23")).toBe(123);
        expect(parseClipTime("1.001")).toBeNaN();
        expect(planVideoClip(video, { start: 20, end: 20, fps: 5 })).toEqual({ ok: false, reason: "boundaries" });
        expect(planVideoClip(video, { start: 999, end: 1001, fps: 20 })).toEqual({ ok: false, reason: "boundaries" });
        expect(planVideoClip(video, { start: 0, end: 20, fps: 5 })).toEqual({ ok: false, reason: "minimum" });
        expect(planVideoClip(video, { start: 0, end: 200, fps: 20 })).toEqual({ ok: false, reason: "sampling" });
        expect(planVideoClip(video, { start: 900, end: 950, fps: 5 })).toEqual({ ok: false, reason: "decode-work" });
        expect(planVideoClip(video, defaultVideoClip(video))).toMatchObject({ ok: true });
    });
});

class Mp4WorkerDouble {
    static current: Mp4WorkerDouble;
    request?: Mp4Request;
    onmessage?: (event: MessageEvent<Mp4Response>) => Promise<void>;
    terminate = vi.fn();
    postMessage = vi.fn((message: Mp4Request) => { if (!this.request) this.request = message; });
    constructor() { Mp4WorkerDouble.current = this; }
    async reply(data: Omit<Extract<Mp4Response, { type: "frame" }>, "sourceId" | "sessionId"> |
        Omit<Extract<Mp4Response, { type: "inspected" }>, "sourceId" | "sessionId">, session?: string) {
        const { sourceId, sessionId } = this.request!;
        await this.onmessage?.(new MessageEvent("message", { data: { ...data, sourceId, sessionId: session ?? sessionId } }));
    }
}

afterEach(() => vi.unstubAllGlobals());

describe("MP4 worker response protocol", () => {
    const file = new File([bytes(videoFixture("cfr"))], "fixture.mp4");
    const inventory = source("cfr");

    it("terminates after rejecting stale sessions or mismatched source inventories", async () => {
        vi.stubGlobal("Worker", Mp4WorkerDouble);
        expect(validMp4Inventory({ ...inventory, sourceId: "different" }, file, "fixture")).toBe(false);
        expect(validMp4Inventory({ ...inventory, trackId: 0 }, file, "fixture")).toBe(false);
        const result = inspectMp4(file, "fixture", new AbortController().signal);
        const worker = Mp4WorkerDouble.current;
        await worker.reply({ type: "inspected", inventory }, "stale");
        expect(await result).toEqual({ ok: false, code: "protocol-failed" });
        expect(worker.terminate).toHaveBeenCalledOnce();
    });

    it("rejects wrong timestamp, order or RGBA before passing a picture to the consumer", async () => {
        vi.stubGlobal("Worker", Mp4WorkerDouble);
        const plan = planVideoClip(inventory, { start: 10, end: 40, fps: 20 });
        if (!plan.ok) throw new Error("Qualified fixture");
        const consume = vi.fn();
        for (const mutation of [{ sample: 2 }, { timestamp: 1 }, { rgba: new ArrayBuffer(3) }]) {
            const result = decodeMp4Clip(file, inventory, plan.value, new AbortController().signal, consume);
            await Mp4WorkerDouble.current.reply({ type: "frame", trackId: 1, sample: 1, timestamp: 100_000,
                width: 64, height: 48, rgba: new ArrayBuffer(64 * 48 * 4), ...mutation });
            expect(await result).toEqual({ ok: false, code: "protocol-failed" });
        }
        expect(consume).not.toHaveBeenCalled();
    });

    it("acknowledges only completed transfers and drains the current raster consumer on cancellation", async () => {
        vi.stubGlobal("Worker", Mp4WorkerDouble);
        const plan = planVideoClip(inventory, { start: 10, end: 40, fps: 20 });
        if (!plan.ok) throw new Error("Qualified fixture");
        const abort = new AbortController();
        let release!: () => void;
        const pending = new Promise<void>(resolve => { release = resolve; });
        const consume = vi.fn(async () => {
            await pending;
            return { ok: true as const, value: undefined };
        });
        const result = decodeMp4Clip(file, inventory, plan.value, abort.signal, consume);
        const resolved = vi.fn();
        void result.then(resolved);
        const worker = Mp4WorkerDouble.current;
        const delivery = worker.reply({ type: "frame", trackId: 1, sample: 1, timestamp: 100_000,
            width: 64, height: 48, rgba: new ArrayBuffer(64 * 48 * 4) });
        expect(consume).toHaveBeenCalledOnce();
        expect(worker.postMessage).toHaveBeenCalledOnce();
        abort.abort();
        expect(worker.terminate).toHaveBeenCalledOnce();
        await Promise.resolve();
        expect(resolved).not.toHaveBeenCalled();
        release();
        await delivery;
        expect(await result).toEqual({ ok: false, code: "cancelled" });
        expect(worker.postMessage).toHaveBeenCalledOnce();
    });

    it("terminates an in-flight operation and ignores messages after cancellation", async () => {
        vi.stubGlobal("Worker", Mp4WorkerDouble);
        const abort = new AbortController();
        const result = inspectMp4(file, "fixture", abort.signal);
        const worker = Mp4WorkerDouble.current;
        abort.abort();
        await worker.reply({ type: "inspected", inventory });
        expect(await result).toEqual({ ok: false, code: "cancelled" });
        expect(worker.terminate).toHaveBeenCalledOnce();
    });
});
