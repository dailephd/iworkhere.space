import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import * as backgroundRemoval from "./backgroundRemoval";
import {
    executeBackgroundRemoval, loadAdmittedBackgroundRemovalEngine, serveBackgroundRemovalWorker,
    supportsBackgroundRemovalRuntime, type BackgroundRemovalTensor, type BackgroundRemovalWorkerDependencies,
} from "./backgroundRemoval.worker";
import type { BackgroundRemovalEditableReply, BackgroundRemovalTerminal, BackgroundRemovalWorkerReply } from "./backgroundRemoval.workerType";

const FIXTURE = "test/fixtures/background-removal/";
const envelope = backgroundRemoval.BACKGROUND_REMOVAL_ENVELOPE;
const policy = backgroundRemoval.BACKGROUND_REMOVAL_MASK_POLICY;
function source(name = "translucent-low-alpha.png") {
    return new File([readFileSync(FIXTURE + name)], "private-name-canary.png");
}

function tensor(max = 1, min = 0): BackgroundRemovalTensor {
    const data = new Float32Array(102_400).fill(max);
    data[0] = min;
    return { type: "float32", dims: [1, 1, 320, 320], data, dispose: vi.fn() };
}
function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(settle => { resolve = settle });
    return { promise, resolve };
}

function setup(model = tensor(), width = 2, height = 2) {
    const phase = vi.fn<(reply: BackgroundRemovalWorkerReply) => void>();
    const output = Uint8ClampedArray.of(17, 19, 23, 0, 101, 203, 251, 1, 66, 78, 29, 128, 11, 12, 13, 255);
    const bitmap = { width, height, close: vi.fn() };
    const ctx = (data: Uint8ClampedArray) => ({
        imageSmoothingEnabled: false, imageSmoothingQuality: "low",
        drawImage: vi.fn(), getImageData: vi.fn(() => ({ data })),
    });
    const contexts = [
        ctx(width === 2 && height === 2 ? output : new Uint8ClampedArray(width * height * 4)),
        ctx(new Uint8ClampedArray(409_600)),
    ];
    const canvases = [{ width, height, getContext: vi.fn(() => contexts[0]) },
        { width: 320, height: 320, getContext: vi.fn(() => contexts[1]) }];
    let canvasIndex = 0;
    const infer = vi.fn(async () => model);
    const release = vi.fn(async () => undefined);
    const createSession = vi.fn(async () => ({ infer, release }));
    const decode = vi.fn(async () => bitmap as unknown as ImageBitmap);
    const createCanvas = vi.fn(() => canvases[canvasIndex++] as unknown as OffscreenCanvas);
    const loadEngine = vi.fn<BackgroundRemovalWorkerDependencies["loadEngine"]>(async () => ({ createSession }));
    const makeDeflate = vi.fn<BackgroundRemovalWorkerDependencies["makeDeflate"]>(() => new CompressionStream("deflate"));
    const dependencies = { decode, createCanvas, loadEngine, makeDeflate, post: phase };
    return {
        dependencies, phase, model, output, bitmap, contexts, canvases, infer, release, createSession, decode, createCanvas, loadEngine, makeDeflate,
        run: (signal = new AbortController().signal, file = source(), envelopeOverride = envelope) =>
            executeBackgroundRemoval({ id: 9, type: "run", source: file }, dependencies, envelopeOverride, policy, signal),
    };
}

function pngPixels(data: Buffer) {
    const payload: Buffer[] = [];
    for (let at = 8; at < data.length;) {
        const size = data.readUInt32BE(at);
        if (data.toString("ascii", at + 4, at + 8) === "IDAT") payload.push(data.subarray(at + 8, at + 8 + size));
        at += size + 12;
    }
    return [...inflateSync(Buffer.concat(payload))];
}

