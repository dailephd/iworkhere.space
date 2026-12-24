/** @vitest-environment jsdom */
import { StrictMode, act, createElement } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CurrencyConverterTool } from "./CurrencyConverterTool";

const observability = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => observability);

const IDENTITY = { toolId: "currency-converter", slug: "currency-converter" };
const CURRENT = "2026-12-15T12:11:30Z";
const DATE = "2026-12-14";
const TODAY = "2026-12-15";
const RATES = { EUR: "1", USD: "1.0754", GBP: "0.83538", JPY: "174.07", CHF: "0.9306", DKK: "7.4754" };
const SIMPLE_RATES = { EUR: "1", USD: "4", GBP: "2", JPY: "6" };
const MISSING_USD = { EUR: "1", GBP: "0.83538", JPY: "174.07" };
const UNAVAILABLE = { ok: false, code: "rates-unavailable" };
const props = { toolId: IDENTITY.toolId };

let host: HTMLDivElement;
let root: Root | null;
let clipboardDescriptor: PropertyDescriptor | undefined;
const fetch = vi.fn<typeof globalThis.fetch>();
const write = vi.fn<(text: string) => Promise<void>>();

function time(value: string): void { vi.setSystemTime(new Date(value)); }
function wire(rates: Record<string, string> = RATES, date = DATE, captured = CURRENT) {
    return { ok: true, snapshot: { base: "EUR", source: "ECB", rateDate: date, rates, retrievedAt: captured },
        freshness: { status: "latest-expected", expectedRateDate: date, missedPublicationCount: 0 } };
}
function reply(payload: unknown = wire(), status = 200) {
    return new Response(JSON.stringify(payload), { status, headers: { "Content-Type": "application/json" } });
}
function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}
function $<T extends HTMLElement = HTMLElement>(selector: string): T {
    const value = host.querySelector<T>(selector);
    if (!value) throw new Error("Missing selector " + selector);
    return value;
}
const amount = () => $<HTMLInputElement>("#currency-value");
const from = () => $<HTMLSelectElement>("#currency-from");
const to = () => $<HTMLSelectElement>("#currency-to");
const result = () => host.querySelector("#currency-result-value")?.textContent ?? null;
const copyButton = () => host.querySelector<HTMLButtonElement>("#currency-copy");
const convertButton = () => $<HTMLButtonElement>("#currency-convert");
const status = () => host.textContent ?? "";
const fetchPath = () => fetch.mock.calls.map(call => call[0]);
const fieldError = (field: string) => host.querySelector("#currency-" + field + "-error")?.textContent ?? null;
const event = (name: string) => observability.trackEvent.mock.calls.filter(call => call[0] === name);
const copied = () => event("tool_result_copied");
const executed = () => event("tool_execution_succeeded");

async function mount() {
    root = createRoot(host);
    await act(async () => { root?.render(createElement(CurrencyConverterTool, props)); });
}
async function ready(rates: Record<string, string> = RATES) {
    fetch.mockResolvedValueOnce(reply(wire(rates)));
    await mount();
}
async function writeAmount(raw: string) {
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(amount(), raw);
        amount().dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function select(field: HTMLSelectElement, value: string) {
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(field, value);
        field.dispatchEvent(new Event("change", { bubbles: true }));
    });
}
async function click(text: string) {
    const button = Array.from(host.querySelectorAll("button")).find(value => value.textContent === text);
    if (!button) throw new Error("Missing button " + text);
    await act(async () => { button.click(); });
}
async function convert(raw: string) {
    await writeAmount(raw);
    await click("Convert");
}
async function refresh(payload: unknown = wire(), statusCode = 200) {
    fetch.mockResolvedValueOnce(reply(payload, statusCode));
    await click("Refresh rates");
}
function expectPair(source = "USD", target = "EUR", value = "") {
    expect([from().value, to().value, amount().value]).toEqual([source, target, value]);
}
function expectNoResult() {
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(status()).not.toMatch(/Result copied to the clipboard|Copying failed/);
}
function expectReset() {
    expectPair();
    expectNoResult();
    expect(document.activeElement).toBe(amount());
    expect(fieldError("value")).toBeNull();
}

