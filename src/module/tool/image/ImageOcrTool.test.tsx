/** @vitest-environment jsdom */
import { Blob as NodeBlob, File as NodeFile } from "node:buffer";
import { readFileSync } from "node:fs";
import { URL as NodeUrl } from "node:url";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ImageOcrTool } from "./ImageOcrTool";
import type { OcrExecutionOption, OcrSourceOutcome } from "./imageOcr.client";
import type { OcrFailureCode, OcrOutcome, OcrPreparation } from "./imageOcr";
import type { OcrRequest } from "./imageOcr.workerType";

const mock = vi.hoisted(() => ({
    inspect: vi.fn(),
    start: vi.fn(),
    track: vi.fn(),
    capture: vi.fn(),
}));
vi.mock("./imageOcr.client", () => ({ inspectOcrSource: mock.inspect, startOcrOperation: mock.start }));
vi.mock("@/module/observability", () => ({ trackEvent: mock.track, captureError: mock.capture }));

const toolId = "image-converter";
const identity = { toolId, slug: "image-to-text" };
const PRIVATE = "B_FILE_CANARY B_TEXT_CANARY https://private.invalid";
const preparation: OcrPreparation = {
    source: { width: 40, height: 35 }, target: { width: 40, height: 35 }, reduced: false,
};
const changeQuery = vi.fn();
const copy = vi.fn<() => Promise<void>>();
const createUrl = vi.fn<(blob: NodeBlob) => string>();
const revoke = vi.fn();
let host: HTMLDivElement;
let root: Root | null;
let urlSequence = 0;

function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}

function attempt() {
    const terminal = deferred<OcrOutcome>();
    const release = deferred<void>();
    const cancel = vi.fn();
    mock.start.mockReturnValueOnce({ promise: terminal.promise, released: release.promise, cancel });
    return { terminal, release, cancel };
}

function badge(selector: string) { return host.querySelector(selector)?.textContent; }
function input() { return host.querySelector<HTMLInputElement>("input[type=file]")!; }
function button(name: string) { return [...host.querySelectorAll("button")].find(value => value.textContent === name)!; }

function selection(file: File, width = 40, height = 35): OcrSourceOutcome {
    return { kind: "ready", source: { file, format: "jpeg", width, height } };
}

async function select(file?: File) {
    const picker = input();
    Object.defineProperty(picker, "files", { configurable: true, value: file ? [file] : [] });
    await act(async () => picker.dispatchEvent(new Event("change", { bubbles: true })));
}

async function ready(name = "letter.jpg", width = 40, height = 35) {
    const file = new File([new Uint8Array(1024)], name, { type: "image/jpeg" });
    mock.inspect.mockResolvedValueOnce(selection(file, width, height));
    await select(file);
    expect(button("Recognize text").disabled).toBe(false);
    return file;
}

async function click(name: string) {
    await act(async () => button(name).click());
}

async function complete(operation: ReturnType<typeof attempt>, outcome: OcrOutcome) {
    await act(async () => {
        operation.release.resolve();
        operation.terminal.resolve(outcome);
    });
}

function success(text: string): OcrOutcome {
    return { kind: "success", preparation, result: { kind: "text", text } };
}

async function result(text = "A\nβ") {
    const operation = attempt();
    await click("Recognize text");
    await complete(operation, success(text));
    return operation;
}

async function unmount() {
    const mounted = root;
    root = null;
    if (mounted) await act(async () => mounted.unmount());
}

beforeEach(async () => {
    vi.resetAllMocks();
    mock.inspect.mockImplementation(async (file: File) => selection(file));
    copy.mockResolvedValue(undefined);
    urlSequence = 0;
    createUrl.mockImplementation(() => "blob:local-result-" + ++urlSequence);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("Blob", NodeBlob);
    vi.stubGlobal("URL", Object.assign(class extends NodeUrl {}, { createObjectURL: createUrl, revokeObjectURL: revoke }));
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: copy } });
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root?.render(<ImageOcrTool toolId={toolId} query={{ private: PRIVATE }} setQuery={changeQuery} />));
});

