import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { startMarkdownOperation } from "./markdownRunner.client";
import type { MarkdownWorkerRequest } from "./markdown.workerType";

class WorkerFixture {
    static instances: WorkerFixture[] = [];
    static startup = 0;
    static failConstruction = false;
    static failPost = false;
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onerror: ((event: { preventDefault(): void }) => void) | null = null;
    onmessageerror: (() => void) | null = null;
    terminate = vi.fn();
    request?: MarkdownWorkerRequest;
    postMessage = vi.fn((request: MarkdownWorkerRequest) => {
        this.request = request;
        if (WorkerFixture.failPost) throw new Error("PRIVATE-POST");
    });

    constructor(readonly url: URL, readonly options: WorkerOptions) {
        vi.advanceTimersByTime(WorkerFixture.startup);
        if (WorkerFixture.failConstruction) throw new Error("PRIVATE-CONSTRUCTOR");
        WorkerFixture.instances.push(this);
    }

    respond(value: unknown) {
        this.onmessage?.({ data: value });
    }

    get id() { return this.request!.id; }
    get success() { return { id: this.id, status: "success", output: "<p>ok</p>" }; }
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
    const operation = startMarkdownOperation("PRIVATE-MARKDOWN-SOURCE");
    return { operation, worker: WorkerFixture.instances.at(-1)! };
}
function cleaned(worker: WorkerFixture) {
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(worker.onmessage).toBeNull();
    expect(worker.onerror).toBeNull();
    expect(worker.onmessageerror).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
}

it("uses fresh module workers, increasing IDs and ignores stale replies", async () => {
    const first = begin();
    expect(first.worker.url.pathname).toMatch(/markdown\.worker\.ts$/);
    expect(first.worker.options).toEqual({ type: "module" });
    expect(first.worker.request).toEqual({ id: expect.any(Number), source: "PRIVATE-MARKDOWN-SOURCE", direction: "markdown-to-html" });
    first.worker.respond({ ...first.worker.success, id: first.worker.id + 1 });
    expect(first.worker.terminate).not.toHaveBeenCalled();
    first.worker.respond(first.worker.success);
    await expect(first.operation.promise).resolves.toBe("<p>ok</p>");
    first.operation.cancel();
    cleaned(first.worker);

    const second = begin();
    expect(second.worker).not.toBe(first.worker);
    expect(second.worker.id).toBeGreaterThan(first.worker.id);
    second.worker.respond(second.worker.success);
    await expect(second.operation.promise).resolves.toBe("<p>ok</p>");
    cleaned(second.worker);
});

it("rejects oversized UTF-8 input before construction", async () => {
    const operation = startMarkdownOperation("😀".repeat(32_768) + "a");
    operation.cancel();
    await expect(operation.promise).rejects.toMatchObject({ category: "input-too-large" });
    expect(WorkerFixture.instances).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
});

it("returns a content-free startup failure without falling back to a parser", async () => {
    WorkerFixture.failConstruction = true;
    await expect(startMarkdownOperation("# ok").promise).rejects.toMatchObject({
        category: "worker-unavailable", message: "Markdown conversion failed.",
    });
    WorkerFixture.failConstruction = false;
    WorkerFixture.failPost = true;
    const { operation, worker } = begin();
    await expect(operation.promise).rejects.toMatchObject({
        category: "worker-unavailable", message: "Markdown conversion failed.",
    });
    cleaned(worker);
});

it.each(["input-too-large", "output-too-large", "processing-failed"])("terminates and propagates %s", async category => {
    const { operation, worker } = begin();
    worker.respond({ id: worker.id, status: "error", category });
    await expect(operation.promise).rejects.toMatchObject({ category });
    cleaned(worker);
});

it.each(["extra-field", "missing-id", "oversized", "runtime", "message"])("rejects %s as protocol", async kind => {
    const { operation, worker } = begin();
    if (kind === "runtime") worker.onerror?.({ preventDefault: vi.fn() });
    else if (kind === "message") worker.onmessageerror?.();
    else if (kind === "missing-id") worker.respond({ status: "success", output: "x" });
    else if (kind === "oversized") worker.respond({ ...worker.success, output: "x".repeat(1_048_577) });
    else worker.respond({ ...worker.success, detail: "PRIVATE-DIAGNOSTIC" });
    await expect(operation.promise).rejects.toMatchObject({ category: "protocol" });
    cleaned(worker);
});

it.each([0, 500, 3_000])("includes %i ms startup in the watchdog and drops late replies", async startup => {
    WorkerFixture.startup = startup;
    const { operation, worker } = begin();
    const receive = worker.onmessage;
    const rejected = expect(operation.promise).rejects.toMatchObject({ category: "timeout" });
    if (startup < 3_000) {
        await vi.advanceTimersByTimeAsync(2_999 - startup);
        expect(worker.terminate).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        receive?.({ data: worker.success });
    } else expect(worker.postMessage).not.toHaveBeenCalled();
    await rejected;
    operation.cancel();
    cleaned(worker);
});

it("cancels once with AbortError and drops late success", async () => {
    const { operation, worker } = begin();
    const receive = worker.onmessage;
    operation.cancel();
    receive?.({ data: worker.success });
    operation.cancel();
    await expect(operation.promise).rejects.toMatchObject({ name: "AbortError", message: "Operation cancelled" });
    cleaned(worker);
});

it("validates reverse responses and rejects unsupported directions before constructing a worker", async () => {
    const operation = startMarkdownOperation("<p>ok</p>", "html-to-markdown");
    const worker = WorkerFixture.instances[0];
    expect(worker.request).toEqual({ id: worker.id, source: "<p>ok</p>", direction: "html-to-markdown" });
    worker.respond({ ...worker.success, output: "ok\n" });
    await expect(operation.promise).resolves.toBe("ok\n");
    cleaned(worker);
    const invalid = startMarkdownOperation("x", "other" as never);
    await expect(invalid.promise).rejects.toMatchObject({ category: "protocol" });
    expect(WorkerFixture.instances).toHaveLength(1);
});
