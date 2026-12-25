import { describe, expect, it, vi } from "vitest";
import { verifyImageOutput, type ExpectedOutput, type OutputFacts, type OutputReadback, type VerifyRequest } from "./imageOutputVerification.client";
import type { ImageResult } from "./imageFormatCapabilities";

const raster = { kind: "still-raster", format: "png", dimensions: { width: 2, height: 1 } } as const;
const viewBox = [-2, -3, 20, 10] as const;
const trace = { kind: "vector-document", format: "svg", tracing: true, viewBox } as const;
const vector = { kind: "vector-document", format: "svg", pathCount: 2, viewBox, embeddedRaster: false } as const;
const icon = { kind: "image-collection", format: "ico", frames: [{ width: 16, height: 16 }, { width: 32, height: 32 }] } as const;
const archive = {
    kind: "archive", format: "zip",
    entries: [
        { name: "one.png", byteLength: 20, sha256: "a".repeat(64) },
        { name: "two.png", byteLength: 40, sha256: "b".repeat(64) },
    ],
} as const;
const verificationFailure = { ok: false, code: "verification-failed", detail: { stage: "verify" } };
const cancelled = { ok: false, code: "cancelled", detail: { stage: "verify" } };

function request(overrides: Partial<VerifyRequest> = {}): VerifyRequest {
    return {
        artifactId: "artifact", sourceId: "source", blob: new Blob(["contract-fixture"]), filename: "output.png",
        expected: raster, losses: [], signal: new AbortController().signal, ...overrides,
    };
}

function reading(facts: OutputFacts): OutputReadback {
    return async () => ({ ok: true, value: facts });
}

describe("I01-T05 verifies still raster output", () => {
    it("rejects bytes identified as JPEG even when the encoder labels the Blob PNG", async () => {
        const blob = new Blob([Uint8Array.of(0xff, 0xd8, 0xff)], { type: "image/png" });
        const readback: OutputReadback = async output => {
            const bytes = new Uint8Array(await output.arrayBuffer());
            if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw Error("Unexpected fixture bytes");
            return { ok: true, value: { ...raster, format: "jpeg" } };
        };
        expect(await verifyImageOutput(request({ blob }), readback)).toEqual(verificationFailure);
    });

    it("rejects transposed decoded dimensions and unexpected kinds", async () => {
        expect(await verifyImageOutput(request(), reading({ ...raster, dimensions: { width: 1, height: 2 } })))
            .toEqual(verificationFailure);
        expect(await verifyImageOutput(request(), reading(vector))).toEqual(verificationFailure);
    });

    it("rejects an empty Blob and an incorrect canonical filename before reading", async () => {
        const readback = vi.fn(reading(raster));
        expect(await verifyImageOutput(request({ blob: new Blob() }), readback)).toEqual(verificationFailure);
        expect(await verifyImageOutput(request({ filename: "output.jpg" }), readback)).toEqual(verificationFailure);
        expect(await verifyImageOutput(request({ filename: "output.jpeg", expected: { ...raster, format: "jpeg" } }), readback))
            .toEqual(verificationFailure);
        expect(readback).not.toHaveBeenCalled();
    });

    it("returns the same Blob and exact readback facts without allocating a URL", async () => {
        const blob = new Blob(["2x1"], { type: "application/octet-stream" });
        const input = request({ blob, itemId: "item", variantId: "variant", losses: ["metadata-removed"] });
        const readback = vi.fn<OutputReadback>(async output => {
            if (await output.text() !== "2x1") throw Error("Unexpected fixture bytes");
            return { ok: true, value: raster };
        });
        const createUrl = vi.spyOn(URL, "createObjectURL");
        try {
            const result = await verifyImageOutput(input, readback);
            expect(result).toEqual({
                ok: true,
                value: {
                    artifactId: "artifact", sourceId: "source", itemId: "item", variantId: "variant", blob,
                    filename: "output.png", format: "png", byteLength: 3, facts: raster, losses: ["metadata-removed"],
                },
            });
            if (!result.ok) throw Error("Expected the raster readback fixture to verify");
            expect(result.value.blob).toBe(blob);
            expect(readback.mock.lastCall?.[0]).toBe(blob);
            expect(readback.mock.lastCall?.[1]).toBe(input.signal);
            expect(createUrl).not.toHaveBeenCalled();
        } finally {
            createUrl.mockRestore();
        }
    });

    it.each([["jpeg", "jpg"], ["png", "png"], ["webp", "webp"], ["bmp", "bmp"], ["avif", "avif"]] as const)(
        "uses canonical %s extension %s", async (format, extension) => {
            const facts = { ...raster, format };
            expect(await verifyImageOutput(request({ filename: "result." + extension, expected: facts }), reading(facts)))
                .toMatchObject({ ok: true, value: { format } });
        },
    );
});