beforeEach(() => {
    vi.useFakeTimers();
    time(CURRENT);
    vi.clearAllMocks();
    fetch.mockReset();
    write.mockReset().mockResolvedValue(undefined);
    window.history.replaceState(null, "", "/");
    window.localStorage.clear();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("fetch", fetch);
    clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: write } });
    host = document.createElement("div");
    document.body.append(host);
    root = null;
});

afterEach(async () => {
    if (root) await act(async () => { root?.unmount(); });
    host.remove();
    if (clipboardDescriptor) Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
    else Reflect.deleteProperty(navigator, "clipboard");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

it("E-T15-01 E-T15-02 E-S03 renders safe server defaults, then hydrates once with selectable codes and gated conversion", async () => {
    const html = renderToString(createElement(CurrencyConverterTool, props));
    host.innerHTML = html;
    expect(fetch).not.toHaveBeenCalled();
    expectPair();
    expect(convertButton().matches(":disabled")).toBe(true);
    expectNoResult();
    expect(status()).toContain("for information only");
    const pending = deferred<Response>();
    fetch.mockReturnValueOnce(pending.promise);
    await act(async () => { root = hydrateRoot(host, createElement(CurrencyConverterTool, props)); });
    expectPair();
    expect(status()).toContain("Loading rates");
    expect(convertButton().disabled).toBe(true);
    expect(from().matches(":disabled")).toBe(false);
    expect(to().matches(":disabled")).toBe(false);
    expectNoResult();
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/currency-rates", {
        method: "GET", redirect: "error", cache: "no-store", credentials: "omit",
        headers: { Accept: "application/json" }, signal: expect.any(AbortSignal),
    });
    await act(async () => { pending.resolve(reply()); });
    expectPair();
    expect(convertButton().disabled).toBe(false);
    expectNoResult();
});

it("E-T15-03 E-T16-03 renders attributed, dated reference rates and keeps editing separate from conversion", async () => {
    await ready();
    expectPair();
    expect([...host.querySelectorAll("time")].map(node => node.textContent)).toEqual([DATE, CURRENT]);
    expect(status()).toContain("European Central Bank (ECB)");
    expect(status()).toContain("Acquired (UTC)");
    expect(status()).toContain("Do not use these results for transactions.");
    expect(status()).toContain("Calculation precision does not establish the accuracy of reference rates.");
    expect(status()).not.toMatch(/live market|guaranteed settlement/);
    expect(fieldError("from")).toBeNull();
    expect(fieldError("to")).toBeNull();
    await writeAmount("7");
    expectPair("USD", "EUR", "7");
    expect(convertButton().disabled).toBe(false);
    expectNoResult();
    expect(fetchPath()).toEqual(["/api/currency-rates"]);
});

it("E-T15-04 E-T15-05 E-T15-06 changes selections locally and produces the known rounded cross result", async () => {
    await ready();
    await select(to(), "GBP");
    await convert("100");
    expect(result()).toBe("77.6808629347219639 GBP");
    expect(status()).toContain("Rounded to 18 significant digits");
    expect(executed()).toEqual([["tool_execution_succeeded", IDENTITY]]);
    await select(from(), "EUR");
    expectPair("EUR", "GBP", "100");
    expectNoResult();
    await select(to(), "USD");
    expectPair("EUR", "USD", "100");
    expectNoResult();
    await convert("");
    expect(fieldError("value")).toBe("Enter an amount.");
    expect(document.activeElement).toBe(amount());
    expectNoResult();
    expect(fetchPath()).toEqual(["/api/currency-rates"]);
    expect(executed()).toHaveLength(1);
});