afterEach(async () => {
    await unmount();
    host.remove();
    Reflect.deleteProperty(navigator, "clipboard");
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

it("B-T11-01 begins idle and captures the labelled single file before clearing the picker", async () => {
    expect(input().closest("label")?.textContent).toBe("Choose image");
    expect(input().multiple).toBe(false);
    expect(input().accept).toBe("image/jpeg,image/png,image/webp");
    expect(host.textContent).toContain("printed English");
    expect(button("Recognize text").disabled).toBe(true);
    expect(host.querySelector("progress")).toBeNull();
    expect(mock.inspect).not.toHaveBeenCalled();
    expect(mock.start).not.toHaveBeenCalled();
    expect(createUrl).not.toHaveBeenCalled();
    const chosen = new File([Uint8Array.from(readFileSync(new NodeUrl("../../../../test/fixtures/image-ocr/B01.png", import.meta.url)))], "B01.png");
    const read = deferred<OcrSourceOutcome>();
    mock.inspect.mockReturnValueOnce(read.promise);
    let value = "browser selection";
    Object.defineProperty(input(), "value", { configurable: true, get: () => value, set: next => { value = next; } });
    await select(chosen);
    expect(mock.inspect.mock.calls[0][0]).toBe(chosen);
    expect(input().value).toBe("");
    expect(badge("[role=status]")).toContain("Reading image");
    expect(mock.start).not.toHaveBeenCalled();
    await unmount();
    expect(mock.inspect.mock.calls[0][1].aborted).toBe(true);
    await act(async () => read.resolve(selection(chosen)));
    expect(createUrl).not.toHaveBeenCalled();
});

it.each([false, true])("B-T11-02 ignores a dismissed file dialog with current result %s", async hasResult => {
    await ready();
    if (hasResult) await result();
    const before = host.textContent;
    await select();
    expect(mock.inspect).toHaveBeenCalledOnce();
    expect(mock.start).toHaveBeenCalledTimes(hasResult ? 1 : 0);
    expect(host.textContent).toBe(before);
    expect(revoke).not.toHaveBeenCalled();
});

it("B-T11-03 exposes source dimensions, format and literal name without decoding a preview", async () => {
    await ready("<b>private</b>.jpg");
    expect(host.textContent).toContain("<b>private</b>.jpg");
    expect(host.textContent).toContain("40 × 35 px");
    expect(host.textContent).toContain("1.0 KiB");
    expect(host.textContent).toContain("JPEG");
    expect(host.querySelector("b, img, a")).toBeNull();
    expect(createUrl).not.toHaveBeenCalled();
    expect(mock.start).not.toHaveBeenCalled();
});

it.each([
    ["empty", "Choose a nonempty image up to 25 MiB."],
    ["signature", "Choose a JPEG, PNG or WebP the browser can open."],
    ["pixel-limit", "Choose an image up to 30 megapixels."],
] as const)("B-T11-04 exposes an actionable safe %s alert and recovers on replacement", async (code, message) => {
    mock.inspect.mockResolvedValueOnce({ kind: "failed", code });
    await select(new File([], "failed.jpg"));
    expect(badge("[role=alert]")).toBe(message);
    expect(button("Recognize text").disabled).toBe(true);
    expect(mock.start).not.toHaveBeenCalled();
    expect(createUrl).not.toHaveBeenCalled();
    expect(mock.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    await ready();
    expect(host.querySelector("[role=alert]")).toBeNull();
});

it("B-T11-05 presents exact progress and preparation dimensions, with ordinary buttons and stable focus", async () => {
    await ready("large.jpg", 6000, 4500);
    const operation = attempt();
    input().focus();
    await click("Recognize text");
    expect(mock.start).toHaveBeenCalledOnce();
    expect(button("Recognize text").disabled).toBe(true);
    expect(badge("[role=status]")).toContain("Preparing image");
    const option = mock.start.mock.calls[0][0] as OcrExecutionOption;
    await act(async () => {
        option.onPreparation({ source: { width: 6000, height: 4500 }, target: { width: 2500, height: 1875 }, reduced: true });
        option.onProgress({ phase: "loading tesseract core", fraction: 0.25 });
    });
    const bar = host.querySelector("progress");
    expect(bar?.value).toBe(0.25);
    expect(bar?.max).toBe(1);
    expect(document.getElementById(bar!.getAttribute("aria-labelledby")!)?.textContent).toContain("Loading text engine");
    expect(host.textContent).toContain("Reduced from 6000 × 4500 px to 2500 × 1875 px");
    expect(document.activeElement).toBe(input());
    await click("Cancel");
    expect(operation.cancel).toHaveBeenCalledOnce();
});

it("B-T08-10 / B-SUP-03 changes live phase without carrying an old fraction or inventing progress", async () => {
    await ready();
    const operation = attempt();
    await click("Recognize text");
    const option = mock.start.mock.calls[0][0] as OcrExecutionOption;
    await act(async () => option.onProgress({ phase: "loading tesseract core", fraction: 0.75 }));
    expect(host.querySelector("progress")?.getAttribute("value")).toBe("0.75");
    for (const phase of ["loading language traineddata", "initializing api", "recognizing text"] as const) {
        await act(async () => option.onPhase?.(phase));
        expect(host.querySelector("progress")?.hasAttribute("value")).toBe(false);
    }
    expect(badge("[role=status]")).toContain("Recognizing text");
    await complete(operation, { kind: "success", result: { kind: "no-text" }, preparation });
    expect(host.querySelector("progress")).toBeNull();
    expect(badge("[role=status]")).toContain("No text found");
    expect(host.querySelector("[role=alert]")).toBeNull();
});

it("B-T11-06 displays line breaks and publishes only one content-free execution event", async () => {
    await ready();
    await result("first\n\nlast");
    expect(badge("pre")).toBe("first\n\nlast");
    expect(host.querySelector("pre")?.classList.contains("whitespace-pre-wrap")).toBe(true);
    expect(createUrl).toHaveBeenCalledOnce();
    expect(mock.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", identity]]);
    expect(changeQuery).not.toHaveBeenCalled();
    expect(host.querySelector("[role=alert]")).toBeNull();
    await unmount();
    expect(revoke.mock.calls).toEqual([["blob:local-result-1"]]);
});

it("B-T11-07 handles no text as success without exports or clipboard activity", async () => {
    await ready();
    const operation = attempt();
    await click("Recognize text");
    await complete(operation, { kind: "success", result: { kind: "no-text" }, preparation });
    expect(badge("[role=status]")).toBe("No text found. Try a clearer image with printed English text.");
    expect(host.querySelector("[role=alert], a, pre, progress")).toBeNull();
    expect(button("Copy")).toBeUndefined();
    expect(createUrl).not.toHaveBeenCalled();
    expect(copy).not.toHaveBeenCalled();
    expect(mock.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", identity]]);
});

it("B-T11-08 exports exact UTF-8 text and keeps Copy if Blob URL creation fails", async () => {
    await ready();
    await result();
    const blob = createUrl.mock.calls[0][0];
    expect(blob.type).toBe("text/plain;charset=utf-8");
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([0x41, 0x0a, 0xce, 0xb2]);
    expect(host.querySelector("a")?.getAttribute("download")).toBe("recognized-text.txt");
    expect(host.querySelector("a")?.getAttribute("href")).toBe("blob:local-result-1");
    await click("Copy");
    expect(copy.mock.calls).toEqual([["A\nβ"]]);
    createUrl.mockImplementationOnce(() => { throw new Error(PRIVATE); });
    await result("new");
    expect(revoke.mock.calls).toEqual([["blob:local-result-1"]]);
    expect(host.querySelector("a")).toBeNull();
    expect(badge("[role=status]")).toBe("Download unavailable. Use Copy to keep your text.");
    expect(badge("pre")).toBe("new");
    expect(host.textContent).not.toContain(PRIVATE);
    await click("Copy");
    expect(copy.mock.calls).toEqual([["A\nβ"], ["new"]]);
});

it("B-T11-09 cancels current work while retaining validated source and rejecting stale success", async () => {
    await ready("current.jpg");
    const operation = attempt();
    await click("Recognize text");
    const option = mock.start.mock.calls[0][0] as OcrExecutionOption;
    await act(async () => option.onProgress({ phase: "recognizing text", fraction: 0.5 }));
    await click("Cancel");
    expect(operation.cancel).toHaveBeenCalledOnce();
    expect(host.textContent).toContain("current.jpg");
    expect(host.querySelector("progress, a, [role=alert]")).toBeNull();
    expect(button("Recognize text").disabled).toBe(true);
    await act(async () => option.onProgress({ phase: "recognizing text", fraction: 1 }));
    await complete(operation, success(PRIVATE));
    expect(button("Recognize text").disabled).toBe(false);
    expect(host.textContent).not.toContain(PRIVATE);
    expect(mock.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    expect(createUrl).not.toHaveBeenCalled();
});

it("B-T11-10 shows actionable safe failure and retries only on explicit activation", async () => {
    await ready();
    const failed = attempt();
    await click("Recognize text");
    await complete(failed, { kind: "failed", code: "core-asset" });
    expect(badge("[role=alert]")).toBe("The text engine could not load. Check your connection and retry.");
    expect(mock.start).toHaveBeenCalledOnce();
    expect(button("Recognize text").disabled).toBe(false);
    expect(createUrl).not.toHaveBeenCalled();
    await result("new attempt");
    expect(mock.start).toHaveBeenCalledTimes(2);
    expect(badge("pre")).toBe("new attempt");
    expect(host.querySelector("[role=alert]")).toBeNull();
});

it("B-T11-11 / B-T06-07 protects replacement from old success and clipboard completions", async () => {
    await ready("A.jpg");
    await result("earlier");
    const oldCopy = deferred<void>();
    copy.mockReturnValueOnce(oldCopy.promise);
    await click("Copy");
    const a = attempt();
    await click("Recognize text");
    await act(async () => a.release.resolve());
    await ready("B.jpg");
    expect(a.cancel).toHaveBeenCalledOnce();
    const b = attempt();
    await click("Recognize text");
    await complete(a, success("A secret result"));
    await act(async () => oldCopy.resolve());
    expect(createUrl).toHaveBeenCalledOnce();
    expect(host.textContent).not.toContain("A secret result");
    expect(host.textContent).not.toContain("Copied.");
    await complete(b, success("B current result"));
    expect(badge("pre")).toBe("B current result");
    expect(mock.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", identity], ["tool_execution_succeeded", identity]]);
    expect(revoke.mock.calls).toEqual([["blob:local-result-1"]]);
    expect(changeQuery).not.toHaveBeenCalled();
});

it("B-T11-12 invalidates an old export once and blocks a duplicate start in the same event turn", async () => {
    await ready();
    await result("previous");
    const pending = attempt();
    await act(async () => {
        button("Recognize text").click();
        button("Recognize text").click();
    });
    expect(mock.start).toHaveBeenCalledTimes(2);
    expect(host.querySelector("a, pre")).toBeNull();
    expect(revoke.mock.calls).toEqual([["blob:local-result-1"]]);
    await unmount();
    expect(pending.cancel).toHaveBeenCalledOnce();
});

it.each(["copied", "failed"])("B-T11-13 Reset clears %s clipboard feedback, result and the picker", async copyStatus => {
    await ready();
    await result();
    if (copyStatus === "failed") copy.mockRejectedValueOnce(new Error(PRIVATE));
    await click("Copy");
    expect(badge("[role=status]")).toContain(copyStatus === "copied" ? "Copied." : "Copy did not work");
    let value = "file selection";
    Object.defineProperty(input(), "value", { configurable: true, get: () => value, set: next => { value = next; } });
    await click("Reset");
    expect(input().value).toBe("");
    expect(button("Recognize text").disabled).toBe(true);
    expect(host.querySelector("a, pre, [role=status]")).toBeNull();
    expect(revoke.mock.calls).toEqual([["blob:local-result-1"]]);
    expect(changeQuery).not.toHaveBeenCalled();
});

it.each(["initialization", "recognition"])("B-T06-08 Reset cancels active %s without late result or telemetry", async phase => {
    await ready();
    const active = attempt();
    await click("Recognize text");
    const option = mock.start.mock.calls[0][0] as OcrExecutionOption;
    await act(async () => option.onPhase?.(phase === "initialization" ? "initializing api" : "recognizing text"));
    await click("Reset");
    expect(active.cancel).toHaveBeenCalledOnce();
    expect(button("Recognize text").disabled).toBe(true);
    await complete(active, success(PRIVATE));
    expect(host.querySelector("a, pre, progress, [role=alert], [role=status]")).toBeNull();
    expect(createUrl).not.toHaveBeenCalled();
    expect(mock.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it("B-T11-14 / B-T06-09 unmount revokes a URL and prevents a pending clipboard completion", async () => {
    await ready();
    await result();
    const copying = deferred<void>();
    copy.mockReturnValueOnce(copying.promise);
    await click("Copy");
    await unmount();
    await act(async () => copying.reject(new Error(PRIVATE)));
    expect(revoke.mock.calls).toEqual([["blob:local-result-1"]]);
    expect(createUrl).toHaveBeenCalledOnce();
    expect(mock.capture).not.toHaveBeenCalled();
    expect(mock.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", identity]]);
});

it("B-T11-14 / B-T06-09 unmount rejects active and queued late callbacks", async () => {
    await ready();
    const pending = attempt();
    await click("Recognize text");
    const option = mock.start.mock.calls[0][0] as OcrExecutionOption;
    await select(new File([], "queued.jpg"));
    await unmount();
    await act(async () => option.onProgress({ phase: "recognizing text", fraction: 1 }));
    await complete(pending, success(PRIVATE));
    expect(pending.cancel).toHaveBeenCalledOnce();
    expect(mock.inspect).toHaveBeenCalledOnce();
    expect(createUrl).not.toHaveBeenCalled();
    expect(mock.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it("B-T11-15 uses the shared clipboard hook and preserves TXT download after denial", async () => {
    await ready();
    await result();
    copy.mockRejectedValueOnce(new Error(PRIVATE));
    await click("Copy");
    expect(copy.mock.calls).toEqual([["A\nβ"]]);
    expect(badge("[role=status]")).toBe("Copy did not work. Download the text or select it manually.");
    expect(host.querySelector("a")?.getAttribute("href")).toBe("blob:local-result-1");
    expect(host.textContent).not.toContain(PRIVATE);
    expect(mock.capture.mock.calls).toEqual([[new Error("Clipboard write failed"), { toolId, boundary: "ImageOcrTool.handleCopy" }]]);
});

it.each([
    ["Reset", "success"], ["Reset", "failure"], ["replacement", "success"], ["replacement", "failure"],
] as const)("B-T11-16 ignores stale clipboard outcome after %s (%s)", async (transition, outcome) => {
    await ready();
    await result();
    const pending = deferred<void>();
    copy.mockReturnValueOnce(pending.promise);
    await click("Copy");
    if (transition === "Reset") await click("Reset");
    else await result("replacement");
    await act(async () => {
        if (outcome === "success") pending.resolve();
        else pending.reject(new Error(PRIVATE));
    });
    expect(host.textContent).not.toMatch(/Copied\.|Copy did not work/);
    expect(mock.capture).not.toHaveBeenCalled();
    expect(mock.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied").every(([event]) => event === "tool_execution_succeeded")).toBe(true);
    expect(revoke.mock.calls).toEqual([["blob:local-result-1"]]);
});

it.each([false, true])("B-T11-17 keeps one queued selection behind native preparation (Reset %s)", async reset => {
    await ready("A.jpg");
    const held = attempt();
    await click("Recognize text");
    for (const name of ["B.jpg", "C.jpg", "D.jpg"]) await select(new File([name], name));
    expect(held.cancel).toHaveBeenCalledOnce();
    expect(mock.inspect).toHaveBeenCalledOnce();
    expect(button("Recognize text").disabled).toBe(true);
    expect(badge("[role=status]")).toContain("Waiting for image cleanup");
    if (reset) await click("Reset");
    await complete(held, success(PRIVATE));
    expect(mock.inspect.mock.calls.map(([file]) => file.name)).toEqual(reset ? ["A.jpg"] : ["A.jpg", "D.jpg"]);
    expect(button("Recognize text").disabled).toBe(reset);
    expect(host.textContent).not.toContain(PRIVATE);
    expect(createUrl).not.toHaveBeenCalled();
    expect(mock.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it.each([false, true])("B-T11-17 queues only the latest choice behind pending inspection (Reset %s)", async reset => {
    const held = deferred<OcrSourceOutcome>();
    mock.inspect.mockReturnValueOnce(held.promise);
    const a = new File(["a"], "A.jpg");
    await select(a);
    for (const name of ["B.jpg", "C.jpg", "D.jpg"]) await select(new File([name], name));
    expect(mock.inspect).toHaveBeenCalledOnce();
    expect(mock.inspect.mock.calls[0][1].aborted).toBe(true);
    if (reset) await click("Reset");
    await act(async () => held.resolve(selection(a)));
    expect(mock.inspect.mock.calls.map(([file]) => file.name)).toEqual(reset ? ["A.jpg"] : ["A.jpg", "D.jpg"]);
    expect(host.textContent).not.toContain("A.jpg");
    expect(button("Recognize text").disabled).toBe(reset);
    expect(mock.start).not.toHaveBeenCalled();
});

it("B-T09-09 / B-T13-03 renders markup-looking text literally and never reports injected private diagnostics", async () => {
    const appError = vi.spyOn(console, "error").mockImplementation(() => {});
    const appLog = vi.spyOn(console, "log").mockImplementation(() => {});
    mock.inspect.mockRejectedValueOnce(new Error(PRIVATE));
    await select(new File(["image"], "private.jpg"));
    expect(badge("[role=alert]")).toBe("Choose a JPEG, PNG or WebP the browser can open.");
    await ready();
    mock.start.mockImplementationOnce(() => { throw new Error(PRIVATE); });
    await click("Recognize text");
    expect(badge("[role=alert]")).toBe("Text recognition failed. Try a different image or retry.");
    const pending = attempt();
    await click("Recognize text");
    const option = mock.start.mock.calls.at(-1)?.[0] as OcrExecutionOption;
    await act(async () => {
        option.onPhase?.(PRIVATE as never);
        option.onProgress({ phase: PRIVATE as never, fraction: 0.5 });
    });
    expect(host.textContent).not.toContain(PRIVATE);
    const text = "<img src=x onerror=alert(1)>\n\n<script>canary()</script>";
    await complete(pending, success(text));
    expect(badge("pre")).toBe(text);
    expect(host.querySelector("script, img")).toBeNull();
    await click("Copy");
    expect(copy.mock.calls).toEqual([[text]]);
    expect(await createUrl.mock.calls[0][0].text()).toBe(text);
    expect(appError).not.toHaveBeenCalled();
    expect(appLog).not.toHaveBeenCalled();
    expect(mock.capture).not.toHaveBeenCalled();
    expect(mock.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", identity], ["tool_result_copied", identity]]);
    expect(changeQuery).not.toHaveBeenCalled();
});

it("B-T13-01 processes private bytes across the real adapter and exports without content in side effects", async () => {
    const adapter = await vi.importActual<typeof import("./imageOcr.client")>("./imageOcr.client");
    const storage = vi.spyOn(Storage.prototype, "setItem");
    const appError = vi.spyOn(console, "error").mockImplementation(() => {});
    const appLog = vi.spyOn(console, "log").mockImplementation(() => {});
    const fetchSpy = vi.fn();
    const posted = vi.fn();
    const closed = vi.fn();
    const selected = new NodeFile([Uint8Array.of(255, 216), PRIVATE], "B_FILE_CANARY.jpg") as unknown as File;
    const prepared = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 101);
    const bitmap = { width: 40, height: 35, close: vi.fn() };
    class TestCanvas {
        getContext() { return { fillRect() {}, drawImage() {} }; }
        async convertToBlob() { return new Blob([prepared], { type: "image/png" }); }
    }
    class TestWorker {
        onmessage: ((event: MessageEvent) => void) | null = null;
        postMessage(packet: OcrRequest, transfer?: ArrayBuffer[]) {
            posted(structuredClone(packet, { transfer }));
            const { workerId, jobId, action } = packet;
            const data = action === "load" ? { loaded: true } : action === "loadLanguage" ? "eng"
                : action === "initialize" ? undefined : { text: "B_TEXT_CANARY" };
            this.onmessage?.(new MessageEvent("message", { data: { workerId, jobId, action, status: "resolve", data } }));
        }
        terminate() { closed(); }
    }
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubGlobal("createImageBitmap", vi.fn(async () => bitmap));
    vi.stubGlobal("OffscreenCanvas", TestCanvas);
    vi.stubGlobal("WebAssembly", { validate: () => true });
    vi.stubGlobal("Worker", TestWorker);
    mock.inspect.mockImplementationOnce(adapter.inspectOcrSource);
    mock.start.mockImplementationOnce(adapter.startOcrOperation);
    const href = window.location.href;
    await select(selected);
    await click("Recognize text");
    const link = host.querySelector("a")!;
    const clickDownload = vi.fn((event: Event) => { event.preventDefault(); });
    link.addEventListener("click", clickDownload, { once: true });
    await act(async () => link.click());
    await click("Copy");
    expect(clickDownload).toHaveBeenCalledOnce();
    expect(posted.mock.calls.map(([packet]) => packet.action)).toEqual(["load", "loadLanguage", "initialize", "recognize"]);
    expect([...posted.mock.calls[3][0].payload.image]).toEqual([...prepared]);
    expect(closed).toHaveBeenCalledOnce();
    expect(link.getAttribute("href")).toBe("blob:local-result-1");
    expect(copy.mock.calls).toEqual([["B_TEXT_CANARY"]]);
    expect(mock.track.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", identity], ["tool_result_copied", identity]]);
    expect(window.location.href).toBe(href);
    for (const spy of [fetchSpy, storage, appError, appLog, mock.capture, changeQuery]) expect(spy).not.toHaveBeenCalled();
    await click("Reset");
    expect(revoke.mock.calls).toEqual([["blob:local-result-1"]]);
    expect(host.querySelector("a, pre")).toBeNull();
});

it("B-SUP-12 assigns preparation errors to a fixed alert and does not expose stale exports", async () => {
    await ready();
    await result("earlier");
    const next = attempt();
    await click("Recognize text");
    await complete(next, { kind: "failed", code: "preprocess" as OcrFailureCode });
    expect(badge("[role=alert]")).toBe("The image could not be prepared. Try a smaller image.");
    expect(host.querySelector("a, pre")).toBeNull();
    expect(revoke.mock.calls).toEqual([["blob:local-result-1"]]);
});
