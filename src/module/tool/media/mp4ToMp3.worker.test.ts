import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { createMp4WorkerHandler, loadReducedMp4Engine, type Mp4AssetEnvironment, type ReducedMp4Engine } from "./mp4ToMp3.worker";
import type { Mp4WorkerResponse } from "./mp4ToMp3.workerType";

const stereoInput = "D01-aac-short.mp4";
const monoInput = "D04-mono.mp4";
function convert(name = stereoInput) {
    return { id: 8, operation: "convert", input: Uint8Array.from(readFileSync(`test/fixtures/mp4-to-mp3/${name}`)).buffer };
}

it("registers the built worker entry on evaluation and uses the worker origin on its first conversion", async () => {
    const postMessage = vi.fn();
    const fetch = vi.fn().mockRejectedValue(new Error("private network error"));
    const worker = {
        location: new URL("https://local.example/worker.js"),
        onmessage: null as ((event: MessageEvent<unknown>) => void) | null,
        postMessage,
    };
    vi.resetModules();
    vi.stubGlobal("self", worker);
    vi.stubGlobal("document", undefined);
    vi.stubGlobal("fetch", fetch);
    try {
        await import("./mp4ToMp3.worker");
        expect(worker.onmessage).toEqual(expect.any(Function));
        expect(fetch).not.toHaveBeenCalled();
        worker.onmessage?.(new MessageEvent("message", { data: convert() }));
        await vi.waitFor(() => expect(postMessage).toHaveBeenLastCalledWith({ id: 8, status: "error", code: "engine-load" }, undefined));
        expect(fetch).toHaveBeenCalledExactlyOnceWith(
            "https://local.example/vendor/assets/ffmpeg-reduced/5.1.11-lame3.100/ffmpeg-core.js",
            { credentials: "same-origin", redirect: "error" },
        );
        worker.onmessage?.(new MessageEvent("message", { data: convert() }));
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(postMessage.mock.calls).toEqual([
            [{ id: 8, status: "progress", fraction: 0 }],
            [{ id: 8, status: "error", code: "engine-load" }, undefined],
        ]);
    } finally {
        vi.unstubAllGlobals();
        vi.resetModules();
    }
});

it("does not register the worker handler when evaluated in a page with postMessage", async () => {
    const onmessage = vi.fn();
    const page = { onmessage, postMessage: vi.fn() };
    vi.resetModules();
    vi.stubGlobal("self", page);
    vi.stubGlobal("document", {});
    try {
        await import("./mp4ToMp3.worker");
        expect(page.onmessage).toBe(onmessage);
        expect(page.postMessage).not.toHaveBeenCalled();
    } finally {
        vi.unstubAllGlobals();
        vi.resetModules();
    }
});

function makeOutput(channels: 1 | 2 = 2, audioFrames = channels === 1 ? 308 : 193) {
    const bytes = new Uint8Array(626 * (audioFrames + 1));
    for (let offset = 0; offset < bytes.length; offset += 626) bytes.set([255, 251, 176, channels === 1 ? 192 : 0], offset);
    const info = channels === 1 ? 21 : 36;
    const data = new DataView(bytes.buffer);
    data.setUint32(info, 0x496e666f);
    data.setUint32(info + 4, 15);
    data.setUint32(info + 8, audioFrames);
    data.setUint32(info + 12, bytes.length);
    data.setUint32(info + 120, 0x4c617663);
    bytes.set(channels === 1 ? [0x24, 3, 0xc0] : [0x24, 2, 0x40], info + 141);
    return bytes;
}