it.each(["EUR", "GBP", "missing"])("E-T15-07 swaps twice, preserving raw input and moving missing-rate feedback (%s)", async target => {
    await ready(target === "missing" ? MISSING_USD : RATES);
    const originalTarget = target === "GBP" ? "GBP" : "EUR";
    if (target === "GBP") await select(to(), "GBP");
    await writeAmount(" 10.0 ");
    if (target !== "missing") {
        await click("Convert");
        await click("Copy result");
        expect(copyButton()?.textContent).toBe("Copied");
    } else expect(fieldError("from")).not.toBeNull();
    await click("Swap units");
    expectPair(originalTarget, "USD", " 10.0 ");
    expectNoResult();
    expect(fieldError("from")).toBeNull();
    expect(fieldError("to") !== null).toBe(target === "missing");
    expect(convertButton().disabled).toBe(target === "missing");
    await click("Swap units");
    expectPair("USD", originalTarget, " 10.0 ");
    expectNoResult();
    expect(fieldError("from") !== null).toBe(target === "missing");
    expect(fieldError("to")).toBeNull();
    expect(fetchPath()).toEqual(["/api/currency-rates"]);
});

it.each([true, false])("E-T15-08 resets form state without aborting a warm=%s rate acquisition", async warm => {
    const pending = deferred<Response>();
    if (warm) {
        await ready();
        await select(from(), "EUR");
        await select(to(), "JPY");
        await convert("51");
        await click("Copy result");
        fetch.mockReturnValueOnce(pending.promise);
        await click("Refresh rates");
        expect(status()).toContain("Refreshing rates");
        expect(status()).toContain(CURRENT);
    } else {
        fetch.mockReturnValueOnce(pending.promise);
        await mount();
        await select(from(), "JPY");
        await writeAmount("99");
        expect(status()).toContain("Loading rates");
    }
    const signal = fetch.mock.calls.at(-1)?.[1]?.signal;
    await click("Reset");
    expectReset();
    expect(signal?.aborted).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(warm ? 2 : 1);
    const acquired = "2026-12-15T12:15:00Z";
    await act(async () => { pending.resolve(warm ? reply(wire(RATES, TODAY, acquired)) : reply()); });
    expectReset();
    expect(status()).toContain(warm ? acquired : CURRENT);
    expect(convertButton().disabled).toBe(false);
});

it("E-T15-09 preserves missing selected codes and restores eligibility only after both choices have a rate", async () => {
    await ready(MISSING_USD);
    expectPair();
    const inventory = ["EUR","USD","JPY","CZK","DKK","GBP","HUF","PLN","RON","SEK","CHF","ISK","NOK","TRY","AUD","BRL","CAD","CNY","HKD","IDR","ILS","INR","KRW","MXN","MYR","NZD","PHP","SGD","THB","ZAR"];
    expect(Array.from(from().options).map(option => [option.value, option.label])).toEqual(inventory.map(code => [code, code]));
    expect(fieldError("from")).toBe("The selected currency rate is unavailable.");
    expect(from().getAttribute("aria-describedby")).toBe("currency-from-error");
    expect(fieldError("to")).toBeNull();
    expect(convertButton().disabled).toBe(true);
    await select(from(), "GBP");
    expect(convertButton().disabled).toBe(false);
    expect(fieldError("from")).toBeNull();
    await select(to(), "USD");
    expect(fieldError("to")).not.toBeNull();
    expect(convertButton().disabled).toBe(true);
    await refresh(wire({ EUR: "1", JPY: "174.07", AAA: "2" }));
    expect(Array.from(from().options).some(option => option.value === "AAA")).toBe(false);
    expectPair("GBP", "USD");
    expect(fieldError("from")).not.toBeNull();
    expect(fieldError("to")).not.toBeNull();
    await writeAmount("0");
    await act(async () => { $("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expectNoResult();
    await select(to(), "EUR");
    expect(convertButton().disabled).toBe(true);
    expect(fieldError("to")).toBeNull();
    await select(from(), "JPY");
    expect(convertButton().disabled).toBe(false);
    expect(fieldError("from")).toBeNull();
    expectNoResult();
    expect(fetchPath()).toEqual(["/api/currency-rates", "/api/currency-rates"]);
});

it("E-T15-10 copies exactly the amount and code and emits one allowed identity event", async () => {
    await ready();
    await select(from(), "EUR");
    await select(to(), "USD");
    await convert("100");
    await click("Copy result");
    expect(write).toHaveBeenCalledExactlyOnceWith("107.54 USD");
    expect(copyButton()?.textContent).toBe("Copied");
    expect(copied()).toEqual([["tool_result_copied", IDENTITY]]);
});

it("E-T15-11 E-T16-02 retains the current result on copy denial and emits only a fixed diagnostic", async () => {
    const read = vi.fn();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText: read, writeText: write } });
    await ready();
    write.mockRejectedValueOnce(new Error("copy secret canary"));
    await convert("100");
    await click("Copy result");
    expect(result()).toBe("92.9886553840431467 EUR");
    expect(status()).toContain("Copying failed");
    expect(copied()).toHaveLength(0);
    expect(observability.captureError.mock.calls.map(([error]) => (error as Error).message)).toEqual(["Clipboard write failed"]);
    expect(JSON.stringify(observability.captureError.mock.calls)).not.toContain("copy secret canary");
    expect(read).not.toHaveBeenCalled();
});

