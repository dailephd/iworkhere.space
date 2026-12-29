import { describe, expect, it } from "vitest";
import { animationLimit, createGifSequence, editGifSequence, gifDelay, gifLoop, gifPaletteLimits, validGifSequence } from "./imageAnimation";
import { admitGifStills, editAdmittedGif } from "./imageAnimationConverter.client";
import { composeGif, gifInventory, inspectGif } from "./imageGif";
import { GifOutputLimit, openGifEncoder, prepareGifPalette } from "./imageGifEncoder";
import { expectedGifOutput, readGifOutputFacts, sameGifOutput, verifyImageOutput } from "./imageOutputVerification.client";
import { isGifEncodeFrame, isGifEncodeResponse, isGifEncodeStart } from "./imageGifEncoder.workerType";

const red = [255, 0, 0, 255], blue = [0, 0, 255, 255], green = [0, 255, 0, 255], clear = [0, 0, 0, 0];
const colors = [[red, clear], [green, green], [clear, blue]];
const sequence = createGifSequence("source", "animated", 2, 1, [0, 1, 2].map(sourceOrdinal => ({
    sourceId: "source", sourceOrdinal, centiseconds: [0, 21, 60][sourceOrdinal],
})), gifLoop("finite", "65536"));

async function encode(value = sequence, raster = colors) {
    const encoder = openGifEncoder(value);
    for (const frame of raster) await encoder.write(Uint8Array.from(frame.flat()));
    const result = encoder.finish();
    const blob = new Blob([result.bytes], { type: "image/gif" });
    return { ...result, blob, expected: expectedGifOutput(value, blob.size, result.evidence) };
}

describe("V0120-GIF2 sequence and admission", () => {
    it("keeps original GIF timing and extraction IDs independent of the edited order", async () => {
        const encoded = await encode();
        const inventory = gifInventory("original", inspectGif(new Uint8Array(encoded.bytes)));
        const editor = editAdmittedGif({ file: new File([encoded.blob], "example.gif"), inventory });
        const [first, second, third] = editor.sequence.frames;
        const moved = editGifSequence(editor.sequence, { kind: "move", id: first.id, step: 1 });
        const removed = editGifSequence(moved, { kind: "remove", id: first.id });
        const delayed = editGifSequence(removed, { kind: "delay", id: third.id, centiseconds: 9 });
        expect(delayed.revision).toBe(3);
        expect(delayed.frames.map(({ id, ordinal, sourceOrdinal, centiseconds }) => [id, ordinal, sourceOrdinal, centiseconds]))
            .toEqual([[second.id, 0, 1, 21], [third.id, 1, 2, 9]]);
        expect(inventory.frames.map(frame => [frame.id, frame.centiseconds]))
            .toEqual([["frame-0001", 0], ["frame-0002", 21], ["frame-0003", 60]]);
        expect(validGifSequence(editGifSequence(delayed, { kind: "remove", id: second.id }))).toBe(false);
    });

    it("validates delay, repeat, cumulative canvas and cycle bounds", () => {
        expect(["0", "10", "655350", "655360", "11", "-1", "1e2", ""].map(gifDelay))
            .toEqual([0, 1, 65535, undefined, undefined, undefined, undefined, undefined]);
        expect(gifLoop("finite", "1")).toBeUndefined();
        expect(gifLoop("finite", "65537")).toBeUndefined();
        expect(gifLoop("finite", "2")).toEqual({ kind: "finite", totalPlays: 2, original: 1 });
        expect(validGifSequence(editGifSequence(sequence, { kind: "delay", id: sequence.frames[0].id, centiseconds: 12_000 }))).toBe(false);
        const large = { ...sequence, width: 1920, height: 1080, frames: Array.from({ length: 15 }, (_, ordinal) =>
            ({ ...sequence.frames[0], ordinal, sourceOrdinal: ordinal, id: String(ordinal) })) };
        expect(validGifSequence(large)).toBe(false);
        expect(validGifSequence({ ...large, frames: large.frames.slice(0, 14) })).toBe(true);
    });

    it("refuses excessive source bytes, too many files, incorrect static count and cancellation before decoding", async () => {
        const signal = new AbortController();
        const max = new File([new Uint8Array(animationLimit.source)], "max.png");
        const tiny = new File(["x"], "tiny.png");
        await expect(admitGifStills([max, tiny], "animated", "s", signal.signal)).resolves.toMatchObject({ code: "resource-limit" });
        await expect(admitGifStills(Array(21).fill(tiny), "animated", "s", signal.signal)).resolves.toMatchObject({ code: "resource-limit" });
        await expect(admitGifStills([tiny, tiny], "static", "s", signal.signal)).resolves.toMatchObject({ code: "invalid-option" });
        signal.abort();
        await expect(admitGifStills([tiny], "static", "s", signal.signal)).resolves.toMatchObject({ code: "cancelled" });
    });
});

