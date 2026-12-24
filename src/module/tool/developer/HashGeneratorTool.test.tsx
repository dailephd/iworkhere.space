/** @vitest-environment jsdom */
import { createHash } from "node:crypto";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HashGeneratorTool } from "./HashGeneratorTool";

const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

const IDENTITY = { toolId: "hash-generator", slug: "hash-generator" };
const DISCLOSURE = "A cryptographic hash is not encryption and an ordinary SHA digest is not suitable for password storage.";
const SECRET_TEXT = "PRIVATE-HASH-INPUT-VALUE";
const ABC = {
    "SHA-256": "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    "SHA-384": "cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7",
    "SHA-512": "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f",
};

let host: HTMLDivElement, root: Root;
let setItem: ReturnType<typeof vi.spyOn>;
let digestSpy: ReturnType<typeof vi.spyOn>;
let digestIsControlled = false;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();

const input = () => host.querySelector<HTMLTextAreaElement>("#hash-input")!;
const output = () => host.querySelector<HTMLTextAreaElement>("#hash-output")!;
const algorithm = () => host.querySelector<HTMLSelectElement>("#hash-algorithm")!;
const alertText = () => host.querySelector('[role="alert"]')!.textContent;
const statusText = () => host.querySelector('[role="status"]')!.textContent;
const button = (name: string) => [...host.querySelectorAll("button")].find(value => value.textContent === name)!;
async function type(value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => { setter.call(input(), value); input().dispatchEvent(new Event("input", { bubbles: true })); });
}
async function choose(value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
    await act(async () => { setter.call(algorithm(), value); algorithm().dispatchEvent(new Event("change", { bubbles: true })); });
}
async function click(name: string) { await act(async () => button(name).click()); }
/** Clicks Generate hash and, unless the test controls the digest by hand, waits for the real asynchronous digest to settle. */
async function generate() {
    const callsBefore = digestSpy.mock.calls.length;
    await click("Generate hash");
    if (digestIsControlled || digestSpy.mock.calls.length === callsBefore) return;
    const last = digestSpy.mock.results[digestSpy.mock.results.length - 1];
    await act(async () => { await Promise.resolve(last.value).catch(() => undefined); });
}const everythingObserved = () => JSON.stringify([obs.trackEvent.mock.calls, obs.captureError.mock.calls, obs.logEvent.mock.calls, fetchMock.mock.calls]);

/** Replaces crypto.subtle.digest with calls the test settles by hand, in any order. */
function controlledDigest() {
    const pending: Array<(digest: ArrayBuffer) => void> = [];
    digestIsControlled = true;
    const spy = vi.spyOn(globalThis.crypto.subtle, "digest").mockImplementation(
        () => new Promise<ArrayBuffer>(resolve => { pending.push(resolve); })
    );
    const digestOf = (byte: number, length = 32) => new Uint8Array(length).fill(byte).buffer;
    const settle = async (index: number, byte: number, length = 32) => {
        await act(async () => { pending[index](digestOf(byte, length)); });
    };
    return { spy, settle, pendingCount: () => pending.length };
}

beforeEach(async () => {
    vi.clearAllMocks(); setItem = vi.spyOn(Storage.prototype, "setItem");
    digestIsControlled = false; digestSpy = vi.spyOn(globalThis.crypto.subtle, "digest");
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } }); writeText.mockResolvedValue(undefined);
    host = document.createElement("div"); document.body.append(host); root = createRoot(host);
    await act(async () => root.render(createElement(HashGeneratorTool, { toolId: "hash-generator", setQuery })));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("starts with labeled controls, SHA-256 selected, the disclosure and no result", () => {
    expect(host.querySelector('label[for="hash-input"]')?.textContent).toBe("Input text");
    expect(host.querySelector('label[for="hash-output"]')?.textContent).toBe("Digest (hexadecimal)");
    expect(host.querySelector('label[for="hash-algorithm"]')?.textContent).toBe("Hash algorithm");
    expect(algorithm().value).toBe("SHA-256");
    expect([...algorithm().options].map(option => option.value)).toEqual(["SHA-256", "SHA-384", "SHA-512"]);
    expect(input().value).toBe(""); expect(output().readOnly).toBe(true); expect(output().value).toBe("");
    expect(button("Copy result")).toHaveProperty("disabled", true);
    expect(host.textContent).toContain(DISCLOSURE);
    expect(alertText()).toBe(""); expect(statusText()).toBe("");
});

