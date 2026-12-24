import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { startRegexOperation } from "./regexRunner.client";
import type { RegexWorkerRequest } from "./regex.workerType";

class WorkerFixture {
    static instances: WorkerFixture[] = [];
    static startup = 0;
    static failConstruction = false;
    static failPost = false;
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onerror: ((event: { preventDefault(): void }) => void) | null = null;
    onmessageerror: (() => void) | null = null;
    terminate = vi.fn();
    postMessage = vi.fn((request: RegexWorkerRequest) => {
        this.id = request.id;
        if (WorkerFixture.failPost) throw new Error("PRIVATE-POST");
    });
    id = 0;

    constructor(readonly url: URL, readonly options: WorkerOptions) {
        vi.advanceTimersByTime(WorkerFixture.startup);
        if (WorkerFixture.failConstruction) throw new Error("PRIVATE-CONSTRUCTOR");
        WorkerFixture.instances.push(this);
    }

    success(id = this.id) {
        return { id, status: "success", matches: [], truncated: false };
    }
}

beforeEach(() => {
    vi.useFakeTimers();
    WorkerFixture.instances = [];
    WorkerFixture.startup = 0;
    WorkerFixture.failPost = false;
    WorkerFixture.failConstruction = false;
    vi.stubGlobal("Worker", WorkerFixture);
});

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function begin() {
    const operation = startRegexOperation("[", "g", "PRIVATE-TEST-TEXT");
    const worker = WorkerFixture.instances.at(-1)!;
    return { operation, worker };
}

function cleaned(worker: WorkerFixture) {
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(worker.onmessage).toBeNull();
    expect(worker.onerror).toBeNull();
    expect(worker.onmessageerror).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
}

it("uses a fresh module worker with increasing IDs and no main-thread syntax check", async () => {
    const first = begin();
    expect(first.worker.url.pathname).toMatch(/regex\.worker\.ts$/);
    expect(first.worker.options).toEqual({ type: "module" });
    expect(first.worker.postMessage).toHaveBeenCalledWith({
        id: first.worker.id, pattern: "[", flags: "g", text: "PRIVATE-TEST-TEXT",
    });
    first.worker.onmessage?.({ data: first.worker.success(first.worker.id + 1) });
    expect(first.worker.terminate).not.toHaveBeenCalled();
    first.worker.onmessage?.({ data: first.worker.success() });
    await expect(first.operation.promise).resolves.toEqual({ matches: [], truncated: false });
    first.operation.cancel();
    cleaned(first.worker);

    const second = begin();
    expect(second.worker).not.toBe(first.worker);
    expect(second.worker.id).toBeGreaterThan(first.worker.id);
    second.worker.onmessage?.({ data: second.worker.success() });
    await second.operation.promise;
    cleaned(second.worker);
});

it.each([
    ["x".repeat(513), "v", "", "input-too-large"],
    ["", "", "x".repeat(32_769), "input-too-large"],
    ["", "ig", "", "invalid-flags"],
])("rejects invalid inputs before worker construction", async (pattern, flags, text, category) => {
    const operation = startRegexOperation(pattern, flags, text);
    operation.cancel();
    await expect(operation.promise).rejects.toMatchObject({ category });
    expect(WorkerFixture.instances).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
});

it("returns content-free constructor and post failures", async () => {
    WorkerFixture.failConstruction = true;
    await expect(startRegexOperation("a", "", "a").promise).rejects.toMatchObject({
        category: "worker-unavailable", message: "Regular-expression operation failed.",
    });
    WorkerFixture.failConstruction = false;
    WorkerFixture.failPost = true;
    const { operation, worker } = begin();
    await expect(operation.promise).rejects.toMatchObject({
        category: "worker-unavailable", message: "Regular-expression operation failed.",
    });
    cleaned(worker);
});

it.each(["invalid-pattern", "processing-failed", "malformed", "missing-id", "runtime", "message"])(
    "terminates once on %s", async kind => {
        const { operation, worker } = begin();
        const rejected = expect(operation.promise).rejects.toMatchObject({
            category: kind === "invalid-pattern" ? kind : "protocol",
        });
        if (kind === "runtime") worker.onerror?.({ preventDefault: vi.fn() });
        else if (kind === "message") worker.onmessageerror?.();
        else if (kind === "missing-id") worker.onmessage?.({ data: null });
        else if (kind === "malformed") worker.onmessage?.({ data: { ...worker.success(), extra: 1 } });
        else worker.onmessage?.({ data: { id: worker.id, status: "error", category: kind } });
        await rejected;
        cleaned(worker);
    },
);

it.each([0, 350, 2_000])("includes %i ms startup in the watchdog and ignores late replies", async startup => {
    WorkerFixture.startup = startup;
    const { operation, worker } = begin();
    const receive = worker.onmessage;
    const rejected = expect(operation.promise).rejects.toMatchObject({ category: "timeout" });
    if (startup < 2_000) {
        await vi.advanceTimersByTimeAsync(1_999 - startup);
        expect(worker.terminate).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
    } else expect(worker.postMessage).not.toHaveBeenCalled();
    await rejected;
    receive?.({ data: worker.success() });
    operation.cancel();
    cleaned(worker);
});

it("cancels with AbortError and ignores late messages and repeated cancels", async () => {
    const { operation, worker } = begin();
    const receive = worker.onmessage;
    const rejected = expect(operation.promise).rejects.toMatchObject({ name: "AbortError", message: "Operation cancelled" });
    operation.cancel();
    receive?.({ data: worker.success() });
    operation.cancel();
    await rejected;
    cleaned(worker);
});
