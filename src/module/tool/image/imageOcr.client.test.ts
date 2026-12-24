import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
    inspectOcrSource, prepareOcrImage, resolveOcrAssetPaths, startOcrOperation, type OcrExecutionOption, type OcrSource,
} from "./imageOcr.client";
import type { OcrRequest } from "./imageOcr.workerType";
import type { OcrFailureCode } from "./imageOcr";

const ORIGIN = "https://example.test";
const PIN = {
    workerPath: "/vendor/npm/tesseract.js@6.0.1/dist/worker.min.js",
    corePath: "/vendor/npm/tesseract.js-core@6.1.2/tesseract-core-simd-lstm.wasm.js",
    langPath: "/vendor/assets/tessdata_fast/4.1.0",
};
const JPEG = Uint8Array.of(255, 216, 1);
const PNG = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 241);
const WEBP = Uint8Array.from(Buffer.from("RIFF0000WEBP"));
const CANARY = "B_FILE_CANARY B_TEXT_CANARY https://secrets.invalid";
const sourceFile = () => new File([JPEG], "chosen.jpg");
const originalFile = (name: string, alternativeName = name) => new File(
    [Uint8Array.from(readFileSync(new URL("../../../../test/fixtures/image-ocr/" + name, import.meta.url)))], alternativeName,
);
const pngBlob = () => new Blob([PNG], { type: "image/png" });
const abort = () => new AbortController();

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(callback => { resolve = callback; });
    return { promise, resolve };
}

class Canvas {
    readonly widthAtStart: number;
    readonly heightAtStart: number;
    readonly context = { fillStyle: "", fillRect: vi.fn(), globalCompositeOperation: "", drawImage: vi.fn(),
        imageSmoothingEnabled: false, imageSmoothingQuality: "" };
    width: number;
    height: number;
    getContext = vi.fn((): typeof this.context | null => this.context);
    convertToBlob = vi.fn(async () => pngBlob());

    constructor(width: number, height: number) {
        this.widthAtStart = this.width = width;
        this.heightAtStart = this.height = height;
    }
}

const bitmap = (width = 20, height = 10) => ({ width, height, close: vi.fn() });

class NativeWorker {
    onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
    onerror: ((event: { preventDefault(): void; message: string }) => void) | null = null;
    onmessageerror: (() => void) | null = null;
    readonly sent: OcrRequest[] = [];
    postMessage = vi.fn((packet: OcrRequest, transfer: ArrayBuffer[] = []) => {
        this.sent.push(structuredClone(packet, { transfer }));
    });
    terminate = vi.fn();

    current() { return this.sent.at(-1)!; }

    reply(status: string, data?: unknown, change: Record<string, unknown> = {}) {
        const { workerId, jobId, action } = this.current();
        this.onmessage?.(new MessageEvent("message", { data: { workerId, jobId, action, status, data, ...change } }));
    }
}

let clock = 0;
const decoder = vi.fn<() => Promise<ReturnType<typeof bitmap>>>();
const canvasFactory = vi.fn(function(width: number, height: number) { return new Canvas(width, height); });
const workerFactory = vi.fn(function() { return new NativeWorker(); });
const validate = vi.fn(() => true);

beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    decoder.mockImplementation(async () => bitmap());
    validate.mockReturnValue(true);
    vi.stubGlobal("createImageBitmap", decoder);
    vi.stubGlobal("OffscreenCanvas", canvasFactory);
    vi.stubGlobal("Worker", workerFactory);
    vi.stubGlobal("WebAssembly", { validate });
    vi.stubGlobal("location", { origin: ORIGIN });
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function select(file: File, signal: AbortSignal = abort().signal) {
    return inspectOcrSource(file, signal);
}

function prepare(width = 20, height = 10, file = sourceFile(), signal = abort().signal) {
    return prepareOcrImage({ file, format: "jpeg", width, height }, signal);
}

function start(override: Partial<OcrExecutionOption> = {}, candidate?: typeof PIN) {
    const source: OcrSource = { file: sourceFile(), format: "jpeg", width: 20, height: 10 };
    const onProgress = vi.fn();
    const onPreparation = vi.fn();
    const onPhase = vi.fn();
    const execution = startOcrOperation({ source, onProgress, onPreparation, onPhase, ...override }, candidate);
    return { execution, onProgress, onPreparation, onPhase };
}

async function started(override?: Partial<OcrExecutionOption>) {
    const attempt = start(override);
    await attempt.execution.released;
    const worker = workerFactory.mock.results.at(-1)?.value as NativeWorker;
    expect(worker.current().action).toBe("load");
    return { ...attempt, worker };
}

function readyForRecognition(worker: NativeWorker) {
    worker.reply("resolve", { loaded: true });
    worker.reply("resolve", "eng");
    worker.reply("resolve", undefined);
    expect(worker.sent.map(value => value.action)).toEqual(["load", "loadLanguage", "initialize", "recognize"]);
}

function tick(time: number) {
    const elapsed = time - clock;
    clock = time;
    vi.advanceTimersByTime(elapsed);
}

function stopped(worker: NativeWorker) {
    expect(worker.terminate).toHaveBeenCalledTimes(1);
    expect(worker.onmessage).toBeNull();
    expect(worker.onerror).toBeNull();
    expect(worker.onmessageerror).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
}

