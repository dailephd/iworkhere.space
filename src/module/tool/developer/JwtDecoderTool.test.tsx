/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { encodeBase64Utf8 } from "./base64Codec";
import { JwtDecoderTool } from "./JwtDecoderTool";

const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

const WARNING = "Decoded only. Signature, issuer, expiration and claims have NOT been verified.";
const SECRET_CLAIM = "PRIVATE-JWT-CLAIM-VALUE";
const SECRET_SIGNATURE = "PRIVATE-SIGNATURE-VALUE";
const IDENTITY = { toolId: "jwt-decoder", slug: "jwt-decoder" };

function segment(text: string): string {
    const encoded = encodeBase64Utf8(text, "url");
    if (!encoded.ok) throw new Error("fixture encoding failed");
    return encoded.value;
}
const HEADER_JSON = '{"alg":"HS256","typ":"JWT"}';
const PAYLOAD_JSON = `{"secret":"${SECRET_CLAIM}","n":12345678901234567890}`;
const HEADER_PRETTY = '{\n  "alg": "HS256",\n  "typ": "JWT"\n}';
const PAYLOAD_PRETTY = `{\n  "secret": "${SECRET_CLAIM}",\n  "n": 12345678901234567890\n}`;
const SIGNED_TOKEN = `${segment(HEADER_JSON)}.${segment(PAYLOAD_JSON)}.${SECRET_SIGNATURE}`;
const UNSIGNED_TOKEN = `${segment(HEADER_JSON)}.${segment(PAYLOAD_JSON)}.`;

let host: HTMLDivElement, root: Root;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();
const setItem = vi.spyOn(Storage.prototype, "setItem");

const input = () => host.querySelector<HTMLTextAreaElement>("#jwt-input")!;
const header = () => host.querySelector<HTMLTextAreaElement>("#jwt-header")!;
const payload = () => host.querySelector<HTMLTextAreaElement>("#jwt-payload")!;
const alertText = () => host.querySelector('[role="alert"]')!.textContent;
const button = (name: string) => [...host.querySelectorAll("button")].find(value => value.textContent === name)!;
const signatureStatus = () => host.querySelector('[data-testid="jwt-signature-status"]')?.textContent ?? null;
const verificationStatus = () => host.querySelector('[data-testid="jwt-verification-status"]')?.textContent ?? null;
const warning = () => host.querySelector('[data-testid="jwt-verification-warning"]')?.textContent ?? null;
async function type(value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => { setter.call(input(), value); input().dispatchEvent(new Event("input", { bubbles: true })); });
}
async function click(name: string) { await act(async () => button(name).click()); }
const everythingObserved = () => JSON.stringify([obs.trackEvent.mock.calls, obs.captureError.mock.calls, obs.logEvent.mock.calls, fetchMock.mock.calls]);

beforeEach(async () => {
    vi.clearAllMocks(); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } }); writeText.mockResolvedValue(undefined);
    host = document.createElement("div"); document.body.append(host); root = createRoot(host);
    await act(async () => root.render(createElement(JwtDecoderTool, { toolId: "jwt-decoder", setQuery })));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

it("starts empty with labeled controls, disabled copy actions and the warning", () => {
    expect(host.querySelector('label[for="jwt-input"]')?.textContent).toBe("JWT token");
    expect(host.querySelector('label[for="jwt-header"]')?.textContent).toBe("Header");
    expect(host.querySelector('label[for="jwt-payload"]')?.textContent).toBe("Payload");
    expect(input().value).toBe(""); expect(input().getAttribute("spellcheck")).toBe("false");
    expect(input().getAttribute("autocapitalize")).toBe("off");
    expect(header().readOnly).toBe(true); expect(header().value).toBe("");
    expect(payload().readOnly).toBe(true); expect(payload().value).toBe("");
    for (const name of ["Decode token", "Reset"]) expect(button(name)).toBeDefined();
    expect(button("Copy header")).toHaveProperty("disabled", true);
    expect(button("Copy payload")).toHaveProperty("disabled", true);
    expect(alertText()).toBe(""); expect(signatureStatus()).toBeNull(); expect(verificationStatus()).toBeNull();
    expect(warning()).toBe(WARNING);
});

it("does not decode until the explicit action", async () => {
    await type(SIGNED_TOKEN);
    expect(header().value).toBe(""); expect(payload().value).toBe("");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]);
});

it("decodes with the real decoder and shows header, payload, signature and verification status", async () => {
    await type(SIGNED_TOKEN); await click("Decode token");
    expect(header().value).toBe(HEADER_PRETTY); expect(payload().value).toBe(PAYLOAD_PRETTY);
    expect(signatureStatus()).toBe("Signature segment present"); expect(verificationStatus()).toBe("Not verified");
    expect(alertText()).toBe(""); expect(warning()).toBe(WARNING);
    expect(button("Copy header")).toHaveProperty("disabled", false);
    expect(button("Copy payload")).toHaveProperty("disabled", false);
});

