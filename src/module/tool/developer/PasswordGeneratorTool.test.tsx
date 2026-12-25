/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PasswordGeneratorTool } from "./PasswordGeneratorTool";

const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

const IDENTITY = { toolId: "password-generator", slug: "password-generator" };
const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DIGIT = "0123456789";
const SYMBOL = "!@#$%^&*()-_=+[]{}:,.?";
const CLASS_ID = ["lower", "upper", "digit", "symbol"] as const;
const ALPHABET = { lower: LOWER, upper: UPPER, digit: DIGIT, symbol: SYMBOL };

let host: HTMLDivElement, root: Root;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();
let setItem: ReturnType<typeof vi.spyOn>;

const lengthInput = () => host.querySelector<HTMLInputElement>("#password-length")!;
const output = () => host.querySelector<HTMLInputElement>("#password-output")!;
const checkbox = (name: (typeof CLASS_ID)[number]) => host.querySelector<HTMLInputElement>(`#password-class-${name}`)!;
const alertText = () => host.querySelector('[role="alert"]')!.textContent;
const statusText = () => host.querySelector('[role="status"]')!.textContent;
const button = (name: string) => [...host.querySelectorAll("button")].find(value => value.textContent === name)!;
async function setLength(value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { setter.call(lengthInput(), value); lengthInput().dispatchEvent(new Event("input", { bubbles: true })); });
}
async function toggle(name: (typeof CLASS_ID)[number]) { await act(async () => checkbox(name).click()); }
async function click(name: string) { await act(async () => button(name).click()); }
const everythingObserved = () => JSON.stringify([obs.trackEvent.mock.calls, obs.captureError.mock.calls, obs.logEvent.mock.calls, fetchMock.mock.calls]);

beforeEach(async () => {
    vi.clearAllMocks(); setItem = vi.spyOn(Storage.prototype, "setItem"); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } }); writeText.mockResolvedValue(undefined);
    host = document.createElement("div"); document.body.append(host); root = createRoot(host);
    await act(async () => root.render(createElement(PasswordGeneratorTool, { toolId: "password-generator", setQuery })));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("starts with labeled controls, default length, every class enabled and no result", () => {
    expect(host.querySelector('label[for="password-length"]')?.textContent).toBe("Password length");
    expect(lengthInput().value).toBe("20"); expect(lengthInput().min).toBe("8"); expect(lengthInput().max).toBe("128");
    const labels = CLASS_ID.map(name => host.querySelector(`label[for="password-class-${name}"]`)?.textContent);
    expect(labels).toEqual(["Lowercase letters (a-z)", "Uppercase letters (A-Z)", "Digits (0-9)", "Symbols (!@#$%^&*()-_=+[]{}:,.?)"]);
    for (const name of CLASS_ID) expect(checkbox(name).checked).toBe(true);
    expect(host.querySelector('label[for="password-output"]')?.textContent).toBe("Generated password");
    expect(output().value).toBe(""); expect(output().readOnly).toBe(true); expect(output().type).toBe("password");
    expect(button("Show")).toHaveProperty("disabled", true);
    expect(button("Copy password")).toHaveProperty("disabled", true);
    expect(alertText()).toBe(""); expect(statusText()).toBe("");
    expect(host.querySelector("fieldset legend")?.textContent).toBe("Character classes");
});