it.each([
    ["B-T01-01", "jpeg", 20, 10, () => new File([JPEG, new Uint8Array(1021)], "head.jpg")],
    ["B-T01-02", "png", 1700, 420, () => originalFile("B01.png")],
    ["B-T01-03", "webp", 7, 5, () => new File([WEBP], "head.webp")],
    ["B-T01-04 misleading MIME", "png", 20, 10, () => new File([PNG], "wrong.jpg", { type: "text/plain" })],
    ["B-T01-04 empty MIME", "jpeg", 20, 10, sourceFile],
] as const)("%s selects actual %s at %i × %i", async (_id, format, width, height, makeFile) => {
    const file = makeFile();
    const slice = vi.spyOn(file, "slice");
    const fullRead = vi.spyOn(file, "arrayBuffer");
    const resource = bitmap(width, height);
    decoder.mockResolvedValueOnce(resource);
    expect(await select(file)).toEqual({ kind: "ready", source: { file, format, width, height } });
    expect(slice.mock.calls).toEqual([[0, 12]]);
    expect(decoder.mock.calls).toEqual([[file]]);
    expect(fullRead).not.toHaveBeenCalled();
    expect(workerFactory).not.toHaveBeenCalled();
    expect(canvasFactory).not.toHaveBeenCalled();
    expect(resource.close).toHaveBeenCalledTimes(1);
});

it.each([
    ["B-T01-05", 0, "empty"], ["B-T01-06", 26_214_401, "byte-limit"], ["B-SUP-08", NaN, "empty"],
] as const)("%s refuses %s bytes before any File read", async (_id, size, code) => {
    const file = size === 0 ? originalFile("B07d.png") : sourceFile();
    Object.defineProperty(file, "size", { value: size });
    const slice = vi.spyOn(file, "slice");
    expect(await select(file)).toEqual({ kind: "failed", code });
    expect(slice).not.toHaveBeenCalled();
    expect(decoder).not.toHaveBeenCalled();
    expect(workerFactory).not.toHaveBeenCalled();
});

it.each([26_214_399, 26_214_400])("B-T01-07 accepts source size %i without a full read", async size => {
    const file = sourceFile();
    Object.defineProperty(file, "size", { value: size });
    decoder.mockResolvedValueOnce(bitmap(1, 1));
    expect(await select(file)).toEqual({ kind: "ready", source: { file, format: "jpeg", width: 1, height: 1 } });
    expect(workerFactory).not.toHaveBeenCalled();
});

it.each([
    ["B-T01-08", () => originalFile("B07c.svg", "looks-like.png")],
    ["B-T01-11", () => new File([Uint8Array.of(255)], "short.jpg")],
])("%s rejects the incomplete or unsupported signature", async (_id, file) => {
    expect(await select(file())).toEqual({ kind: "failed", code: "signature" });
    expect(decoder).not.toHaveBeenCalled();
    expect(workerFactory).not.toHaveBeenCalled();
});

it.each(["B07a.png", "B07b.png"])("B-T01-09 handles decoder rejection of signature-valid %s", async name => {
    decoder.mockRejectedValueOnce(new Error(CANARY));
    expect(await select(originalFile(name))).toEqual({ kind: "failed", code: "decode" });
    expect(decoder).toHaveBeenCalledOnce();
    expect(workerFactory).not.toHaveBeenCalled();
});

it("B-T01-10 maps an unreadable header to fixed signature feedback", async () => {
    const file = sourceFile();
    const head = new Blob();
    vi.spyOn(head, "arrayBuffer").mockRejectedValueOnce(new Error(CANARY));
    vi.spyOn(file, "slice").mockReturnValueOnce(head);
    expect(await select(file)).toEqual({ kind: "failed", code: "signature" });
    expect(decoder).not.toHaveBeenCalled();
    expect(workerFactory).not.toHaveBeenCalled();
});

it.each([
    ["B-T01-15", 6000, 5001, "pixel-limit"], ["B-T01-16", 0, 20, "invalid-dimensions"],
])("%s closes decoded bitmap with invalid %i × %i", async (_id, width, height, code) => {
    const nativeBitmap = bitmap(Number(width), Number(height));
    decoder.mockResolvedValueOnce(nativeBitmap);
    expect(await select(sourceFile())).toEqual({ kind: "failed", code });
    expect(nativeBitmap.close).toHaveBeenCalledOnce();
    expect(canvasFactory).not.toHaveBeenCalled();
    expect(workerFactory).not.toHaveBeenCalled();
});