describe("background removal worker raster, cleanup and protocol", () => {
    it("attests cleanup before transferring unmodified RGBA and unmultiplied mask", async () => {
        const f = setup();
        const terminal = deferred<BackgroundRemovalEditableReply>();
        const receive = serveBackgroundRemovalWorker({ ...f.dependencies, post(reply, transfer) {
            if (reply.type !== "editable-result") return;
            expect(f.release).toHaveBeenCalledOnce();
            expect(f.model.dispose).toHaveBeenCalledOnce();
            expect(transfer).toEqual([reply.sourceRgba.buffer, reply.baseMask.buffer]);
            const moved = structuredClone(reply, { transfer });
            expect(reply.sourceRgba.byteLength).toBe(0);
            expect(reply.baseMask.byteLength).toBe(0);
            terminal.resolve(moved);
        } }, envelope, policy);
        receive({ type: "run-editable", id: 2, source: source(), sourceId: "photo" });
        expect(await terminal.promise).toMatchObject({
            type: "editable-result", id: 2, sourceId: "photo", width: 2, height: 2,
            sourceRgba: Uint8ClampedArray.of(17, 19, 23, 0, 101, 203, 251, 1, 66, 78, 29, 128, 11, 12, 13, 255),
            baseMask: new Uint8Array(4).fill(255), cleanupAttested: true,
        });
        expect(f.makeDeflate).not.toHaveBeenCalled();
    });
    it("C-T09-01 C-T02-06 uses source and high-quality input canvases, exact RGBA and release before terminal", async () => {
        const f = setup();
        const result = await f.run();
        expect(result).toMatchObject({ type: "result", width: 2, height: 2, cleanupAttested: true });
        if (result.type !== "result") return;
        expect(pngPixels(Buffer.from(await result.png.arrayBuffer()))).toEqual([0, 17, 19, 23, 0, 101, 203, 251, 1, 0, 66, 78, 29, 128, 11, 12, 13, 255]);
        expect(f.phase.mock.calls.map(([packet]) => packet)).toEqual(["decode", "initialize", "infer", "encode"].map(phase => ({ id: 9, type: "phase", phase })));
        expect(f.bitmap.close).toHaveBeenCalledOnce();
        expect(f.createCanvas.mock.calls).toEqual([[2, 2], [320, 320]]);
        expect(f.contexts[1].imageSmoothingQuality).toBe("high");
        expect(f.contexts[1].imageSmoothingEnabled).toBe(true);
        expect(f.contexts[1].drawImage).toHaveBeenCalledWith(f.bitmap, 0, 0, 320, 320);
        expect(f.canvases.map(canvas => [canvas.width, canvas.height])).toEqual([[0, 0], [0, 0]]);
        expect(f.model.dispose).toHaveBeenCalledOnce();
        expect(f.release).toHaveBeenCalledOnce();
    });
    it.each([["opaque.webp", 4, 3], ["jpeg-orientation-6.jpg", 2, 3]])("C-T02-06 dimensions %s preserve P1 network tensor", async (name, w, h) => {
        const f = setup(tensor(), w, h);
        expect((await f.run(undefined, source(name))).type).toBe("result");
        expect(f.contexts[1].drawImage).toHaveBeenCalledWith(f.bitmap, 0, 0, 320, 320);
    });
    it("C-T02-07 C-T02-08 C-R1-T03 refuses decode, bitmap and readback faults before loading engine", async () => {
        for (const fault of ["decode", "zero", "area", "missing-context", "read", "data-class", "data-length", "model-canvas"]) {
            const f = setup();
            if (fault === "decode") f.decode.mockRejectedValueOnce(new Error("private"));
            if (fault === "zero") f.bitmap.width = 0;
            if (fault === "area") { f.bitmap.width = 4000; f.bitmap.height = 3001 }
            if (fault === "missing-context") f.canvases[0].getContext.mockReturnValueOnce(null as never);
            if (fault === "read") f.contexts[0].getImageData.mockImplementationOnce(() => { throw new Error("private") });
            if (fault === "data-class") f.contexts[0].getImageData.mockReturnValueOnce({ data: new Uint8Array(16) as unknown as Uint8ClampedArray });
            if (fault === "data-length") f.contexts[0].getImageData.mockReturnValueOnce({ data: new Uint8ClampedArray(15) });
            if (fault === "model-canvas") f.contexts[1].getImageData.mockReturnValueOnce({ data: new Uint8ClampedArray(1) });
            const result = await f.run();
            expect(result).toMatchObject({ type: "failed", cleanupAttested: true });
            expect(f.loadEngine).not.toHaveBeenCalled();
            expect(f.bitmap.close).toHaveBeenCalledTimes(fault === "decode" ? 0 : 1);
        }
    });
    it("C-T09-02 C-T09-03 distinguishes invalid masked inputs from successful no-object", async () => {
        const invalid = [
            { ...tensor(), type: "float64" }, { ...tensor(), dims: [1, 1, 319, 320] },
            { ...tensor(), data: new Float32Array(102_400).fill(NaN) },
        ];
        for (const mask of invalid) {
            const f = setup(mask);
            expect(await f.run()).toMatchObject({ type: "failed", code: "mask-invalid" });
            expect(f.makeDeflate).not.toHaveBeenCalled();
            expect(f.release).toHaveBeenCalledOnce();
            expect(mask.dispose).toHaveBeenCalledOnce();
        }
        for (const mask of [tensor(0.058, 0.001), tensor(0.5, 0.5)]) {
            const f = setup(mask);
            expect(await f.run()).toMatchObject({ type: "no-object" });
            expect(f.makeDeflate).not.toHaveBeenCalled();
            expect(f.release).toHaveBeenCalledOnce();
        }
        const f = setup();
        f.infer.mockRejectedValueOnce(new Error("C_PRIVATE_MODEL_DIAGNOSTIC"));
        expect(await f.run()).toEqual({ id: 9, type: "failed", code: "infer", cleanupAttested: true });
        expect(f.release).toHaveBeenCalledOnce();
    });
    it("C-T09-04 C-T09-05 encoder and every cleanup fault suppress output and attempt remaining teardown", async () => {
        const encoder = setup();
        encoder.makeDeflate.mockImplementationOnce(() => { throw new Error("codec") });
        expect(await encoder.run()).toMatchObject({ type: "failed", code: "encode", cleanupAttested: true });
        const bounded = setup();
        expect(await bounded.run(undefined, source(), { ...envelope, maxOutputBytes: 58 }))
            .toMatchObject({ type: "failed", code: "output-limit", cleanupAttested: true });
        const empty = setup();
        empty.makeDeflate.mockImplementationOnce(() => ({
            readable: new ReadableStream({ start(controller) { controller.close() } }),
            writable: new WritableStream(),
        }));
        expect(await empty.run()).toMatchObject({ type: "failed", code: "encode", cleanupAttested: true });
        const corrupt = setup();
        const verifier = vi.spyOn(backgroundRemoval, "verifyBackgroundRemovalPng").mockResolvedValueOnce({
            kind: "failure", code: "output-invalid",
        });
        try {
            expect(await corrupt.run()).toMatchObject({ type: "failed", code: "output-invalid", cleanupAttested: true });
            expect(verifier).toHaveBeenCalledOnce();
        } finally {
            verifier.mockRestore();
        }
        for (const [dispose, release] of [[true, false], [false, true], [true, true]]) {
            const f = setup();
            if (dispose) vi.mocked(f.model.dispose).mockImplementationOnce(() => { throw new Error("dispose") });
            if (release) f.release.mockRejectedValueOnce(new Error("release"));
            expect(await f.run()).toEqual({ id: 9, type: "failed", code: "cleanup", cleanupAttested: false });
            expect(f.model.dispose).toHaveBeenCalledOnce();
            expect(f.release).toHaveBeenCalledOnce();
        }
    });
    it.each(["initialize", "infer", "encode"] as const)("C-T09-06 C-R1-T15 cancels %s and attests only after cleanup", async where => {
        const f = setup();
        const controller = new AbortController();
        const reached = deferred<void>();
        const resume = deferred<void>();
        if (where === "initialize") {
            f.createSession.mockImplementation(async () => {
                reached.resolve();
                await resume.promise;
                return { infer: f.infer, release: f.release };
            });
        } else if (where === "infer") {
            f.infer.mockImplementation(async () => {
                reached.resolve();
                await resume.promise;
                return f.model;
            });
        } else {
            f.makeDeflate.mockImplementationOnce(() => ({
                readable: new ReadableStream(),
                writable: new WritableStream({ write() { reached.resolve(); return resume.promise } }),
            }));
        }
        const task = f.run(controller.signal);
        await reached.promise;
        controller.abort();
        expect(f.release).not.toHaveBeenCalled();
        resume.resolve();
        expect(await task).toEqual({ id: 9, type: "drained", cleanupAttested: true });
        expect(f.release).toHaveBeenCalledOnce();
        if (where !== "encode") expect(f.makeDeflate).not.toHaveBeenCalled();
    });
    it("C-T09-07 refuses duplicate and foreign requests without affecting active resources", async () => {
        const f = setup();
        const inferred = deferred<void>();
        const mask = deferred<BackgroundRemovalTensor>();
        const terminal = deferred<BackgroundRemovalTerminal>();
        f.infer.mockImplementationOnce(() => { inferred.resolve(); return mask.promise });
        f.phase.mockImplementation(value => { if (value.type !== "phase") terminal.resolve(value) });
        const receive = serveBackgroundRemovalWorker(f.dependencies, envelope, policy);
        const request = { id: 1, type: "run", source: source() };
        receive(request);
        await inferred.promise;
        receive(request);
        receive({ ...request, id: 2 });
        receive({ type: "cancel", id: 2 });
        mask.resolve(f.model);
        expect(await terminal.promise).toMatchObject({ type: "result", id: 1 });
        expect(f.createSession).toHaveBeenCalledOnce();
    });
    it("C-T09-08 refuses malformed first own ID and ignores uncorrelatable input", () => {
        const f = setup();
        const receive = serveBackgroundRemovalWorker(f.dependencies, envelope, policy);
        receive({ type: "unknown" });
        expect(f.phase).not.toHaveBeenCalled();
        receive({ id: 7, type: "run", source: source(), params: "canary" });
        expect(f.phase).toHaveBeenCalledExactlyOnceWith({ id: 7, type: "failed", code: "protocol", cleanupAttested: true });
        receive({ id: 8, type: "run", source: source() });
        expect(f.decode).not.toHaveBeenCalled();
    });
    it("C-T08-08 refuses invalid policy without decode, engine or encode", async () => {
        for (const invalid of [NaN, -1, 1.1]) {
            const f = setup();
            const result = await executeBackgroundRemoval({ id: 1, type: "run", source: source() }, f.dependencies, envelope,
                { ...policy, minimumRawMaximum: invalid }, new AbortController().signal);
            expect(result).toMatchObject({ type: "failed", code: "unsupported-runtime" });
            expect(f.decode).not.toHaveBeenCalled();
            expect(f.loadEngine).not.toHaveBeenCalled();
        }
    });
});