it("E-T15-12 preserves initial identity through rate failure and requires an explicit retry", async () => {
    fetch.mockResolvedValueOnce(reply(UNAVAILABLE, 503));
    await mount();
    expectPair();
    expectNoResult();
    expect(status()).toContain("Rates are unavailable");
    expect(convertButton().disabled).toBe(true);
    expect(fieldError("from")).toBeNull();
    expect(fetchPath()).toEqual(["/api/currency-rates"]);
    await refresh();
    expectPair();
    expect(convertButton().disabled).toBe(false);
    expect(status()).toContain(CURRENT);
    expect(fetchPath()).toEqual(["/api/currency-rates", "/api/currency-rates"]);
});

it.each([
    ["E-T15-13", "2026-12-15T16:00:00Z", "Awaiting updated reference rates"],
    ["E-T15-14 two", "2026-12-16T16:00:00Z", "Reference rates are stale"],
    ["E-T15-14 three", "2026-12-17T16:00:00Z", "Reference rates are stale"],
])("%s reports the correct usable freshness and still permits conversion", async (_id, now, notice) => {
    time(now);
    await ready();
    expect(status()).toContain(notice);
    expect(convertButton().disabled).toBe(false);
    await convert("1.0754");
    expect(result()).toBe("1 EUR");
});

it.each(["timer", "focus", "Convert", "Copy result"])("E-T15-15 removes stale output at the fourth missed due on %s", async trigger => {
    time("2026-12-18T15:59:59.999Z");
    await ready(SIMPLE_RATES);
    await select(from(), "GBP");
    await select(to(), "USD");
    await convert("10");
    expect(result()).toBe("20 USD");
    expect(convertButton().disabled).toBe(false);
    if (trigger === "timer") await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    else {
        time("2026-12-18T16:00:00Z");
        if (trigger === "focus") await act(async () => { window.dispatchEvent(new Event("focus")); });
        else await click(trigger);
    }
    expectPair("GBP", "USD", "10");
    expectNoResult();
    expect(status()).toContain("Rates are unavailable");
    expect(convertButton().disabled).toBe(true);
    expect(fieldError("from")).toBeNull();
    expect(fieldError("to")).toBeNull();
    expect(executed()).toHaveLength(1);
    expect(write).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledOnce();
});

it("E-T15-16 E-T15-18 preserves same-identity result and disclosure through rechecks and a due warning", async () => {
    await ready(SIMPLE_RATES);
    await convert("8");
    await refresh(wire({ ...SIMPLE_RATES, USD: "4.00" }));
    expect(result()).toBe("2 EUR");
    expect(status()).toContain(CURRENT);
    time("2026-12-15T16:00:00Z");
    await refresh(wire(SIMPLE_RATES));
    expect(result()).toBe("2 EUR");
    expect(status()).toContain("Awaiting updated reference rates");
    expect(executed()).toHaveLength(1);
});

it.each([DATE, TODAY])("E-T15-17 clears old results when refreshed rates acquire a different identity (%s)", async date => {
    await ready(SIMPLE_RATES);
    await convert("8");
    await click("Copy result");
    await refresh(wire({ ...SIMPLE_RATES, USD: "2" }, date, "2026-12-15T12:20:00Z"));
    expectPair("USD", "EUR", "8");
    expectNoResult();
    await click("Convert");
    expect(result()).toBe("4 EUR");
});