it.each([
    ["B-T02-06", 2, 2, 2, 2, false], ["B-T02-07", 3000, 5000, 1500, 2500, true],
] as const)("%s white-composites browser-oriented image %i × %i at %i × %i",
    async (_id, width, height, targetWidth, targetHeight, reduced) => {
        const file = sourceFile();
        const pixel = bitmap(width, height);
        const rgba = [[0, 0, 0, 0], [200, 0, 0, 128], [0, 0, 0, 255], [255, 255, 255, 255]];
        Object.assign(pixel, { rgba });
        const surface = new Canvas(targetWidth, targetHeight);
        surface.context.drawImage.mockImplementation(() => {
            expect(surface.context.fillStyle).toBe("#fff");
            expect(surface.context.fillRect).toHaveBeenCalledWith(0, 0, targetWidth, targetHeight);
            expect(surface.context.globalCompositeOperation).toBe("source-over");
        });
        decoder.mockResolvedValueOnce(pixel);
        canvasFactory.mockImplementationOnce(function() { return surface; });
        expect(await prepare(width, height, file)).toEqual({
            kind: "ready", contents: PNG,
            preparation: { source: { width, height }, target: { width: targetWidth, height: targetHeight }, reduced },
        });
        expect(decoder.mock.calls).toEqual([[file]]);
        expect(canvasFactory.mock.calls).toEqual([[targetWidth, targetHeight]]);
        expect(surface.getContext.mock.calls).toEqual([["2d", { alpha: false }]]);
        expect(surface.context.drawImage.mock.calls).toEqual([[pixel, 0, 0, targetWidth, targetHeight]]);
        expect(surface.context.imageSmoothingEnabled).toBe(reduced);
        expect(surface.context.imageSmoothingQuality).toBe(reduced ? "high" : "");
        expect(surface.convertToBlob.mock.calls).toEqual([[{ type: "image/png" }]]);
        expect(pixel.close).toHaveBeenCalledOnce();
        expect([surface.width, surface.height]).toEqual([0, 0]);
        expect(workerFactory).not.toHaveBeenCalled();
    });

it("B-T02-08 refuses changed decoded dimensions for the original file", async () => {
    const nativeBitmap = bitmap(80, 100);
    decoder.mockResolvedValueOnce(nativeBitmap);
    expect(await prepare(100, 80)).toEqual({ kind: "failed", code: "decode" });
    expect(nativeBitmap.close).toHaveBeenCalledOnce();
    expect(canvasFactory).not.toHaveBeenCalled();
});

it("B-T02-09 reports second decode failure without canvas or worker work", async () => {
    decoder.mockRejectedValueOnce(new Error(CANARY));
    expect(await prepare()).toEqual({ kind: "failed", code: "decode" });
    expect(canvasFactory).not.toHaveBeenCalled();
    expect(workerFactory).not.toHaveBeenCalled();
});

it.each([
    ["B-T02-10 no constructor", "missing canvas"], ["B-T02-10 null context", "null context"],
    ["B-T02-11 fill", "fill"], ["B-T02-11 draw", "draw"],
    ["B-T02-12 encode", "encode"], ["B-T02-12 empty PNG", "empty"],
    ["B-T02-12 wrong MIME", "MIME"], ["B-T02-12 wrong signature", "signature"],
    ["B-T02-12 read", "read"],
])("%s fails safely before any worker", async (_id, stage) => {
    const surface = new Canvas(20, 10);
    const pixel = bitmap();
    decoder.mockResolvedValueOnce(pixel);
    if (stage === "missing canvas") vi.stubGlobal("OffscreenCanvas", undefined);
    else canvasFactory.mockImplementationOnce(function() { return surface; });
    if (stage === "null context") surface.getContext.mockReturnValueOnce(null);
    if (stage === "fill") surface.context.fillRect.mockImplementationOnce(() => { throw new Error(CANARY); });
    if (stage === "draw") surface.context.drawImage.mockImplementationOnce(() => { throw new Error(CANARY); });
    if (stage === "encode") surface.convertToBlob.mockRejectedValueOnce(new Error(CANARY));
    if (stage === "empty") surface.convertToBlob.mockResolvedValueOnce(new Blob([], { type: "image/png" }));
    if (stage === "MIME") surface.convertToBlob.mockResolvedValueOnce(new Blob([PNG], { type: "text/plain" }));
    if (stage === "signature") surface.convertToBlob.mockResolvedValueOnce(new Blob([JPEG], { type: "image/png" }));
    if (stage === "read") {
        const content = pngBlob();
        vi.spyOn(content, "arrayBuffer").mockRejectedValueOnce(new Error(CANARY));
        surface.convertToBlob.mockResolvedValueOnce(content);
    }
    expect(await prepare()).toEqual({ kind: "failed", code: "preprocess" });
    expect(workerFactory).not.toHaveBeenCalled();
    expect(pixel.close).toHaveBeenCalledOnce();
    if (stage !== "missing canvas") expect([surface.width, surface.height]).toEqual([0, 0]);
});

it("B-T02-13 waits for PNG bytes before loading an engine", async () => {
    const entered = deferred<void>();
    const pending = deferred<ArrayBuffer>();
    const content = pngBlob();
    vi.spyOn(content, "arrayBuffer").mockImplementationOnce(() => {
        entered.resolve();
        return pending.promise;
    });
    const surface = new Canvas(20, 10);
    surface.convertToBlob.mockResolvedValueOnce(content);
    canvasFactory.mockImplementationOnce(function() { return surface; });
    const { execution } = start();
    await entered.promise;
    expect(workerFactory).not.toHaveBeenCalled();
    pending.resolve(Uint8Array.from(PNG).buffer);
    await execution.released;
    expect(workerFactory).toHaveBeenCalledOnce();
    const worker = workerFactory.mock.results[0].value as NativeWorker;
    expect(worker.sent.map(value => value.action)).toEqual(["load"]);
    execution.cancel();
    expect(await execution.promise).toEqual({ kind: "cancelled" });
    stopped(worker);
});