describe("V0120-GIF2 exact independently decoded output", () => {
    it.each(gifPaletteLimits)("enforces the %i-entry palette limit with transparency and exact representable colors", async maximumColors => {
        const exact = [clear, ...Array.from({ length: maximumColors - 1 }, (_, i) => [i, 2, 3, 255])];
        const overflow = [...exact, [255, 200, 3, 255]];
        const value = { ...sequence, maximumColors, width: maximumColors + 1, frames: sequence.frames.slice(0, 2) };
        const result = await encode(value, [[...exact, clear], overflow]);
        const bytes = new Uint8Array(result.bytes);
        const observed = inspectGif(bytes);
        const decoded = [...composeGif(bytes, observed, 0, 1)];
        expect(observed.frames[0].colors).toBe(maximumColors);
        expect(observed.frames[1].colors).toBeLessThanOrEqual(maximumColors);
        expect(observed.frames.map(frame => frame.transparent)).toEqual([0, 0]);
        expect([...decoded[0].data]).toEqual([...exact, clear].flat());
        expect(decoded[1].data.filter((_, i) => i % 4 === 3)).toEqual(Uint8ClampedArray.from(overflow.map(pixel => pixel[3])));
        expect(result.evidence.map(frame => frame.quantized)).toEqual([false, true]);
        expect(await readGifOutputFacts(result.blob, inspectGif, composeGif)).toEqual(result.expected);
    });

    it("writes exactly one transparent still with zero delay and no loop extension", async () => {
        const staticSequence = createGifSequence("source", "static", 2, 1, sequence.frames.slice(0, 1), gifLoop("infinite", ""));
        const result = await encode(staticSequence, [colors[0]]);
        const bytes = new Uint8Array(result.bytes);
        expect(() => inspectGif(bytes)).toThrow("static");
        const gif = inspectGif(bytes, "gif-output");
        expect(gif.frames).toHaveLength(1);
        expect(gif.frames[0].delay).toBe(0);
        expect(gif.loop).toBeNull();
        expect([...composeGif(bytes, gif, 0, 0)][0].data).toEqual(Uint8ClampedArray.from(colors[0].flat()));
        expect(sameGifOutput(result.expected, await readGifOutputFacts(result.blob, inspectGif, composeGif))).toBe(true);
    });

    it.each([["single", null], ["finite", 65535], ["infinite", 0]] as const)("verifies %s playback, timing, palette and disposal", async (kind, repeat) => {
        const result = await encode({ ...sequence, loop: gifLoop(kind, "65536")! });
        const bytes = new Uint8Array(result.bytes);
        const gif = inspectGif(bytes);
        expect(gif.loop).toBe(repeat);
        expect(gif.frames.map(frame => [frame.delay, frame.disposal, frame.transparent]))
            .toEqual([[0, 2, 0], [21, 2, null], [60, 2, 0]]);
        expect([...composeGif(bytes, gif, 0, 2)].map(({ data }) => [...data])).toEqual(colors.map(frame => frame.flat()));
        expect(sameGifOutput(result.expected, await readGifOutputFacts(result.blob, inspectGif, composeGif))).toBe(true);
    });

    it("retains full opaque frames and preserves all representable RGB values including rgb565 neighbors", async () => {
        const raster = [[1, 2, 3, 255], [2, 2, 3, 255], [3, 2, 3, 255], [4, 2, 3, 255]];
        const result = await encode({ ...sequence, width: 4, frames: sequence.frames.slice(0, 2) }, [raster, raster]);
        const bytes = new Uint8Array(result.bytes);
        const gif = inspectGif(bytes);
        expect(gif.frames.every(frame => frame.disposal === 1 && frame.transparent === null)).toBe(true);
        expect([...composeGif(bytes, gif, 0, 1)].map(({ data }) => [...data])).toEqual([raster.flat(), raster.flat()]);
        expect(result.evidence.map(frame => frame.colorChanged)).toEqual([0, 0]);
    });

    it("quantizes deterministically and measures loss independently of the binary alpha threshold", () => {
        const pixels = Uint8Array.from(Array.from({ length: 512 }, (_, i) => [i & 255, (i >> 8) * 255, (i * 17) & 255, 255]).flat());
        pixels.set([20, 30, 40, 127, 20, 30, 40, 128]);
        const copy = pixels.slice();
        const mapped = prepareGifPalette(pixels);
        const again = prepareGifPalette(copy);
        expect(mapped.index).toEqual(again.index);
        expect(mapped.palette).toEqual(again.palette);
        expect(mapped.palette).toHaveLength(256);
        expect(mapped.alphaChanged).toBe(2);
        expect(mapped.colorChanged).toBeGreaterThan(0);
        expect(mapped.colorError).toBeGreaterThan(0);
        expect([...pixels.slice(0, 4)]).toEqual(clear);
        expect(mapped.index[0]).toBe(0);
        expect(mapped.index.slice(1).every(index => index > 0)).toBe(true);
        expect(pixels[7]).toBe(255);
    });

    it("rejects real GIFs with wrong pixels, frame order, timing, count, loop and stale opaque residue", async () => {
        const baseline = await encode();
        const wrongPixels = await encode(sequence, [[red, blue], ...colors.slice(1)]);
        const wrongOrder = await encode(sequence, [colors[2], colors[1], colors[0]]);
        const missing = await encode({ ...sequence, frames: sequence.frames.slice(0, 2) }, colors.slice(0, 2));
        const wrongDelay = await encode(editGifSequence(sequence, { kind: "delay", id: sequence.frames[1].id, centiseconds: 0 }));
        const wrongLoop = await encode({ ...sequence, loop: gifLoop("infinite", "")! });
        const wrongCanvas = await encode({ ...sequence, width: 1, height: 2 });
        const stale = new Uint8Array(baseline.bytes.slice(0));
        const control = stale.findIndex((byte, index) => byte === 0x21 && stale[index + 1] === 0xf9 && index > 50);
        expect(control).toBeGreaterThan(50);
        stale[control + 3] = (stale[control + 3] & 1) | 4;
        const residue = new Blob([stale], { type: "image/gif" });
        const observed = await readGifOutputFacts(residue, inspectGif, composeGif);
        expect(observed.frames[2].pixels).not.toEqual(baseline.expected.frames[2].pixels);
        for (const blob of [wrongPixels.blob, wrongOrder.blob, missing.blob, wrongDelay.blob, wrongLoop.blob, wrongCanvas.blob, residue]) {
            const expected = { ...baseline.expected, byteLength: blob.size };
            const verified = await verifyImageOutput({ artifactId: "gif", sourceId: "source", blob, filename: "result.gif",
                expected, losses: [], signal: new AbortController().signal }, async candidate =>
                ({ ok: true, value: await readGifOutputFacts(candidate, inspectGif, composeGif) }));
            expect(verified).toMatchObject({ ok: false, code: "verification-failed" });
        }
    });

    it("enforces a hard stream budget even inside a single frame", async () => {
        const value = { ...sequence, width: 64, height: 64 };
        const encoder = openGifEncoder(value, 80);
        const rgba = Uint8Array.from(Array.from({ length: 4096 }, (_, i) => [i & 255, i >> 4, (i * 17) & 255, 255]).flat());
        await expect(encoder.write(rgba)).rejects.toBeInstanceOf(GifOutputLimit);
        expect(() => encoder.finish()).toThrow("Incomplete GIF");
    });
});

