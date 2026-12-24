/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TemperatureConverterTool } from "./TemperatureConverterTool";

// The real temperature domain module and clipboard hook are used; only observability is mocked.
const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

const IDENTITY = { toolId: "temperature-converter", slug: "temperature-converter" };

let host: HTMLDivElement, root: Root;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();
let setItem: ReturnType<typeof vi.spyOn>;

const $ = <T extends Element = HTMLElement>(selector: string) => host.querySelector<T>(selector);
const valueInput = () => $<HTMLInputElement>("#temperature-value")!;
const fromSelect = () => $<HTMLSelectElement>("#temperature-from")!;
const toSelect = () => $<HTMLSelectElement>("#temperature-to")!;
const label = (id: string) => $(`label[for="${id}"]`)?.textContent?.trim();
const result = () => $("#temperature-result-value")?.textContent ?? null;
const roundedNotice = () => $("#temperature-rounded-notice")?.textContent ?? null;
const errorText = (id: string) => $(`#${id}-error`)?.textContent ?? null;
const copyButton = () => $<HTMLButtonElement>("#temperature-copy");
const button = (name: string) => [...host.querySelectorAll("button")].find(value => value.textContent === name)!;
const alertText = () => [...host.querySelectorAll('[role="alert"]')].map(element => element.textContent).join("");
const executed = () => obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded");
const copied = () => obs.trackEvent.mock.calls.filter(([event]) => event === "tool_result_copied");

async function type(value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { setter.call(valueInput(), value); valueInput().dispatchEvent(new Event("input", { bubbles: true })); });
}
async function choose(element: HTMLSelectElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
    await act(async () => { setter.call(element, value); element.dispatchEvent(new Event("change", { bubbles: true })); });
}
async function click(name: string) { await act(async () => button(name).click()); }
async function copy() { await act(async () => copyButton()!.click()); }
async function convert(value: string) { await type(value); await click("Convert"); }
function deferred() {
    let resolve!: () => void, reject!: (error: unknown) => void;
    const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}
async function render(query?: Record<string, string>) {
    await act(async () => root.render(createElement(TemperatureConverterTool, { toolId: "temperature-converter", query, setQuery })));
}

beforeEach(async () => {
    vi.clearAllMocks();
    setItem = vi.spyOn(Storage.prototype, "setItem");
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    writeText.mockResolvedValue(undefined);
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
});
afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it("renders a blank initial state on the server with no result", () => {
    const html = renderToString(createElement(TemperatureConverterTool, { toolId: "temperature-converter" }));
    expect(html).toMatch(/id="temperature-value"[^>]*value=""/);
    expect(html).not.toContain('id="temperature-result-value"');
    expect(html).not.toContain("Copy result");
});

it("starts blank with Celsius to Fahrenheit, visible labels, ordered units and no event", async () => {
    await render();
    expect(valueInput().value).toBe("");
    expect(valueInput().type).toBe("text");
    expect(valueInput().getAttribute("maxlength")).toBeNull();
    expect(fromSelect().value).toBe("c");
    expect(toSelect().value).toBe("f");
    expect(["temperature-value", "temperature-from", "temperature-to"].map(label)).toEqual(["Value", "From", "To"]);
    for (const select of [fromSelect(), toSelect()]) {
        expect([...select.options].map(option => [option.value, option.textContent])).toEqual([
            ["c", "Celsius (°C)"], ["f", "Fahrenheit (°F)"], ["k", "Kelvin (K)"],
        ]);
    }
    expect(button("Convert").type).toBe("submit");
    expect(button("Swap units").type).toBe("button");
    expect(button("Reset").type).toBe("button");
    expect($("form")!.hasAttribute("novalidate")).toBe(true);
    expect(host.textContent).toContain("Absolute temperatures cannot be below 0 K, -273.15 °C or -459.67 °F.");
    expect(host.textContent).toContain("does not establish measurement accuracy");
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(alertText()).toBe("");
    expect(obs.trackEvent).not.toHaveBeenCalled();
});

it("converts only on Convert and shows the exact result with one identity-only event", async () => {
    await render();
    await type("0");
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
    await click("Convert");
    expect(result()).toBe("32 °F");
    expect(roundedNotice()).toBeNull();
    expect($("#temperature-result-value")!.closest('[role="status"]')).not.toBeNull();
    expect(executed()).toEqual([["tool_execution_succeeded", IDENTITY]]);
});

it("converts on form submission, which is what Enter performs, and counts each successful submission", async () => {
    await render();
    await type("100");
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(result()).toBe("212 °F");
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(executed()).toHaveLength(2);
});

it("marks a rounded result and discloses the precision", async () => {
    await render();
    await choose(fromSelect(), "f");
    await choose(toSelect(), "c");
    await convert("1");
    expect(result()).toBe("-17.2222222222222222 °C");
    expect(roundedNotice()).toBe("Rounded to 18 significant digits");
    expect(host.textContent).toContain("approximately");
});

