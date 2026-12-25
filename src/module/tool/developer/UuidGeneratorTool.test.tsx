/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { UuidGeneratorTool } from "./UuidGeneratorTool";

const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

const IDENTITY = { toolId: "uuid-generator", slug: "uuid-generator" };
const CANONICAL_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const COUNT_MESSAGE = "Enter a whole number from 1 to 100.";

let host: HTMLDivElement, root: Root;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();
let setItem: ReturnType<typeof vi.spyOn>;

const countInput = () => host.querySelector<HTMLInputElement>("#uuid-count")!;
const output = () => host.querySelector<HTMLTextAreaElement>("#uuid-output")!;
const alertText = () => host.querySelector('[role="alert"]')!.textContent;
const statusText = () => host.querySelector('[role="status"]')!.textContent;
const button = (name: string) => [...host.querySelectorAll("button")].find(value => value.textContent === name)!;
async function setCount(value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { setter.call(countInput(), value); countInput().dispatchEvent(new Event("input", { bubbles: true })); });
}
async function click(name: string) { await act(async () => button(name).click()); }
const lines = () => output().value.split("\n");
const everythingObserved = () => JSON.stringify([obs.trackEvent.mock.calls, obs.captureError.mock.calls, obs.logEvent.mock.calls, fetchMock.mock.calls]);

beforeEach(async () => {
    vi.clearAllMocks(); setItem = vi.spyOn(Storage.prototype, "setItem"); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } }); writeText.mockResolvedValue(undefined);
    host = document.createElement("div"); document.body.append(host); root = createRoot(host);
    await act(async () => root.render(createElement(UuidGeneratorTool, { toolId: "uuid-generator", setQuery })));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("starts with labeled controls, count 1, an empty read-only result and disabled copy", () => {
    expect(host.querySelector('label[for="uuid-count"]')?.textContent).toBe("Number of UUIDs");
    expect(host.querySelector('label[for="uuid-output"]')?.textContent).toBe("Generated UUIDs");
    expect(countInput().value).toBe("1"); expect(countInput().min).toBe("1"); expect(countInput().max).toBe("100");
    expect(output().value).toBe(""); expect(output().readOnly).toBe(true);
    expect(button("Copy all")).toHaveProperty("disabled", true);
    expect(alertText()).toBe(""); expect(statusText()).toBe("");
});

it("generates only on button click", async () => {
    const spy = vi.spyOn(globalThis.crypto, "randomUUID");
    await setCount("5");
    expect(spy).not.toHaveBeenCalled(); expect(output().value).toBe("");
    await click("Generate UUIDs");
    expect(spy).toHaveBeenCalledTimes(5);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", IDENTITY]]);
});

it("generates one canonical v4 UUID by default", async () => {
    await click("Generate UUIDs");
    expect(lines()).toHaveLength(1); expect(lines()[0]).toMatch(CANONICAL_V4);
    expect(statusText()).toBe("Generated 1 UUID."); expect(button("Copy all")).toHaveProperty("disabled", false);
});

it("generates exactly the requested number, one per line, without a trailing newline", async () => {
    await setCount("100"); await click("Generate UUIDs");
    expect(lines()).toHaveLength(100); for (const line of lines()) expect(line).toMatch(CANONICAL_V4);
    expect(output().value.endsWith("\n")).toBe(false); expect(statusText()).toBe("Generated 100 UUIDs.");
});

it.each([["0"], ["101"], ["-1"], ["1.5"], ["1e1"], [""], ["abc"], ["1000000"]])("rejects count %j with the fixed message and no result", async value => {
    await click("Generate UUIDs"); expect(output().value).not.toBe("");
    await setCount(value); expect(output().value).toBe("");
    await click("Generate UUIDs");
    expect(alertText()).toBe(COUNT_MESSAGE); expect(output().value).toBe("");
    expect(host.querySelector('[role="alert"] [data-tone="error"]')).not.toBeNull();
    expect(countInput().getAttribute("aria-invalid")).toBe("true");
    expect(button("Copy all")).toHaveProperty("disabled", true);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toHaveLength(1);
});