it.each([
    ["B-T02-14 / B-T06-10", "decode", false], ["B-T02-14", "encode", false],
    ["B-T05-07 held decode", "decode", true], ["B-T05-07 held encode", "encode", true],
] as const)("%s settles before held %s releases", async (_id, stage, timeout) => {
    const entered = deferred<void>();
    const heldBitmap = deferred<ReturnType<typeof bitmap>>();
    const heldBlob = deferred<Blob>();
    const pixel = bitmap();
    const surface = new Canvas(20, 10);
    if (stage === "decode") {
        decoder.mockImplementationOnce(() => {
            entered.resolve();
            return heldBitmap.promise;
        });
    } else {
        decoder.mockResolvedValueOnce(pixel);
        canvasFactory.mockImplementationOnce(function() { return surface; });
        surface.convertToBlob.mockImplementationOnce(() => {
            entered.resolve();
            return heldBlob.promise;
        });
    }
    const { execution, onPreparation, onProgress } = start();
    const released = vi.fn();
    void execution.released.then(released);
    await entered.promise;
    if (timeout) tick(120_000);
    else { execution.cancel(); execution.cancel(); }
    expect(await execution.promise).toEqual(timeout ? { kind: "failed", code: "initialization-timeout" } : { kind: "cancelled" });
    expect(released).not.toHaveBeenCalled();
    heldBitmap.resolve(pixel);
    heldBlob.resolve(pngBlob());
    await execution.released;
    expect(released).toHaveBeenCalledOnce();
    expect(pixel.close).toHaveBeenCalledOnce();
    if (stage === "encode") expect([surface.width, surface.height]).toEqual([0, 0]);
    expect(workerFactory).not.toHaveBeenCalled();
    expect(onPreparation).not.toHaveBeenCalled();
    expect(onProgress).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
});

it.each(["http://localhost:3000", ORIGIN])("B-T03-01 starts exactly one classic worker at %s", async origin => {
    vi.stubGlobal("location", { origin });
    const { execution, worker } = await started();
    expect(workerFactory.mock.calls).toEqual([[origin + PIN.workerPath]]);
    expect(worker.current()).toMatchObject({ action: "load", payload: { options: { corePath: origin + PIN.corePath } } });
    worker.reply("resolve", { loaded: true });
    expect(worker.current()).toMatchObject({ action: "loadLanguage", payload: { options: { langPath: origin + PIN.langPath } } });
    execution.cancel();
    expect(await execution.promise).toEqual({ kind: "cancelled" });
    stopped(worker);
});

it.each(["no Worker", "no validate", "no SIMD", "validation throw"])("B-T03-02 refuses unsupported environment: %s", async failure => {
    if (failure === "no Worker") vi.stubGlobal("Worker", undefined);
    if (failure === "no validate") vi.stubGlobal("WebAssembly", {});
    if (failure === "no SIMD") validate.mockReturnValueOnce(false);
    if (failure === "validation throw") validate.mockImplementationOnce(() => { throw new Error(CANARY); });
    const { execution } = start();
    expect(await execution.promise).toEqual({ kind: "failed", code: "unsupported-environment" });
    expect(validate).toHaveBeenCalledTimes(failure === "no Worker" || failure === "no validate" ? 0 : 1);
    expect(workerFactory).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
});

it("B-T03-03 suppresses worker constructor exception contents", async () => {
    workerFactory.mockImplementationOnce(function() { throw new Error(CANARY); });
    const { execution } = start();
    expect(await execution.promise).toEqual({ kind: "failed", code: "worker-startup" });
    expect(workerFactory).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
});

const assetKey = ["workerPath", "corePath", "langPath"] as const;
it.each(assetKey)("B-T03-04 rejects absent and empty %s", key => {
    const candidate: Partial<typeof PIN> = { ...PIN };
    delete candidate[key];
    expect(resolveOcrAssetPaths(ORIGIN, candidate as typeof PIN)).toBeNull();
    expect(resolveOcrAssetPaths(ORIGIN, { ...candidate, [key]: "" } as typeof PIN)).toBeNull();
});

it.each(assetKey)("B-T03-05 rejects external and protocol-relative %s", key => {
    for (const replacement of ["https://other.invalid", "//other.invalid"]) {
        expect(resolveOcrAssetPaths(ORIGIN, { ...PIN, [key]: replacement + PIN[key] })).toBeNull();
    }
});

it.each(["blob:https://example.test/1", "file:///worker.js", "data:text/javascript,1"])(
    "B-T03-05 rejects non-HTTP worker URL %s", workerPath => {
        expect(resolveOcrAssetPaths(ORIGIN, { ...PIN, workerPath })).toBeNull();
    },
);

it.each([
    ["credentials", { workerPath: "https://a:b@example.test" + PIN.workerPath }],
    ["query", { corePath: PIN.corePath + "?x" }], ["fragment", { langPath: PIN.langPath + "#fragment" }],
    ["core directory", { corePath: PIN.corePath.slice(0, PIN.corePath.lastIndexOf("/")) }],
    ["language slash", { langPath: PIN.langPath + "/" }], ["dot alias", { workerPath: "/./" + PIN.workerPath.slice(1) }],
    ["encoded alias", { workerPath: PIN.workerPath.replace("worker", "%77orker") }],
    ["trailing whitespace", { workerPath: PIN.workerPath + " " }],
])("B-T03-06 rejects normalized path alias %s", (_label, change) => {
    expect(resolveOcrAssetPaths(ORIGIN, { ...PIN, ...change })).toBeNull();
});

