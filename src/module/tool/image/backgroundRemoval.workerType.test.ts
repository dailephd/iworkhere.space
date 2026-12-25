import { describe, expect, it } from "vitest";
import { BACKGROUND_REMOVAL_ENVELOPE as envelope } from "./backgroundRemoval";
import { BACKGROUND_REMOVAL_PHASES, readBackgroundRemovalEditableReply, readBackgroundRemovalEditableRequest,
    readBackgroundRemovalWorkerReply, readBackgroundRemovalWorkerRequest } from "./backgroundRemoval.workerType";

const request = readBackgroundRemovalWorkerRequest;
const reply = (value: unknown) => readBackgroundRemovalWorkerReply(value, envelope);
const result = {
    id: 1, type: "result", png: new Blob(["bytes"], { type: "image/png" }), width: 1, height: 1, cleanupAttested: true,
};

it("binds editable payloads to exact owned source buffers and an opaque identity", () => {
    const source = new File(["image"], "private.png");
    const editable = { id: 1, type: "run-editable", source, sourceId: "photo-1" };
    expect(readBackgroundRemovalEditableRequest(editable)).toEqual(editable);
    expect(request(editable)).toBeNull();
    expect(readBackgroundRemovalEditableRequest({ ...editable, sourceId: "private.png" })).toBeNull();
    expect(readBackgroundRemovalEditableRequest({ ...editable, extra: true })).toBeNull();
    const terminal = { id: 1, type: "editable-result", sourceId: "photo-1", width: 2, height: 1,
        sourceRgba: new Uint8ClampedArray(8), baseMask: new Uint8Array(2), cleanupAttested: true };
    const read = (packet: unknown) => readBackgroundRemovalEditableReply(packet, "photo-1", envelope);
    expect(read(terminal)).toEqual(terminal);
    expect(reply(terminal)).toBeNull();
    expect(read(result)).toBeNull();
    const detached = new Uint8Array(2);
    structuredClone(detached, { transfer: [detached.buffer] });
    for (const input of [
        { sourceId: "photo-2" }, { width: 0 }, { height: 8193 }, { extra: true },
        { baseMask: detached }, { baseMask: new Uint8Array(new SharedArrayBuffer(2)) },
        { baseMask: new Uint8Array(terminal.sourceRgba.buffer, 0, 2) },
        { baseMask: new Uint8Array(3).subarray(1) }, { cleanupAttested: false },
    ]) expect(read({ ...terminal, ...input })).toBeNull();
});

describe("closed background removal worker packets", () => {
    it("C-T09-09 admits exact request and terminal packet shapes", () => {
        const source = new File(["jpeg"], "local");
        const run = { id: 1, type: "run", source };
        expect(request(run)).toEqual(run);
        expect(request({ id: 1, type: "cancel" })).toEqual({ id: 1, type: "cancel" });
        for (const phase of BACKGROUND_REMOVAL_PHASES) {
            expect(reply({ id: 1, type: "phase", phase })).toEqual({ id: 1, type: "phase", phase });
        }
        for (const type of ["drained", "no-object"]) {
            expect(reply({ id: 1, type, cleanupAttested: true })).toEqual({ id: 1, type, cleanupAttested: true });
        }
        for (const code of ["decode", "dimension", "canvas", "source-alpha", "unsupported-runtime", "runtime-load",
            "model-fetch", "model-integrity", "model-interface", "initialize", "infer", "mask-invalid",
            "encode", "output-limit", "output-invalid", "cleanup", "protocol"]) {
            const packet = { id: 1, type: "failed", code, cleanupAttested: code !== "cleanup" };
            expect(reply(packet)).toEqual(packet);
        }
        expect(reply(result)).toEqual(result);
    });
    it("C-T09-10 refuses malformed own fields, unrecognized shapes and inherited ID", () => {
        const inherited = Object.assign(Object.create({ id: 1 }), { type: "cancel" });
        const getter = Object.defineProperty({ id: 1, type: "phase" }, "phase", {
            enumerable: true, get() { throw new Error("must not execute") },
        });
        for (const input of [null, 1, "run", [], { type: "alien" }, inherited, { id: 1, type: "run", source: new Blob() }, getter]) {
            expect(request(input)).toBeNull();
            expect(reply(input)).toBeNull();
        }
    });
    it("C-T09-11 restricts correlation IDs to positive safe integers", () => {
        for (const id of [0, -1, 1.5, NaN, Infinity, 2 ** 53, "1"]) {
            expect(request({ id, type: "cancel" })).toBeNull();
            expect(reply({ ...result, id })).toBeNull();
        }
        expect(request({ id: Number.MAX_SAFE_INTEGER, type: "cancel" })?.id).toBe(Number.MAX_SAFE_INTEGER);
        expect(reply({ ...result, id: Number.MAX_SAFE_INTEGER })?.id).toBe(Number.MAX_SAFE_INTEGER);
    });
    it("C-T09-12 C-SUP-03 rejects untyped diagnostics, extra keys, invalid cleanup and client faults", () => {
        for (const field of ["runtimeUrl", "modelUrl", "origin"]) {
            expect(request({ id: 1, type: "run", source: new File(["x"], "local"), [field]: "https://foreign.example/model" })).toBeNull();
        }
        for (const input of [{ id: 1, type: "phase", phase: "infer", progress: 1 },
            { ...result, stack: "filename canary" }, { id: 1, type: "phase", phase: "alien" },
            ...["alien", "deadline", "busy"].map(code => ({ id: 1, type: "failed", cleanupAttested: true, code })),
            { id: 1, type: "failed", cleanupAttested: true, code: "cleanup" },
            { id: 1, type: "failed", cleanupAttested: false, code: "infer" },
            { id: 1, type: "drained" }, { ...result, cleanupAttested: false }]) expect(reply(input)).toBeNull();
    });
    it("C-T09-13 refuses invalid PNG carriers and invalid dimensions", () => {
        const oversize = new Blob(["x"], { type: "image/png" });
        Object.defineProperty(oversize, "size", { value: envelope.maxOutputBytes + 1 });
        for (const input of [{ ...result, png: oversize },
            { ...result, png: new Blob([], { type: "image/png" }) },
            { ...result, png: new Blob(["jpeg"], { type: "image/jpeg" }) },
            { ...result, width: 0.5 }, { ...result, height: 8193 },
            { ...result, png: { type: "image/png", size: 2 } }]) expect(reply(input)).toBeNull();
    });
});
