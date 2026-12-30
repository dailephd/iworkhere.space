
import { describe, expect, it, vi } from "vitest";
import { animationLimit, type AnimationLoop } from "./imageAnimation";
import { convertAnimationTiming, nativeAnimationLoop, targetAnimationLoop, validAnimationCycle, type EncodedDelay } from "./imageAnimationTiming";
import { inspectApng } from "./imageApng";
import { encodeApng, readApngScanlines } from "./imageApng.client";
import { inspectAnimatedWebp } from "./imageAnimatedWebp";
import { apngFixture, vp8AnimationFixture, vp8lAnimationFixture } from "./imageAnimationInterchange.testFixture";
import { sameDecodeIdentity, validDecodeIdentity } from "./imageAnimationDecode.workerType";
import { openNativeAnimation } from "./imageAnimationDecode.client";
import { verifyImageOutput, type NativeAnimationOutputFacts } from "./imageOutputVerification.client";

const apngDelay = (numerator: number, denominator: number): EncodedDelay => ({ format: "apng", numerator, denominator });
const gifDelay = (centiseconds: number): EncodedDelay => ({ format: "gif", centiseconds });
const webpDelay = (milliseconds: number): EncodedDelay => ({ format: "webp", milliseconds });
const single: AnimationLoop = { kind: "single", original: null };

describe("B4 T49–T51 APNG container and sample bounds", () => {
    it.each([false, true])("validates animation inventory with separate poster = %s", poster => {
        const result = inspectApng(apngFixture({ poster }), "source");
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        const { inventory, images } = result.value;
        expect(inventory.defaultImage).toBe(poster ? "poster" : "frame");
        expect(inventory.frames).toHaveLength(4);
        expect(images).toHaveLength(poster ? 5 : 4);
        expect(inventory.frames.map(frame => frame.delay)).toEqual([apngDelay(1, 3), apngDelay(0, 0), apngDelay(7, 100), apngDelay(7, 100)]);
        expect(inventory.frames.map(frame => [frame.rectangle.x, frame.disposal, frame.blend])).toEqual([
            [0, 0, "replace"], [1, 2, "transparent-over"], [2, 1, "replace"], [0, 0, "replace"],
        ]);
        expect(inventory.warnings).toEqual(["zero-delay"]);
    });

    it("qualifies RGB8 with an sRGB chunk and rejects an unqualified ancillary chunk or interlace", () => {
        expect(inspectApng(apngFixture({ rgb: true, ancillary: "sRGB" }), "source")).toMatchObject({ ok: true, value: { alpha: false } });
        expect(inspectApng(apngFixture({ ancillary: "iCCP" }), "source")).toMatchObject({ ok: false, code: "unsupported-representation" });
        expect(inspectApng(apngFixture({ interlace: 1 }), "source")).toMatchObject({ ok: false, code: "unsupported-representation" });
    });

    it("rejects CRC damage, a truncated end and frame-count disagreement", () => {
        const bytes = apngFixture();
        const altered = Buffer.from(bytes);
        altered[29] ^= 1;
        expect(inspectApng(altered, "source").ok).toBe(false);
        expect(inspectApng(bytes.subarray(0, -1), "source").ok).toBe(false);
        expect(inspectApng(apngFixture({ frameCount: 3 }), "source").ok).toBe(false);
        expect(inspectApng(apngFixture({ frameCount: 121 }), "source")).toMatchObject({ code: "resource-limit" });
        expect(inspectApng(apngFixture({ frameCount: 1 }), "source")).toMatchObject({ code: "unsupported-representation" });
    });

    it.each([{ extraScanline: true }, { filter: 5 }])("rejects decompression inconsistent with IHDR or fcTL", async change => {
        const admission = inspectApng(apngFixture(change), "source");
        expect(admission.ok).toBe(true);
        if (!admission.ok) return;
        expect(await readApngScanlines(admission.value.images.at(-1)!)).toBe(false);
    });

    it("reads exact unfiltered RGBA samples separately from the animation decoder", async () => {
        const result = inspectApng(apngFixture(), "source");
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        const pixels = new Uint8ClampedArray(12);
        expect(await readApngScanlines(result.value.images[0], pixels)).toBe(true);
        expect([...pixels]).toEqual([255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 0, 0]);
    });

    it("honors cancellation and rejects oversized output geometry before requesting a frame", async () => {
        const timing = convertAnimationTiming([gifDelay(1), gifDelay(2)], single, "apng");
        expect(timing.ok).toBe(true);
        if (!timing.ok) return;
        const reader = vi.fn();
        const signal = AbortSignal.abort();
        expect(await encodeApng({ width: 3, height: 1, timing, signal, frame: reader })).toMatchObject({ ok: false, code: "cancelled" });
        expect(await encodeApng({ width: animationLimit.axis + 1, height: 1, timing, signal, frame: reader })).toMatchObject({ ok: false, code: "resource-limit" });
        expect(reader).not.toHaveBeenCalled();
    });
});