it.each(["latest", "stale", "expiry"])("E-T15-19 retains only usable results after a failed refresh (%s)", async scenario => {
    if (scenario === "stale") time("2026-12-17T16:00:00Z");
    if (scenario === "expiry") time("2026-12-18T15:59:59.999Z");
    await ready(SIMPLE_RATES);
    await select(from(), "GBP");
    await select(to(), "USD");
    await convert("10");
    const pending = deferred<Response>();
    fetch.mockReturnValueOnce(pending.promise);
    await click("Refresh rates");
    if (scenario === "expiry") time("2026-12-18T16:00:00Z");
    await act(async () => { pending.resolve(reply(UNAVAILABLE, 503)); });
    expectPair("GBP", "USD", "10");
    expect(fetch).toHaveBeenCalledTimes(2);
    if (scenario === "expiry") {
        expectNoResult();
        expect(convertButton().disabled).toBe(true);
        expect(status()).toContain("Rates are unavailable");
    } else {
        expect(result()).toBe("20 USD");
        expect(status()).toContain("Could not refresh rates");
        expect(status()).toContain(CURRENT);
        expect(status().includes("Reference rates are stale")).toBe(scenario === "stale");
    }
});

it.each([true, false])("E-T15-20 ignores an old copy after a revision, including successful=%s settlement", async successful => {
    await ready(SIMPLE_RATES);
    await convert("8");
    const copying = deferred<void>();
    write.mockReturnValueOnce(copying.promise);
    await click("Copy result");
    await refresh(wire({ ...SIMPLE_RATES, USD: "2" }, DATE, "2026-12-15T12:20:00Z"));
    await convert("8");
    await act(async () => { if (successful) copying.resolve(); else copying.reject(new Error("old private failure")); });
    expect(result()).toBe("4 EUR");
    expect(copied()).toHaveLength(0);
    expect(observability.captureError).not.toHaveBeenCalled();
    expect(status()).not.toMatch(/Result copied to the clipboard|Copying failed/);
    await click("Copy result");
    expect(write.mock.calls).toEqual([["2 EUR"], ["4 EUR"]]);
    expect(copied()).toHaveLength(1);
});

it.each([true, false])("E-T15-21 cancels warm=%s acquisition and allows later recovery", async warm => {
    const pending = deferred<Response>();
    if (warm) {
        await ready(SIMPLE_RATES);
        await convert("8");
        fetch.mockReturnValueOnce(pending.promise);
        await click("Refresh rates");
    } else {
        fetch.mockReturnValueOnce(pending.promise);
        await mount();
    }
    const old = fetch.mock.calls.at(-1)?.[1]?.signal;
    await click("Cancel refresh");
    expect(old?.aborted).toBe(true);
    expect(result()).toBe(warm ? "2 EUR" : null);
    expect(status().includes("Rates are unavailable")).toBe(!warm);
    await refresh(wire(SIMPLE_RATES));
    await act(async () => { pending.resolve(reply(wire({ ...SIMPLE_RATES, USD: "8" }))); });
    expect(convertButton().disabled).toBe(false);
    expect(result()).toBe(warm ? "2 EUR" : null);
});

it("E-T15-22 E-S05 keeps the accepted current generation and rejects an older valid snapshot later", async () => {
    const a = deferred<Response>();
    const b = deferred<Response>();
    fetch.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    await mount();
    const old = fetch.mock.calls[0][1]?.signal;
    await click("Refresh rates");
    expect(old?.aborted).toBe(true);
    const acquired = "2026-12-15T12:20:00Z";
    await act(async () => { b.resolve(reply(wire(SIMPLE_RATES, TODAY, acquired))); });
    await convert("8");
    expect(result()).toBe("2 EUR");
    await act(async () => { a.resolve(reply(wire(RATES))); });
    await refresh();
    expect(result()).toBe("2 EUR");
    expect(status()).toContain(acquired);
    expect(status()).not.toContain(CURRENT);
});