interface TestEngineOption {
    channels?: 1 | 2; code?: number; make?: "none" | Uint8Array; stat?: number;
    fault?: "write" | "probe" | "encode" | "read" | "cleanup" | "load" | "bad-read";
    probe?: Record<string, unknown>; duplicateProbe?: boolean;
}
function engineFixture(option: TestEngineOption = {}) {
    const { channels = 2, code = 0, make = makeOutput(channels), stat, fault, probe, duplicateProbe } = option;
    const files = new Map<string, Uint8Array>();
    const post = vi.fn<(packet: Mp4WorkerResponse, transfer?: Transferable[]) => void>();
    let capture: (line: string) => void = () => undefined;
    const engine = {
        FS: {
            writeFile: vi.fn((name: string, bytes: Uint8Array) => {
                files.set(name, bytes);
                if (fault === "write") throw new Error("private filename");
            }),
            readdir: () => [".", "..", "tmp", ...files.keys()],
            analyzePath: (name: string) => ({ exists: files.has(name) }),
            stat: (name: string) => ({ size: stat ?? files.get(name)!.length }),
            readFile: vi.fn((name: string) => {
                if (fault === "read") throw new Error("private bytes");
                if (fault === "bad-read") return "private bytes" as unknown as Uint8Array;
                return files.get(name)!;
            }),
            unlink: vi.fn((name: string) => {
                if (fault === "cleanup") throw new Error("private FS");
                files.delete(name);
            }),
        },
        _d_probe: vi.fn(() => {
            if (fault === "probe") throw new Error("private probe");
            capture("private D13-CANARY https://example.invalid/diagnostic");
            const reply = JSON.stringify({ streamIndex: 1, rate: 44100, channels,
                durationTicks: channels === 1 ? "352800" : "220500", timeBaseNum: 1, timeBaseDen: 44100,
                sampleTableFrames: channels === 1 ? "346" : "217", ...probe });
            capture(reply);
            if (duplicateProbe) capture(reply);
            return 0;
        }),
        dEncode: vi.fn<(channels: 1 | 2) => number>(() => {
            capture("D13-PERSON private encoding details");
            if (make !== "none") files.set("output.mp3", make);
            if (fault === "encode") throw new Error("private encoder stack");
            return code;
        }),
    } satisfies ReducedMp4Engine;
    const load = vi.fn(async (callback: (line: string) => void) => {
        capture = callback;
        capture('{"streamIndex":0,"rate":1,"channels":1,"durationTicks":"1","timeBaseNum":1,"timeBaseDen":1,"sampleTableFrames":"1"}');
        if (fault === "load") throw new Error("private loader exception");
        return engine;
    });
    const handle = createMp4WorkerHandler({ load }, { postMessage: post });
    return { engine, post, handle, files, load };
}

it("D-T07-08 D-T12-08 D-T13-01/04 D-R1-T22/T24 produces one mono result after cleanup and exact transfer", async () => {
    const source = makeOutput(1);
    const storage = new Uint8Array(source.length + 40);
    storage.set(source, 11);
    const context = engineFixture({ channels: 1, make: storage.subarray(11, 11 + source.length) });
    await Promise.all([context.handle(convert(monoInput)), context.handle(convert())]);
    expect(context.load).toHaveBeenCalledTimes(1);
    expect(context.engine.FS.writeFile).toHaveBeenCalledWith("input.mp4", expect.any(Uint8Array));
    expect(context.engine.dEncode).toHaveBeenCalledExactlyOnceWith(1);
    expect(context.engine.FS.unlink.mock.calls).toEqual([["input.mp4"], ["output.mp3"]]);
    expect(context.files.size).toBe(0);
    const [message, transfer] = context.post.mock.lastCall!;
    expect(message).toMatchObject({ id: 8, status: "success", encoding: { channels: 1, hz: 44100, kbps: 192 },
        proof: { encodedSamples: BigInt(353280) } });
    if (message.status !== "success") throw new Error("Expected successful encode");
    expect(message.output.byteLength).toBe(source.length);
    expect(new Uint8Array(message.output)).toEqual(source);
    expect(transfer).toEqual([message.output]);
    expect(JSON.stringify(context.post.mock.calls.slice(0, -1))).not.toMatch(/D13|private|https:/);
});