it("binds encoder packets and results to the current sequence, frame identity, settings and exact buffer", async () => {
    const identity = { id: 3, sourceId: sequence.sourceId, revision: sequence.revision };
    const frame = sequence.frames[0];
    const request = { ...identity, type: "frame", width: 2, height: 1, rgba: new ArrayBuffer(8), frame };
    expect(isGifEncodeStart({ ...identity, sequence, type: "start" })).toBe(true);
    expect(isGifEncodeStart({ ...identity, sequence, revision: 9, type: "start" })).toBe(false);
    expect(isGifEncodeStart({ ...identity, sequence: { ...sequence, maximumColors: 17 }, type: "start" })).toBe(false);
    expect(isGifEncodeFrame(request, identity, sequence, frame)).toBe(true);
    for (const wrong of [{ ...request, id: 4 }, { ...request, rgba: new ArrayBuffer(4) },
        { ...request, width: 1 }, { ...request, frame: { ...frame, centiseconds: 3 } },
        { ...request, frame: sequence.frames[1] }]) {
        expect(isGifEncodeFrame(wrong, identity, sequence, frame)).toBe(false);
    }
    const encoded = await encode();
    const response = { ...identity, type: "encoded", frameId: sequence.frames[2].id, ordinal: 2, ...encoded };
    expect(isGifEncodeResponse(response, identity, sequence, sequence.frames[2])).toBe(true);
    const excessive = { ...response, evidence: encoded.evidence.map(item => ({ ...item, colors: 32 })) };
    expect(isGifEncodeResponse(excessive, identity, { ...sequence, maximumColors: 16 }, sequence.frames[2])).toBe(false);
    expect(isGifEncodeResponse({ ...response, revision: 1 }, identity, sequence, sequence.frames[2])).toBe(false);
    expect(isGifEncodeResponse({ ...response, ordinal: 0 }, identity, sequence, sequence.frames[2])).toBe(false);
    expect(isGifEncodeResponse({ ...response, bytes: new ArrayBuffer(animationLimit.output + 1) }, identity, sequence, sequence.frames[2])).toBe(false);
});
