import { readFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BACKGROUND_REMOVAL_ENVELOPE as envelope } from "./backgroundRemoval";
import type { BackgroundRemovalSelection } from "./backgroundRemoval.client";
import type { BackgroundRemovalWorkerRequest } from "./backgroundRemoval.workerType";

const FIXTURE = "test/fixtures/background-removal/";
const SIGNAL = () => new AbortController().signal;
const PHASES = ["decode", "initialize", "infer", "encode"] as const;

function fixture(name: string, mime = "image/png", filename = name) {
    return new File([readFileSync(FIXTURE + name)], filename, { type: mime });
}
function pngPart(type: string, body: Uint8Array) {
    const part = Buffer.alloc(12 + body.length);
    part.writeUInt32BE(body.length);
    part.write(type, 4, "ascii");
    part.set(body, 8);
    part.writeUInt32BE(crc32(part.subarray(4, part.length - 4)), part.length - 4);
    return part;
}
function png(width: number, height: number, damage = false) {
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width);
    ihdr.writeUInt32BE(height, 4);
    ihdr.set([8, 6, 0, 0, 0], 8);
    const data = pngPart("IDAT", deflateSync(Buffer.from([0, 13, 44, 201, 0])));
    if (damage) data[8] ^= 1;
    return new Blob([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), pngPart("IHDR", ihdr), data,
        pngPart("IEND", Buffer.alloc(0))], { type: "image/png" });
}
function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(settle => { resolve = settle });
    return { promise, resolve };
}
const spies = {
    created: vi.fn<(url: string | URL, options: WorkerOptions) => void>(),
    sent: vi.fn<(request: BackgroundRemovalWorkerRequest) => void>(),
    terminated: vi.fn(),
};
const workerList: LocalWorker[] = [];
class LocalWorker {
    onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
    onmessageerror: (() => void) | null = null;
    onerror: ((event: ErrorEvent) => void) | null = null;
    id = 0;
    constructor(url: string | URL, options: WorkerOptions) {
        spies.created(url, options);
        workerList.push(this);
    }
    postMessage(packet: BackgroundRemovalWorkerRequest) {
        spies.sent(packet);
        this.id = packet.id;
    }
    terminate() { spies.terminated() }
    emit(packet: Record<string, unknown>) {
        this.onmessage?.({ data: { id: this.id, ...packet } } as MessageEvent);
    }
    phases(count = 4) { for (const phase of PHASES.slice(0, count)) this.emit({ type: "phase", phase }) }
    finish(pngFile = png(1, 1), width = 1, height = 1) {
        this.emit({ type: "result", cleanupAttested: true, png: pngFile, width, height });
    }
    drain(id = this.id) { this.emit({ type: "drained", id, cleanupAttested: true }) }
}

let client: typeof import("./backgroundRemoval.client");
let now: number;
const selection = (): BackgroundRemovalSelection => ({
    file: fixture("c01-isolated.png"), format: "png", dimension: { width: 1, height: 1 },
});

beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    workerList.length = 0;
    now = 0;
    vi.useFakeTimers();
    vi.spyOn(performance, "now").mockImplementation(() => now);
    vi.stubGlobal("Worker", LocalWorker);
    client = await import("./backgroundRemoval.client");
});
afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it("uses the same capacity slot and releases it before delivering an editable terminal", async () => {
    const onPhase = vi.fn();
    const operation = client.startBackgroundRemovalEditable(selection(), "local-1", onPhase);
    expect(client.getBackgroundRemovalCapacity()).toBe("active");
    await expect(client.startBackgroundRemoval(selection(), vi.fn()).result).resolves.toMatchObject({ code: "busy" });
    await vi.advanceTimersByTimeAsync(0);
    const worker = workerList[0];
    worker.phases(3);
    worker.emit({ type: "phase", phase: "mask" });
    const sourceRgba = Uint8ClampedArray.of(9, 7, 5, 128);
    const baseMask = Uint8Array.of(64);
    worker.emit({ type: "editable-result", id: worker.id + 1, sourceId: "local-1", width: 1, height: 1, sourceRgba, baseMask, cleanupAttested: true });
    expect(spies.terminated).not.toHaveBeenCalled();
    worker.emit({ type: "editable-result", sourceId: "local-1", width: 1, height: 1, sourceRgba, baseMask, cleanupAttested: true });
    await expect(operation.result).resolves.toEqual({ kind: "editable", sourceId: "local-1", dimension: { width: 1, height: 1 }, sourceRgba, baseMask });
    expect(client.getBackgroundRemovalCapacity()).toBe("available");
    expect(spies.terminated).toHaveBeenCalledOnce();
    expect(onPhase.mock.calls.flat()).toEqual(["decode", "initialize", "infer", "mask"]);
});

