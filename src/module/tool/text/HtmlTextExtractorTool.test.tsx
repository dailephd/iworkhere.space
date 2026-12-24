// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { HtmlTextExtractorTool } from "./HtmlTextExtractorTool";
import type { TextHtmlWorkerRequest } from "./textHtml.workerType";

const telemetry = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => telemetry);

class ControlledWorker {
    static current: ControlledWorker | null;
    onmessage: ((event: { data: unknown }) => void) | null = null;
    request?: TextHtmlWorkerRequest;
    terminate = vi.fn();
    constructor() { ControlledWorker.current = this; }
    postMessage(request: TextHtmlWorkerRequest) { this.request = request; }
    resolve(output: string) {
        this.onmessage?.({ data: { id: this.request!.id, status: "success", output } });
    }
}

let host: HTMLDivElement;
let root: Root | null;
const writeText = vi.fn();
const setQuery = vi.fn();
const fetchRequest = vi.fn();
const input = () => host.querySelector("textarea")!;
const output = () => host.querySelector("textarea[readonly]") as HTMLTextAreaElement;
const fileInput = () => host.querySelector<HTMLInputElement>('input[type="file"]')!;
const status = () => host.querySelector('[role="status"]')?.textContent;
const alert = () => host.querySelector('[role="alert"]')?.textContent;

async function click(text: string) {
    const target = [...host.querySelectorAll("button")].find(button => button.textContent === text)!;
    await act(async () => target.click());
}

async function direction(value: TextHtmlWorkerRequest["direction"]) {
    const select = host.querySelector("select")!;
    await act(async () => {
        select.value = value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
    });
}

async function edit(value: string) {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
        set.call(input(), value);
        input().dispatchEvent(new Event("input", { bubbles: true }));
    });
}

async function choose(file: File) {
    Object.defineProperty(fileInput(), "files", { configurable: true, value: [file] });
    await act(async () => fileInput().dispatchEvent(new Event("change", { bubbles: true })));
}

function fixture(name: string, bytes: number[], read = vi.fn(async () => Uint8Array.from(bytes).buffer)) {
    const file = new File([Uint8Array.from(bytes)], name);
    Object.defineProperty(file, "arrayBuffer", { value: read });
    return { file, read };
}

beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("Worker", ControlledWorker);
    vi.stubGlobal("fetch", fetchRequest);
    vi.stubGlobal("TextDecoder", TextDecoder);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    writeText.mockResolvedValue(undefined);
    ControlledWorker.current = null;
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root?.render(createElement(HtmlTextExtractorTool, { toolId: "html-text-extractor", setQuery })));
});