describe("B4 T52–T53 and T65 WebP container and representations", () => {
    it("distinguishes VP8 without and with an ALPH chunk", () => {
        const result = inspectAnimatedWebp(vp8AnimationFixture, "source");
        expect(result).toMatchObject({ ok: true, value: { alpha: true, inventory: {
            width: 4, height: 1, encodedLoop: 2, frames: [
                { codec: "VP8", alpha: false, milliseconds: 17 }, { codec: "VP8", alpha: true, milliseconds: 0 },
            ],
        } } });
    });

    it("retains VP8L frame offsets, blend, disposal, source ordinal and exact timing", () => {
        const result = inspectAnimatedWebp(vp8lAnimationFixture, "source");
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.inventory.encodedLoop).toBe(0);
        expect(result.value.inventory.frames.map(frame => [frame.ordinal, frame.codec, frame.rectangle.x, frame.disposal, frame.blend, frame.delay])).toEqual([
            [0, "VP8L", 0, 0, "replace", webpDelay(13)], [1, "VP8L", 2, 1, "transparent-over", webpDelay(7)],
            [2, "VP8L", 0, 0, "replace", webpDelay(27)], [3, "VP8L", 2, 0, "replace", webpDelay(3)],
        ]);
    });

    it.each([
        ["RIFF extent", 4, 9], ["animation flag", 20, 16], ["background", 38, 255],
        ["frame outside canvas", 52, 8], ["reserved ANMF flag", 67, 8],
        ["embedded bitstream dimensions", 77, 8], ["ALPH reserved mode", 152, 3],
    ] as const)("rejects invalid or unqualified %s", (_label, at, value) => {
        const bytes = Buffer.from(vp8AnimationFixture);
        bytes[at] = value;
        expect(inspectAnimatedWebp(bytes, "source").ok).toBe(false);
    });
});

describe("B4 T55–T56 exact timing and normalized loops", () => {
    it("rounds half cases up exactly and interprets APNG denominator zero as one hundred", () => {
        expect(convertAnimationTiming([apngDelay(1, 200), apngDelay(2, 0)], single, "gif")).toEqual({
            ok: true, delays: [gifDelay(1), gifDelay(2)], loop: null, sourceMs: "25", targetMs: "30",
            maximumChangeMs: "5", totalChangeMs: "5", quantized: true,
        });
        expect(convertAnimationTiming([apngDelay(1, 2000), apngDelay(0, 1)], single, "webp")).toMatchObject({
            ok: true, delays: [webpDelay(1), webpDelay(0)], maximumChangeMs: "0.5", totalChangeMs: "0.5", loop: 1,
        });
    });

    it("reduces exact fractions and uses the finer representable denominator for equal error", () => {
        expect(convertAnimationTiming([apngDelay(2, 6), apngDelay(0, 0)], single, "apng")).toMatchObject({
            delays: [apngDelay(1, 3), apngDelay(0, 1)], quantized: false,
        });
        expect(convertAnimationTiming([webpDelay(100001), webpDelay(0)], single, "apng")).toMatchObject({
            delays: [apngDelay(10000, 100), apngDelay(0, 1)], maximumChangeMs: "1", quantized: true,
        });
    });

    it("checks exact source and target cycle bounds independently", () => {
        expect(validAnimationCycle([apngDelay(120, 1), apngDelay(1, 65_535)])).toBe(false);
        expect(convertAnimationTiming([webpDelay(119_995), webpDelay(5)], single, "gif")).toEqual({ ok: false, reason: "target-cycle" });
        expect(convertAnimationTiming([apngDelay(1, 65_535), apngDelay(1, 65_535)], single, "gif")).toMatchObject({ quantized: true });
    });

    it("accepts each maximum finite count and refuses the next higher count", () => {
        for (const [format, maximum, encoded] of [["gif", 65_536, 65_535], ["webp", 65_535, 65_535], ["apng", 0xffff_ffff, 0xffff_ffff]] as const) {
            expect(targetAnimationLoop(nativeAnimationLoop(maximum), format)).toBe(encoded);
            expect(targetAnimationLoop(nativeAnimationLoop(maximum + 1), format)).toBeUndefined();
            expect(targetAnimationLoop(nativeAnimationLoop(0), format)).toBe(0);
        }
    });
});

