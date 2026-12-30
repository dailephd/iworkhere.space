import { afterEach, describe, expect, it, vi } from "vitest";
import { animationLimit, animationRange, validAnimationInventory } from "./imageAnimation";
import { equalDisplayedPixels } from "./imageAnimationConverter.client";
import { composeGif, gifInventory, inspectGif } from "./imageGif";
import { openGifFrameReader } from "./imageGif.client";
import { isGifResponse, type GifRequest } from "./imageGif.workerType";
import { admitImageSource, type FormatInspector } from "./imageSourceAdmission.client";

const samples = {
    disposal: "R0lGODlhAwABAIEAAAkIB/8AAAD/AAAA/yH/C05FVFNDQVBFMi4wAwECAAAh+QQBAQAAACwAAAAAAgABAAACAgxRACH5BAwHAAAALAEAAAABAAEAAAICVAEAIfkECQAAAAAsAgAAAAEAAQAAAgJcAQAh+QQEDQAAACwBAAAAAQABAAACAkwBADs=",
    opaque: "R0lGODlhAwABAIEAAAkIB/8AAAD/AAAA/yH/C05FVFNDQVBFMi4wAwEAAAAh+QQIAAAAACwBAAAAAQABAAACAkwBACH5BAAAAAAALAIAAAABAAEAgP//////AAICTAEAOw==",
    interlace: "R0lGODlhAgAEAIEAAAkIB/8AAAD/AAAA/yH5BAAAAAAALAEAAQABAAMAQAIDDEcVACwAAAAAAQABAAACAlQBADs=",
    control: "R0lGODlhAQABAIEAAAkIB/8AAAD/AAAA/yH5BAEAAAEALAAAAAABAAEAAAICTAEALAAAAAABAAEAAAICTAEAOw==",
    local: "R0lGODlhAgABAAAAACH5BAAAAAAALAAAAAABAAEAgP//////AAICTAEALAEAAAABAAEAgP//////AAICRAEAOw==",
    growth: "R0lGODlhBQABAIEAAAkIB/8AAAD/AAAA/yH5BAAAAAAALAAAAAAFAAEAAAIDjBwFACH5BAAAAAAALAAAAAABAAEAAAICTAEAOw==",
    noEnd: "R0lGODlhAQABAIEAAAkIB/8AAAD/AAAA/yH5BAAAAAAALAAAAAABAAEAAAIBDAAh+QQAAAAAACwAAAAAAQABAAACAkwBADs=",
    badPalette: "R0lGODlhAQABAIEAAAkIB/8AAAD/AAAA/yH5BAAAAAAALAAAAAABAAEAgP//////AAICXAEAIfkEAAAAAAAsAAAAAAEAAQAAAgJMAQA7",
    badCode: "R0lGODlhAQABAIEAAAkIB/8AAAD/AAAA/yH5BAAAAAAALAAAAAABAAEAAAICfAEAIfkEAAAAAAAsAAAAAAEAAQAAAgJMAQA7",
    static: "R0lGODlhAQABAIEAAAkIB/8AAAD/AAAA/yH5BAAAAAAALAAAAAABAAEAAAICTAEAOw==",
    duration: "R0lGODlhAQABAIEAAAkIB/8AAAD/AAAA/yH5BABwFwAALAAAAAABAAEAAAICTAEAIfkEAHEXAAAsAAAAAAEAAQAAAgJMAQA7",
};

const bytes = (name: keyof typeof samples) => new Uint8Array(Buffer.from(samples[name], "base64"));
const red = [255, 0, 0, 255], green = [0, 255, 0, 255], blue = [0, 0, 255, 255];
const clear = [0, 0, 0, 0], background = [9, 8, 7, 255], yellow = [255, 255, 0, 255], white = [255, 255, 255, 255];
const display = (name: keyof typeof samples) => {
    const source = bytes(name);
    const gif = inspectGif(source);
    return [...composeGif(source, gif, 0, gif.frames.length - 1)].map(frame => Array.from(frame.data));
};

const input = () => new File([bytes("disposal")], "incorrect.jpg", { type: "image/jpeg" });
const inventory = () => gifInventory("source-1", inspectGif(bytes("disposal")));