const ORIGIN = "https://local.example";
const BASE = ORIGIN + "/vendor/npm/onnxruntime-web@1.31.1/dist/";
const MODEL = ORIGIN + "/vendor/assets/u2netp/rembg-v0.0.0/u2netp.onnx";
const MODEL_BYTES = 4_574_861;
const validDigest = "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8";

function runtime() {
    const output = tensor();
    const input = tensor();
    const constructorSpy = vi.fn();
    const run = vi.fn(async () => ({ "1959": output }));
    const release = vi.fn(async () => undefined);
    const session = {
        inputNames: ["input.1"], outputNames: ["1959", "other"],
        inputMetadata: [{ name: "input.1", isTensor: true, type: "float32", shape: [1, 3, 320, 320] }],
        outputMetadata: [{ name: "1959", isTensor: true, type: "float32", shape: [1, 1, 320, 320] }],
        run, release,
    };
    const create = vi.fn(async () => session);
    const environment = { wasm: { numThreads: 8, proxy: true, wasmPaths: { mjs: "", wasm: "" } },
        versions: { web: "1.31.1" }, logLevel: "debug" };
    const ort = {
        env: environment, InferenceSession: { create },
        Tensor: class {
            readonly type = input.type;
            readonly dims = input.dims;
            readonly data = input.data;
            dispose = input.dispose;
            constructor(...options: unknown[]) { constructorSpy(...options) }
        },
    };
    const fetchAsset = vi.fn<typeof fetch>(async () => new Response(new Uint8Array(MODEL_BYTES)));
    const importOrt = vi.fn(async () => ort);
    const sha256 = vi.fn(async () => validDigest);
    const deps = { importOrt, fetchAsset, sha256 };
    return { output, input, constructorSpy, session, create, environment, fetchAsset, importOrt, sha256, deps };
}