it("reports an empty signature segment", async () => {
    await type(UNSIGNED_TOKEN); await click("Decode token");
    expect(header().value).toBe(HEADER_PRETTY); expect(signatureStatus()).toBe("No signature segment");
    expect(verificationStatus()).toBe("Not verified");
});

it("shows a neutral prompt, not an error, for empty input", async () => {
    await click("Decode token");
    expect(alertText()).toBe("Paste a token to decode."); expect(host.querySelector('[data-tone="error"]')).toBeNull();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]); expect(button("Copy header")).toHaveProperty("disabled", true);
    expect(warning()).toBe(WARNING);
});

it("shows the fixed message for each failure class, clears results and keeps the warning", async () => {
    const cases: Array<[string, string]> = [
        ["a.b", "Enter a compact JWT with exactly three dot-separated segments and no Bearer prefix."],
        ["a.b.c.d.e", "Encrypted five-part tokens (JWE) are not supported."],
        ["!!!.e30.", "Header or payload is not valid Base64URL."],
        ["_w.e30.", "Header or payload contains invalid UTF-8."],
        [`${segment("{")}.e30.`, "Header or payload is not valid JSON."],
        ["W10.e30.", "Header and payload must each be JSON objects."],
        ["a".repeat(65_537), "Token exceeds 65,536 characters."],
    ];
    await type(SIGNED_TOKEN); await click("Decode token");
    for (const [token, message] of cases) {
        await type(token); await click("Decode token");
        expect(alertText()).toBe(message);
        expect(header().value).toBe(""); expect(payload().value).toBe("");
        expect(signatureStatus()).toBeNull(); expect(verificationStatus()).toBeNull();
        expect(button("Copy header")).toHaveProperty("disabled", true);
        expect(button("Copy payload")).toHaveProperty("disabled", true);
        expect(host.querySelector('[role="alert"] [data-tone="error"]')).not.toBeNull();
        expect(warning()).toBe(WARNING);
    }
});

it.each(["header", "payload"] as const)("reports an over-limit %s with the real decoder and clears prior output", async part => {
    const oversize = segment(`{"a":"${SECRET_CLAIM}${"x".repeat(32_769)}"}`);
    const tooLarge = part === "header" ? `${oversize}.e30.` : `e30.${oversize}.`;
    expect(tooLarge.length).toBeLessThan(65_536);
    await type(SIGNED_TOKEN); await click("Decode token");
    expect(header().value).toBe(HEADER_PRETTY);
    await type(tooLarge); await click("Decode token");
    expect(alertText()).toBe("Header or payload exceeds 32,768 bytes.");
    expect(header().value).toBe(""); expect(payload().value).toBe("");
    expect(signatureStatus()).toBeNull(); expect(verificationStatus()).toBeNull();
    expect(button("Copy header")).toHaveProperty("disabled", true);
    expect(button("Copy payload")).toHaveProperty("disabled", true);
    expect(warning()).toBe(WARNING);
    const observed = everythingObserved();
    expect(observed).not.toContain(SECRET_CLAIM); expect(observed).not.toContain(oversize);
    expect(obs.captureError).not.toHaveBeenCalled(); expect(obs.logEvent).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled(); expect(setItem).not.toHaveBeenCalled(); expect(setQuery).not.toHaveBeenCalled();
    expect(location.search).toBe(""); expect(location.hash).toBe("");
});

it("clears a previous result when a later decode fails", async () => {
    await type(SIGNED_TOKEN); await click("Decode token"); expect(header().value).not.toBe("");
    await click("Decode token"); expect(header().value).toBe(HEADER_PRETTY);
    await type(`${SIGNED_TOKEN}.x.y`); await click("Decode token");
    expect(header().value).toBe(""); expect(payload().value).toBe("");
});

it("recovers from an error with a valid token", async () => {
    await type("nope"); await click("Decode token"); expect(alertText()).not.toBe("");
    await type(SIGNED_TOKEN); expect(alertText()).toBe("");
    await click("Decode token"); expect(header().value).toBe(HEADER_PRETTY); expect(alertText()).toBe("");
});

it("clears result, error and copied state when the input is edited", async () => {
    await type(SIGNED_TOKEN); await click("Decode token"); await click("Copy header");
    expect(button("Copied!")).toBeDefined();
    await type(`${SIGNED_TOKEN}x`);
    expect(header().value).toBe(""); expect(payload().value).toBe("");
    expect(signatureStatus()).toBeNull(); expect(verificationStatus()).toBeNull();
    expect(button("Copy header")).toHaveProperty("disabled", true);
    expect(button("Copy payload")).toHaveProperty("disabled", true);
    await type("bad"); await click("Decode token"); expect(alertText()).not.toBe("");
    await type(SIGNED_TOKEN); expect(alertText()).toBe("");
    expect(warning()).toBe(WARNING);
});