describe("I01-T06 verifies ordered outputs and trace facts", () => {
    it("verifies positive path count and exact finite viewBox including negative origin", async () => {
        const input = request({ filename: "output.svg", expected: trace });
        expect(await verifyImageOutput(input, reading(vector))).toMatchObject({ ok: true, value: { facts: vector } });
        for (const facts of [
            { ...vector, pathCount: 0 },
            { ...vector, pathCount: Infinity },
            { ...vector, embeddedRaster: true },
            { ...vector, viewBox: [-2, -3, 20, 11] },
            { ...vector, viewBox: [-2, -3, 20, Infinity] },
        ]) {
            expect(await verifyImageOutput(input, reading(facts as OutputFacts))).toEqual(verificationFailure);
        }
        for (const malformed of [[-2, -3, 0, 10], [-2, -3, 20, -10], [Infinity, -3, 20, 10]] as const) {
            expect(await verifyImageOutput(
                request({ filename: "output.svg", expected: { ...trace, viewBox: malformed } }),
                reading({ ...vector, viewBox: malformed }),
            )).toEqual(verificationFailure);
        }
    });

    it("verifies exact ICO frame dimensions and order and rejects malformed readback", async () => {
        const input = request({ filename: "output.ico", expected: icon });
        expect(await verifyImageOutput(input, reading(icon))).toMatchObject({ ok: true, value: { facts: icon } });
        for (const frames of [[], [icon.frames[0]], [icon.frames[1], icon.frames[0]], [icon.frames[0], { width: 32, height: 0 }]]) {
            expect(await verifyImageOutput(input, reading({ ...icon, frames }))).toEqual(verificationFailure);
        }
        expect(await verifyImageOutput(input, async () => ({ ok: false, code: "invalid-source" }))).toEqual(verificationFailure);
    });

    it("verifies exact archive member names, byte lengths, digests and order", async () => {
        const input = request({ filename: "output.zip", expected: archive });
        expect(await verifyImageOutput(input, reading(archive))).toMatchObject({ ok: true, value: { facts: archive } });
        const [first, second] = archive.entries;
        for (const entries of [
            [second, first], [first], [first, { ...second, name: "other.png" }],
            [first, { ...second, byteLength: 41 }], [first, { ...second, sha256: "c".repeat(64) }],
        ]) {
            expect(await verifyImageOutput(input, reading({ ...archive, entries }))).toEqual(verificationFailure);
        }
        const malformed = { ...archive, entries: [first, { ...second, sha256: second.sha256 + "\n" }] };
        expect(await verifyImageOutput(request({ filename: "output.zip", expected: malformed }), reading(malformed)))
            .toEqual(verificationFailure);
    });

    it.each([
        ["output.svg", trace, vector],
        ["output.ico", icon, icon],
        ["output.zip", archive, archive],
    ] satisfies [string, ExpectedOutput, OutputFacts][])("rejects noncanonical extensions for %s", async (_, expected, facts) => {
        const readback = vi.fn(reading(facts));
        expect(await verifyImageOutput(request({ filename: "output.png", expected }), readback)).toEqual(verificationFailure);
        expect(readback).not.toHaveBeenCalled();
    });
});

describe("I01-T07 output cancellation and exception handling", () => {
    it("skips the reader when already aborted", async () => {
        const controller = new AbortController();
        controller.abort();
        const readback = vi.fn(reading(raster));
        expect(await verifyImageOutput(request({ signal: controller.signal }), readback)).toEqual(cancelled);
        expect(readback).not.toHaveBeenCalled();
    });

    it("does not adopt a successful readback after cancellation", async () => {
        const controller = new AbortController();
        const completed = Promise.withResolvers<ImageResult<OutputFacts>>();
        const readback = vi.fn<OutputReadback>(() => completed.promise);
        const pending = verifyImageOutput(request({ signal: controller.signal }), readback);
        expect(readback).toHaveBeenCalledTimes(1);
        controller.abort();
        completed.resolve({ ok: true, value: raster });
        expect(await pending).toEqual(cancelled);
    });

    it("bounds reader errors and gives cancellation precedence over late rejection", async () => {
        const error = Error("private path and metadata");
        expect(await verifyImageOutput(request(), async () => { throw error; })).toEqual(verificationFailure);
        const controller = new AbortController();
        const completed = Promise.withResolvers<ImageResult<OutputFacts>>();
        const pending = verifyImageOutput(request({ signal: controller.signal }), () => completed.promise);
        controller.abort();
        completed.reject(error);
        expect(await pending).toEqual(cancelled);
    });
});
