/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Base64Tool } from "./Base64Tool";

const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

const SECRET = "PRIVATE-BASE64-VALUE";
const IDENTITY = { toolId: "base64-encoder-decoder", slug: "base64-encoder-decoder" };
let host: HTMLDivElement, root: Root;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();
const setItem = vi.spyOn(Storage.prototype, "setItem");

const input = () => host.querySelector<HTMLTextAreaElement>("#base64-input")!;
const output = () => host.querySelector<HTMLTextAreaElement>("#base64-output")!;
const alphabet = () => host.querySelector<HTMLSelectElement>("#base64-alphabet")!;
const alertText = () => host.querySelector('[role="alert"]')!.textContent;
const button = (name: string) => [...host.querySelectorAll("button")].find(value => value.textContent === name)!;
async function type(value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => { setter.call(input(), value); input().dispatchEvent(new Event("input", { bubbles: true })); });
}
async function choose(value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
    await act(async () => { setter.call(alphabet(), value); alphabet().dispatchEvent(new Event("change", { bubbles: true })); });
}
async function click(name: string) { await act(async () => button(name).click()); }
const everythingObserved = () => JSON.stringify([obs.trackEvent.mock.calls, obs.captureError.mock.calls, obs.logEvent.mock.calls]);

beforeEach(async () => {
    vi.clearAllMocks(); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } }); writeText.mockResolvedValue(undefined);
    host = document.createElement("div"); document.body.append(host); root = createRoot(host);
    await act(async () => root.render(createElement(Base64Tool, { toolId: "base64-encoder-decoder", setQuery })));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

it("starts empty with labeled controls, Standard selected and no alert text", () => {
    expect(host.querySelector('label[for="base64-input"]')?.textContent).toBe("Input");
    expect(host.querySelector('label[for="base64-output"]')?.textContent).toBe("Result");
    expect(host.querySelector('label[for="base64-alphabet"]')?.textContent).toBe("Base64 format");
    expect(input().value).toBe(""); expect(output().readOnly).toBe(true); expect(output().value).toBe("");
    expect(alphabet().value).toBe("standard");
    expect([...alphabet().options].map(option => option.textContent)).toEqual(["Standard", "URL-safe"]);
    expect(alertText()).toBe(""); expect(button("Copy result")).toHaveProperty("disabled", true);
    for (const name of ["Encode", "Decode", "Reset"]) expect(button(name)).toBeDefined();
    expect(host.textContent).toContain("Base64 is encoding, not encryption.");
});

it("encodes with the real codec in Standard and URL-safe formats", async () => {
    await type("?>>"); await click("Encode"); expect(output().value).toBe("Pz4+");
    await choose("url"); expect(output().value).toBe(""); await click("Encode"); expect(output().value).toBe("Pz4-");
    await type("é"); await click("Encode"); expect(output().value).toBe("w6k");
    expect(alertText()).toBe("");
});

it("decodes with the real codec", async () => {
    await type("Zm9vYmFy"); await click("Decode"); expect(output().value).toBe("foobar");
    await type("w6k="); await click("Decode"); expect(output().value).toBe("é");
    await choose("url"); await type("8J-YgA"); await click("Decode"); expect(output().value).toBe("😀");
});

it("preserves a leading U+FEFF through Encode then Decode in both formats", async () => {
    const original = `${String.fromCharCode(0xfeff)}x`;
    await type(original); await click("Encode"); expect(output().value).toBe("77u/eA==");
    await type(output().value); await click("Decode"); expect(output().value).toBe(original);
    await choose("url");
    await type(original); await click("Encode"); expect(output().value).toBe("77u_eA");
    await type(output().value); await click("Decode"); expect(output().value).toBe(original);
    expect(alertText()).toBe("");
});

it("does not convert until an explicit action", async () => {
    await type("foobar");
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
    await type("Zg"); await click("Decode");
    expect(alertText()).toBe("Invalid Base64 for the selected format."); expect(output().value).toBe("");
    await type("/w=="); await click("Decode");
    expect(alertText()).toBe("Decoded bytes are not valid UTF-8 text.");
    await type("\uD800"); await click("Encode");
    expect(alertText()).toBe("Input contains invalid Unicode.");
    await type("a".repeat(1_048_577)); await click("Encode");
    expect(alertText()).toBe("Input exceeds the supported size limit.");
    expect(button("Copy result")).toHaveProperty("disabled", true);
    expect(host.querySelector('[role="alert"] [data-tone="error"]')).not.toBeNull();
});

