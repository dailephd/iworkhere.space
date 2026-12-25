import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { startMp4Operation } from "./mp4ToMp3.client";

const fixture = Uint8Array.from(readFileSync("test/fixtures/mp4-to-mp3/D01-aac-short.mp4"));
function validFile(name = "source.mp4") { return new File([fixture], name, { type: "text/plain" }); }

function createResult() {
    const output = new ArrayBuffer(194 * 626);
    const view = new DataView(output);
    for (let offset = 0; offset < output.byteLength; offset += 626) view.setUint32(offset, 0xfffbb000);
    view.setUint32(36, 0x496e666f);
    view.setUint32(40, 15);
    view.setUint32(44, 193);
    view.setUint32(48, output.byteLength);
    view.setUint32(156, 0x4c617663);
    new Uint8Array(output).set([0x24, 2, 0x40], 177);
    return { id: 4, status: "success", output, encoding: { channels: 2, hz: 44100, kbps: 192 },
        proof: { ticks: BigInt(5000), timeScale: BigInt(1000), encodedSamples: BigInt(221184) } };
}

function setup(file = validFile()) {
    const reads: ControlledReader[] = [];
    class ControlledReader {
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        onabort: (() => void) | null = null;
        result: ArrayBuffer | null = null;
        readyState = 0;
        source?: Blob;
        readAsArrayBuffer(blob: Blob) { this.source = blob; this.readyState = 1; }
        abort = vi.fn(() => { this.readyState = 2; this.onabort?.(); });
        async complete(bytes?: ArrayBuffer) {
            this.result = bytes ?? await this.source!.arrayBuffer();
            this.readyState = 2;
            this.onload?.();
        }
    }
    const worker = {
        onmessage: null as ((event: MessageEvent) => void) | null,
        onerror: null as (() => void) | null,
        onmessageerror: null as (() => void) | null,
        postMessage: vi.fn(),
        terminate: vi.fn(),
    };
    const newWorker = vi.fn(() => worker as unknown as Worker);
    let elapsed = 0;
    const now = vi.fn(() => elapsed);
    const onProgress = vi.fn();
    const operation = startMp4Operation({ file, id: 4, onProgress }, {
        reader() {
            const reader = new ControlledReader();
            reads.push(reader);
            return reader as unknown as FileReader;
        },
        worker: newWorker,
        now,
    });
    return {
        reads, worker, newWorker, operation, onProgress, now,
        elapsed(value: number) { elapsed = value; },
        async ready() { await reads[0].complete(); await reads[1].complete(); },
        send(data: unknown) { worker.onmessage?.({ data } as MessageEvent); },
    };
}

afterEach(() => vi.useRealTimers());

it.each(["sunset.zip", "a b.mp4", 'x".mp4', "漢字.mp4", "-map.mp4", "../a.mp4", "C:\\path\\a.mp4"])(
    "D-T01-06 D-T05-03/04 D-R1-T09 transfers bytes only for %s", async name => {
        const run = setup(validFile(name));
        expect(run.reads[0].source?.size).toBe(32);
        await run.ready();
        expect(run.reads[1].source?.size).toBe(145185);
        const [[message, transfer]] = run.worker.postMessage.mock.calls;
        expect(message).toEqual({ id: 4, operation: "convert", input: expect.any(ArrayBuffer) });
        expect(transfer).toEqual([message.input]);
        expect(new Uint8Array(message.input)).toEqual(fixture);
        const result = createResult();
        run.send(result);
        const terminal = await run.operation.promise;
        expect(terminal.ok && terminal.value.blob.type).toBe("audio/mpeg");
        expect(terminal.ok && new Uint8Array(await terminal.value.blob.arrayBuffer())).toEqual(new Uint8Array(result.output));
        expect(run.worker.terminate).toHaveBeenCalledTimes(1);
    },
);

it.each([[0, "empty"], [26_214_401, "input-too-large"], [26_601_114, "input-too-large"]] as const)(
    "D-T01-01/03 skips FileReader and worker for size %i", async (size, code) => {
        const file = validFile();
        Object.defineProperty(file, "size", { value: size });
        const run = setup(file);
        expect(run.reads).toHaveLength(0);
        expect(run.newWorker).not.toHaveBeenCalled();
        await expect(run.operation.promise).resolves.toEqual({ ok: false, code });
    },
);