describe("GIF admission, inventory and composition", () => {
    it("uses signatures and isolates GIF extraction from still operations", async () => {
        const inspect = vi.fn<FormatInspector>(async () => ({
            ok: true, value: { format: "gif", kind: "animation", alpha: "unknown", orientation: "normalized",
                dimensions: { width: 3, height: 1 }, animation: inventory(), warnings: ["zero-delay"] },
        }));
        const request = { sourceId: "source-1", file: input(), signal: new AbortController().signal };
        expect(await admitImageSource({ ...request, operation: "converter-raster" }, { gif: inspect })).toMatchObject({ code: "unsupported-format" });
        expect(inspect).not.toHaveBeenCalled();
        expect(await admitImageSource({ ...request, operation: "converter-extract-animation" }, { gif: inspect }))
            .toMatchObject({ ok: true, value: { animation: inventory() } });
        expect(await admitImageSource({ ...request, sourceId: "wrong", operation: "converter-extract-animation" }, { gif: inspect }))
            .toMatchObject({ code: "invalid-source" });
    });

    it("keeps exact timings, stable IDs, source rectangles and explicit loop counts", () => {
        const value = inventory();
        expect(value).toMatchObject({ sourceId: "source-1", width: 3, height: 1, duration: 210,
            loop: { kind: "finite", original: 2, totalPlays: 3 }, warnings: ["zero-delay"] });
        expect(value.frames.map(({ id, ordinal, centiseconds, milliseconds, disposal }) =>
            [id, ordinal, centiseconds, milliseconds, disposal])).toEqual([
            ["frame-0001", 0, 1, 10, 0], ["frame-0002", 1, 7, 70, 3], ["frame-0003", 2, 0, 0, 2], ["frame-0004", 3, 13, 130, 1],
        ]);
        expect(value.frames[2]).toMatchObject({ rectangle: { x: 2, y: 0, width: 1, height: 1 }, blend: "transparent-over" });
        expect(gifInventory("another", inspectGif(bytes("opaque"))).loop).toEqual({ kind: "infinite", original: 0 });
        expect(gifInventory("another", inspectGif(bytes("interlace"))).loop).toEqual({ kind: "single", original: null });
        expect(animationRange(value, "2", "4")).toEqual(value.frames.slice(1));
        for (const [start, end] of [["2", "1"], ["0", "2"], ["1.0", "2"], ["1", "5"]]) {
            expect(animationRange(value, start, end)).toBeUndefined();
        }
        const longer = { ...value, frames: Array.from({ length: 21 }, (_, ordinal) => ({
            ...value.frames[0], id: "frame-" + String(ordinal + 1).padStart(4, "0"), ordinal,
        })) };
        expect(animationRange(longer, "1", "20")).toHaveLength(20);
        expect(animationRange(longer, "1", "21")).toBeUndefined();
        expect(validAnimationInventory({ ...value, frames: [...value.frames].reverse() }, "source-1")).toBe(false);
    });

    it("reconstructs transparent and opaque disposal, local palettes and short interlace passes", () => {
        expect(display("disposal")).toEqual([
            [red, clear, clear].flat(), [red, green, clear].flat(), [red, clear, blue].flat(), [red, red, clear].flat(),
        ]);
        expect(display("opaque")).toEqual([[background, red, background].flat(), [background, background, yellow].flat()]);
        expect(display("interlace")).toEqual([
            [background, background, background, red, background, green, background, blue].flat(),
            [green, background, background, red, background, green, background, blue].flat(),
        ]);
        expect(display("control")).toEqual([background, red]);
        expect(display("local")).toEqual([[yellow, clear].flat(), [yellow, white].flat()]);
        expect(display("growth")[0]).toEqual([red, green, red, green, red].flat());
    });

    it("rejects invalid LZW, missing trailer, static input and exceeded limits", () => {
        for (const sample of ["noEnd", "badPalette", "badCode"] as const) {
            expect(() => inspectGif(bytes(sample))).toThrow(expect.objectContaining({ code: "malformed" }));
        }
        expect(() => inspectGif(bytes("disposal").slice(0, -1))).toThrow("malformed");
        expect(() => inspectGif(bytes("static"))).toThrow("static");
        expect(() => inspectGif(bytes("duration"))).toThrow("limit");
        expect(() => inspectGif(new Uint8Array(animationLimit.source + 1))).toThrow("limit");
        const tooWide = bytes("disposal");
        new DataView(tooWide.buffer).setUint16(6, 1921, true);
        expect(() => inspectGif(tooWide)).toThrow("limit");
    });

    it("ignores hidden RGB and rejects changes in visible color or alpha", () => {
        const expected = new Uint8ClampedArray([...red, ...clear]);
        expect(equalDisplayedPixels(expected, new Uint8ClampedArray([...red, 90, 39, 41, 0]))).toBe(true);
        expect(equalDisplayedPixels(expected, new Uint8ClampedArray([...green, ...clear]))).toBe(false);
        expect(equalDisplayedPixels(expected, new Uint8ClampedArray([...red, ...blue]))).toBe(false);
    });
});

describe("GIF worker boundary", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("rejects identity, ordinal, shape and typed failure mismatches", () => {
        const identity = { id: 2, sourceId: "source-1", operation: "frames" } as const;
        const frame = { ...identity, type: "frame", frameId: "frame-0002", ordinal: 1, width: 3, height: 1, rgba: new ArrayBuffer(12) };
        const expected = inventory();
        expect(isGifResponse(frame, identity, expected, 1)).toBe(true);
        for (const mismatch of [{ id: 1 }, { sourceId: "stale" }, { ordinal: 2 }, { frameId: "frame-0003" },
            { width: 2 }, { rgba: new ArrayBuffer(11) }, { operation: "inspect" }, { type: "failed", code: "foreign" }]) {
            expect(isGifResponse({ ...frame, ...mismatch }, identity, expected, 1)).toBe(false);
        }
    });

    it("terminates on abort and ignores a response delivered after cancellation", async () => {
        const terminate = vi.fn();
        let sendLate: (() => void) | undefined;
        vi.stubGlobal("Worker", class {
            onmessage: ((event: { data: unknown }) => void) | null = null;
            terminate = terminate;
            postMessage(request: GifRequest) {
                const listener = this.onmessage;
                sendLate = () => listener?.({ data: { id: request.id, operation: request.operation, sourceId: request.sourceId,
                    type: "frame", ordinal: 0, frameId: "frame-0001", width: 3, height: 1, rgba: new ArrayBuffer(12) } });
            }
        });
        const source = inventory();
        const abort = new AbortController();
        const reader = openGifFrameReader(input(), source, 0, 0, abort.signal);
        if (!reader.ok) throw new Error(reader.code);
        const result = reader.value.read(source.frames[0]);
        abort.abort();
        sendLate?.();
        expect(await result).toMatchObject({ ok: false, code: "cancelled" });
        expect(terminate).toHaveBeenCalledTimes(1);
    });
});
