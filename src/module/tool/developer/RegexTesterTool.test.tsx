/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RegexTesterTool } from "./RegexTesterTool";
import * as runner from "./regexRunner.client";
import type { RegexResult, RegexWorkerRequest } from "./regex.workerType";

const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);
vi.mock("./regexRunner.client", { spy: true });

const PATTERN = "PRIVATE-REGEX-PATTERN";
const TEXT = "PRIVATE-REGEX-TEXT";
const MATCH = "<script>" + TEXT + "</script>";
const setQuery = vi.fn();
const fetchRequest = vi.fn();
let host: HTMLDivElement;
let root: Root | null;

const pattern = () => host.querySelector<HTMLInputElement>('input:not([type="checkbox"])')!;
const text = () => host.querySelector("textarea")!;
const flags = () => [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
const button = (name: string) => [...host.querySelectorAll("button")].find(node => node.textContent === name)!;
const status = () => host.querySelector('[role="status"]')?.textContent;
const alert = () => host.querySelector('[role="alert"]')?.textContent;

async function click(node: HTMLElement) {
    await act(async () => node.click());
}
async function edit(node: HTMLInputElement | HTMLTextAreaElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), "value")!.set!;
    await act(async () => {
        setter.call(node, value);
        node.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
function controlled() {
    const cancel = vi.fn();
    const { promise, resolve, reject } = Promise.withResolvers<RegexResult>();
    vi.mocked(runner.startRegexOperation).mockReturnValueOnce({ promise, cancel });
    return { cancel, resolve, reject };
}

beforeEach(async () => {
    vi.resetAllMocks();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("fetch", fetchRequest);
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root?.render(createElement(RegexTesterTool, {
        toolId: "json-formatter", query: { keep: "original" }, setQuery,
    })));
});

afterEach(async () => {
    await act(async () => root?.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it("mounts accessible controls without running and submits the canonical flag order", async () => {
    expect(pattern().labels?.[0].textContent).toBe("Regular expression");
    expect(text().labels?.[0].textContent).toBe("Test text");
    expect(pattern().value).toBe("");
    expect(text().value).toBe("");
    expect(flags().map(node => node.labels?.[0].textContent)).toEqual([
        "g — Global", "i — Ignore case", "m — Multiline", "s — Dot matches newline", "u — Unicode",
    ]);
    expect(flags().every(node => !node.checked)).toBe(true);
    expect(button("Cancel").disabled).toBe(true);
    expect(button("Reset")).toBeDefined();
    expect(host.textContent).toContain("Matching stops after two seconds.");
    await click(flags()[4]);
    await click(flags()[0]);
    await edit(pattern(), PATTERN);
    await edit(text(), TEXT);
    expect(runner.startRegexOperation).not.toHaveBeenCalled();
    controlled();
    await click(button("Run test"));
    expect(runner.startRegexOperation).toHaveBeenCalledWith(PATTERN, "gu", TEXT);
    expect(status()).toBe("Running test…");
    expect(button("Cancel").disabled).toBe(false);
});

it("integrates the real runner and renders validated offsets and literal captures without side effects", async () => {
    const terminate = vi.fn();
    const send = vi.fn();
    vi.stubGlobal("Worker", class {
        onmessage: ((event: { data: unknown }) => void) | null = null;
        terminate = terminate;
        postMessage(request: RegexWorkerRequest) {
            send(request);
            queueMicrotask(() => this.onmessage?.({ data: {
                id: request.id, status: "success", truncated: false, matches: [
                    { index: 2, text: MATCH, groups: ["", null, TEXT], namedGroups: { tag: TEXT } },
                    { index: 30, text: "", groups: [], namedGroups: {} },
                ],
            } }));
        }
    });
    const href = location.href;
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const removeItem = vi.spyOn(Storage.prototype, "removeItem");
    const clear = vi.spyOn(Storage.prototype, "clear");
    const xhr = vi.spyOn(XMLHttpRequest.prototype, "open");
    await edit(pattern(), PATTERN);
    await edit(text(), TEXT);
    await click(button("Run test"));
    expect(send).toHaveBeenCalledWith({ id: expect.any(Number), pattern: PATTERN, text: TEXT, flags: "" });
    expect(terminate).toHaveBeenCalledOnce();
    expect(host.querySelector('[aria-label="Matches"]')?.textContent).toContain(MATCH);
    expect([...host.querySelectorAll("h3")].map(node => node.textContent)).toEqual([
        "Match 1 · UTF-16 offset 2", "Match 2 · UTF-16 offset 30",
    ]);
    expect([...host.querySelectorAll("dt")].map(node => node.textContent)).toEqual([
        "Group 1", "Group 2", "Group 3", "Named group tag",
    ]);
    expect([...host.querySelectorAll("dd")].map(node => node.textContent)).toEqual(["Empty", "Unmatched", TEXT, TEXT]);
    expect(host.querySelector("script, iframe")).toBeNull();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", { toolId: "json-formatter", slug: "regex-tester" }]]);
    expect(location.href).toBe(href);
    for (const mock of [setQuery, setItem, removeItem, clear, fetchRequest, xhr, obs.captureError, obs.logEvent]) {
        expect(mock).not.toHaveBeenCalled();
    }
    const observed = JSON.stringify(Object.values(obs).map(mock => mock.mock.calls));
    expect(observed).not.toContain(PATTERN);
    expect(observed).not.toContain(TEXT);
});

it.each([false, true])("announces no matches or truncation (truncated=%s) and tracks success", async truncated => {
    const pending = controlled();
    await click(button("Run test"));
    const matches = truncated ? Array.from({ length: 100 }, (_, index) => ({ index, text: "a", groups: [], namedGroups: {} })) : [];
    await act(async () => pending.resolve({ matches, truncated }));
    expect(status()).toBe(truncated ? "Showing the first 100 matches. Additional matches exist." : "No matches found.");
    expect(host.querySelectorAll("li")).toHaveLength(matches.length);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toHaveLength(1);
});

it.each([
    ["input-too-large", "The pattern or test text exceeds the supported size limit."],
    ["invalid-pattern", "Invalid JavaScript regular expression."],
    ["timeout", "The regular-expression test exceeded the two-second time limit."],
    ["worker-unavailable", "Regular-expression processing is unavailable in this browser."],
])("displays fixed feedback for %s without success telemetry", async (category, message) => {
    const pending = controlled();
    await click(button("Run test"));
    await act(async () => pending.reject(Object.assign(new Error(PATTERN), { category })));
    expect(alert()).toBe(message);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    expect(obs.captureError).not.toHaveBeenCalled();
});

it.each(["cancel", "pattern", "text", "flag", "reset", "unmount"])("cancels pending work on %s", async action => {
    await edit(pattern(), PATTERN);
    await edit(text(), TEXT);
    await click(flags()[0]);
    const pending = controlled();
    await click(button("Run test"));
    if (action === "cancel") await click(button("Cancel"));
    if (action === "pattern") await edit(pattern(), "next");
    if (action === "text") await edit(text(), "next");
    if (action === "flag") await click(flags()[0]);
    if (action === "reset") {
        await click(button("Reset"));
        expect(pattern().value).toBe("");
        expect(text().value).toBe("");
        expect(flags().every(node => !node.checked)).toBe(true);
        expect(document.activeElement).toBe(pattern());
    }
    if (action === "unmount") {
        await act(async () => root?.unmount());
        root = null;
    }
    expect(pending.cancel).toHaveBeenCalledOnce();
    await act(async () => pending.reject(new DOMException("Operation cancelled", "AbortError")));
    expect(status()).toBe(action === "cancel" ? "Test cancelled." : action === "unmount" ? undefined : "");
    expect(alert()).toBe(action === "unmount" ? undefined : "");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it.each([false, true])("ignores an earlier completion after a newer run (failure=%s)", async failure => {
    const first = controlled();
    await click(button("Run test"));
    const second = controlled();
    await click(button("Run test"));
    expect(first.cancel).toHaveBeenCalledOnce();
    await act(async () => second.resolve({ matches: [], truncated: false }));
    await act(async () => {
        if (failure) first.reject(new Error(PATTERN));
        else first.resolve({ matches: [{ index: 0, text: MATCH, groups: [], namedGroups: {} }], truncated: false });
    });
    expect(status()).toBe("No matches found.");
    expect(alert()).toBe("");
    expect(host.textContent).not.toContain(MATCH);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toHaveLength(1);
});