it.each(["", "file:///tmp", ORIGIN + "/page", "https://[", "https://u:p@example.test"])(
    "B-SUP-04 rejects malformed or unqualified origin %s", origin => {
        expect(resolveOcrAssetPaths(origin, PIN)).toBeNull();
    },
);

it.each(["", "https://external.invalid" + PIN.corePath])("B-T03-07 never falls back after invalid configured core %s", async corePath => {
    const { execution } = start({}, { ...PIN, corePath });
    expect(await execution.promise).toEqual({ kind: "failed", code: "asset-config" });
    expect(workerFactory).not.toHaveBeenCalled();
    expect(validate).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
});

it("B-T12-01 admits the exact root-relative and same-origin absolute versioned paths", () => {
    const absolute = { workerPath: ORIGIN + PIN.workerPath, corePath: ORIGIN + PIN.corePath, langPath: ORIGIN + PIN.langPath };
    expect(resolveOcrAssetPaths(ORIGIN, PIN)).toEqual(absolute);
    expect(resolveOcrAssetPaths(ORIGIN, absolute)).toEqual(absolute);
});

it("B-T04-01 runs the four native phases in order and transfers one owned PNG exactly once", async () => {
    const { execution, worker, onPhase, onPreparation } = await started();
    readyForRecognition(worker);
    const [load, language, init, recognition] = worker.sent;
    expect(load.payload).toStrictEqual({ options: { lstmOnly: true, corePath: ORIGIN + PIN.corePath, logging: false } });
    expect(language.payload).toStrictEqual({ langs: "eng", options: { langPath: ORIGIN + PIN.langPath, cacheMethod: "none", gzip: false, lstmOnly: true } });
    expect(init.payload).toStrictEqual({ langs: "eng", oem: 1, config: {} });
    expect(recognition.payload).toStrictEqual({ image: PNG, options: { rotateAuto: true }, output: { text: true } });
    expect(new Set(worker.sent.map(packet => packet.workerId)).size).toBe(1);
    expect(new Set(worker.sent.map(packet => packet.jobId)).size).toBe(4);
    expect(worker.postMessage.mock.calls.map(call => call[1]?.length ?? 0)).toEqual([0, 0, 0, 1]);
    expect(worker.postMessage.mock.calls[3][1]?.[0].byteLength).toBe(0);
    expect(onPhase.mock.calls).toEqual([
        ["loading tesseract core"], ["loading language traineddata"], ["initializing api"], ["recognizing text"],
    ]);
    const preparation = { source: { width: 20, height: 10 }, target: { width: 20, height: 10 }, reduced: false };
    expect(onPreparation.mock.calls).toEqual([[preparation]]);
    worker.reply("resolve", { text: "  first\r\n\r\nlast  " });
    expect(await execution.promise).toEqual({ kind: "success", result: { kind: "text", text: "first\n\nlast" }, preparation });
    stopped(worker);
});

it.each([
    ["B-T04-02 / B-T07-01 / B-T12-03", "load", "core-asset"],
    ["B-T04-03 / B-T07-02", "loadLanguage", "language-asset"],
    ["B-T04-04 / B-T07-03", "initialize", "initialization"],
    ["B-T07-07 / B-T13-02", "recognize", "engine"],
] as const)("%s maps native string rejection in %s to %s", async (_id, stage, code) => {
    const { execution, worker, onProgress } = await started();
    if (stage === "recognize") readyForRecognition(worker);
    else {
        if (stage !== "load") worker.reply("resolve", { loaded: true });
        if (stage === "initialize") worker.reply("resolve", "eng");
    }
    const callback = worker.onmessage;
    const { workerId, jobId, action } = worker.current();
    worker.reply("reject", CANARY);
    callback?.(new MessageEvent("message", { data: { workerId, jobId, action, status: "resolve", data: undefined } }));
    expect(await execution.promise).toEqual({ kind: "failed", code });
    expect(onProgress).not.toHaveBeenCalled();
    expect(workerFactory).toHaveBeenCalledOnce();
    stopped(worker);
});

it.each([
    ["B-T04-05 / B-T05-05 / B-T07-04", "load"],
    ["B-T05-05", "loadLanguage"],
    ["B-T05-06", "initialize"],
])("%s times out a silent %s at the shared deadline", async (_id, stage) => {
    const { execution, worker } = await started();
    if (stage !== "load") worker.reply("resolve", { loaded: true });
    if (stage === "initialize") worker.reply("resolve", "eng");
    expect(worker.current().action).toBe(stage);
    tick(120_000);
    expect(await execution.promise).toEqual({ kind: "failed", code: "initialization-timeout" });
    expect(worker.current().action).toBe(stage);
    stopped(worker);
});