it("reports unavailable secure randomness and produces no partial output", async () => {
    const random = vi.spyOn(Math, "random");
    vi.stubGlobal("crypto", undefined);
    await setCount("3"); await click("Generate UUIDs");
    expect(alertText()).toBe("Secure UUID generation is unavailable in this browser.");
    expect(output().value).toBe(""); expect(random).not.toHaveBeenCalled(); expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it("reports a native generation failure without a partial batch", async () => {
    let calls = 0;
    vi.stubGlobal("crypto", { randomUUID: () => { calls += 1; if (calls === 2) throw new Error("native secret"); return "00000000-0000-4000-8000-000000000000"; } });
    await setCount("3"); await click("Generate UUIDs");
    expect(alertText()).toBe("Secure UUID generation is unavailable in this browser."); expect(output().value).toBe("");
    expect(everythingObserved()).not.toContain("native secret");
});

it("clears the result and copied state when the count changes", async () => {
    await click("Generate UUIDs"); await click("Copy all"); expect(button("Copied!")).toBeDefined();
    await setCount("2");
    expect(output().value).toBe(""); expect(statusText()).toBe("");
    expect(button("Copy all")).toHaveProperty("disabled", true);
});

it("copies a single UUID exactly", async () => {
    await click("Generate UUIDs"); const value = output().value;
    await click("Copy all");
    expect(writeText).toHaveBeenCalledWith(value); expect(button("Copied!")).toBeDefined();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", IDENTITY], ["tool_result_copied", IDENTITY]]);
});

it("copies every UUID as newline-separated text", async () => {
    await setCount("4"); await click("Generate UUIDs"); const value = output().value;
    await click("Copy all");
    expect(writeText).toHaveBeenCalledTimes(1);
    const copied = writeText.mock.calls[0][0] as string;
    expect(copied).toBe(value); expect(copied.split("\n")).toHaveLength(4);
});

it("reports a clipboard failure visibly without exposing the identifiers", async () => {
    await click("Generate UUIDs"); const value = output().value;
    writeText.mockRejectedValueOnce(new Error(`denied ${value}`));
    await click("Copy all");
    expect(alertText()).toBe("Failed to copy to clipboard."); expect(output().value).toBe(value);
    expect(obs.captureError).toHaveBeenCalledWith(expect.any(Error), { toolId: "uuid-generator", boundary: "UuidGeneratorTool.handleCopy" });
    expect(obs.captureError.mock.calls[0][0].message).toBe("Clipboard write failed");
    expect(everythingObserved()).not.toContain(value);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied").map(call => call[0])).toEqual(["tool_execution_succeeded"]);
});

it("does not copy without a result", async () => {
    await click("Copy all");
    expect(writeText).not.toHaveBeenCalled();
});

it("resets count, result, errors and copied state, then focuses the count input", async () => {
    await setCount("7"); await click("Generate UUIDs"); await click("Copy all"); await click("Reset");
    expect(countInput().value).toBe("1"); expect(output().value).toBe("");
    expect(alertText()).toBe(""); expect(statusText()).toBe("");
    expect(button("Copy all")).toHaveProperty("disabled", true);
    expect(document.activeElement).toBe(countInput());
    await setCount("0"); await click("Generate UUIDs"); expect(alertText()).toBe(COUNT_MESSAGE);
    await click("Reset"); expect(alertText()).toBe("");
});

it("keeps identifiers local: no network, storage, query or URL state, and identity-only observability", async () => {
    await setCount("3"); await click("Generate UUIDs"); const value = output().value;
    await click("Copy all");
    expect(fetchMock).not.toHaveBeenCalled(); expect(setItem).not.toHaveBeenCalled(); expect(setQuery).not.toHaveBeenCalled();
    expect(location.search).toBe(""); expect(location.hash).toBe("");
    expect(sessionStorage.length).toBe(0); expect(localStorage.length).toBe(0);
    for (const call of obs.trackEvent.mock.calls) expect(call[1]).toEqual(IDENTITY);
    expect(obs.trackEvent.mock.calls.map(call => call[0])).not.toContain("tool_opened");
    expect(obs.captureError).not.toHaveBeenCalled(); expect(obs.logEvent).not.toHaveBeenCalled();
    for (const line of value.split("\n")) expect(everythingObserved()).not.toContain(line);
});

it("cleans up on unmount", async () => {
    await click("Generate UUIDs");
    await act(async () => root.unmount());
    expect(host.innerHTML).toBe("");
    root = createRoot(host);
});