it("copies exactly the displayed header or payload JSON", async () => {
    await type(SIGNED_TOKEN); await click("Decode token");
    await click("Copy header");
    expect(writeText).toHaveBeenLastCalledWith(HEADER_PRETTY); expect(button("Copied!")).toBeDefined();
    await click("Copy payload");
    expect(writeText).toHaveBeenLastCalledWith(PAYLOAD_PRETTY); expect(writeText).toHaveBeenCalledTimes(2);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied").map(call => call[0])).toEqual(["tool_execution_succeeded", "tool_result_copied", "tool_result_copied"]);
});

it("offers no copy-token or copy-signature action and never writes the signature to the clipboard", async () => {
    await type(SIGNED_TOKEN); await click("Decode token");
    expect([...host.querySelectorAll("button")].map(value => value.textContent).sort())
        .toEqual(["Copy header", "Copy payload", "Decode token", "Reset"]);
    await click("Copy header"); await click("Copy payload");
    expect(JSON.stringify(writeText.mock.calls)).not.toContain(SECRET_SIGNATURE);
    // Only the user's own input textarea may contain the pasted token; nothing the tool renders does.
    expect(host.querySelector('[data-testid="jwt-signature-status"]')!.textContent).not.toContain(SECRET_SIGNATURE);
    expect(header().value + payload().value).not.toContain(SECRET_SIGNATURE);
});

it("does not copy without a result", async () => {
    await click("Copy header"); await click("Copy payload");
    expect(writeText).not.toHaveBeenCalled();
});

it("reports a clipboard failure visibly without exposing content", async () => {
    writeText.mockRejectedValueOnce(new Error(`denied ${SECRET_CLAIM}`));
    await type(SIGNED_TOKEN); await click("Decode token"); await click("Copy payload");
    expect(alertText()).toBe("Failed to copy to clipboard."); expect(alertText()).not.toContain(SECRET_CLAIM);
    expect(button("Copy payload")).toBeDefined(); expect(header().value).toBe(HEADER_PRETTY);
    expect(obs.captureError).toHaveBeenCalledTimes(1);
    expect(obs.captureError).toHaveBeenCalledWith(expect.any(Error), { toolId: "jwt-decoder", boundary: "JwtDecoderTool.handleCopy" });
    expect(obs.captureError.mock.calls[0][0].message).toBe("Clipboard write failed");
    expect(everythingObserved()).not.toContain(SECRET_CLAIM);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied").map(call => call[0])).toEqual(["tool_execution_succeeded"]);
});

it("resets input, results, status and errors, refocuses the input and keeps the warning", async () => {
    await type(SIGNED_TOKEN); await click("Decode token"); await click("Copy header"); await click("Reset");
    expect(input().value).toBe(""); expect(header().value).toBe(""); expect(payload().value).toBe("");
    expect(signatureStatus()).toBeNull(); expect(verificationStatus()).toBeNull(); expect(alertText()).toBe("");
    expect(button("Copy header")).toHaveProperty("disabled", true);
    expect(button("Copy payload")).toHaveProperty("disabled", true);
    expect(document.activeElement).toBe(input()); expect(warning()).toBe(WARNING);
    await type("bad"); await click("Decode token"); expect(alertText()).not.toBe("");
    await click("Reset"); expect(alertText()).toBe(""); expect(input().value).toBe("");
});

it("keeps the token local: no network, storage, query or URL state, and identity-only observability", async () => {
    await type(SIGNED_TOKEN); await click("Decode token"); await click("Copy header"); await click("Copy payload");
    await type(`${SIGNED_TOKEN}.bad`); await click("Decode token");
    expect(fetchMock).not.toHaveBeenCalled(); expect(setItem).not.toHaveBeenCalled(); expect(setQuery).not.toHaveBeenCalled();
    expect(location.search).toBe(""); expect(location.hash).toBe("");
    expect(sessionStorage.length).toBe(0); expect(localStorage.length).toBe(0);
    for (const call of obs.trackEvent.mock.calls) expect(call[1]).toEqual(IDENTITY);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied").map(call => call[0])).toEqual(["tool_execution_succeeded", "tool_result_copied", "tool_result_copied"]);
    expect(obs.trackEvent.mock.calls.map(call => call[0])).not.toContain("tool_opened");
    expect(obs.captureError).not.toHaveBeenCalled(); expect(obs.logEvent).not.toHaveBeenCalled();
    const observed = everythingObserved();
    for (const sensitive of [SECRET_CLAIM, SECRET_SIGNATURE, SIGNED_TOKEN, segment(HEADER_JSON), segment(PAYLOAD_JSON)]) {
        expect(observed).not.toContain(sensitive);
    }
});

it("emits no telemetry for failed decodes", async () => {
    await type("nope"); await click("Decode token");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded" || event === "tool_result_copied")).toEqual([]); expect(everythingObserved()).not.toContain("nope");
});

it("cleans up on unmount", async () => {
    await type(SIGNED_TOKEN); await click("Decode token");
    await act(async () => root.unmount());
    expect(host.innerHTML).toBe("");
    root = createRoot(host);
});