it.each([
    ["B-T04-06 future job", { action: "recognize", jobId: "future" }],
    ["B-T04-06 matching IDs with future action", { action: "loadLanguage" }],
    ["B-T04-07", { workerId: "previous-worker" }],
    ["B-T04-08", { jobId: "old-job" }],
])("%s ignores foreign or out-of-order replies without losing the active reply", async (_id, change) => {
    const { execution, worker, onProgress } = await started();
    worker.reply("reject", CANARY, change);
    expect(worker.sent.map(value => value.action)).toEqual(["load"]);
    expect(onProgress).not.toHaveBeenCalled();
    expect(worker.terminate).not.toHaveBeenCalled();
    worker.reply("resolve", { loaded: true });
    expect(worker.sent.map(value => value.action)).toEqual(["load", "loadLanguage"]);
    execution.cancel();
    await expect(execution.promise).resolves.toEqual({ kind: "cancelled" });
    stopped(worker);
});

it("B-T04-09 consumes both init packet identities once", async () => {
    const { execution, worker } = await started();
    const { jobId: load } = worker.current();
    worker.reply("resolve", { loaded: true });
    worker.reply("resolve", { loaded: true }, { jobId: load, action: "load" });
    const { jobId: language } = worker.current();
    worker.reply("resolve", "eng");
    worker.reply("resolve", "eng", { jobId: language, action: "loadLanguage" });
    expect(worker.sent.map(value => value.action)).toEqual(["load", "loadLanguage", "initialize"]);
    expect(worker.terminate).not.toHaveBeenCalled();
    execution.cancel();
    await expect(execution.promise).resolves.toEqual({ kind: "cancelled" });
    stopped(worker);
});

it("B-T04-13 / B-T12-03 stops on one malformed current result, without a second engine", async () => {
    const { execution, worker } = await started();
    worker.reply("resolve", { unexpected: true });
    expect(await execution.promise).toEqual({ kind: "failed", code: "protocol" });
    expect(workerFactory).toHaveBeenCalledOnce();
    expect(worker.sent).toHaveLength(1);
    stopped(worker);
});

it("B-T05-01 / B-T05-03 allows the final millisecond of each separate budget", async () => {
    const { execution, worker } = await started();
    expect(vi.getTimerCount()).toBe(1);
    tick(40_000);
    worker.reply("resolve", { loaded: true });
    expect(vi.getTimerCount()).toBe(1);
    tick(80_000);
    worker.reply("resolve", "eng");
    tick(119_999);
    worker.reply("resolve", undefined);
    expect(worker.current().action).toBe("recognize");
    expect(vi.getTimerCount()).toBe(1);
    tick(239_998);
    worker.reply("resolve", { text: "valid late recognition" });
    await expect(execution.promise).resolves.toMatchObject({ kind: "success", result: { kind: "text", text: "valid late recognition" } });
    stopped(worker);
});

it.each([120_000, 120_001])("B-T05-02 init reply at %i loses even when timer delivery is held", async time => {
    const { execution, worker } = await started();
    tick(40_000);
    worker.reply("resolve", { loaded: true });
    tick(80_000);
    worker.reply("resolve", "eng");
    clock = time;
    worker.reply("resolve", undefined);
    expect(await execution.promise).toEqual({ kind: "failed", code: "initialization-timeout" });
    expect(worker.sent.map(value => value.action)).toEqual(["load", "loadLanguage", "initialize"]);
    stopped(worker);
});

it.each([120_000, 120_001])("B-T05-04 recognizes no result when a reply arrives at %i", async time => {
    const { execution, worker, onProgress } = await started();
    readyForRecognition(worker);
    worker.reply("progress", { status: "recognizing text", progress: 0.75 });
    clock = time;
    worker.reply("resolve", { text: "expired" });
    expect(await execution.promise).toEqual({ kind: "failed", code: "recognition-timeout" });
    expect(onProgress.mock.calls).toEqual([[{ phase: "recognizing text", fraction: 0.75 }]]);
    stopped(worker);
});

it.each(["success", "cancel first", "timeout first"])("B-T05-08 / B-T06-06 recognizes first terminal effect: %s", async first => {
    const { execution, worker } = await started();
    readyForRecognition(worker);
    const observed = vi.fn();
    void execution.promise.then(observed);
    if (first === "success") {
        tick(119_999);
        worker.reply("resolve", { text: "valid" });
        tick(120_000);
        execution.cancel();
        await expect(execution.promise).resolves.toMatchObject({ kind: "success" });
    } else if (first === "cancel first") {
        execution.cancel();
        tick(120_000);
        await expect(execution.promise).resolves.toEqual({ kind: "cancelled" });
    } else {
        tick(120_000);
        execution.cancel();
        await expect(execution.promise).resolves.toEqual({ kind: "failed", code: "recognition-timeout" });
    }
    expect(observed).toHaveBeenCalledOnce();
    stopped(worker);
});

it.each([
    ["B-T06-01", "load", undefined],
    ["B-T06-02", "load", "loading tesseract core"],
    ["B-T06-03", "loadLanguage", "loading language traineddata"],
    ["B-T06-04", "initialize", "initializing api"],
    ["B-T06-05", "recognize", "recognizing text"],
] as const)("%s settles cancellation and detaches the worker in %s (%s)", async (_id, phase, status) => {
    const { execution, worker, onProgress } = await started();
    if (phase === "recognize") readyForRecognition(worker);
    else {
        if (phase !== "load") worker.reply("resolve", { loaded: true });
        if (phase === "initialize") worker.reply("resolve", "eng");
    }
    if (status) worker.reply("progress", { status, progress: 0.5 });
    const callback = worker.onmessage;
    const { workerId, jobId, action } = worker.current();
    execution.cancel();
    execution.cancel();
    callback?.(new MessageEvent("message", { data: { workerId, jobId, action, status: "resolve", data: { text: "too late" } } }));
    expect(await execution.promise).toEqual({ kind: "cancelled" });
    expect(onProgress).toHaveBeenCalledTimes(status ? 1 : 0);
    stopped(worker);
});

