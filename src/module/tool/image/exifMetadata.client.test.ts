import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { startExifOperation } from "./exifMetadata.client";
import type { ExifWorkerRequest } from "./exifMetadata.workerType";

const jpeg = Uint8Array.from(readFileSync(new URL("../../../../test/fixtures/exif-metadata/A01-no-exif.jpg", import.meta.url)));
const retained = { orientation: null, icc: false, jfif: true, adobeApp14: false };
const inspected = (id = 8) => ({ id, status: "inspected", inspection: {
    width: 64, height: 32, orientation: 1, status: "read", presentFamily: [], fields: [],
    hasValidatedIcc: false, hasJfifThumbnail: false, hasJfxxThumbnail: false, hasComment: false,
} });

class Reader {
    static last: Reader | undefined;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;
    result: ArrayBuffer | string | null = null;
    readyState = 0;
    constructor() { Reader.last = this; }
    readAsArrayBuffer = vi.fn(() => { this.readyState = 1; });
    abort = vi.fn(() => { this.readyState = 2; this.onabort?.(); });
    complete(result: ArrayBuffer | string) {
        this.result = result;
        this.readyState = 2;
        this.onload?.();
    }
}

class BrowserWorker {
    static last: BrowserWorker | undefined;
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onerror: ((event: { preventDefault: () => void }) => void) | null = null;
    onmessageerror: (() => void) | null = null;
    postMessage = vi.fn<(request: ExifWorkerRequest, transfer: Transferable[]) => void>();
    terminate = vi.fn();
    constructor(readonly url: URL, readonly options: WorkerOptions) { BrowserWorker.last = this; }
    reply(data: unknown) { this.onmessage?.({ data }); }
}

function source(content: Uint8Array<ArrayBuffer> = jpeg, size = content.length) {
    const prefix = vi.fn(() => Promise.resolve(content.slice(0, 12).buffer));
    const slice = vi.fn(() => ({ arrayBuffer: prefix }));
    return { file: { name: "private.png", type: "image/png", size, slice } as unknown as File, slice, prefix };
}

async function microtasks() {
    for (let i = 0; i < 4; i++) await Promise.resolve();
}

async function launch(kind: "inspect" | "remove" = "inspect", content = jpeg, length = content.length) {
    const file = source(content, length);
    const handle = startExifOperation({ id: 8, file: file.file, operation: kind });
    await microtasks();
    const reader = Reader.last;
    expect(reader).toBeDefined();
    reader?.complete(content.buffer);
    const worker = BrowserWorker.last;
    expect(worker).toBeDefined();
    if (!reader || !worker) throw new Error("Test requires reader and worker");
    return { ...file, handle, reader, worker };
}

