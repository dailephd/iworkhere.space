/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TextDiffTool } from "./TextDiffTool";

const observability = vi.hoisted(() => ({
    trackEvent: vi.fn(),
    captureError: vi.fn(),
    logEvent: vi.fn(),
}));
vi.mock("@/module/observability", () => observability);

const ORIGINAL = "PRIVATE-ORIGINAL-DIFF";
const REVISED = "PRIVATE-REVISED-DIFF";
const setQuery = vi.fn();
const fetchRequest = vi.fn();
let host: HTMLDivElement;
let root: Root | null;

function input(side: number) {
    return host.querySelectorAll("textarea")[side];
}

function button(name: string) {
    return [...host.querySelectorAll("button")].find((element) => element.textContent === name)!;
}

function region(role: string) {
    return host.querySelector('[role="' + role + '"]')?.textContent;
}

function rows() {
    return Array.from(host.querySelectorAll<HTMLTableRowElement>("tbody tr"), (row) => [
        row.dataset.diffKind,
        ...Array.from(row.cells, (cell) => cell.textContent),
    ]);
}

async function edit(side: number, value: string) {
    const textarea = input(side);
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
        setter.call(textarea, value);
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
}

async function click(name = "Compare lines") {
    await act(async () => button(name).click());
}

beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("fetch", fetchRequest);
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root?.render(createElement(TextDiffTool, {
        toolId: "word-character-counter",
        query: { keep: "existing" },
        setQuery,
    })));
});

afterEach(async () => {
    await act(async () => root?.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it("mounts empty with associated labels and actions in keyboard order", () => {
    expect([...host.querySelectorAll("textarea, button")]).toEqual([
        input(0), input(1), button("Compare lines"), button("Reset"),
    ]);
    expect(input(0).labels?.[0].textContent).toBe("Original text");
    expect(input(1).labels?.[0].textContent).toBe("Revised text");
    expect(input(0).value).toBe("");
    expect(input(1).value).toBe("");
    expect(rows()).toEqual([]);
    expect(region("status")).toBe("");
    expect(region("alert")).toBe("");
    expect(observability.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it("renders ordered changes with visible labels and both line-number positions", async () => {
    await edit(0, "shared\n" + ORIGINAL);
    await edit(1, "shared\n" + REVISED);
    expect(rows()).toEqual([]);
    await click();
    expect([...host.querySelectorAll("th")].map((header) => header.textContent)).toEqual([
        "Before", "After", "Change", "Text",
    ]);
    expect(rows()).toEqual([
        ["equal", "1", "1", "Unchanged", "shared"],
        ["delete", "2", "—", "Removed", ORIGINAL],
        ["insert", "—", "2", "Added", REVISED],
    ]);
    expect(region("status")).toBe("1 unchanged, 1 removed, 1 added.");
});

it("preserves long literal text and cannot render executable markup", async () => {
    const literal = "  \t<script>globalThis.diffExecuted = true</script><img src=/private> " + ORIGINAL.repeat(500);
    await edit(0, literal);
    await edit(1, REVISED);
    await click();
    expect(rows()[0][4]).toBe(literal);
    expect(host.querySelector("script, img, iframe")).toBeNull();
});

it("compares two empty inputs and identical multiline text", async () => {
    await click();
    expect(rows()).toEqual([["equal", "1", "1", "Unchanged", ""]]);
    await edit(0, "one\ntwo");
    await edit(1, "one\ntwo");
    await click();
    expect(rows()).toEqual([
        ["equal", "1", "1", "Unchanged", "one"],
        ["equal", "2", "2", "Unchanged", "two"],
    ]);
});

it.each([0, 1])("invalidates rows and errors when textarea %i changes", async (side) => {
    await click();
    await edit(side, "\n".repeat(600));
    expect(rows()).toEqual([]);
    expect(region("status")).toBe("");
    await click();
    expect(region("alert")).toBe("Each input is limited to 600 lines.");
    expect(rows()).toEqual([]);
    expect(input(side).value).toBe("\n".repeat(600));
    await edit(side, ORIGINAL);
    expect(region("alert")).toBe("");
    expect(rows()).toEqual([]);
});

it("resets inputs, output, status and errors, then focuses the original input", async () => {
    await edit(0, ORIGINAL);
    await edit(1, REVISED);
    await click();
    await click("Reset");
    expect(input(0).value).toBe("");
    expect(input(1).value).toBe("");
    expect(rows()).toEqual([]);
    expect(region("status")).toBe("");
    expect(document.activeElement).toBe(input(0));
    await edit(1, "\n".repeat(600));
    await click();
    await click("Reset");
    expect(region("alert")).toBe("");
    expect(input(1).value).toBe("");
});

it("reports one safe execution and performs no URL, storage or network side effects", async () => {
    const href = location.href;
    const push = vi.spyOn(history, "pushState");
    const replace = vi.spyOn(history, "replaceState");
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const removeItem = vi.spyOn(Storage.prototype, "removeItem");
    const clear = vi.spyOn(Storage.prototype, "clear");
    const xhr = vi.spyOn(XMLHttpRequest.prototype, "open");
    const beacon = vi.fn();
    vi.stubGlobal("navigator", Object.create(navigator, { sendBeacon: { value: beacon } }));
    await edit(0, ORIGINAL);
    await edit(1, REVISED);
    await click();
    await edit(1, REVISED + "é".repeat(65_536));
    await click();
    expect(region("alert")).toBe("Each input is limited to 128 KiB of UTF-8 text.");
    expect(rows()).toEqual([]);
    expect(observability.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([
        ["tool_execution_succeeded", { toolId: "word-character-counter", slug: "text-diff" }],
    ]);
    expect(observability.logEvent).not.toHaveBeenCalled();
    expect(observability.captureError).not.toHaveBeenCalled();
    const observed = JSON.stringify(Object.values(observability).map((mock) => mock.mock.calls));
    expect(observed).not.toContain(ORIGINAL);
    expect(observed).not.toContain(REVISED);
    expect(location.href).toBe(href);
    for (const mock of [setQuery, push, replace, setItem, removeItem, clear, fetchRequest, xhr, beacon]) {
        expect(mock).not.toHaveBeenCalled();
    }
});

it("removes the rendered UI and handlers on unmount", async () => {
    await click();
    const compare = button("Compare lines");
    await act(async () => root?.unmount());
    root = null;
    expect(host.childElementCount).toBe(0);
    await act(async () => compare.click());
    expect(observability.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toHaveLength(1);
});