it("B-T06-10 discards late old worker delivery while a new operation is current", async () => {
    const a = await started();
    readyForRecognition(a.worker);
    const oldCallback = a.worker.onmessage;
    const oldIdentity = a.worker.current();
    a.execution.cancel();
    const b = await started();
    readyForRecognition(b.worker);
    const newIdentity = b.worker.current();
    expect(newIdentity.workerId).not.toBe(oldIdentity.workerId);
    const stale = { status: "resolve", data: { text: "old" }, workerId: oldIdentity.workerId,
        jobId: oldIdentity.jobId, action: oldIdentity.action };
    oldCallback?.(new MessageEvent("message", { data: stale }));
    b.worker.onmessage?.(new MessageEvent("message", { data: stale }));
    expect(b.worker.terminate).not.toHaveBeenCalled();
    b.worker.reply("resolve", { text: "new" });
    await expect(b.execution.promise).resolves.toMatchObject({ kind: "success", result: { kind: "text", text: "new" } });
    await expect(a.execution.promise).resolves.toEqual({ kind: "cancelled" });
    stopped(a.worker);
    stopped(b.worker);
});

it.each([["B-T07-05", false, "worker-startup"], ["B-T07-07 / B-T13-02", true, "engine"]] as const)(
    "%s handles browser errors before or after a usable native packet (observed %s)", async (_id, observed, code) => {
        const messages = vi.spyOn(console, "error").mockImplementation(() => {});
        const { execution, worker } = await started();
        if (observed) readyForRecognition(worker);
        const preventDefault = vi.fn();
        worker.onerror?.({ preventDefault, message: CANARY });
        expect(await execution.promise).toEqual({ kind: "failed", code });
        expect(preventDefault).toHaveBeenCalledOnce();
        expect(messages).not.toHaveBeenCalled();
        stopped(worker);
    },
);

it.each([
    ["B-T07-06", "load", "worker-startup"], ["B-T07-09", "recognize", "protocol"],
] as const)("%s maps a synchronous %s post failure to %s", async (_id, phase, code) => {
    const worker = new NativeWorker();
    const post = worker.postMessage.getMockImplementation()!;
    worker.postMessage.mockImplementation((packet, transfer) => {
        if (packet.action === phase) throw new Error(CANARY);
        post(packet, transfer);
    });
    workerFactory.mockImplementationOnce(function() { return worker; });
    const { execution } = start();
    await execution.released;
    if (phase === "recognize") {
        worker.reply("resolve", { loaded: true });
        worker.reply("resolve", "eng");
        worker.reply("resolve", undefined);
    }
    expect(await execution.promise).toEqual({ kind: "failed", code });
    stopped(worker);
});

it("B-T07-08 detaches on a browser messageerror without publishing a result", async () => {
    const { execution, worker } = await started();
    worker.onmessageerror?.();
    expect(await execution.promise).toEqual({ kind: "failed", code: "protocol" });
    stopped(worker);
});

it("B-T07-09 settles a silent recognition worker at its own deadline", async () => {
    const { execution, worker } = await started();
    readyForRecognition(worker);
    tick(120_000);
    expect(await execution.promise).toEqual({ kind: "failed", code: "recognition-timeout" });
    stopped(worker);
});

it("B-T07-10 uses a fresh native session after an engine failure", async () => {
    const first = await started();
    readyForRecognition(first.worker);
    first.worker.reply("reject", CANARY);
    await expect(first.execution.promise).resolves.toEqual({ kind: "failed", code: "engine" });
    stopped(first.worker);
    const second = await started();
    readyForRecognition(second.worker);
    second.worker.reply("resolve", { text: "recovered" });
    await expect(second.execution.promise).resolves.toMatchObject({ kind: "success", result: { kind: "text", text: "recovered" } });
    expect(workerFactory).toHaveBeenCalledTimes(2);
    expect(first.worker.current().workerId).not.toBe(second.worker.current().workerId);
    stopped(second.worker);
});

it.each([{ workerId: "foreign" }, { jobId: "old" }])("B-T08-08 ignores stale %j over current-looking nested progress", async change => {
    const { execution, worker, onProgress } = await started();
    const { workerId, jobId } = worker.current();
    worker.reply("progress", { workerId, jobId, status: "loading tesseract core", progress: 0.5 }, change);
    expect(onProgress).not.toHaveBeenCalled();
    worker.reply("progress", { status: "loading tesseract core", progress: 0.25 });
    expect(onProgress.mock.calls).toEqual([[{ phase: "loading tesseract core", fraction: 0.25 }]]);
    expect(worker.terminate).not.toHaveBeenCalled();
    execution.cancel();
    await expect(execution.promise).resolves.toEqual({ kind: "cancelled" });
    stopped(worker);
});