beforeEach(() => {
    Reader.last = BrowserWorker.last = undefined;
    vi.useFakeTimers();
    vi.stubGlobal("FileReader", Reader);
    vi.stubGlobal("Worker", BrowserWorker);
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

it("A-T01.01 A-T01.02 validates empty and oversize before any bounded read", async () => {
    for (const [size, code] of [[0, "empty"], [26_214_401, "size"]] as const) {
        const input = source(jpeg, size);
        await expect(startExifOperation({ id: 8, file: input.file, operation: "inspect" }).promise)
            .resolves.toEqual({ status: "failed", code });
        expect(input.slice).not.toHaveBeenCalled();
        expect(Reader.last).toBeUndefined();
        expect(BrowserWorker.last).toBeUndefined();
        expect(vi.getTimerCount()).toBe(0);
    }
});

it.each([26_214_399, 26_214_400])("A-T01.03 A-T01.04 accepts exact byte boundary %i with an inert zero trailer", async size => {
    const input = new Uint8Array(size);
    input.set(jpeg);
    const { handle, worker, slice } = await launch("inspect", input);
    expect(slice).toHaveBeenCalledWith(0, 12);
    expect(worker.postMessage).toHaveBeenCalledWith({ id: 8, operation: "inspect", bytes: input.buffer }, [input.buffer]);
    worker.reply(inspected());
    await expect(handle.promise).resolves.toEqual({ status: "inspected", inspection: inspected().inspection });
    expect(worker.terminate).toHaveBeenCalledTimes(1);
});

it("A-T01.05 trusts bytes over misleading file name and MIME", async () => {
    const original = Uint8Array.from(readFileSync(new URL("../../../../test/fixtures/exif-metadata/A02-camera-exposure.jpg", import.meta.url)));
    const { handle, worker } = await launch("inspect", original);
    expect(worker.url.pathname).toMatch(/\/exifMetadata\.worker\.ts$/);
    expect(worker.options).toEqual({ type: "module" });
    worker.reply(inspected());
    await expect(handle.promise).resolves.toMatchObject({ status: "inspected" });
});

const png = Uint8Array.from(readFileSync(new URL("../../../../test/fixtures/exif-metadata/A10h-png-exif-chunk.png", import.meta.url)));
const webp = Uint8Array.from(readFileSync(new URL("../../../../test/fixtures/exif-metadata/A10i-webp-vp8x-exif-chunk.webp", import.meta.url)));
it.each([
    ["PNG", png], ["WebP", webp], ["junk", Uint8Array.of(219, 0)], ["TIFF", Uint8Array.of(73, 73, 42, 0)],
    ["HEIC", Uint8Array.of(0, 0, 0, 12, 102, 116, 121, 112, 104, 101, 105, 99)], ["one byte", Uint8Array.of(255)],
] as const)("A-T01.06 A-T01.07 refuses %s after the bounded prefix", async (_label, bytes) => {
    const input = source(bytes);
    await expect(startExifOperation({ id: 8, file: input.file, operation: "inspect" }).promise)
        .resolves.toEqual({ status: "failed", code: "not-jpeg" });
    expect(input.slice).toHaveBeenCalledWith(0, 12);
    expect(input.prefix).toHaveBeenCalledTimes(1);
    expect(Reader.last).toBeUndefined();
    expect(BrowserWorker.last).toBeUndefined();
});

it("A-T12.01 reports prefix rejection and every full-reader failure safely", async () => {
    const input = source();
    input.prefix.mockRejectedValueOnce(new Error("private name"));
    await expect(startExifOperation({ id: 8, file: input.file, operation: "inspect" }).promise)
        .resolves.toEqual({ status: "failed", code: "read" });
    for (const variant of ["throw", "error", "string", "mismatch"] as const) {
        vi.stubGlobal("FileReader", class extends Reader {
            constructor() {
                super();
                if (variant === "throw") this.readAsArrayBuffer.mockImplementation(() => { throw new Error("raw"); });
            }
        });
        const handle = startExifOperation({ id: 8, file: input.file, operation: "inspect" });
        await microtasks();
        const reader = Reader.last;
        expect(reader).toBeDefined();
        if (variant === "error") reader?.onerror?.();
        if (variant === "string") reader?.complete("private");
        if (variant === "mismatch") reader?.complete(new ArrayBuffer(2));
        await expect(handle.promise).resolves.toEqual({ status: "failed", code: "read" });
        expect(reader?.onload).toBeNull();
        expect(BrowserWorker.last).toBeUndefined();
        expect(vi.getTimerCount()).toBe(0);
    }
});

it("A-T12.02 bounds worker construction and posting errors", async () => {
    for (const [host, code] of [[class { constructor() { throw new Error("raw startup"); } }, "start"], [
        class extends BrowserWorker {
            constructor(url: URL, options: WorkerOptions) {
                super(url, options);
                this.postMessage.mockImplementation(() => { throw new Error("raw posting"); });
            }
        }, "runtime"], [undefined, "start"]] as const) {
        vi.stubGlobal("Worker", host);
        const handle = startExifOperation({ id: 8, file: source().file, operation: "inspect" });
        await microtasks();
        Reader.last?.complete(jpeg.buffer);
        await expect(handle.promise).resolves.toEqual({ status: "failed", code });
        if (code === "runtime") expect(BrowserWorker.last?.terminate).toHaveBeenCalledTimes(1);
        expect(vi.getTimerCount()).toBe(0);
    }
});

it("A-T12.04 ignores a foreign packet before handling the matching result", async () => {
    const { handle, worker } = await launch();
    const committed = vi.fn();
    void handle.promise.then(committed);
    worker.reply(inspected(7));
    await microtasks();
    expect(committed).not.toHaveBeenCalled();
    expect(worker.terminate).not.toHaveBeenCalled();
    worker.reply(inspected(8));
    await expect(handle.promise).resolves.toMatchObject({ status: "inspected" });
    expect(committed).toHaveBeenCalledTimes(1);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
    expect(worker.onmessage).toBeNull();
});

it.each(["wrong action", "malformed current", "no identity", "error", "messageerror"])(
    "A-T12.05 fails closed for %s without exposing diagnostics", async kind => {
        const { handle, worker } = await launch();
        if (kind === "wrong action") worker.reply({ id: 8, status: "removed", mime: "image/jpeg", bytes: jpeg.buffer, retention: retained });
        if (kind === "malformed current") worker.reply({ id: 8, status: "inspected", secret: "private" });
        if (kind === "no identity") worker.reply({ error: "private" });
        if (kind === "error") {
            const preventDefault = vi.fn();
            worker.onerror?.({ preventDefault });
            expect(preventDefault).toHaveBeenCalledOnce();
        }
        if (kind === "messageerror") worker.onmessageerror?.();
        await expect(handle.promise).resolves.toEqual({ status: "failed", code: kind.endsWith("error") ? "runtime" : "protocol" });
        expect(worker.terminate).toHaveBeenCalledOnce();
        expect(worker.onerror).toBeNull();
        expect(worker.onmessageerror).toBeNull();
    },
);

it.each([29999, 30000, 30001])("A-T12.07 checks monotonic callback deadline even without timer delivery at %i ms", async elapsed => {
    let now = 100;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const { handle, worker } = await launch();
    now += elapsed;
    worker.reply(inspected());
    await expect(handle.promise).resolves.toMatchObject(elapsed < 30000
        ? { status: "inspected" } : { status: "failed", code: "deadline" });
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
});

it.each(["prefix", "read", "worker"])("A-T12.08 releases stalled %s at the deadline", async phase => {
    const input = source();
    let release: ((value: ArrayBuffer) => void) | undefined;
    if (phase === "prefix") input.prefix.mockImplementation(() => new Promise(resolve => { release = resolve; }));
    const handle = startExifOperation({ id: 8, file: input.file, operation: "inspect" });
    await microtasks();
    const reader = Reader.last;
    if (phase === "worker") reader?.complete(jpeg.buffer);
    const lateRead = reader?.onload;
    const worker = BrowserWorker.last;
    const lateMessage = worker?.onmessage;
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(handle.promise).resolves.toEqual({ status: "failed", code: "deadline" });
    if (phase === "read") expect(reader?.abort).toHaveBeenCalledOnce();
    if (phase === "worker") expect(worker?.terminate).toHaveBeenCalledOnce();
    release?.(jpeg.slice(0, 12).buffer);
    lateRead?.();
    lateMessage?.({ data: inspected() });
    await microtasks();
    if (phase !== "worker") expect(BrowserWorker.last).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
});

it.each(["prefix", "read"])("A-T12.09 cancels %s twice and suppresses late reading or worker launch", async phase => {
    const input = source();
    const prefix = Promise.withResolvers<ArrayBuffer>();
    if (phase === "prefix") input.prefix.mockReturnValueOnce(prefix.promise);
    const handle = startExifOperation({ id: 8, file: input.file, operation: "inspect" });
    await microtasks();
    const reader = Reader.last;
    const late = reader?.onload;
    handle.cancel();
    handle.cancel();
    prefix.resolve(jpeg.slice(0, 12).buffer);
    late?.();
    await expect(handle.promise).resolves.toEqual({ status: "cancelled" });
    if (phase === "read") expect(reader?.abort).toHaveBeenCalledOnce();
    if (phase === "prefix") expect(Reader.last).toBeUndefined();
    expect(BrowserWorker.last).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
});

it("A-T12.10 A-T12.11 consumes one operation outcome and never revives stale callbacks", async () => {
    const first = await launch();
    const saved = first.worker.onmessage;
    first.handle.cancel();
    first.handle.cancel();
    saved?.({ data: inspected() });
    await expect(first.handle.promise).resolves.toEqual({ status: "cancelled" });
    expect(first.worker.terminate).toHaveBeenCalledOnce();

    const fresh = await launch();
    expect(fresh.worker).not.toBe(first.worker);
    const another = fresh.worker.onmessage;
    const lateError = fresh.worker.onerror;
    fresh.worker.reply(inspected());
    another?.({ data: inspected() });
    lateError?.({ preventDefault: vi.fn() });
    fresh.handle.cancel();
    await expect(fresh.handle.promise).resolves.toMatchObject({ status: "inspected" });
    expect(fresh.worker.terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
});

it("A-T12.12 constructs a Blob only for bounded, correctly framed JPEG bytes", async () => {
    const reply = (bytes: ArrayBuffer, mime = "image/jpeg") =>
        ({ id: 8, status: "removed", bytes, mime, retention: retained });
    const originalBlob = Blob;
    const created = vi.fn();
    vi.stubGlobal("Blob", class extends originalBlob {
        constructor(parts: BlobPart[], options: BlobPropertyBag) {
            super(parts, options);
            created(parts, options);
        }
    });
    for (const input of [reply(jpeg.buffer, "image/png"), reply(new ArrayBuffer(0)), reply(Uint8Array.of(255, 216).buffer),
        reply(jpeg.slice(0, -2).buffer), reply(Uint8Array.from([...jpeg.slice(0, -2), 0, 255, 217]).buffer)]) {
        const { handle, worker } = await launch("remove");
        worker.reply(input);
        await expect(handle.promise).resolves.toEqual({ status: "failed", code: "output" });
        expect(worker.terminate).toHaveBeenCalledOnce();
    }
    expect(created).not.toHaveBeenCalled();
    const bad = await launch("remove");
    vi.stubGlobal("Blob", class { constructor() { throw new Error("raw private"); } });
    bad.worker.reply(reply(jpeg.buffer));
    await expect(bad.handle.promise).resolves.toEqual({ status: "failed", code: "output" });
    vi.stubGlobal("Blob", originalBlob);
    const valid = await launch("remove");
    valid.worker.reply(reply(jpeg.buffer));
    const result = await valid.handle.promise;
    expect(result).toMatchObject({ status: "removed", blob: { type: "image/jpeg", size: jpeg.length }, retention: retained });
    if (result.status === "removed") expect(new Uint8Array(await result.blob.arrayBuffer())).toEqual(jpeg);
});

it("A-SUP-03 rejects invalid operation IDs before real read", async () => {
    const input = source();
    await expect(startExifOperation({ id: Number.MAX_SAFE_INTEGER + 1, file: input.file, operation: "inspect" }).promise)
        .resolves.toEqual({ status: "failed", code: "protocol" });
    expect(input.slice).not.toHaveBeenCalled();
});