async function begin(count = 0) {
    const watcher = vi.fn();
    const operation = client.startBackgroundRemoval(selection(), watcher);
    await Promise.resolve();
    const worker = workerList.at(-1);
    if (!worker) throw new Error("worker was not created");
    worker.phases(count);
    return { operation, worker, watcher };
}

function bitmap(width: number, height: number) { return { width, height, close: vi.fn() } as unknown as ImageBitmap }

describe("local selection", () => {
    it.each([
        ["C-T01-01", "jpeg-orientation-6.jpg", 2, 3, "jpeg"],
        ["C-T01-02", "translucent-low-alpha.png", 2, 2, "png"],
        ["C-T01-03", "opaque.webp", 4, 3, "webp"],
    ])("%s uses encoded headers, decoded dimensions and qualified bitmap options", async (_id, name, width, height, format) => {
        const chosen = fixture(name, "image/gif", "wrong.extension");
        const image = bitmap(width, height);
        const decode = vi.fn(async () => image);
        vi.stubGlobal("createImageBitmap", decode);
        expect(await client.inspectBackgroundRemovalSource(chosen, envelope, SIGNAL())).toEqual({
            kind: "selected", source: { file: chosen, format, dimension: { width, height } },
        });
        expect(decode).toHaveBeenCalledExactlyOnceWith(chosen, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
        expect(image.close).toHaveBeenCalledOnce();
        expect(spies.created).not.toHaveBeenCalled();
    });
    it("C-T01-04 C-T01-05 C-T01-07 C-T01-08 C-T01-09 refuses unsupported, short, empty and excessive encoded bytes", async () => {
        const decode = vi.fn();
        vi.stubGlobal("createImageBitmap", decode);
        const oversize = fixture("c01-isolated.png");
        Object.defineProperty(oversize, "size", { value: 26_214_401 });
        const entries = [[fixture("c08-empty.png"), "empty"], [new File([Uint8Array.of(255)], "short.jpg"), "format"],
            [oversize, "source-limit"], [new File(["GIF89a"], "renamed.png", { type: "image/png" }), "format"],
            [fixture("c08-png-signature-junk.png"), "format"], [fixture("c08-truncated.jpg"), "format"]] as const;
        for (const [file, code] of entries) {
            const read = vi.spyOn(file, "slice");
            expect(await client.inspectBackgroundRemovalSource(file, envelope, SIGNAL())).toEqual({ kind: "failure", code });
            if (code === "empty" || code === "source-limit") expect(read).not.toHaveBeenCalled();
        }
        expect(decode).not.toHaveBeenCalled();
        expect(spies.created).not.toHaveBeenCalled();
    });
    it("C-T01-06 accepts the below-cap and exact-cap encoded size partitions, independent of MIME", async () => {
        const decode = vi.fn(async () => bitmap(2, 3));
        vi.stubGlobal("createImageBitmap", decode);
        for (const size of [26_214_399, 26_214_400]) {
            const file = fixture("jpeg-orientation-6.jpg", "text/plain");
            Object.defineProperty(file, "size", { value: size });
            expect((await client.inspectBackgroundRemovalSource(file, envelope, SIGNAL())).kind).toBe("selected");
        }
        expect(decode).toHaveBeenCalledTimes(2);
    });
    it("C-T01-10 hides rejected reads and never decodes", async () => {
        const decode = vi.fn();
        const file = fixture("c01-isolated.png");
        vi.stubGlobal("createImageBitmap", decode);
        const rejectedSlice = new Blob(["invalid"]);
        vi.spyOn(rejectedSlice, "arrayBuffer").mockRejectedValueOnce(new Error("canary"));
        vi.spyOn(file, "slice").mockReturnValueOnce(rejectedSlice);
        expect(await client.inspectBackgroundRemovalSource(file, envelope, SIGNAL())).toEqual({ kind: "failure", code: "format" });
        expect(decode).not.toHaveBeenCalled();
    });
    it("C-T01-11 C-R1-T03 checks safe encoded area before decode and separately refuses dimension disagreement", async () => {
        const exact = fixture("c09-4000x3000.png");
        const decode = vi.fn(async () => bitmap(4000, 3000));
        vi.stubGlobal("createImageBitmap", decode);
        expect((await client.inspectBackgroundRemovalSource(exact, envelope, SIGNAL())).kind).toBe("selected");
        expect(await client.inspectBackgroundRemovalSource(new File([png(4000, 3001)], "above.png"), envelope, SIGNAL()))
            .toEqual({ kind: "failure", code: "dimension" });
        expect(decode).toHaveBeenCalledOnce();
        const wrong = bitmap(2, 1);
        decode.mockResolvedValueOnce(wrong);
        expect(await client.inspectBackgroundRemovalSource(fixture("translucent-low-alpha.png"), envelope, SIGNAL()))
            .toEqual({ kind: "failure", code: "dimension" });
        expect(wrong.close).toHaveBeenCalledOnce();
    });
    it("C-T01-12 closes late bitmap after aborted selection, without allocating worker", async () => {
        const released = deferred<ImageBitmap>();
        const entered = deferred<void>();
        const image = bitmap(2, 2);
        vi.stubGlobal("createImageBitmap", vi.fn(() => { entered.resolve(); return released.promise }));
        const controller = new AbortController();
        const pending = client.inspectBackgroundRemovalSource(fixture("translucent-low-alpha.png"), envelope, controller.signal);
        await entered.promise;
        controller.abort();
        released.resolve(image);
        expect(await pending).toEqual({ kind: "cancelled" });
        expect(image.close).toHaveBeenCalledOnce();
        expect(spies.created).not.toHaveBeenCalled();
    });
});

describe("document worker capacity and monotonic deadline", () => {
    it("C-T10-01 C-T10-03 only starts a module worker on explicit run, verifies and terminates once", async () => {
        expect(spies.created).not.toHaveBeenCalled();
        const { operation, worker, watcher } = await begin(4);
        expect(spies.created).toHaveBeenCalledExactlyOnceWith(
            "/vendor/background-removal-worker/0.11.0/worker.mjs", { type: "module" });
        expect(spies.sent).toHaveBeenCalledOnce();
        worker.finish();
        expect(await operation.result).toMatchObject({ kind: "png" });
        expect(await operation.capacity).toBe("available");
        expect(watcher.mock.calls.flat()).toEqual(PHASES);
        expect(spies.terminated).toHaveBeenCalledOnce();
    });
    it.each(["construct", "send"])("C-T10-02 C-R1-T22 closes the correct slot after %s fails", async fault => {
        const crash = () => { throw new Error("raw diagnostics") };
        if (fault === "construct") spies.created.mockImplementationOnce(crash);
        else spies.sent.mockImplementationOnce(crash);
        const operation = client.startBackgroundRemoval(selection(), vi.fn());
        expect(await operation.result).toEqual({ kind: "failure", code: fault === "construct" ? "worker-startup" : "worker-runtime" });
        expect(await operation.capacity).toBe(fault === "construct" ? "available" : "reload-required");
        expect(spies.terminated).toHaveBeenCalledTimes(fault === "construct" ? 0 : 1);
    });
    it.each(["encode", "invalid"])("C-T10-04 ignores regressions and rejects skipped or malformed phase %s", async phase => {
        const { worker, operation, watcher } = await begin(2);
        worker.emit({ type: "phase", phase: "initialize" });
        worker.emit({ type: "phase", phase: "decode" });
        worker.emit({ type: "phase", phase });
        expect(watcher.mock.calls.flat()).toEqual(PHASES.slice(0, 2));
        expect(await operation.result).toEqual({ kind: "failure", code: "protocol" });
        expect(await operation.capacity).toBe("reload-required");
    });
    it("C-T10-05 C-R1-T18 ignores foreign progress, result and drain", async () => {
        const { operation, worker, watcher } = await begin(3);
        worker.emit({ id: worker.id + 1, type: "phase", phase: "encode" });
        worker.emit({ id: worker.id + 1, type: "result", png: png(1, 1), width: 1, height: 1, cleanupAttested: true });
        worker.drain(worker.id + 1);
        expect(watcher).toHaveBeenCalledTimes(3);
        expect(client.getBackgroundRemovalCapacity()).toBe("active");
        worker.emit({ type: "no-object", cleanupAttested: true });
        expect(await operation.result).toEqual({ kind: "no-object" });
    });
    it.each(["packet", "error", "messageerror"])("C-T10-06 C-R1-T22 %s terminates and blocks new workers without leaking diagnostics", async fault => {
        const { operation, worker } = await begin(1);
        const preventDefault = vi.fn();
        if (fault === "packet") worker.emit({ type: "error", diagnostic: "local filename" });
        else if (fault === "error") worker.onerror?.({ preventDefault, message: "filename" } as unknown as ErrorEvent);
        else worker.onmessageerror?.();
        expect(await operation.result).toEqual({ kind: "failure", code: fault === "packet" ? "protocol" : "worker-runtime" });
        expect(await operation.capacity).toBe("reload-required");
        expect(spies.terminated).toHaveBeenCalledOnce();
        if (fault === "error") expect(preventDefault).toHaveBeenCalledOnce();
    });
    it.each([2, 3, 4])("C-T10-07 C-R1-T15 C-R1-T16 C-R1-T17 C-R1-T23 cancels stage %i, waits for drain, then recovers", async phase => {
        const { operation, worker } = await begin(phase);
        operation.cancel();
        expect(await operation.result).toEqual({ kind: "cancelled" });
        expect(client.getBackgroundRemovalCapacity()).toBe("draining");
        expect(spies.terminated).not.toHaveBeenCalled();
        worker.drain(worker.id + 1);
        expect(client.getBackgroundRemovalCapacity()).toBe("draining");
        worker.finish();
        expect(await operation.capacity).toBe("available");
        const fresh = await begin();
        fresh.operation.cancel();
        fresh.worker.drain();
        expect(await fresh.operation.result).toEqual({ kind: "cancelled" });
        expect(await fresh.operation.capacity).toBe("available");
        expect(spies.terminated).toHaveBeenCalledTimes(2);
    });
    it("C-R1-T14 C-R1-T25 pre-start cancel and dispose admit no worker and keep capacity", async () => {
        for (const action of ["cancel", "dispose"] as const) {
            const operation = client.startBackgroundRemoval(selection(), vi.fn());
            operation[action]();
            expect(await operation.result).toEqual({ kind: "cancelled" });
            expect(await operation.capacity).toBe("available");
        }
        expect(spies.created).not.toHaveBeenCalled();
    });
    it.each([false, true])("C-T10-08 attested failure vs cleanup failure preserves cancellation (cleanup=%s)", async cleanup => {
        const { operation, worker } = await begin(2);
        operation.cancel();
        worker.emit({ type: "failed", code: cleanup ? "cleanup" : "initialize", cleanupAttested: !cleanup });
        expect(await operation.result).toEqual({ kind: "cancelled" });
        expect(await operation.capacity).toBe(cleanup ? "reload-required" : "available");
    });
    it("C-T10-09 C-R1-T24 C-R1-T18 repeated cancels and retained callbacks do not terminate or settle twice", async () => {
        const { operation, worker } = await begin(3);
        const old = worker.onmessage;
        operation.cancel();
        operation.cancel();
        operation.cancel();
        expect(spies.sent).toHaveBeenCalledTimes(2);
        worker.drain();
        expect(await operation.capacity).toBe("available");
        const latest = await begin();
        old?.({ data: { id: latest.worker.id, type: "drained", cleanupAttested: true } } as MessageEvent);
        expect(client.getBackgroundRemovalCapacity()).toBe("active");
        operation.cancel();
        latest.operation.cancel();
        latest.worker.drain();
        expect(await latest.operation.capacity).toBe("available");
        expect(spies.terminated).toHaveBeenCalledTimes(2);
    });
    it.each([119_999, 120_000, 120_001])("C-T10-10 deadline equality is checked before packet admission at %i", async time => {
        const { operation, worker } = await begin(4);
        now = time;
        worker.finish();
        if (time === 119_999) expect(await operation.result).toMatchObject({ kind: "png" });
        else expect(await operation.result).toEqual({ kind: "failure", code: "deadline" });
        expect(await operation.capacity).toBe(time === 119_999 ? "available" : "reload-required");
    });
    it.each([0, 119_999])("C-T10-11 C-R1-T19 C-R1-T21 minimum of grace and original deadline starting at %i", async start => {
        const { operation, worker } = await begin(3);
        now = start;
        operation.cancel();
        expect(await operation.result).toEqual({ kind: "cancelled" });
        const grace = Math.min(10_000, 120_000 - start);
        now += grace;
        await vi.advanceTimersByTimeAsync(grace);
        expect(await operation.capacity).toBe("reload-required");
        expect(spies.terminated).toHaveBeenCalledOnce();
        worker.drain();
        expect(client.getBackgroundRemovalCapacity()).toBe("reload-required");
    });
    it("C-T10-11 quiet active worker expires with exactly one terminal", async () => {
        const { operation } = await begin(2);
        now = 120_000;
        await vi.advanceTimersByTimeAsync(120_000);
        expect(await operation.result).toEqual({ kind: "failure", code: "deadline" });
        expect(await operation.capacity).toBe("reload-required");
    });
    it("C-T10-12 suppresses repeated starts in drain and reload latch", async () => {
        const { operation, worker } = await begin(3);
        operation.cancel();
        for (let retry = 0; retry < 50; retry++) {
            expect(await client.startBackgroundRemoval(selection(), vi.fn()).result).toEqual({ kind: "failure", code: "busy" });
        }
        expect(spies.created).toHaveBeenCalledOnce();
        worker.drain();
        expect(await operation.capacity).toBe("available");
        const fresh = await begin();
        fresh.operation.dispose();
        for (let retry = 0; retry < 50; retry++) {
            expect(await client.startBackgroundRemoval(selection(), vi.fn()).capacity).toBe("reload-required");
        }
        expect(spies.created).toHaveBeenCalledTimes(2);
    });
    it.each(["dimension", "crc"])("C-T10-13 rejects %s output but releases the known-clean slot", async fault => {
        const { operation, worker } = await begin(4);
        if (fault === "dimension") worker.finish(png(2, 1), 2, 1);
        else worker.finish(png(1, 1, true));
        expect(await operation.result).toEqual({ kind: "failure", code: "output-invalid" });
        expect(await operation.capacity).toBe("available");
        const fresh = await begin(4);
        fresh.worker.finish();
        expect(await fresh.operation.result).toMatchObject({ kind: "png" });
    });
    it.each([false, true])("C-T10-14 C-R1-T20 C-R1-T25 unmount terminates without trusting absent cleanup (draining=%s)", async draining => {
        const { operation, worker } = await begin(3);
        if (draining) operation.cancel();
        const oldMessage = worker.onmessage;
        operation.dispose();
        expect(await operation.result).toEqual({ kind: "cancelled" });
        expect(await operation.capacity).toBe("reload-required");
        oldMessage?.({ data: { id: worker.id, type: "drained", cleanupAttested: true } } as MessageEvent);
        expect(await client.startBackgroundRemoval(selection(), vi.fn()).capacity).toBe("reload-required");
        expect(spies.terminated).toHaveBeenCalledOnce();
    });
    it.each(["cancel", "dispose", "deadline"] as const)("C-T10-07 C-T10-15 C-R1-T25 treats stalled verification apart from native ownership (%s)", async action => {
        const { operation, worker } = await begin(4);
        const stalled = deferred<ArrayBuffer>();
        const file = png(1, 1);
        const pendingSlice = new Blob(["in flight"]);
        vi.spyOn(pendingSlice, "arrayBuffer").mockReturnValueOnce(stalled.promise);
        vi.spyOn(file, "slice").mockReturnValueOnce(pendingSlice);
        worker.finish(file);
        expect(spies.terminated).toHaveBeenCalledOnce();
        if (action === "deadline") { now = 120_000; await vi.advanceTimersByTimeAsync(120_000) }
        else operation[action]();
        expect(await operation.result).toEqual(action === "deadline"
            ? { kind: "failure", code: "verification-deadline" } : { kind: "cancelled" });
        expect(await operation.capacity).toBe("available");
        stalled.resolve(Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10).buffer);
        expect(spies.terminated).toHaveBeenCalledOnce();
    });
});
