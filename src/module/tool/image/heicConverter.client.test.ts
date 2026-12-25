import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { startHeicOperation, startHeicPhotoOperation } from "./heicConverter.client";
import type { HeicPhotoRequest } from "./heicConverter.workerType";

class WorkerFixture {
    static instance: WorkerFixture[] = [];
    onmessage: ((event: MessageEvent) => void) | null = null;
    onerror: ((event: ErrorEvent) => void) | null = null;
    onmessageerror: (() => void) | null = null;
    terminate = vi.fn();
    postMessage = vi.fn();
    constructor() { WorkerFixture.instance.push(this); }
    respond(data: unknown) { this.onmessage?.({ data } as MessageEvent); }
}
beforeEach(() => { WorkerFixture.instance = []; vi.stubGlobal("Worker", WorkerFixture); });
afterEach(() => vi.unstubAllGlobals());
const file = new File(["data"], "test.heic");
const success = { id: 1, status: "inspected", sourceWidth: 50, sourceHeight: 25, previewBlob: new Blob(["png"], { type: "image/png" }) };
const photoRequest: HeicPhotoRequest = {
    protocol: "heic-photo-r9", id: 1, sourceId: "photo-1", operation: "convert-photo", file,
    selection: "decoder-default", expectedWidth: 50, expectedHeight: 25, options: { target: "webp", quality: 90 },
};
const photoReply = {
    protocol: photoRequest.protocol, id: 1, sourceId: photoRequest.sourceId, status: "converted",
    selection: "decoder-default", sourceWidth: 50, sourceHeight: 25, blob: new Blob(["webp"], { type: "image/webp" }),
};

it("terminates a photo worker on a wrong packet and ignores any later terminal reply", async () => {
    const operation = startHeicPhotoOperation(photoRequest);
    const worker = WorkerFixture.instance[0];
    const handler = worker.onmessage;
    const failed = expect(operation.promise).rejects.toMatchObject({ category: "worker-response-invalid" });
    worker.respond({ ...photoReply, sourceId: "other-photo" });
    handler?.({ data: photoReply } as MessageEvent);
    await failed;
    operation.cancel();
    expect(worker.terminate).toHaveBeenCalledOnce();
});

it("rejects malformed requests without startup and terminates a cancelled photo operation once", async () => {
    expect(() => startHeicPhotoOperation({ ...photoRequest, expectedHeight: 1_000_000 })).toThrow();
    expect(WorkerFixture.instance).toHaveLength(0);
    const operation = startHeicPhotoOperation(photoRequest);
    const worker = WorkerFixture.instance[0];
    const handler = worker.onmessage;
    const cancelled = expect(operation.promise).rejects.toMatchObject({ name: "AbortError" });
    operation.cancel();
    handler?.({ data: photoReply } as MessageEvent);
    await cancelled;
    operation.cancel();
    expect(worker.terminate).toHaveBeenCalledOnce();
});

it("size precheck constructs no worker for empty or oversized sources", () => {
    expect(() => startHeicOperation({ id: 1, operation: "inspect", file: new File([], "empty.heic") })).toThrow();
    expect(() => startHeicOperation({ id: 1, operation: "inspect", file: new File([new Uint8Array(26_214_401)], "large.heic") })).toThrow();
    expect(WorkerFixture.instance).toHaveLength(0);
});
it("terminal inspection success terminates exactly once", async () => {
    const operation = startHeicOperation({ id: 1, operation: "inspect", file });
    const worker = WorkerFixture.instance[0];
    worker.respond(success);
    await expect(operation.promise).resolves.toEqual(success);
    operation.cancel();
    expect(worker.terminate).toHaveBeenCalledTimes(1);
});
it("ignores stale identities and cancels/settles pending operations", async () => {
    const operation = startHeicOperation({ id: 1, operation: "inspect", file });
    const worker = WorkerFixture.instance[0];
    const handler = worker.onmessage;
    worker.respond({ ...success, id: 0 });
    expect(worker.terminate).not.toHaveBeenCalled();
    const cancelled = expect(operation.promise).rejects.toMatchObject({ name: "AbortError" });
    operation.cancel();
    handler?.({ data: success } as MessageEvent);
    await cancelled;
    expect(worker.onmessage).toBeNull();
    expect(worker.terminate).toHaveBeenCalledTimes(1);
});
it("bounded worker error terminates and rejects without diagnostic leakage", async () => {
    const operation = startHeicOperation({ id: 1, operation: "inspect", file });
    const failure = expect(operation.promise).rejects.toMatchObject({ category: "decode-failed" });
    WorkerFixture.instance[0].respond({ id: 1, status: "error", category: "decode-failed" });
    await failure;
    expect(WorkerFixture.instance[0].terminate).toHaveBeenCalledOnce();
});
it("conversion MIME mismatch is a recoverable encode failure", async () => {
    const operation = startHeicOperation({ id: 1, operation: "convert", file, target: "jpeg", quality: 60 });
    const failure = expect(operation.promise).rejects.toMatchObject({ category: "worker-response-invalid" });
    WorkerFixture.instance[0].respond({ id: 1, status: "converted", sourceWidth: 50, sourceHeight: 25, blob: new Blob(["png"], { type: "image/png" }) });
    await failure;
    expect(WorkerFixture.instance[0].terminate).toHaveBeenCalledOnce();
});
it("malformed terminal response terminates as a safe failure", async () => {
    const operation = startHeicOperation({ id: 1, operation: "inspect", file });
    const failure = expect(operation.promise).rejects.toMatchObject({ category: "worker-response-invalid" });
    WorkerFixture.instance[0].respond({ ...success, stack: "private" });
    await failure;
    expect(WorkerFixture.instance[0].terminate).toHaveBeenCalledOnce();
});
it("browser worker errors terminate without exposing their message", async () => {
    const operation = startHeicOperation({ id: 1, operation: "inspect", file });
    const failure = expect(operation.promise).rejects.toMatchObject({ category: "worker-runtime-failed" });
    WorkerFixture.instance[0].onerror?.({ preventDefault: vi.fn(), message: "private" } as unknown as ErrorEvent);
    await failure;
    expect(WorkerFixture.instance[0].terminate).toHaveBeenCalledOnce();
});
it("worker construction failure gives startup recovery without the browser exception", () => {
    vi.stubGlobal("Worker", class { constructor() { throw new Error("PRIVATE_DETAIL"); } });
    expect(() => startHeicOperation({ id: 1, operation: "inspect", file })).toThrow("browser could not create the decoder worker. Reload the page");
});
it("message deserialization failure terminates as a runtime failure", async () => {
    const operation = startHeicOperation({ id: 1, operation: "inspect", file });
    const rejected = expect(operation.promise).rejects.toMatchObject({ category: "worker-runtime-failed" });
    WorkerFixture.instance[0].onmessageerror?.();
    await rejected;
    expect(WorkerFixture.instance[0].terminate).toHaveBeenCalledOnce();
});
it("worker source limit feedback retains bounded actual dimensions", async () => {
    const operation = startHeicOperation({ id: 1, operation: "inspect", file });
    const rejected = expect(operation.promise).rejects.toThrow("8256 × 5504 px (45,441,024 pixels)");
    WorkerFixture.instance[0].respond({ id: 1, status: "error", category: "source-dimension-limit", sourceWidth: 8256, sourceHeight: 5504 });
    await rejected;
    expect(WorkerFixture.instance[0].terminate).toHaveBeenCalledOnce();
});