it("does not generate on mount or while editing options", async () => {
    const spy = vi.spyOn(globalThis.crypto, "getRandomValues");
    await setLength("30"); await toggle("symbol");
    expect(spy).not.toHaveBeenCalled(); expect(output().value).toBe("");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it("generates a masked password only on explicit action and reports success", async () => {
    await click("Generate password");
    const value = output().value;
    expect(value).toHaveLength(20);
    for (const name of CLASS_ID) expect([...value].some(character => ALPHABET[name].includes(character))).toBe(true);
    expect(output().type).toBe("password");
    expect(statusText()).toContain("hidden"); expect(alertText()).toBe("");
    expect(button("Show")).toHaveProperty("disabled", false);
    expect(button("Copy password")).toHaveProperty("disabled", false);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", IDENTITY]]);
});

it("shows and hides explicitly and masks again after each new generation", async () => {
    await click("Generate password");
    await click("Show"); expect(output().type).toBe("text"); expect(button("Hide").getAttribute("aria-pressed")).toBe("true");
    await click("Hide"); expect(output().type).toBe("password");
    await click("Show"); await click("Generate password");
    expect(output().type).toBe("password"); expect(button("Show")).toBeDefined();
});

it("honors a chosen length and class selection", async () => {
    await setLength("8"); for (const name of ["upper", "digit", "symbol"] as const) await toggle(name);
    await click("Generate password");
    expect(output().value).toHaveLength(8); expect([...output().value].every(character => LOWER.includes(character))).toBe(true);
    await setLength("128"); await click("Generate password");
    expect(output().value).toHaveLength(128);
});

it.each([["7"], ["129"], ["8.5"], [""], ["1e2"], ["-20"], ["0"], ["abc"]])("rejects length %j with the fixed message and no result", async value => {
    await click("Generate password"); expect(output().value).not.toBe("");
    await setLength(value); expect(output().value).toBe("");
    await click("Generate password");
    expect(alertText()).toBe("Choose a whole-number password length from 8 to 128.");
    expect(output().value).toBe(""); expect(host.querySelector('[role="alert"] [data-tone="error"]')).not.toBeNull();
    expect(lengthInput().getAttribute("aria-invalid")).toBe("true");
    expect(button("Copy password")).toHaveProperty("disabled", true);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toHaveLength(1);
});

it("requires at least one character class", async () => {
    for (const name of CLASS_ID) await toggle(name);
    await click("Generate password");
    expect(alertText()).toBe("Select at least one character class."); expect(output().value).toBe("");
    await toggle("digit"); expect(alertText()).toBe("");
    await click("Generate password"); expect(output().value).toMatch(/^[0-9]{20}$/);
});

it("reports unavailable secure randomness without falling back or producing output", async () => {
    const random = vi.spyOn(Math, "random");
    vi.stubGlobal("crypto", undefined);
    await click("Generate password");
    expect(alertText()).toBe("Secure password generation is unavailable in this browser.");
    expect(output().value).toBe(""); expect(random).not.toHaveBeenCalled();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it("clears the result, visibility and copied state when any option changes", async () => {
    await click("Generate password"); await click("Show"); await click("Copy password");
    expect(button("Copied!")).toBeDefined();
    await setLength("21");
    expect(output().value).toBe(""); expect(output().type).toBe("password"); expect(statusText()).toBe("");
    expect(button("Copy password")).toHaveProperty("disabled", true);
    await click("Generate password"); await toggle("symbol");
    expect(output().value).toBe(""); expect(button("Show")).toHaveProperty("disabled", true);
});

it("copies exactly the generated password and tracks identity only", async () => {
    await click("Generate password"); const value = output().value;
    await click("Copy password");
    expect(writeText).toHaveBeenCalledTimes(1); expect(writeText).toHaveBeenCalledWith(value);
    expect(button("Copied!")).toBeDefined(); expect(statusText()).toBe("Password copied to the clipboard.");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", IDENTITY], ["tool_result_copied", IDENTITY]]);
});

it("never auto-copies", async () => {
    await click("Generate password");
    expect(writeText).not.toHaveBeenCalled();
});

it("reports a clipboard failure visibly without exposing the password", async () => {
    await click("Generate password"); const value = output().value;
    writeText.mockRejectedValueOnce(new Error(`denied ${value}`));
    await click("Copy password");
    expect(alertText()).toBe("Failed to copy to clipboard."); expect(alertText()).not.toContain(value);
    expect(output().value).toBe(value);
    expect(obs.captureError).toHaveBeenCalledTimes(1);
    expect(obs.captureError).toHaveBeenCalledWith(expect.any(Error), { toolId: "password-generator", boundary: "PasswordGeneratorTool.handleCopy" });
    expect(obs.captureError.mock.calls[0][0].message).toBe("Clipboard write failed");
    expect(everythingObserved()).not.toContain(value);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied").map(call => call[0])).toEqual(["tool_execution_succeeded"]);
});

it("does not copy without a result", async () => {
    await click("Copy password");
    expect(writeText).not.toHaveBeenCalled();
});

it("resets length, classes, result, visibility, errors and copied state, then focuses the length input", async () => {
    await setLength("33"); await toggle("symbol"); await toggle("digit");
    await click("Generate password"); await click("Show"); await click("Copy password");
    await click("Reset");
    expect(lengthInput().value).toBe("20");
    for (const name of CLASS_ID) expect(checkbox(name).checked).toBe(true);
    expect(output().value).toBe(""); expect(output().type).toBe("password");
    expect(alertText()).toBe(""); expect(statusText()).toBe("");
    expect(button("Copy password")).toHaveProperty("disabled", true);
    expect(document.activeElement).toBe(lengthInput());
    await setLength("2"); await click("Generate password"); expect(alertText()).not.toBe("");
    await click("Reset"); expect(alertText()).toBe("");
});

it("keeps the password local: no network, storage, query or URL state, and identity-only observability", async () => {
    const random = vi.spyOn(Math, "random");
    await click("Generate password"); const value = output().value;
    await click("Show"); await click("Copy password");
    await click("Generate password"); const second = output().value;
    writeText.mockRejectedValueOnce(new Error("denied")); await click("Copy password");
    expect(fetchMock).not.toHaveBeenCalled(); expect(setItem).not.toHaveBeenCalled(); expect(setQuery).not.toHaveBeenCalled();
    expect(location.search).toBe(""); expect(location.hash).toBe("");
    expect(sessionStorage.length).toBe(0); expect(localStorage.length).toBe(0);
    for (const call of obs.trackEvent.mock.calls) expect(call[1]).toEqual(IDENTITY);
    expect(obs.trackEvent.mock.calls.map(call => call[0])).not.toContain("tool_opened");
    expect(obs.logEvent).not.toHaveBeenCalled();
    const observed = everythingObserved();
    expect(observed).not.toContain(value); expect(observed).not.toContain(second);
    expect(random).not.toHaveBeenCalled();
});

it("cleans up on unmount", async () => {
    await click("Generate password");
    await act(async () => root.unmount());
    expect(host.innerHTML).toBe("");
    root = createRoot(host);
});