it.each([
    ["", "Enter a temperature."],
    ["1e3", "Enter a plain decimal number, such as 25, -40 or 98.6."],
    ["1,5", "Enter a plain decimal number, such as 25, -40 or 98.6."],
    ["1".repeat(65), "Use at most 30 digits before the decimal point and 24 after it."],
    ["-273.16", "That is below absolute zero. Enter a higher temperature."],
])("rejects %j with an associated, focused error and no event", async (input, message) => {
    await render();
    await convert(input);
    expect(errorText("temperature-value")).toBe(message);
    expect($("#temperature-value-error")!.getAttribute("role")).toBe("alert");
    expect(valueInput().getAttribute("aria-invalid")).toBe("true");
    expect(valueInput().getAttribute("aria-describedby")).toContain("temperature-value-error");
    expect(document.activeElement).toBe(valueInput());
    expect(valueInput().value).toBe(input);
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it("removes a previous result when a later submission is invalid", async () => {
    await render();
    await convert("0");
    // An edit clears first; submitting the edited invalid value must not restore anything.
    await convert("abc");
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(1);
});

it("reports unsupported arithmetic without a stale result", async () => {
    await render();
    await type("1");
    vi.stubGlobal("BigInt", undefined);
    await click("Convert");
    expect($("#temperature-general-error")!.textContent).toBe("This browser does not support the exact arithmetic this converter needs.");
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it.each([
    ["the value", () => type("1")],
    ["the From unit", () => choose(fromSelect(), "k")],
    ["the To unit", () => choose(toSelect(), "k")],
])("clears the result and copy status when %s changes, without converting", async (_name, edit) => {
    await render();
    await convert("0");
    await copy();
    expect(copyButton()!.textContent).toBe("Copied");
    await edit();
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(host.textContent).not.toContain("Result copied");
    expect(executed()).toHaveLength(1);
});

it("renders through the shared converter form with its own surfaces and rejects an unknown unit on the From field", async () => {
    await render();
    expect([...host.querySelectorAll("[aria-label]")].map(element => element.getAttribute("aria-label"))).toEqual(["Temperature conversion", "Temperature result"]);
    await type("1");
    // A unit id outside the list (here, an emptied select) reaches the domain module, which refuses it.
    await choose(fromSelect(), "not-a-unit");
    await click("Convert");
    expect(errorText("temperature-from")).toBe("Choose a unit from the list.");
    expect(fromSelect().getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(fromSelect());
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it("clears a field error as soon as the form is edited", async () => {
    await render();
    await convert("abc");
    await type("5");
    expect(errorText("temperature-value")).toBeNull();
    expect(valueInput().getAttribute("aria-invalid")).toBe("false");
});

it("swaps units, keeps the exact raw amount and does not convert", async () => {
    await render();
    await convert(" +007.50 ");
    await click("Swap units");
    expect(fromSelect().value).toBe("f");
    expect(toSelect().value).toBe("c");
    expect(valueInput().value).toBe(" +007.50 ");
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(1);
});

it("resets to the blank default and focuses Value", async () => {
    await render();
    await choose(fromSelect(), "k");
    await choose(toSelect(), "c");
    await convert("-1");
    await click("Reset");
    expect(valueInput().value).toBe("");
    expect(fromSelect().value).toBe("c");
    expect(toSelect().value).toBe("f");
    expect(errorText("temperature-value")).toBeNull();
    expect(result()).toBeNull();
    expect(document.activeElement).toBe(valueInput());
    expect(executed()).toHaveLength(0);
});

it.each([
    ["0", "c", "f", "32 °F"],
    ["0", "c", "k", "273.15 K"],
    ["-40", "f", "c", "-40 °C"],
    ["1", "f", "c", "-17.2222222222222222 °C"],
])("copies exactly the number and unit for %s %s to %s", async (input, from, to, expected) => {
    await render();
    await choose(fromSelect(), from);
    await choose(toSelect(), to);
    await convert(input);
    await copy();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(expected);
    expect(copied()).toEqual([["tool_result_copied", IDENTITY]]);
    expect(host.textContent).toContain("Result copied to the clipboard.");
});

it("reports a rejected clipboard write without content", async () => {
    writeText.mockRejectedValue(new Error("denied for 32"));
    await render();
    await convert("0");
    await copy();
    expect(alertText()).toContain("Copying failed.");
    expect(result()).toBe("32 °F");
    expect(copied()).toHaveLength(0);
    expect(obs.captureError).toHaveBeenCalledExactlyOnceWith(new Error("Clipboard write failed"), { toolId: "temperature-converter", boundary: "TemperatureConverterTool.handleCopy" });
});

it.each(["resolve", "reject"] as const)("ignores a stale clipboard %s after the result changes", async outcome => {
    const pending = deferred();
    writeText.mockReturnValue(pending.promise);
    await render();
    await convert("0");
    await copy();
    await convert("100");
    await act(async () => { if (outcome === "resolve") pending.resolve(); else pending.reject(new Error("late")); });
    expect(result()).toBe("212 °F");
    expect(copyButton()!.textContent).toBe("Copy result");
    expect(host.textContent).not.toContain("Result copied");
    expect(alertText()).toBe("");
    expect(copied()).toHaveLength(0);
    expect(obs.captureError).not.toHaveBeenCalled();
});

it("keeps input, units and result across a theme change and rerender", async () => {
    await render();
    await choose(toSelect(), "k");
    await convert("25");
    document.documentElement.dataset.theme = "onedark";
    await render();
    expect(valueInput().value).toBe("25");
    expect(toSelect().value).toBe("k");
    expect(result()).toBe("298.15 K");
    delete document.documentElement.dataset.theme;
});

it("wraps a very long exact result", async () => {
    await render();
    await choose(toSelect(), "c");
    const long = `${"9".repeat(30)}.${"9".repeat(24)}`;
    await convert(long);
    expect(result()).toBe(`${long} °C`);
    expect($("#temperature-result-value")!.parentElement!.className).toContain("[overflow-wrap:anywhere]");
});

it("never reads or writes the page query, storage or the network, and sends no values in events", async () => {
    await render({ value: "999", from: "k" });
    expect(valueInput().value).toBe("");
    expect(fromSelect().value).toBe("c");
    await convert("12345");
    await copy();
    await click("Swap units");
    await click("Reset");
    expect(setQuery).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(obs.logEvent).not.toHaveBeenCalled();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY], ["tool_result_copied", IDENTITY]]);
});
