/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { UrlCodecTool } from "./UrlCodecTool";

const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

const SECRET = "PRIVATE-URL-VALUE";
const IDENTITY = { toolId: "url-encoder-decoder", slug: "url-encoder-decoder" };
let host: HTMLDivElement, root: Root;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();
const setItem = vi.spyOn(Storage.prototype, "setItem");

const input = () => host.querySelector<HTMLTextAreaElement>("#url-input")!;
const output = () => host.querySelector<HTMLTextAreaElement>("#url-output")!;
const mode = () => host.querySelector<HTMLSelectElement>("#url-mode")!;
const alertText = () => host.querySelector('[role="alert"]')!.textContent;
const button = (name: string) => [...host.querySelectorAll("button")].find(value => value.textContent === name)!;
async function type(value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => { setter.call(input(), value); input().dispatchEvent(new Event("input", { bubbles: true })); });
}
async function choose(value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
    await act(async () => { setter.call(mode(), value); mode().dispatchEvent(new Event("change", { bubbles: true })); });
}
async function click(name: string) { await act(async () => button(name).click()); }
const everythingObserved = () => JSON.stringify([obs.trackEvent.mock.calls, obs.captureError.mock.calls, obs.logEvent.mock.calls]);

beforeEach(async () => {
    vi.clearAllMocks(); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } }); writeText.mockResolvedValue(undefined);
    host = document.createElement("div"); document.body.append(host); root = createRoot(host);
    await act(async () => root.render(createElement(UrlCodecTool, { toolId: "url-encoder-decoder", setQuery })));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

it("starts empty with labeled controls, Component mode and no alert text", () => {
    expect(host.querySelector('label[for="url-input"]')?.textContent).toBe("Input");
    expect(host.querySelector('label[for="url-output"]')?.textContent).toBe("Result");
    expect(host.querySelector('label[for="url-mode"]')?.textContent).toBe("Mode");
    expect(input().value).toBe(""); expect(output().readOnly).toBe(true); expect(output().value).toBe("");
    expect(mode().value).toBe("component");
    expect([...mode().options].map(option => option.textContent)).toEqual(["Component", "Whole URI"]);
    expect(alertText()).toBe(""); expect(button("Copy result")).toHaveProperty("disabled", true);
    for (const name of ["Encode", "Decode", "Reset"]) expect(button(name)).toBeDefined();
    expect(host.textContent).toContain("A plus sign is treated literally, not as a space.");
});

it("encodes and decodes with the real codec in Component mode", async () => {
    await type("a b&c=é+"); await click("Encode"); expect(output().value).toBe("a%20b%26c%3D%C3%A9%2B");
    await type("a%20b%26c%3D%C3%A9+"); await click("Decode"); expect(output().value).toBe("a b&c=é+");
});

it("encodes and decodes with the real codec in Whole URI mode", async () => {
    await choose("uri");
    await type("https://ex.com/a b?q=é"); await click("Encode"); expect(output().value).toBe("https://ex.com/a%20b?q=%C3%A9");
    await type("https://ex.com/a%20b?q=%C3%A9%2F"); await click("Decode"); expect(output().value).toBe("https://ex.com/a b?q=é%2F");
});

it("never turns the result into a link or navigates", async () => {
    await type("https://example.com/a b"); await click("Encode");
    expect(host.querySelector("a")).toBeNull(); expect(location.href).not.toContain("example.com");
});

it("does not convert until an explicit action", async () => {
    await type("a b");
    expect(output().value).toBe(""); expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it("shows a neutral prompt, not an error, for empty input", async () => {
    await click("Encode");
    expect(alertText()).toBe("Enter text to convert."); expect(output().value).toBe("");
    expect(host.querySelector('[data-tone="error"]')).toBeNull();
    await click("Decode"); expect(alertText()).toBe("Enter text to convert.");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]); expect(button("Copy result")).toHaveProperty("disabled", true);
});

it("shows fixed messages for each failure and leaves no output", async () => {
    await type("100%"); await click("Decode");
    expect(alertText()).toBe("Invalid percent-encoded text."); expect(output().value).toBe("");
    await type("%FF"); await click("Decode"); expect(alertText()).toBe("Invalid percent-encoded text.");
    await type("\uD800"); await click("Encode"); expect(alertText()).toBe("Input contains invalid Unicode.");
    await type("a".repeat(1_048_577)); await click("Encode"); expect(alertText()).toBe("Input exceeds 1,048,576 characters.");
    await type("€".repeat(349_526)); await click("Encode"); expect(alertText()).toBe("Result exceeds 3,145,728 characters.");
    expect(button("Copy result")).toHaveProperty("disabled", true);
    expect(host.querySelector('[role="alert"] [data-tone="error"]')).not.toBeNull();
});

