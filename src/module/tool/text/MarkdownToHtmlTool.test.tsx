/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MarkdownToHtmlTool } from "./MarkdownToHtmlTool";
import * as runner from "./markdownRunner.client";
import type { MarkdownWorkerRequest } from "./markdown.workerType";

const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);
vi.mock("./markdownRunner.client", { spy: true });

const SOURCE = "PRIVATE-MARKDOWN-SOURCE";
const OUTPUT = '<script>PRIVATE-HTML</script><a href="https://example.test/link">go</a><img src="https://example.test/image"><iframe src="/example"></iframe>';
const writeText = vi.fn();
const fetchRequest = vi.fn();
const setQuery = vi.fn();
let host: HTMLDivElement;
let root: Root | null;
let originalClipboard: PropertyDescriptor | undefined;
const input = () => host.querySelectorAll("textarea")[0];
const output = () => host.querySelectorAll("textarea")[1];
const button = (name: string) => [...host.querySelectorAll("button")].find(node => node.textContent === name)!;
const status = () => host.querySelector('[role="status"]')?.textContent;
const alert = () => host.querySelector('[role="alert"]')?.textContent;

async function edit(value: string) {
    const node = input();
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
        setter.call(node, value);
        node.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function click(name = "Convert to HTML") {
    await act(async () => button(name).click());
}
function control() {
    const cancel = vi.fn();
    const { promise, resolve, reject } = Promise.withResolvers<string>();
    vi.mocked(runner.startMarkdownOperation).mockReturnValueOnce({ promise, cancel });
    return { cancel, resolve, reject };
}

beforeEach(async () => {
    vi.resetAllMocks();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("fetch", fetchRequest);
    originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    writeText.mockResolvedValue(undefined);
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root?.render(createElement(MarkdownToHtmlTool, {
        toolId: "json-formatter", query: { keep: "existing" }, setQuery,
    })));
});
afterEach(async () => {
    await act(async () => root?.unmount());
    host.remove();
    if (originalClipboard) Object.defineProperty(navigator, "clipboard", originalClipboard);
    else Reflect.deleteProperty(navigator, "clipboard");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it("starts empty with associated labels, persistent disclosures and inactive actions", async () => {
    expect(input().labels?.[0].textContent).toBe("Markdown input");
    expect(output().labels?.[0].textContent).toBe("HTML output");
    expect(input().value).toBe("");
    expect(output().value).toBe("");
    expect(output().readOnly).toBe(true);
    expect(alert()).toBe("");
    expect(status()).toBe("");
    expect(button("Cancel").disabled).toBe(true);
    expect(button("Copy HTML").disabled).toBe(true);
    expect(host.textContent).toContain("Supports CommonMark Markdown. GitHub Flavored Markdown extensions are not included.");
    expect(host.textContent).toContain("HTML is displayed as source text, not as a live preview. Review copied HTML before using it on another website.");
    await click();
    expect(status()).toBe("Enter Markdown to convert.");
    await edit(SOURCE);
    expect(runner.startMarkdownOperation).not.toHaveBeenCalled();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it("uses the real runner, displays only literal text and copies the exact textarea value safely", async () => {
    const terminate = vi.fn();
    const send = vi.fn();
    vi.stubGlobal("Worker", class {
        onmessage: ((event: { data: unknown }) => void) | null = null;
        terminate = terminate;
        postMessage(request: MarkdownWorkerRequest) {
            send(request);
            queueMicrotask(() => this.onmessage?.({ data: { id: request.id, status: "success", output: OUTPUT + "\r\n" } }));
        }
    });
    const href = location.href;
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const removeItem = vi.spyOn(Storage.prototype, "removeItem");
    const clear = vi.spyOn(Storage.prototype, "clear");
    const xhr = vi.spyOn(XMLHttpRequest.prototype, "open");
    await edit(SOURCE);
    await click();
    expect(send).toHaveBeenCalledWith({ id: expect.any(Number), source: SOURCE, direction: "markdown-to-html" });
    expect(terminate).toHaveBeenCalledOnce();
    expect(output().readOnly).toBe(true);
    expect(output().value).toBe(OUTPUT + "\n");
    expect(host.querySelector("script, img, a, iframe")).toBeNull();
    expect(status()).toBe("Conversion complete.");
    expect(writeText).not.toHaveBeenCalled();
    await click("Copy HTML");
    expect(writeText).toHaveBeenCalledExactlyOnceWith(output().value);
    expect(status()).toBe("HTML copied.");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([
        ["tool_execution_succeeded", { toolId: "json-formatter", slug: "markdown-to-html" }],
        ["tool_result_copied", { toolId: "json-formatter", slug: "markdown-to-html" }],
    ]);
    expect(location.href).toBe(href);
    for (const mock of [setQuery, setItem, removeItem, clear, fetchRequest, xhr, obs.captureError, obs.logEvent]) {
        expect(mock).not.toHaveBeenCalled();
    }
    const observed = JSON.stringify(Object.values(obs).map(mock => mock.mock.calls));
    expect(observed).not.toContain(SOURCE);
    expect(observed).not.toContain("PRIVATE-HTML");
    expect(observed).not.toContain("example.test");
});

it.each([
    ["input-too-large", "Markdown input exceeds the 128 KiB UTF-8 limit."],
    ["output-too-large", "Generated HTML exceeds the supported output limit."],
    ["processing-failed", "Unable to convert this Markdown."],
    ["timeout", "Markdown conversion exceeded the three-second time limit."],
    ["worker-unavailable", "Markdown processing is unavailable in this browser."],
    ["protocol", "Unable to complete the Markdown conversion."],
])("shows a content-free error for %s", async (category, message) => {
    await edit(SOURCE);
    const operation = control();
    await click();
    expect(status()).toBe("Converting Markdown…");
    await act(async () => operation.reject(Object.assign(new Error(SOURCE), { category })));
    expect(alert()).toBe(message);
    expect(output().value).toBe("");
    expect(input().value).toBe(SOURCE);
    expect(button("Copy HTML").disabled).toBe(true);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    expect(obs.captureError).not.toHaveBeenCalled();
});

it.each(["cancel", "edit", "reset", "unmount"])("invalidates and cancels on %s", async action => {
    await edit(SOURCE);
    const operation = control();
    await click();
    expect(button("Cancel").disabled).toBe(false);
    if (action === "cancel") await click("Cancel");
    if (action === "edit") await edit("updated");
    if (action === "reset") {
        await click("Reset");
        expect(input().value).toBe("");
        expect(document.activeElement).toBe(input());
    }
    if (action === "unmount") {
        await act(async () => root?.unmount());
        root = null;
    }
    expect(operation.cancel).toHaveBeenCalledOnce();
    await act(async () => operation.reject(new DOMException("Operation cancelled", "AbortError")));
    expect(status()).toBe(action === "cancel" ? "Conversion cancelled." : action === "unmount" ? undefined : "");
    expect(alert()).toBe(action === "unmount" ? undefined : "");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it.each([false, true])("discards an earlier completion (failure=%s)", async failure => {
    await edit(SOURCE);
    const first = control();
    await click();
    const second = control();
    await click();
    expect(first.cancel).toHaveBeenCalledOnce();
    await act(async () => second.resolve("<p>current</p>"));
    await act(async () => {
        if (failure) first.reject(new Error(SOURCE));
        else first.resolve(OUTPUT);
    });
    expect(output().value).toBe("<p>current</p>");
    expect(alert()).toBe("");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toHaveLength(1);
});

it("keeps copy disabled after an empty successful conversion", async () => {
    await edit(" ");
    const operation = control();
    await click();
    await act(async () => operation.resolve(""));
    expect(button("Copy HTML").disabled).toBe(true);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toHaveLength(1);
});

it("reports clipboard rejection without leaking diagnostics or emitting a copy event", async () => {
    await edit(SOURCE);
    const operation = control();
    await click();
    await act(async () => operation.resolve(OUTPUT));
    writeText.mockRejectedValueOnce(new Error(OUTPUT));
    await click("Copy HTML");
    expect(alert()).toBe("Failed to copy to clipboard.");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toHaveLength(1);
    // M5: the failure is now reported, but only as the fixed, content-free error.
    expect(obs.captureError).toHaveBeenCalledExactlyOnceWith(new Error("Clipboard write failed"), { toolId: "json-formatter", boundary: "MarkdownToHtmlTool.copy" });
    expect(JSON.stringify(obs.captureError.mock.calls.map(([error, meta]) => [String(error), meta]))).not.toContain(OUTPUT);
    await edit("next");
    expect(alert()).toBe("");
    expect(status()).toBe("");
    expect(output().value).toBe("");
    expect(button("Copy HTML").disabled).toBe(true);
});

it("suppresses stale clipboard completion after reset", async () => {
    await edit(SOURCE);
    const operation = control();
    await click();
    await act(async () => operation.resolve(OUTPUT));
    const copy = Promise.withResolvers<void>();
    writeText.mockReturnValueOnce(copy.promise);
    await click("Copy HTML");
    await click("Reset");
    await act(async () => copy.resolve());
    expect(status()).toBe("");
    expect(output().value).toBe("");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toHaveLength(1);
});

async function selectDirection(value: MarkdownWorkerRequest["direction"]) {
    const selector = host.querySelector("select")!;
    await act(async () => {
        selector.value = value;
        selector.dispatchEvent(new Event("change", { bubbles: true }));
    });
}

it("keeps input, cancels old work, and clears reverse results on a subsequent switch", async () => {
    const source = "<p>Private HTML</p>";
    await edit(source);
    const forward = control();
    await click();
    await selectDirection("html-to-markdown");
    expect(forward.cancel).toHaveBeenCalledOnce();
    expect(input().value).toBe(source);
    expect(input().labels?.[0].textContent).toBe("HTML input");
    expect(output().labels?.[0].textContent).toBe("Markdown output");
    await act(async () => forward.resolve("stale"));
    expect(output().value).toBe("");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);

    const reverse = control();
    await click("Convert to Markdown");
    expect(runner.startMarkdownOperation).toHaveBeenLastCalledWith(source, "html-to-markdown");
    await act(async () => reverse.resolve("Private HTML\n"));
    await click("Copy Markdown");
    expect(writeText).toHaveBeenCalledWith("Private HTML\n");
    expect(status()).toBe("Markdown copied.");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([
        ["tool_execution_succeeded", { toolId: "json-formatter", slug: "markdown-to-html" }],
        ["tool_result_copied", { toolId: "json-formatter", slug: "markdown-to-html" }],
    ]);
    expect(fetchRequest).not.toHaveBeenCalled();
    expect(setQuery).not.toHaveBeenCalled();
    expect(obs.logEvent).not.toHaveBeenCalled();
    expect(obs.captureError).not.toHaveBeenCalled();

    await selectDirection("markdown-to-html");
    expect(input().value).toBe(source);
    expect(output().value).toBe("");
    expect(status()).toBe("");
});

it("resets and focuses the reverse source while invalidating clipboard failure", async () => {
    await selectDirection("html-to-markdown");
    await click("Convert to Markdown");
    expect(status()).toBe("Enter HTML to convert.");
    await edit("<p>private</p>");
    const reverse = control();
    await click("Convert to Markdown");
    await act(async () => reverse.resolve("private\n"));
    const copy = Promise.withResolvers<void>();
    writeText.mockReturnValueOnce(copy.promise);
    await click("Copy Markdown");
    await click("Reset");
    await act(async () => copy.reject(new Error("PRIVATE-CLIPBOARD")));
    expect(host.querySelector("select")?.value).toBe("html-to-markdown");
    expect(document.activeElement).toBe(input());
    expect(input().value).toBe("");
    expect(output().value).toBe("");
    expect(alert()).toBe("");
    expect(status()).toBe("");
});