it.each([true, false])("E-T15-23 aborts and clears timers on unmount with usable snapshot=%s", async usable => {
    const pending = deferred<Response>();
    if (usable) {
        await ready(SIMPLE_RATES);
        await convert("8");
        fetch.mockReturnValueOnce(pending.promise);
        await click("Refresh rates");
    } else {
        fetch.mockReturnValueOnce(pending.promise);
        await mount();
    }
    const signal = fetch.mock.calls.at(-1)?.[1]?.signal;
    const before = observability.trackEvent.mock.calls.filter(([name]) => name !== "tool_interacted").length;
    await act(async () => { root?.unmount(); });
    root = null;
    expect(signal?.aborted).toBe(true);
    await act(async () => { pending.resolve(reply()); });
    expect(host.childElementCount).toBe(0);
    expect(observability.trackEvent.mock.calls.filter(([name]) => name !== "tool_interacted")).toHaveLength(before);
    expect(vi.getTimerCount()).toBe(0);
});

it("E-T15-24 ignores the obsolete StrictMode setup's result", async () => {
    const first = deferred<Response>();
    fetch.mockReturnValueOnce(first.promise).mockResolvedValueOnce(reply(wire(SIMPLE_RATES, TODAY, "2026-12-15T12:20:00Z")));
    root = createRoot(host);
    await act(async () => { root?.render(createElement(StrictMode, null, createElement(CurrencyConverterTool, props))); });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
    await act(async () => { first.resolve(reply()); });
    expectPair();
    expect(status()).toContain("2026-12-15T12:20:00Z");
    expectNoResult();
    expect(executed()).toHaveLength(0);
});

it("E-T15-25 accepts negative zero, rejects negative values and removes the old result", async () => {
    await ready(SIMPLE_RATES);
    await convert("-0");
    expect(result()).toBe("0 EUR");
    await convert("-5");
    expect(fieldError("value")).toBe("Enter zero or a positive amount.");
    expectNoResult();
});

it("E-T15-26 preserves a long exact result across an appearance rerender", async () => {
    await ready(SIMPLE_RATES);
    await select(from(), "EUR");
    await select(to(), "EUR");
    const large = "9".repeat(30) + "." + "9".repeat(24);
    await convert(large);
    expect(result()).toBe(large + " EUR");
    host.dataset.theme = "dark";
    await act(async () => { root?.render(createElement(CurrencyConverterTool, props)); });
    expect(result()).toBe(large + " EUR");
    expectPair("EUR", "EUR", large);
    expect($("#currency-result-value").parentElement?.classList.contains("[overflow-wrap:anywhere]")).toBe(true);
    expect(fetch).toHaveBeenCalledOnce();
});

it("E-T15-27 holds choices when a refresh removes and later restores a rate without converting automatically", async () => {
    await ready(SIMPLE_RATES);
    await select(from(), "GBP");
    await select(to(), "USD");
    await convert("10");
    expect(result()).toBe("20 USD");
    await click("Copy result");
    await refresh(wire(MISSING_USD, DATE, "2026-12-15T12:20:00Z"));
    expectPair("GBP", "USD", "10");
    expectNoResult();
    expect(fieldError("from")).toBeNull();
    expect(fieldError("to")).not.toBeNull();
    expect(convertButton().disabled).toBe(true);
    await refresh(wire({ ...SIMPLE_RATES, USD: "6" }, DATE, "2026-12-15T12:21:00Z"));
    expectPair("GBP", "USD", "10");
    expectNoResult();
    expect(fieldError("to")).toBeNull();
    expect(convertButton().disabled).toBe(false);
    await click("Convert");
    expect(result()).toBe("30 USD");
    expect(fetch).toHaveBeenCalledTimes(3);
});

it.each([
    ["Reset", true], ["Reset", false], ["Swap units", true], ["Swap units", false],
] as const)("E-T15-28 %s invalidates a pending clipboard operation with success=%s", async (action, successful) => {
    await ready(SIMPLE_RATES);
    await select(from(), "EUR");
    await select(to(), "USD");
    await convert("10");
    const pending = deferred<void>();
    write.mockReturnValueOnce(pending.promise);
    await click("Copy result");
    await click(action);
    expectPair("USD", "EUR", action === "Reset" ? "" : "10");
    expectNoResult();
    await act(async () => { if (successful) pending.resolve(); else pending.reject(new Error("obsolete private clipboard failure")); });
    expectNoResult();
    expect(write).toHaveBeenCalledExactlyOnceWith("40 USD");
    expect(copied()).toHaveLength(0);
    expect(observability.captureError).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledOnce();
});