it.each([
    ["D-T07-01 no output", { code: 1, make: "none" }, "engine-run"],
    ["D-T07-02 empty partial", { code: 1, make: new Uint8Array() }, "engine-run"],
    ["D-T07-03 bytes partial", { code: 1, make: new Uint8Array(626) }, "engine-run"],
    ["D-T07-04 absent output", { make: "none" }, "read-output"],
    ["D-T07-05 empty result", { make: new Uint8Array() }, "invalid-output"],
        ["D-T07-06 D-T12-05 garbage result", { make: new Uint8Array(626) }, "invalid-output"],
    ["D-T07-07 fractional status", { code: 0.5 }, "engine-run"],
    ["D-T07-07 NaN status", { code: NaN }, "engine-run"],
    ["D-T07-09 mismatched stat", { stat: 626 }, "invalid-output"],
    ["D-T08-04 complete short frames", { make: makeOutput(2, 108) }, "invalid-output"],
    ["D-T12-01 partial input write", { fault: "write" }, "engine-run"],
    ["D-T12-02 initialization failure", { fault: "load" }, "engine-load"],
    ["D-T12-03 exception after output", { fault: "encode" }, "engine-run"],
    ["D-T12-04 read exception", { fault: "read" }, "read-output"],
    ["D-T12-04 malformed read", { fault: "bad-read" }, "read-output"],
    ["D-T12-06 late cleanup fault", { fault: "cleanup" }, "engine-run"],
    ["D-T12-06 cleanup after failure", { code: 1, fault: "cleanup" }, "engine-run"],
    ["D-R1-T19 probe exception", { fault: "probe" }, "engine-run"],
] satisfies [string, TestEngineOption, string][])("%s withholds output", async (_, option: TestEngineOption, failure) => {
    const context = engineFixture(option);
    await context.handle(convert());
    expect(context.post.mock.lastCall?.[0]).toEqual({ id: 8, status: "error", code: failure });
    expect(context.post.mock.lastCall?.[1]).toBeUndefined();
    expect(context.post.mock.calls.filter(([message]) => message.status !== "progress")).toHaveLength(1);
    if (option.fault !== "cleanup") expect(context.files.size).toBe(0);
    if ((failure === "engine-run" && option.fault !== "cleanup") || option.make === "none") {
        expect(context.engine.FS.readFile).not.toHaveBeenCalled();
    }
});

it.each([33_554_431, 33_554_432, 33_554_433])("D-T04-07 D-T12-12 applies cap prior to read: %i", async size => {
    const context = engineFixture({ stat: size });
    await context.handle(convert());
    const inside = size <= 33_554_432;
    expect(context.engine.FS.readFile).toHaveBeenCalledTimes(inside ? 1 : 0);
    expect(context.post.mock.lastCall?.[0]).toEqual({ id: 8, status: "error", code: inside ? "invalid-output" : "output-limit" });
});

it.each([{ streamIndex: 2 }, { durationTicks: "220650" }, { sampleTableFrames: "216" }, { channels: 6 }, { rate: 48000 },
    { timeBaseDen: 0 }, { durationTicks: "-1" }, { sampleTableFrames: "" }])("D-T03-06/07 D-R1-T03 refuses probe mismatch %s", async probe => {
    const context = engineFixture({ probe });
    await context.handle(convert());
    expect(context.engine.dEncode).not.toHaveBeenCalled();
    expect(context.post.mock.lastCall?.[0]).toEqual({ id: 8, status: "error", code: "invalid-audio" });
    expect(context.files.size).toBe(0);
});

it("D-T12-07 D-R1-T25 ignores an invalid repeat and recovers with a new owner", async () => {
    const failed = engineFixture({ duplicateProbe: true });
    await failed.handle(convert());
    await failed.handle(convert());
    expect(failed.load).toHaveBeenCalledTimes(1);
    expect(failed.post.mock.lastCall?.[0]).toEqual({ id: 8, status: "error", code: "invalid-audio" });
    const fresh = engineFixture();
    await fresh.handle(convert());
    expect(fresh.post.mock.lastCall?.[0]).toMatchObject({ status: "success" });
});

it("D-T02-13 D-R1-T03 preflight refuses structurally incomplete source before engine", async () => {
    const context = engineFixture();
    await context.handle(convert("D06b-truncated-faststart.mp4"));
    expect(context.load).not.toHaveBeenCalled();
    expect(context.post).toHaveBeenCalledExactlyOnceWith({ id: 8, status: "error", code: "invalid-container" });
});

const assetBase = "https://local.example/vendor/assets/ffmpeg-reduced/5.1.11-lame3.100/";
const assets = {
    "ffmpeg-core.js": { bytes: 80262, sha: "96d84279c31375bcc5fcce1270c19a644755ef80283a612679715d580dd65a1b" },
    "ffmpeg-core.wasm": { bytes: 1334764, sha: "4f88e6199feabd70b4e96f4f06b1f8db56568d326cfed3b355ad560c7585c8b6" },
};