it("recovers from an error and clears a previous result on failure", async () => {
    await type("a b"); await click("Encode"); expect(output().value).toBe("a%20b");
    await type("%"); await click("Decode"); expect(output().value).toBe("");
    await type("a%20b"); expect(alertText()).toBe(""); await click("Decode");
    expect(output().value).toBe("a b"); expect(alertText()).toBe("");
});

it("clears result, error and copied state when the input is edited", async () => {
    await type("a b"); await click("Encode"); await click("Copy result");
    expect(button("Copied!")).toBeDefined();
    await type("a  b"); expect(output().value).toBe(""); expect(button("Copy result")).toHaveProperty("disabled", true);
    await type("%"); await click("Decode"); expect(alertText()).not.toBe("");
    await type("a"); expect(alertText()).toBe("");
});

it("clears result, error and copied state when the mode changes", async () => {
    await type("a/b"); await click("Encode"); await click("Copy result");
    expect(output().value).toBe("a%2Fb");
    await choose("uri");
    expect(output().value).toBe(""); expect(button("Copy result")).toHaveProperty("disabled", true);
    await click("Encode"); expect(output().value).toBe("a/b");
    await type("%"); await click("Decode"); expect(alertText()).not.toBe("");
    await choose("component"); expect(alertText()).toBe("");
});

it("copies exactly the displayed output and reports success", async () => {
    await type("a b"); await click("Encode"); await click("Copy result");
    expect(writeText).toHaveBeenCalledTimes(1); expect(writeText).toHaveBeenCalledWith("a%20b");
    expect(button("Copied!")).toBeDefined();
    expect(obs.trackEvent).toHaveBeenCalledWith("tool_result_copied", IDENTITY);
});

it("reports a clipboard failure safely without exposing content", async () => {
    writeText.mockRejectedValueOnce(new Error(`denied ${SECRET}`));
    await type(`${SECRET} x`); await click("Encode"); await click("Copy result");
    expect(alertText()).toBe("Failed to copy to clipboard."); expect(alertText()).not.toContain(SECRET);
    expect(obs.captureError).toHaveBeenCalledTimes(1);
    expect(obs.captureError).toHaveBeenCalledWith(expect.any(Error), { toolId: "url-encoder-decoder", boundary: "UrlCodecTool.handleCopy" });
    expect(obs.captureError.mock.calls[0][0].message).toBe("Clipboard write failed");
    expect(everythingObserved()).not.toContain(SECRET);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied").map(call => call[0])).toEqual(["tool_execution_succeeded"]);
});

it("resets input, output, error, copied state and mode, and refocuses the input", async () => {
    await choose("uri"); await type("a b"); await click("Encode"); await click("Copy result"); await click("Reset");
    expect(input().value).toBe(""); expect(output().value).toBe(""); expect(alertText()).toBe("");
    expect(mode().value).toBe("component");
    expect(button("Copy result")).toHaveProperty("disabled", true); expect(document.activeElement).toBe(input());
    await type("%"); await click("Decode"); expect(alertText()).not.toBe(""); await click("Reset"); expect(alertText()).toBe("");
    await click("Encode"); expect(alertText()).toBe("Enter text to convert."); await click("Reset"); expect(alertText()).toBe("");
});

it("keeps URL text local: no network, storage, query or URL state, and identity-only observability", async () => {
    await type(`${SECRET} x`); await click("Encode"); await click("Copy result");
    await type(`${SECRET}%`); await click("Decode");
    await choose("uri"); await type(`${SECRET} y`); await click("Encode");
    expect(fetchMock).not.toHaveBeenCalled(); expect(setItem).not.toHaveBeenCalled(); expect(setQuery).not.toHaveBeenCalled();
    expect(location.search).toBe(""); expect(location.hash).toBe("");
    expect(sessionStorage.length).toBe(0); expect(localStorage.length).toBe(0);
    for (const call of obs.trackEvent.mock.calls) expect(call[1]).toEqual(IDENTITY);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied").map(call => call[0])).toEqual(["tool_execution_succeeded", "tool_result_copied", "tool_execution_succeeded"]);
    expect(obs.trackEvent.mock.calls.map(call => call[0])).not.toContain("tool_opened");
    expect(obs.captureError).not.toHaveBeenCalled(); expect(obs.logEvent).not.toHaveBeenCalled();
    expect(everythingObserved()).not.toContain(SECRET);
});

it("cleans up on unmount", async () => {
    await type("a b"); await click("Encode");
    await act(async () => root.unmount());
    expect(host.innerHTML).toBe("");
    root = createRoot(host);
});