it("E-T15-29 repeated Reset preserves rates and existing focus, without acquiring or reviving a result", async () => {
    await ready(SIMPLE_RATES);
    await select(from(), "GBP");
    await select(to(), "USD");
    await convert("10");
    await click("Copy result");
    for (let count = 0; count < 3; count += 1) {
        await click("Reset");
        expectReset();
        expect(status()).toContain(CURRENT);
    }
    expect(executed()).toHaveLength(1);
    expect(fetch).toHaveBeenCalledOnce();
    await convert("8");
    expect(result()).toBe("2 EUR");
});

it.each(["latest", "stale", "provider failure"])("E-T15-30 Reset clears amount error and preserves current rate status (%s)", async mode => {
    if (mode === "stale") time("2026-12-17T16:00:00Z");
    await ready(SIMPLE_RATES);
    if (mode === "provider failure") await refresh(UNAVAILABLE, 503);
    await convert("-5");
    expect(fieldError("value")).toContain("positive");
    await click("Reset");
    expectReset();
    expect(status()).toContain(CURRENT);
    expect(status().includes("Reference rates are stale")).toBe(mode === "stale");
    expect(status().includes("Could not refresh rates")).toBe(mode === "provider failure");
    expect(fetch).toHaveBeenCalledTimes(mode === "provider failure" ? 2 : 1);
});

it.each([true, false])("E-T15-31 Reset derives the correct unavailable defaults with held snapshot=%s", async held => {
    if (held) await ready(MISSING_USD);
    else {
        fetch.mockResolvedValueOnce(reply(UNAVAILABLE, 503));
        await mount();
    }
    await select(from(), "GBP");
    await select(to(), "JPY");
    await writeAmount("17");
    await click("Reset");
    expectReset();
    expect(convertButton().disabled).toBe(true);
    expect(fieldError("from") !== null).toBe(held);
    expect(fieldError("to")).toBeNull();
    expect(status().includes("Rates are unavailable")).toBe(!held);
    expect(fetch).toHaveBeenCalledOnce();
});

it("E-T16-01 E-T16-04 E-T16-05 keeps entered canaries private and rejects untrusted response markup", async () => {
    const fakeQuery = { amount: "73159.624", from: "JPY", to: "CZK" };
    window.history.replaceState(null, "", "/?amount=999&from=JPY&to=CZK#private");
    localStorage.setItem("rates", '{"USD":"123"}');
    const storage = vi.spyOn(Storage.prototype, "setItem");
    const storageRead = vi.spyOn(Storage.prototype, "getItem");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const setQuery = vi.fn();
    fetch.mockResolvedValueOnce(reply());
    root = createRoot(host);
    await act(async () => { root?.render(createElement(CurrencyConverterTool, { ...props, query: fakeQuery, setQuery })); });
    expectPair();
    await select(from(), "CHF");
    await select(to(), "DKK");
    await convert("73159.624");
    expect(executed()).toEqual([["tool_execution_succeeded", IDENTITY]]);
    await refresh({ ...wire(), snapshot: { ...wire().snapshot, rateDate: "<img src=x onerror=secret-canary>" } });
    expect(status()).toContain("Could not refresh rates");
    expect(status()).not.toContain("secret-canary");
    await writeAmount("<img src=x onerror=typed-canary>");
    expect(amount().value).toBe("<img src=x onerror=typed-canary>");
    expect(host.querySelector("img")).toBeNull();
    await click("Convert");
    expect(fieldError("value")).toContain("plain decimal");
    expect(window.location.search + window.location.hash).toBe("?amount=999&from=JPY&to=CZK#private");
    expect(storage).not.toHaveBeenCalled();
    expect(storageRead).not.toHaveBeenCalled();
    expect(setQuery).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    expect(observability.logEvent).not.toHaveBeenCalled();
    expect(observability.captureError).not.toHaveBeenCalled();
    expect(fetchPath()).toEqual(["/api/currency-rates", "/api/currency-rates"]);
    expect(JSON.stringify(fetch.mock.calls)).not.toMatch(/73159|CHF|DKK|canary/);
});