it("recovers from an error and clears a previous result on failure", async () => {
    await type("foo"); await click("Encode"); expect(output().value).toBe("Zm9v");
    await type("!!"); await click("Decode"); expect(output().value).toBe("");
    await type("Zm9v"); expect(alertText()).toBe(""); await click("Decode");
    expect(output().value).toBe("foo"); expect(alertText()).toBe("");
});

it("clears result, error and copied state when the input is edited", async () => {
    await type("foo"); await click("Encode"); await click("Copy result");
    expect(button("Copied!")).toBeDefined();
    await type("foo2"); expect(output().value).toBe(""); expect(button("Copy result")).toHaveProperty("disabled", true);
    await type("!"); await click("Decode"); expect(alertText()).not.toBe("");
    await type("Zm9v"); expect(alertText()).toBe("");
});

it("clears result, error and copied state when the format changes", async () => {
    await type("foo"); await click("Encode"); await click("Copy result");
    await choose("url");
    expect(output().value).toBe(""); expect(button("Copy result")).toHaveProperty("disabled", true);
    await type("Zg"); await click("Decode"); expect(output().value).toBe("f");
    await choose("standard"); await click("Decode"); expect(alertText()).toBe("Invalid Base64 for the selected format.");
    await choose("url"); expect(alertText()).toBe("");
});

it("copies exactly the displayed output and reports success", async () => {
    await type("foobar"); await click("Encode"); await click("Copy result");
    expect(writeText).toHaveBeenCalledTimes(1); expect(writeText).toHaveBeenCalledWith("Zm9vYmFy");
    expect(button("Copied!")).toBeDefined();
    expect(obs.trackEvent).toHaveBeenCalledWith("tool_result_copied", IDENTITY);
});

it("reports a clipboard failure safely without exposing content", async () => {
    writeText.mockRejectedValueOnce(new Error(`denied ${SECRET}`));
    await type(SECRET); await click("Encode"); await click("Copy result");
    expect(alertText()).toBe("Failed to copy to clipboard."); expect(alertText()).not.toContain(SECRET);
    expect(button("Copy result")).toBeDefined();
    expect(obs.captureError).toHaveBeenCalledTimes(1);
    expect(obs.captureError).toHaveBeenCalledWith(expect.any(Error), { toolId: "base64-encoder-decoder", boundary: "Base64Tool.handleCopy" });
    expect(obs.captureError.mock.calls[0][0].message).toBe("Clipboard write failed");
    expect(everythingObserved()).not.toContain(SECRET);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied").map(call => call[0])).toEqual(["tool_execution_succeeded"]);
});

it("resets input, output, error, copied state and format, and refocuses the input", async () => {
    await choose("url"); await type("foo"); await click("Encode"); await click("Copy result"); await click("Reset");
    expect(input().value).toBe(""); expect(output().value).toBe(""); expect(alertText()).toBe("");
    expect(alphabet().value).toBe("standard");
    expect(button("Copy result")).toHaveProperty("disabled", true); expect(document.activeElement).toBe(input());
    await type("!"); await click("Decode"); expect(alertText()).not.toBe(""); await click("Reset"); expect(alertText()).toBe("");
    await click("Encode"); expect(alertText()).toBe("Enter text to convert."); await click("Reset"); expect(alertText()).toBe("");
});

it("keeps Base64 local: no network, storage, query or URL state, and identity-only observability", async () => {
    await type(SECRET); await click("Encode"); await click("Copy result");
    await type(`${SECRET}!`); await click("Decode");
    await choose("url"); await type(SECRET); await click("Encode");
    expect(fetchMock).not.toHaveBeenCalled(); expect(setItem).not.toHaveBeenCalled(); expect(setQuery).not.toHaveBeenCalled();
    expect(location.search).toBe(""); expect(location.hash).toBe("");
    expect(sessionStorage.length).toBe(0); expect(localStorage.length).toBe(0);
    for (const call of obs.trackEvent.mock.calls) expect(call[1]).toEqual(IDENTITY);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied").map(call => call[0])).toEqual(["tool_execution_succeeded", "tool_result_copied", "tool_execution_succeeded"]);
    expect(obs.trackEvent.mock.calls.map(call => call[0])).not.toContain("tool_opened");
    expect(obs.captureError).not.toHaveBeenCalled(); expect(obs.logEvent).not.toHaveBeenCalled();
    expect(everythingObserved()).not.toContain(SECRET);
    expect(everythingObserved()).not.toContain(btoa(SECRET));
});

it("cleans up on unmount", async () => {
    await type("foo"); await click("Encode");
    await act(async () => root.unmount());
    expect(host.innerHTML).toBe("");
    root = createRoot(host);
});