describe("B4 T54 and T64 worker identity and cancellation", () => {
    it("binds frames to both source and session and aborts a pending initialization before worker completion", async () => {
        const signal = new AbortController();
        const post = vi.fn();
        const terminate = vi.fn();
        vi.stubGlobal("Worker", class {
            postMessage = post;
            terminate = terminate;
        });
        try {
            const result = openNativeAnimation(new Blob([vp8lAnimationFixture]), "webp", "expected", signal.signal, "admit");
            expect(result.ok).toBe(true);
            if (!result.ok) return;
            const [request] = post.mock.calls[0];
            expect(validDecodeIdentity(request)).toBe(true);
            expect(sameDecodeIdentity(request, { ...request, sourceId: "other" })).toBe(false);
            expect(sameDecodeIdentity(request, { ...request, sessionId: "different" })).toBe(false);
            signal.abort();
            expect(await result.value.ready).toMatchObject({ ok: false, code: "cancelled" });
            expect(terminate).toHaveBeenCalledOnce();
        } finally { vi.unstubAllGlobals(); }
    });
});

describe("B4 T66 output is rejected when independent readback differs", () => {
    const frame = { delay: apngDelay(1, 3), disposal: 0, blend: "replace", pixels: "digest-frame-one", alpha: true };
    const other = { ...frame, delay: apngDelay(0, 1), pixels: "digest-frame-two", alpha: false };
    const blob = new Blob([apngFixture()], { type: "image/apng" });
    const expected: NativeAnimationOutputFacts = {
        kind: "native-animation", format: "apng", dimensions: { width: 3, height: 1 }, loop: 2, byteLength: blob.size,
        frames: [frame, other],
    };
    const request = { artifactId: "output", sourceId: "source", blob, filename: "output.apng", expected,
        losses: [], signal: new AbortController().signal };

    it("publishes a verified artifact only when facts match exactly", async () => {
        const verified = await verifyImageOutput(request, async () => ({ ok: true, value: expected }));
        expect(verified).toMatchObject({ ok: true, value: { blob, sourceId: "source" } });
    });

    const negative: [string, NativeAnimationOutputFacts][] = [
        ["loop", { ...expected, loop: 3 }],
        ["frame count", { ...expected, frames: [frame] }],
        ["frame order", { ...expected, frames: [other, frame] }],
        ["delay", { ...expected, frames: [{ ...frame, delay: apngDelay(2, 3) }, other] }],
        ["pixels", { ...expected, frames: [{ ...frame, pixels: "altered" }, other] }],
        ["alpha", { ...expected, frames: [{ ...frame, alpha: false }, other] }],
        ["blend", { ...expected, frames: [{ ...frame, blend: "transparent-over" }, other] }],
        ["container", { ...expected, format: "webp" }],
        ["length", { ...expected, byteLength: blob.size - 1 }],
    ];
    it.each(negative)("rejects altered %s", async (_label, facts) => {
        expect(await verifyImageOutput(request, async () => ({ ok: true, value: facts }))).toMatchObject({ ok: false, code: "verification-failed" });
    });
});