it.each(["prefix", "full", "short"] as const)("D-T01-13/14 refuses %s read failure before transfer", async fault => {
    const run = setup();
    if (fault === "prefix") run.reads[0].onerror?.();
    else {
        await run.reads[0].complete();
        if (fault === "full") run.reads[1].onerror?.();
        else await run.reads[1].complete(new ArrayBuffer(100));
    }
    expect(run.newWorker).not.toHaveBeenCalled();
    await expect(run.operation.promise).resolves.toEqual({ ok: false, code: "read-input" });
    expect(run.reads.every(reader => reader.onload === null && reader.onerror === null && reader.onabort === null)).toBe(true);
});

it("D-T08-02 D-T12-08 revalidates bounds of actual file before worker", async () => {
    const run = setup(new File([fixture.slice(0, -1)], "truncated.mp4"));
    await run.ready();
    await expect(run.operation.promise).resolves.toEqual({ ok: false, code: "invalid-container" });
    expect(run.newWorker).not.toHaveBeenCalled();
});

it("D-T10-07/09/10/11 rejects foreign and invalid progress without hiding malformed terminal failure", async () => {
    const run = setup();
    await run.ready();
    for (const packet of [
        { id: 3, status: "progress", fraction: 0.5 }, { id: 4, status: "progress", fraction: 0 },
        { id: 4, status: "progress", fraction: 0.25 }, { id: 4, status: "progress", fraction: 0.25 },
        { id: 4, status: "progress", fraction: 0.12 }, { id: 4, status: "progress", fraction: NaN },
        { id: 4, status: "progress", fraction: 1 }, { id: 4, status: "progress", noise: "raw" },
        { id: 3, status: "success" },
    ]) run.send(packet);
    expect(run.onProgress.mock.calls).toEqual([[0], [0.25]]);
    run.send({ id: 4, status: "success" });
    await expect(run.operation.promise).resolves.toEqual({ ok: false, code: "protocol" });
    expect(run.worker.terminate).toHaveBeenCalledTimes(1);
});

it.each(["prefix", "full", "worker"] as const)("D-T10-08 D-T11-01/04 D-R1-T20 aborts the current %s owner", async stage => {
    const run = setup();
    if (stage === "worker") await run.ready();
    if (stage === "full") await run.reads[0].complete();
    const oldHandler = run.worker.onmessage;
    const result = expect(run.operation.promise).rejects.toMatchObject({ name: "AbortError" });
    run.operation.cancel();
    run.operation.cancel();
    oldHandler?.({ data: { id: 4, status: "progress", fraction: 0.5 } } as MessageEvent);
    oldHandler?.({ data: createResult() } as MessageEvent);
    await result;
    expect(run.onProgress).not.toHaveBeenCalled();
    expect(run.worker.terminate).toHaveBeenCalledTimes(stage === "worker" ? 1 : 0);
    if (stage !== "worker") expect(run.reads.at(-1)?.abort).toHaveBeenCalledTimes(1);
});

it.each(["prefix", "full", "worker", "converting"] as const)("D-T11-02/09 D-R1-T20 timer closes %s at the deadline", async stage => {
    vi.useFakeTimers();
    const run = setup();
    if (stage === "worker" || stage === "converting") await run.ready();
    if (stage === "full") await run.reads[0].complete();
    if (stage === "converting") run.send({ id: 4, status: "progress", fraction: 0.25 });
    run.elapsed(180000);
    await vi.advanceTimersByTimeAsync(180000);
    await expect(run.operation.promise).resolves.toEqual({ ok: false, code: "timeout" });
    if (stage === "prefix" || stage === "full") expect(run.reads.at(-1)?.abort).toHaveBeenCalledTimes(1);
    expect(run.worker.terminate).toHaveBeenCalledTimes(stage === "worker" || stage === "converting" ? 1 : 0);
    expect(vi.getTimerCount()).toBe(0);
});