afterEach(async () => {
    await act(async () => root?.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

test.each([
    ["html-to-text", "HTML input", "Plain text output", "Extract text", "<p>private</p>", "private"],
    ["text-to-html", "Plain text input", "HTML output", "Convert to HTML", "private", "<p>private</p>"],
] as const)("uses the actual runner and copies only explicit current output in %s", async (mode, label, outputLabel, action, source, value) => {
    const select = host.querySelector("select")!;
    expect(select.value).toBe("html-to-text");
    if (mode === "text-to-html") await direction(mode);
    expect(input().labels?.[0].textContent).toBe(label);
    expect(output().labels?.[0].textContent).toBe(outputLabel);
    expect([...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].map(option => option.checked))
        .toEqual(mode === "html-to-text" ? [true, true, false, false, false] : [true, false, false]);
    await edit(source);
    await click(action);
    const worker = ControlledWorker.current!;
    expect(worker.request).toMatchObject({ direction: mode, source });
    await act(async () => worker.resolve(value));
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(output().value).toBe(value);
    expect(host.querySelector("script, a, iframe, img")).toBeNull();
    expect(writeText).not.toHaveBeenCalled();
    await click("Copy result");
    expect(writeText).toHaveBeenCalledWith(value);
    expect(telemetry.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([
        ["tool_execution_succeeded", { toolId: "html-text-extractor", slug: "html-text-extractor" }],
        ["tool_result_copied", { toolId: "html-text-extractor", slug: "html-text-extractor" }],
    ]);
    expect(telemetry.captureError).not.toHaveBeenCalled();
    expect(fetchRequest).not.toHaveBeenCalled();
    expect(setQuery).not.toHaveBeenCalled();
});

test("cancels on option changes and switching, restores mode choices, and resets focus", async () => {
    await edit("current");
    await click("Extract text");
    const worker = ControlledWorker.current!;
    const receive = worker.onmessage!;
    const option = () => host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[2];
    await act(async () => option().click());
    expect(worker.terminate).toHaveBeenCalledOnce();
    await act(async () => receive({ data: { id: worker.request!.id, status: "success", output: "stale" } }));
    expect(output().value).toBe("");
    expect(telemetry.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    await direction("text-to-html");
    await click("Convert to HTML");
    const second = ControlledWorker.current!;
    await direction("html-to-text");
    expect(second.terminate).toHaveBeenCalledOnce();
    expect(input().value).toBe("current");
    expect(option().checked).toBe(true);
    await click("Reset");
    expect(input().value).toBe("");
    expect(option().checked).toBe(false);
    expect(document.activeElement).toBe(input());
});

test("renders bounded empty and clipboard failure feedback and cancels at unmount", async () => {
    await edit("<script>ignored()</script>");
    await click("Extract text");
    await act(async () => ControlledWorker.current!.resolve(""));
    expect(status()).toBe("No readable text was found in this HTML.");
    await click("Extract text");
    await act(async () => ControlledWorker.current!.resolve("x"));
    writeText.mockRejectedValueOnce(new Error("RAW PRIVATE ERROR"));
    await click("Copy result");
    expect(alert()).toBe("Failed to copy to clipboard.");
    await click("Extract text");
    const worker = ControlledWorker.current!;
    await act(async () => root!.unmount());
    root = null;
    expect(worker.terminate).toHaveBeenCalledOnce();
});

test("validates file types, size and UTF-8 before replacing input", async () => {
    await edit("keep");
    const invalid = fixture("private.txt", [88]);
    await choose(invalid.file);
    expect(invalid.read).not.toHaveBeenCalled();
    expect(alert()).toBe("Choose an .html or .htm file.");
    const oversized = fixture("private.htm", []);
    Object.defineProperty(oversized.file, "size", { value: 131_073 });
    await choose(oversized.file);
    expect(oversized.read).not.toHaveBeenCalled();
    const invalidEncoding = fixture("private.html", [0xc3, 0x28]);
    await choose(invalidEncoding.file);
    expect(alert()).toBe("The selected file is not valid UTF-8.");
    expect(input().value).toBe("keep");
    const file = fixture("private.HTM", [0xef, 0xbb, 0xbf, 88]);
    await choose(file.file);
    expect(input().value).toBe("\uFEFFX");
    expect(fileInput().value).toBe("");
    await choose(file.file);
    expect(file.read).toHaveBeenCalledTimes(2);
    expect(ControlledWorker.current).toBeNull();
});

test("ignores stale file completions and reports read failures", async () => {
    const pending = Promise.withResolvers<ArrayBuffer>();
    const file = fixture("private.html", [], vi.fn(() => pending.promise));
    await choose(file.file);
    await direction("text-to-html");
    await edit("current");
    await act(async () => pending.resolve(Uint8Array.of(88).buffer));
    expect(input().value).toBe("current");
    const failure = fixture("private.txt", [], vi.fn(async () => { throw new Error("private"); }));
    await choose(failure.file);
    expect(alert()).toBe("Could not read the selected file.");
    expect(input().value).toBe("current");
});

test("creates a download only on request and releases its object URL", async () => {
    const createObjectURL = vi.fn(() => "blob:local");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", class extends URL {
        static createObjectURL = createObjectURL;
        static revokeObjectURL = revokeObjectURL;
    });
    let filename: string | undefined;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        filename = this.download;
    });
    await direction("text-to-html");
    await edit("<text>");
    await click("Convert to HTML");
    await act(async () => ControlledWorker.current!.resolve("<p>&lt;text&gt;</p>"));
    expect(createObjectURL).not.toHaveBeenCalled();
    vi.useFakeTimers();
    await click("Download result");
    expect(filename).toBe("converted.html");
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(revokeObjectURL).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:local");
});