describe("Pinned ORT asset adapter", () => {
    it("C-T08-01 fixes exact same-origin files, one-thread runtime, bounded model and tensor arguments", async () => {
        const fake = runtime();
        const abort = new AbortController().signal;
        const engine = await loadAdmittedBackgroundRemovalEngine(ORIGIN, fake.deps);
        expect(fake.importOrt).toHaveBeenCalledExactlyOnceWith(BASE + "ort.wasm.min.mjs");
        expect(fake.environment).toMatchObject({ logLevel: "warning", wasm: { numThreads: 1, proxy: false, wasmPaths: {
            mjs: BASE + "ort-wasm-simd-threaded.mjs", wasm: BASE + "ort-wasm-simd-threaded.wasm",
        } } });
        const session = await engine.createSession(abort);
        expect(fake.fetchAsset).toHaveBeenCalledExactlyOnceWith(MODEL, { method: "GET", mode: "same-origin", redirect: "error", signal: abort });
        expect(fake.create).toHaveBeenCalledExactlyOnceWith(expect.any(Uint8Array), { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
        expect(fake.create.mock.calls[0] as unknown[]).toEqual([expect.objectContaining({ byteLength: MODEL_BYTES }),
            { executionProviders: ["wasm"], graphOptimizationLevel: "all" }]);
        const channels = new Float32Array(307_200);
        expect(await session.infer(channels, abort)).toBe(fake.output);
        expect(fake.constructorSpy).toHaveBeenCalledExactlyOnceWith("float32", channels, [1, 3, 320, 320]);
        expect(fake.session.run).toHaveBeenCalledExactlyOnceWith({ "input.1": expect.objectContaining({ type: "float32" }) }, ["1959"]);
        expect(fake.input.dispose).toHaveBeenCalledOnce();
        expect(fake.output.dispose).not.toHaveBeenCalled();
        await session.release();
        expect(fake.session.release).toHaveBeenCalledOnce();
    });
    it("C-T08-02 C-T08-03 refuses missing runtime and unsafe origin/path overrides before initiating session", async () => {
        expect(supportsBackgroundRemovalRuntime()).toBe(true);
        vi.stubGlobal("WebAssembly", undefined);
        try { expect(supportsBackgroundRemovalRuntime()).toBe(false) } finally { vi.unstubAllGlobals() }
        const fake = runtime();
        for (const origin of ["//foreign.test", "https://local.example/unexpected", "file:///bad", "https://user@local.example", ""]) {
            await expect(loadAdmittedBackgroundRemovalEngine(origin, fake.deps)).rejects.toThrow();
        }
        expect(fake.importOrt).not.toHaveBeenCalled();
        fake.importOrt.mockRejectedValueOnce(new Error("missing JS"));
        await expect(loadAdmittedBackgroundRemovalEngine(ORIGIN, fake.deps)).rejects.toMatchObject({ code: "runtime-load" });
        expect(fake.fetchAsset).not.toHaveBeenCalled();
    });
    it("C-T08-04 C-T08-05 refuses transport and integrity faults, cancels stalled and overflowing reads", async () => {
        const invalid = [
            [() => new Response(null, { status: 404 }), "model-fetch"],
            [() => Response.redirect(MODEL), "model-fetch"],
            [() => new Response(null), "model-fetch"],
            [() => { throw new Error("network") }, "model-fetch"],
            [() => new Response(new ReadableStream({
                start(controller) { controller.enqueue(Uint8Array.of(1)) },
                pull(controller) { controller.error(new Error("interrupted model body")) },
            })), "model-fetch"],
            [() => new Response(new Uint8Array(MODEL_BYTES - 1)), "model-integrity"],
            [() => new Response("x", { headers: { "content-length": String(MODEL_BYTES + 1) } }), "model-integrity"],
            [() => new Response(new Uint8Array(MODEL_BYTES + 1)), "model-integrity"],
        ] as const;
        for (const [response, code] of invalid) {
            const fake = runtime();
            fake.fetchAsset.mockImplementationOnce(async () => response());
            const engine = await loadAdmittedBackgroundRemovalEngine(ORIGIN, fake.deps);
            await expect(engine.createSession(new AbortController().signal)).rejects.toMatchObject({ code });
            expect(fake.create).not.toHaveBeenCalled();
        }
        const wrongHash = runtime();
        wrongHash.sha256.mockResolvedValueOnce("0".repeat(64));
        await expect((await loadAdmittedBackgroundRemovalEngine(ORIGIN, wrongHash.deps)).createSession(new AbortController().signal))
            .rejects.toMatchObject({ code: "model-integrity" });
        const stalled = runtime();
        const reading = deferred<void>();
        const cancel = vi.fn();
        stalled.fetchAsset.mockResolvedValueOnce(new Response(new ReadableStream({ pull() { reading.resolve() }, cancel })));
        const abort = new AbortController();
        const engine = await loadAdmittedBackgroundRemovalEngine(ORIGIN, stalled.deps);
        const promise = engine.createSession(abort.signal);
        await reading.promise;
        await Promise.resolve();
        abort.abort();
        await expect(promise).rejects.toMatchObject({ code: "model-fetch" });
        expect(cancel).toHaveBeenCalledOnce();
    });
    it("C-T08-06 C-T08-07 C-SUP-04 verifies version and all primary input/output metadata, always releases refused sessions", async () => {
        const different = runtime();
        different.environment.versions.web = "1.31.2";
        await expect(loadAdmittedBackgroundRemovalEngine(ORIGIN, different.deps)).rejects.toMatchObject({ code: "model-interface" });
        for (const variant of ["input-name", "input-type", "input-shape", "output-name", "output-type", "output-shape", "output-missing"]) {
            const fake = runtime();
            if (variant === "input-name") fake.session.inputNames[0] = "alien";
            if (variant === "input-type") fake.session.inputMetadata[0].type = "uint8";
            if (variant === "input-shape") fake.session.inputMetadata[0].shape[1] = 4;
            if (variant === "output-name") fake.session.outputNames[0] = "alien";
            if (variant === "output-type") fake.session.outputMetadata[0].type = "uint8";
            if (variant === "output-shape") fake.session.outputMetadata[0].shape[3] = 319;
            if (variant === "output-missing") fake.session.outputMetadata = [];
            const engine = await loadAdmittedBackgroundRemovalEngine(ORIGIN, fake.deps);
            await expect(engine.createSession(new AbortController().signal)).rejects.toMatchObject({ code: "model-interface" });
            expect(fake.session.release).toHaveBeenCalledOnce();
            expect(fake.session.run).not.toHaveBeenCalled();
        }
        const absentWasm = runtime();
        absentWasm.create.mockRejectedValueOnce(new Error("canary wasm"));
        const f = setup();
        f.loadEngine.mockResolvedValueOnce(await loadAdmittedBackgroundRemovalEngine(ORIGIN, absentWasm.deps));
        expect(await f.run()).toEqual({ id: 9, type: "failed", code: "initialize", cleanupAttested: true });
    });
    it("C-T09-02 C-SUP-05 disposes native input on absent result and ignores vendor diagnostic strings", async () => {
        const fake = runtime();
        fake.session.run.mockResolvedValueOnce({} as never);
        const engine = await loadAdmittedBackgroundRemovalEngine(ORIGIN, fake.deps);
        const f = setup();
        f.loadEngine.mockResolvedValueOnce(engine);
        expect(await f.run()).toEqual({ id: 9, type: "failed", code: "mask-invalid", cleanupAttested: true });
        expect(fake.input.dispose).toHaveBeenCalledOnce();
        expect(fake.session.release).toHaveBeenCalledOnce();
    });
});