it("does not hash on mount, while typing or when the algorithm changes", async () => {
    const spy = vi.spyOn(globalThis.crypto.subtle, "digest");
    await type("abc"); await choose("SHA-512");
    expect(spy).not.toHaveBeenCalled(); expect(output().value).toBe("");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it.each(["SHA-256", "SHA-384", "SHA-512"] as const)("produces the known digest of abc with %s through the real Web Crypto", async name => {
    await type("abc"); await choose(name); await generate();
    expect(output().value).toBe(ABC[name]);
    expect(alertText()).toBe(""); expect(button("Copy result")).toHaveProperty("disabled", false);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", IDENTITY]]);
});

it("shows a neutral prompt, not an error, for empty input", async () => {
    const spy = vi.spyOn(globalThis.crypto.subtle, "digest");
    await generate();
    expect(statusText()).toBe("Enter text to hash."); expect(alertText()).toBe("");
    expect(spy).not.toHaveBeenCalled(); expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    expect(button("Copy result")).toHaveProperty("disabled", true);
});

it("hashes Unicode text as UTF-8", async () => {
    await type("😀"); await generate();
    // Independent reference: Node's hash over the four UTF-8 bytes F0 9F 98 80.
    expect(output().value).toBe(createHash("sha256").update(Uint8Array.from([0xf0, 0x9f, 0x98, 0x80])).digest("hex"));
});

it.each([
    ["invalid Unicode", "ab\uD800cd", "Input contains invalid Unicode."],
    ["input over the limit", "a".repeat(1_048_577), "Input exceeds the 1 MiB UTF-8 limit."],
])("shows the fixed message for %s and clears prior output", async (_name, text, message) => {
    await type("abc"); await generate(); expect(output().value).toBe(ABC["SHA-256"]);
    await type(text); await generate();
    expect(alertText()).toBe(message); expect(output().value).toBe("");
    expect(host.querySelector('[role="alert"] [data-tone="error"]')).not.toBeNull();
    expect(button("Copy result")).toHaveProperty("disabled", true);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toHaveLength(1);
});

it("accepts input of exactly 1 MiB", async () => {
    await type("a".repeat(1_048_576)); await generate();
    expect(alertText()).toBe(""); expect(output().value).toHaveLength(64);
});

it("reports unavailable Web Crypto", async () => {
    vi.stubGlobal("crypto", undefined);
    await type("abc"); await generate();
    expect(alertText()).toBe("Secure hashing is unavailable in this browser.");
    expect(output().value).toBe(""); expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it("reports a failed digest without exposing the cryptography error", async () => {
    vi.spyOn(globalThis.crypto.subtle, "digest").mockRejectedValue(new Error(`engine failure ${SECRET_TEXT}`));
    await type(SECRET_TEXT); await generate();
    expect(alertText()).toBe("Unable to generate a hash for this input."); expect(alertText()).not.toContain("engine failure");
    expect(output().value).toBe(""); expect(everythingObserved()).not.toContain(SECRET_TEXT);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it("shows progress while a digest is pending and then the result", async () => {
    const digest = controlledDigest();
    await type("abc"); await generate();
    expect(statusText()).toBe("Generating hash..."); expect(output().value).toBe("");
    expect(button("Copy result")).toHaveProperty("disabled", true);
    await digest.settle(0, 0xab);
    expect(output().value).toBe("ab".repeat(32)); expect(statusText()).toBe("");
});

it("discards a digest that finishes after the input was edited", async () => {
    const digest = controlledDigest();
    await type("abc"); await generate(); await type("abcd");
    await digest.settle(0, 0x11);
    expect(output().value).toBe(""); expect(statusText()).toBe(""); expect(alertText()).toBe("");
    expect(button("Copy result")).toHaveProperty("disabled", true);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it("discards a digest that finishes after the algorithm was changed", async () => {
    const digest = controlledDigest();
    await type("abc"); await generate(); await choose("SHA-384");
    await digest.settle(0, 0x11);
    expect(output().value).toBe(""); expect(button("Copy result")).toHaveProperty("disabled", true);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it("discards a digest that finishes after Reset", async () => {
    const digest = controlledDigest();
    await type("abc"); await generate(); await click("Reset");
    await digest.settle(0, 0x11);
    expect(output().value).toBe(""); expect(input().value).toBe(""); expect(statusText()).toBe("");
    expect(button("Copy result")).toHaveProperty("disabled", true); expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it("lets a later request supersede an earlier one that finishes afterwards", async () => {
    const digest = controlledDigest();
    await type("abc"); await generate(); await generate();
    expect(digest.pendingCount()).toBe(2);
    await digest.settle(1, 0x22);
    expect(output().value).toBe("22".repeat(32)); expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toHaveLength(1);
    await digest.settle(0, 0x11);
    expect(output().value).toBe("22".repeat(32)); expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toHaveLength(1);
    expect(button("Copy result")).toHaveProperty("disabled", false);
});

it("discards an earlier request that finishes before the later one", async () => {
    const digest = controlledDigest();
    await type("abc"); await generate(); await generate();
    await digest.settle(0, 0x11);
    expect(output().value).toBe(""); expect(button("Copy result")).toHaveProperty("disabled", true);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    await digest.settle(1, 0x22);
    expect(output().value).toBe("22".repeat(32)); expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toHaveLength(1);
});

it("does not publish a result or emit an event when unmounted before the digest completes", async () => {
    const digest = controlledDigest();
    await type("abc"); await generate();
    await act(async () => root.unmount());
    expect(digest.pendingCount()).toBe(1);
    // The digest completes only after unmount; it must neither throw nor report success.
    await digest.settle(0, 0x11);
    expect(host.innerHTML).toBe(""); expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
    expect(obs.captureError).not.toHaveBeenCalled();
    root = createRoot(host);
});

it("clears a stale failure when input changes", async () => {
    await type("ab\uD800"); await generate(); expect(alertText()).not.toBe("");
    await type("abc"); expect(alertText()).toBe("");
    await generate(); expect(output().value).toBe(ABC["SHA-256"]);
});

it("copies exactly the displayed digest", async () => {
    await type("abc"); await generate(); await click("Copy result");
    expect(writeText).toHaveBeenCalledTimes(1); expect(writeText).toHaveBeenCalledWith(ABC["SHA-256"]);
    expect(button("Copied!")).toBeDefined();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([["tool_execution_succeeded", IDENTITY], ["tool_result_copied", IDENTITY]]);
});

it("does not copy without a result", async () => {
    await click("Copy result");
    expect(writeText).not.toHaveBeenCalled();
});

it("reports a clipboard failure visibly without exposing content", async () => {
    writeText.mockRejectedValueOnce(new Error(`denied ${SECRET_TEXT}`));
    await type(SECRET_TEXT); await generate(); await click("Copy result");
    expect(alertText()).toBe("Failed to copy to clipboard."); expect(alertText()).not.toContain(SECRET_TEXT);
    expect(output().value).toHaveLength(64);
    expect(obs.captureError).toHaveBeenCalledWith(expect.any(Error), { toolId: "hash-generator", boundary: "HashGeneratorTool.handleCopy" });
    expect(obs.captureError.mock.calls[0][0].message).toBe("Clipboard write failed");
    expect(everythingObserved()).not.toContain(SECRET_TEXT);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied").map(call => call[0])).toEqual(["tool_execution_succeeded"]);
});

it("resets input, algorithm, result and errors, then focuses the input", async () => {
    await type("abc"); await choose("SHA-512"); await generate(); await click("Copy result");
    await click("Reset");
    expect(input().value).toBe(""); expect(algorithm().value).toBe("SHA-256"); expect(output().value).toBe("");
    expect(alertText()).toBe(""); expect(statusText()).toBe("");
    expect(button("Copy result")).toHaveProperty("disabled", true);
    expect(document.activeElement).toBe(input());
    await type("x\uDC00"); await generate(); expect(alertText()).not.toBe("");
    await click("Reset"); expect(alertText()).toBe("");
});

it("keeps text local: no network, storage, query or URL state, and identity-only observability", async () => {
    await type(SECRET_TEXT); await generate(); const digestHex = output().value;
    await click("Copy result"); writeText.mockRejectedValueOnce(new Error("denied")); await click("Copied!");
    expect(fetchMock).not.toHaveBeenCalled(); expect(setItem).not.toHaveBeenCalled(); expect(setQuery).not.toHaveBeenCalled();
    expect(location.search).toBe(""); expect(location.hash).toBe("");
    expect(sessionStorage.length).toBe(0); expect(localStorage.length).toBe(0);
    for (const call of obs.trackEvent.mock.calls) expect(call[1]).toEqual(IDENTITY);
    expect(obs.trackEvent.mock.calls.map(call => call[0])).not.toContain("tool_opened");
    expect(obs.logEvent).not.toHaveBeenCalled();
    const observed = everythingObserved();
    expect(observed).not.toContain(SECRET_TEXT); expect(observed).not.toContain(digestHex);
    expect(observed).not.toContain("SHA-");
});