function assetsFixture(option: "valid" | "renamed" | "short" | "oversized" | "bad-hash" | "http" | "redirect" |
    "missing-factory" | "missing-wasm" | "bad-wasm-hash" = "valid") {
    const dummy = engineFixture().engine;
    const locate = vi.fn<(path: string) => string>();
    const environment = {
        origin: "https://local.example",
        fetch: vi.fn<Mp4AssetEnvironment["fetch"]>(async url => {
            const name = url.endsWith(".js") ? "ffmpeg-core.js" : "ffmpeg-core.wasm";
            const size = assets[name].bytes + (option === "short" ? -1 : option === "oversized" ? 1 : 0);
            const missing = option === "http" || (option === "missing-wasm" && name === "ffmpeg-core.wasm");
            const response = new Response(new Uint8Array(size), { status: missing ? 404 : 200 });
            Object.defineProperty(response, "url", { value: option === "renamed" ? url + "-wrong" : url });
            Object.defineProperty(response, "redirected", { value: option === "redirect" });
            return response;
        }),
        digest: vi.fn(async (bytes: ArrayBuffer) => {
            if (option === "bad-hash" || (option === "bad-wasm-hash" && bytes.byteLength === assets["ffmpeg-core.wasm"].bytes)) {
                return "0".repeat(64);
            }
            return bytes.byteLength === assets["ffmpeg-core.js"].bytes ? assets["ffmpeg-core.js"].sha : assets["ffmpeg-core.wasm"].sha;
        }),
        importFactory: vi.fn<Mp4AssetEnvironment["importFactory"]>(async () => {
            if (option === "missing-factory") throw new Error("module missing");
            return {
                async default(config: { locateFile(name: string): string; print(line: string): void; printErr(line: string): void }) {
                    locate.mockImplementation(config.locateFile);
                    config.printErr("private stack");
                    return dummy;
                },
            };
        }),
    } satisfies Mp4AssetEnvironment;
    return { environment, dummy, locate };
}

it("D-R1-T01 D-R1-T23 requests and authenticates exactly two same-origin assets", async () => {
    const { environment, dummy, locate } = assetsFixture();
    const capture = vi.fn();
    await expect(loadReducedMp4Engine(environment, capture)).resolves.toBe(dummy);
    const options = { credentials: "same-origin", redirect: "error" };
    expect(environment.fetch.mock.calls).toEqual([[assetBase + "ffmpeg-core.js", options], [assetBase + "ffmpeg-core.wasm", options]]);
    expect(environment.digest.mock.calls.map(([bytes]) => bytes.byteLength)).toEqual([80262, 1334764]);
    expect(environment.importFactory).toHaveBeenCalledExactlyOnceWith(assetBase + "ffmpeg-core.js");
    expect(locate("ffmpeg-core.wasm")).toBe(assetBase + "ffmpeg-core.wasm");
    expect(() => locate("other.wasm")).toThrow("asset");
    expect(capture).not.toHaveBeenCalled();
});

it.each(["renamed", "short", "oversized", "bad-hash", "http", "redirect", "missing-factory", "missing-wasm", "bad-wasm-hash"] as const)(
    "D-T12-02 D-R1-T02 gives no fallback on %s", async option => {
        const { environment } = assetsFixture(option);
        await expect(loadReducedMp4Engine(environment, vi.fn())).rejects.toThrow();
        if (option !== "missing-factory") expect(environment.importFactory).not.toHaveBeenCalled();
        if (option === "missing-wasm" || option === "bad-wasm-hash") expect(environment.fetch).toHaveBeenCalledTimes(2);
        expect(environment.fetch.mock.calls.every(([url]) => url.startsWith(assetBase))).toBe(true);
    },
);

it.each([[154, "success"], [231, "error"]] as const)(
    "D-T08-08 D-R1-T15 verifies first audio duration against %i complete frames", async (frames, status) => {
        const context = engineFixture({
            make: makeOutput(2, frames),
            probe: { rate: 48000, durationTicks: "192000", timeBaseDen: 48000, sampleTableFrames: "189" },
        });
        await context.handle(convert("D03-two-audio.mp4"));
        expect(context.post.mock.lastCall?.[0]).toMatchObject(status === "success"
            ? { status, proof: { ticks: BigInt(4000), timeScale: BigInt(1000), encodedSamples: BigInt(176256) } }
            : { status, code: "invalid-output" });
    },
);
