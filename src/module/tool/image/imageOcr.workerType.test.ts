import { expect, it, vi } from "vitest";
import {
    createOcrRecognitionRequest, createOcrRequest, readOcrNativeEvent, type OcrAction, type OcrPending,
} from "./imageOcr.workerType";

function pending(action: OcrAction = "load"): OcrPending {
    return { workerId: "active-worker", jobId: "active-job", action };
}

function packet(action: OcrAction, status: string, data?: unknown) {
    return { ...pending(action), status, data };
}

const assets = {
    workerPath: "https://test.invalid/vendor/npm/tesseract.js@6.0.1/dist/worker.min.js",
    corePath: "https://test.invalid/vendor/npm/tesseract.js-core@6.1.2/tesseract-core-simd-lstm.wasm.js",
    langPath: "https://test.invalid/vendor/assets/tessdata_fast/4.1.0",
};

it("B-T12-02 fixes native packet fields including no language storage", () => {
    const identity = { workerId: "worker", jobId: "job" };
    expect(createOcrRequest({ ...identity, action: "load" }, assets)).toStrictEqual({
        ...identity, action: "load", payload: { options: { lstmOnly: true, corePath: assets.corePath, logging: false } },
    });
    expect(createOcrRequest({ ...identity, action: "loadLanguage" }, assets)).toStrictEqual({
        ...identity, action: "loadLanguage", payload: {
            langs: "eng", options: { langPath: assets.langPath, cacheMethod: "none", gzip: false, lstmOnly: true },
        },
    });
    expect(createOcrRequest({ ...identity, action: "initialize" }, assets)).toStrictEqual({
        ...identity, action: "initialize", payload: { langs: "eng", oem: 1, config: {} },
    });
    const image = Uint8Array.of(1, 2);
    expect(createOcrRecognitionRequest(identity, image)).toStrictEqual({
        ...identity, action: "recognize", payload: { image, options: { rotateAuto: true }, output: { text: true } },
    });
});

it.each([
    ["unknown action", { ...packet("load", "resolve"), action: "unknown" }],
    ["unknown status", packet("load", "vendor")], ["missing status", pending()], ["null", null], ["array", []],
])("B-T04-10 rejects %s as malformed active protocol", (_label, value) => {
    expect(readOcrNativeEvent(value, pending())).toEqual({ kind: "failed", code: "protocol" });
});

it.each([
    ["load", "missing loaded", {}],
    ["load", "false", { loaded: false }],
    ["load", "inherited", Object.create({ loaded: true })],
    ["loadLanguage", "missing", undefined],
    ["loadLanguage", "array", ["eng"]],
    ["loadLanguage", "other code", "deu"],
    ["initialize", "null", null],
    ["initialize", "object", {}],
] as const)("B-T04-11 rejects %s resolution with %s", (action, _label, data) => {
    expect(readOcrNativeEvent(packet(action, "resolve", data), pending(action))).toEqual({ kind: "failed", code: "protocol" });
});

it.each([["object", {}], ["null", null], ["undefined", undefined], ["array", []]])(
    "B-T04-12 rejects %s instead of a diagnostic string", (_label, value) => {
        expect(readOcrNativeEvent(packet("load", "reject", value), pending())).toEqual({ kind: "failed", code: "protocol" });
    },
);

it("B-T04-14 ignores foreign outer identity first but rejects inherited active identity", () => {
    expect(readOcrNativeEvent({ workerId: "foreign", jobId: "old", action: -1, status: {}, data: [] }, pending())).toEqual({ kind: "ignore" });
    const inherited = Object.create(pending(), { status: { value: "resolve" }, data: { value: { loaded: true } } });
    expect(readOcrNativeEvent(inherited, pending())).toEqual({ kind: "failed", code: "protocol" });
});

it.each([
    ["load", "loading tesseract core", {}],
    ["load", "initializing tesseract", {}],
    ["loadLanguage", "loading language traineddata", {}],
    ["initialize", "initializing api", {}],
    ["recognize", "recognizing text", { jobId: "old-load-id" }],
] as const)("B-T08-01 interprets %s progress %s using outer identifiers", (action, phase, extra) => {
    expect(readOcrNativeEvent(packet(action, "progress", { status: phase, progress: 0.5, ...extra }), pending(action)))
        .toEqual({ kind: "progress", progress: { phase, fraction: 0.5 } });
});

it.each([["load", "vendor-catalog"], ["initialize", "recognizing text"]] as const)(
    "B-T08-02 ignores unavailable phase %s / %s", (action, status) => {
        expect(readOcrNativeEvent(packet(action, "progress", { status, progress: 0.5 }), pending(action))).toEqual({ kind: "ignore" });
    },
);

it.each([
    ["missing data", undefined], ["missing progress", { status: "recognizing text" }],
    ["string", { status: "recognizing text", progress: "0.5" }],
    ["null", { status: "recognizing text", progress: null }], ["Boolean", { status: "recognizing text", progress: true }],
])("B-T08-03 ignores %s progress", (_label, data) => {
    expect(readOcrNativeEvent(packet("recognize", "progress", data), pending("recognize"))).toEqual({ kind: "ignore" });
});

it.each([NaN, Infinity, -Infinity])("B-T08-04 ignores nonfinite progress %s", progress => {
    expect(readOcrNativeEvent(packet("load", "progress", { status: "loading tesseract core", progress }), pending())).toEqual({ kind: "ignore" });
});

it.each([
    ["B-T08-05", -0.2, 0], ["B-T08-06", 1.4, 1], ["B-T08-07", 0, 0], ["B-T08-07", 1, 1],
] as const)("%s treats %s as bounded numeric progress %s", (_id, progress, fraction) => {
    expect(readOcrNativeEvent(packet("recognize", "progress", { status: "recognizing text", progress }), pending("recognize")))
        .toEqual({ kind: "progress", progress: { phase: "recognizing text", fraction } });
});

it.each([
    ["null", null], ["array", []], ["string", "text"], ["missing", {}],
    ["inherited", Object.create({ text: "text" })], ["number", { text: 41 }],
])("B-T09-07 refuses %s recognition payload", (_label, data) => {
    expect(readOcrNativeEvent(packet("recognize", "resolve", data), pending("recognize"))).toEqual({ kind: "failed", code: "result-invalid" });
});

it("B-T09-10 reads only validated text, never optional native result getters", () => {
    const privateGetter = vi.fn(() => { throw new Error("PRIVATE_DIAGNOSTIC"); });
    const value = Object.defineProperties({ text: "one\n\ntwo" }, { confidence: { get: privateGetter }, debug: { get: privateGetter } });
    expect(readOcrNativeEvent(packet("recognize", "resolve", value), pending("recognize")))
        .toEqual({ kind: "recognized", result: { kind: "text", text: "one\n\ntwo" } });
    expect(privateGetter).not.toHaveBeenCalled();
});

it("B-SUP-07 requires an own undefined initialization payload and never trusts inherited progress properties", () => {
    const prototypeResolve = Object.assign(Object.create({ data: undefined }), pending("initialize"), { status: "resolve" });
    expect(readOcrNativeEvent(prototypeResolve, pending("initialize"))).toEqual({ kind: "failed", code: "protocol" });
    const prototypeProgress = Object.create({ progress: 0.5, status: "recognizing text" });
    expect(readOcrNativeEvent(packet("recognize", "progress", prototypeProgress), pending("recognize"))).toEqual({ kind: "ignore" });
});