it.each([179999, 180000, 180001])("D-T11-08 checks elapsed %i with timer callback still pending", async elapsed => {
    const run = setup();
    await run.ready();
    run.elapsed(elapsed);
    run.send(createResult());
    if (elapsed >= 180000) await expect(run.operation.promise).resolves.toEqual({ ok: false, code: "timeout" });
    else await expect(run.operation.promise).resolves.toMatchObject({ ok: true });
    expect(run.worker.terminate).toHaveBeenCalledTimes(1);
});

it("D-T11-02 D-R1-T20 times out during final output proof", async () => {
    const run = setup();
    await run.ready();
    run.now.mockReturnValue(180000).mockReturnValueOnce(179999);
    run.send(createResult());
    await expect(run.operation.promise).resolves.toEqual({ ok: false, code: "timeout" });
    expect(run.worker.terminate).toHaveBeenCalledTimes(1);
});

it("D-T11-08 cancellation request at deadline yields timeout", async () => {
    const run = setup();
    await run.ready();
    run.elapsed(180000);
    run.operation.cancel();
    await expect(run.operation.promise).resolves.toEqual({ ok: false, code: "timeout" });
    expect(run.worker.terminate).toHaveBeenCalledTimes(1);
});

it.each(["error", "messageerror", "native", "bad-proof", "bad-frames", "missing-id"] as const)(
    "D-T11-03/11 D-T12-11 refuses %s and closes transport once", async kind => {
        const run = setup();
        await run.ready();
        if (kind === "error") run.worker.onerror?.();
        if (kind === "messageerror") run.worker.onmessageerror?.();
        if (kind === "native") run.send({ id: 4, status: "error", code: "engine-run" });
        if (kind === "missing-id") run.send({ status: "error", code: "engine-run" });
        if (kind === "bad-proof") run.send({ ...createResult(), proof: { ticks: BigInt(6), timeScale: BigInt(1), encodedSamples: BigInt(221184) } });
        if (kind === "bad-frames") {
            const packet = createResult();
            new Uint8Array(packet.output)[626] = 0;
            run.send(packet);
        }
        const expected = {
            error: "engine-load", messageerror: "protocol", native: "engine-run", "bad-proof": "invalid-output",
            "bad-frames": "invalid-output", "missing-id": "protocol",
        };
        await expect(run.operation.promise).resolves.toEqual({ ok: false, code: expected[kind] });
        expect(run.worker.terminate).toHaveBeenCalledTimes(1);
        expect(run.worker.onmessage).toBeNull();
        expect(run.worker.onerror).toBeNull();
        expect(run.worker.onmessageerror).toBeNull();
    },
);

it("D-T11-10 D-T12-10 ignores callbacks captured before successful terminal ownership changes", async () => {
    const run = setup();
    await run.ready();
    const callback = run.worker.onmessage;
    const priorError = run.worker.onerror;
    run.send(createResult());
    run.operation.cancel();
    callback?.({ data: { id: 4, status: "error", code: "engine-run" } } as MessageEvent);
    priorError?.();
    await expect(run.operation.promise).resolves.toMatchObject({ ok: true });
    expect(run.worker.terminate).toHaveBeenCalledTimes(1);
});

it("D-T11-07 D-R1-T21 old cancelled operation cannot publish over new work", async () => {
    const prior = setup(validFile("old.mp4"));
    await prior.ready();
    const oldTerminal = prior.worker.onmessage;
    const cancelled = expect(prior.operation.promise).rejects.toMatchObject({ name: "AbortError" });
    prior.operation.cancel();
    const fresh = setup(validFile("new.mp4"));
    await fresh.ready();
    oldTerminal?.({ data: createResult() } as MessageEvent);
    await cancelled;
    expect(fresh.worker.terminate).not.toHaveBeenCalled();
    fresh.send(createResult());
    await expect(fresh.operation.promise).resolves.toMatchObject({ ok: true });
    expect(fresh.worker.terminate).toHaveBeenCalledTimes(1);
    expect(prior.worker.terminate).toHaveBeenCalledTimes(1);
});