it.each(["successful", "cancelled"])("B-T08-09 old progress handler is inert after a %s attempt", async terminal => {
    const { execution, worker, onProgress } = await started();
    readyForRecognition(worker);
    const stale = worker.onmessage;
    const { workerId, jobId, action } = worker.current();
    if (terminal === "successful") worker.reply("resolve", { text: "result" });
    else execution.cancel();
    await execution.promise;
    stale?.(new MessageEvent("message", {
        data: { workerId, jobId, action, status: "progress", data: { status: "recognizing text", progress: 0.8 } },
    }));
    expect(onProgress).not.toHaveBeenCalled();
    stopped(worker);
});

it("B-T08-11 disallows core stage reversion after valid initialization progress", async () => {
    const { execution, worker, onProgress } = await started();
    worker.reply("progress", { status: "initializing tesseract", progress: 0.2 });
    worker.reply("progress", { status: "loading tesseract core", progress: 0.9 });
    expect(onProgress.mock.calls).toEqual([[{ phase: "initializing tesseract", fraction: 0.2 }]]);
    expect(worker.terminate).not.toHaveBeenCalled();
    execution.cancel();
    await expect(execution.promise).resolves.toEqual({ kind: "cancelled" });
    stopped(worker);
});

it.each([
    ["preparation cancellation", "preparation", "cancelled"], ["preparation timeout", "preparation", "initialization-timeout"],
    ["phase cancellation", "phase", "cancelled"], ["phase timeout", "phase", "initialization-timeout"],
] as const)("B-SUP-01 rechecks liveness after %s", async (_label, callback, result) => {
    function observe() {
        if (result === "cancelled") attempt.execution.cancel();
        else clock = 120_000;
    }
    const attempt = start(callback === "phase" ? { onPhase: observe } : { onPreparation: observe });
    expect(await attempt.execution.promise).toEqual(result === "cancelled" ? { kind: result } : { kind: "failed", code: result });
    await attempt.execution.released;
    if (callback === "phase") {
        const worker = workerFactory.mock.results[0].value as NativeWorker;
        expect(worker.postMessage).not.toHaveBeenCalled();
        stopped(worker);
    } else expect(workerFactory).not.toHaveBeenCalled();
});

it("B-SUP-02 does not let early timer delivery shorten the absolute deadline", async () => {
    const { execution, worker } = await started();
    clock = 119_999;
    vi.advanceTimersByTime(120_000);
    expect(worker.terminate).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);
    tick(120_000);
    await expect(execution.promise).resolves.toEqual({ kind: "failed", code: "initialization-timeout" });
    stopped(worker);
});

it("B-SUP-05 cleanup exceptions cannot strand release or alter the prepared result", async () => {
    const pixel = bitmap();
    pixel.close.mockImplementation(() => { throw new Error(CANARY); });
    decoder.mockResolvedValueOnce(pixel);
    const surface = new Canvas(20, 10);
    const reset = vi.fn(() => { throw new Error(CANARY); });
    Object.defineProperty(surface, "width", { set: reset });
    canvasFactory.mockImplementationOnce(function() { return surface; });
    const { execution } = start();
    await execution.released;
    const worker = workerFactory.mock.results[0].value as NativeWorker;
    worker.terminate.mockImplementation(() => { throw new Error(CANARY); });
    readyForRecognition(worker);
    worker.reply("resolve", { text: "still valid" });
    await expect(execution.promise).resolves.toMatchObject({ kind: "success" });
    expect(reset).toHaveBeenCalledWith(0);
    expect(pixel.close).toHaveBeenCalledOnce();
    stopped(worker);
});

it("B-SUP-09 aborts a pending inspection after closing a late bitmap", async () => {
    const entered = deferred<void>();
    const pending = deferred<ReturnType<typeof bitmap>>();
    decoder.mockImplementationOnce(() => {
        entered.resolve();
        return pending.promise;
    });
    const controller = abort();
    const result = select(sourceFile(), controller.signal);
    await entered.promise;
    controller.abort();
    const pixel = bitmap();
    pending.resolve(pixel);
    await expect(result).resolves.toEqual({ kind: "cancelled" });
    expect(pixel.close).toHaveBeenCalledOnce();
    expect(workerFactory).not.toHaveBeenCalled();
});

it("B-SUP-10 suppresses further reading after header cancellation", async () => {
    const file = sourceFile();
    const head = new Blob();
    const pending = deferred<ArrayBuffer>();
    vi.spyOn(head, "arrayBuffer").mockReturnValueOnce(pending.promise);
    vi.spyOn(file, "slice").mockReturnValueOnce(head);
    const controller = abort();
    const result = select(file, controller.signal);
    controller.abort();
    pending.resolve(JPEG.buffer);
    await expect(result).resolves.toEqual({ kind: "cancelled" });
    expect(decoder).not.toHaveBeenCalled();
    expect(workerFactory).not.toHaveBeenCalled();
});

it.each([
    ["empty", 0], ["byte-limit", 26_214_401],
] as const)("B-SUP-11 revalidates file size before preparing: %s", async (code: OcrFailureCode, size) => {
    const file = sourceFile();
    Object.defineProperty(file, "size", { value: size });
    await expect(prepare(20, 10, file)).resolves.toEqual({ kind: "failed", code });
    expect(decoder).not.toHaveBeenCalled();
    expect(canvasFactory).not.toHaveBeenCalled();
});
