/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PressureConverterTool } from "./PressureConverterTool";

// The real pressure domain module, converter form and clipboard hook are used; only observability is mocked.
const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

const IDENTITY = { toolId: "pressure-converter", slug: "pressure-converter" };
const UNIT_OPTION = [
    ["pa", "Pascals (Pa)"], ["kpa", "Kilopascals (kPa)"], ["mpa", "Megapascals (MPa)"], ["bar", "Bar (bar)"],
    ["mbar", "Millibar (mbar)"], ["atm", "Standard atmospheres (atm)"], ["psi", "Pounds per square inch (psi)"], ["torr", "Torr (Torr)"],
];
const NOTE = "Enter an absolute pressure of zero or greater. This tool does not convert between gauge and absolute pressure.";
const NEGATIVE = "Absolute pressure cannot be negative. Enter zero or a positive amount.";

let host: HTMLDivElement, root: Root;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();
let setItem: ReturnType<typeof vi.spyOn>;

const $ = <T extends Element = HTMLElement>(selector: string) => host.querySelector<T>(selector);
const valueInput = () => $<HTMLInputElement>("#pressure-value")!;
const fromSelect = () => $<HTMLSelectElement>("#pressure-from")!;
const toSelect = () => $<HTMLSelectElement>("#pressure-to")!;
const label = (id: string) => $(`label[for="${id}"]`)?.textContent?.trim();
const result = () => $("#pressure-result-value")?.textContent ?? null;
const roundedNotice = () => $("#pressure-rounded-notice")?.textContent ?? null;
const errorText = (id: string) => $(`#${id}-error`)?.textContent ?? null;
const copyButton = () => $<HTMLButtonElement>("#pressure-copy");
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
    await act(async () => root.render(createElement(PressureConverterTool, { toolId: "pressure-converter", query, setQuery })));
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
    const html = renderToString(createElement(PressureConverterTool, { toolId: "pressure-converter" }));
    expect(html).toMatch(/id="pressure-value"[^>]*value=""/);
    expect(html).not.toContain('id="pressure-result-value"');
    expect(html).not.toContain("Copy result");
});

it("starts blank with psi to kPa, visible labels, ordered full unit names, the absolute-pressure note and no event", async () => {
    await render();
    expect(valueInput().value).toBe("");
    expect(valueInput().type).toBe("text");
    expect(fromSelect().value).toBe("psi");
    expect(toSelect().value).toBe("kpa");
    expect(["pressure-value", "pressure-from", "pressure-to"].map(label)).toEqual(["Value", "From", "To"]);
    for (const select of [fromSelect(), toSelect()]) {
        expect([...select.options].map(option => [option.value, option.textContent])).toEqual(UNIT_OPTION);
    }
    expect(button("Convert").type).toBe("submit");
    expect(button("Swap units").type).toBe("button");
    expect(button("Reset").type).toBe("button");
    expect($("form")!.hasAttribute("novalidate")).toBe(true);
    expect($("#pressure-limit")!.textContent).toBe(NOTE);
    expect(valueInput().getAttribute("aria-describedby")).toBe("pressure-limit");
    expect(host.textContent).toContain("Enter a pressure and select Convert.");
    expect(host.textContent).toContain("does not establish measurement accuracy");
    expect([...host.querySelectorAll("[aria-label]")].map(element => element.getAttribute("aria-label"))).toEqual(["Pressure conversion", "Pressure result"]);
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(alertText()).toBe("");
    expect(obs.trackEvent).not.toHaveBeenCalled();
});

it("converts only on Convert and shows the exact result with one identity-only event", async () => {
    await render();
    await type("1290320");
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
    await click("Convert");
    expect(result()).toBe("8896443.230521 kPa");
    expect(roundedNotice()).toBeNull();
    expect(host.textContent).not.toContain("approximately");
    expect($("#pressure-result-value")!.closest('[role="status"]')).not.toBeNull();
    expect(executed()).toEqual([["tool_execution_succeeded", IDENTITY]]);
});

it("converts 1 bar to exactly 100 kPa", async () => {
    await render();
    await choose(fromSelect(), "bar");
    await convert("1");
    expect(result()).toBe("100 kPa");
    expect(roundedNotice()).toBeNull();
});

it("converts on form submission, which is what Enter performs, and counts each successful submission", async () => {
    await render();
    await choose(toSelect(), "pa");
    await type("2");
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(result()).toBe("13789.5145863367227 Pa");
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(executed()).toHaveLength(2);
});

it("marks a rounded result visibly and for screen readers, and discloses the precision", async () => {
    await render();
    await convert("1");
    expect(result()).toBe("6.89475729316836134 kPa");
    expect(roundedNotice()).toBe("Rounded to 18 significant digits");
    const line = $("#pressure-result-value")!.parentElement!;
    expect(line.querySelector('[aria-hidden="true"]')!.textContent).toBe("≈ ");
    expect(line.querySelector(".sr-only")!.textContent).toBe("approximately ");
});

it.each([
    ["", "Enter a pressure."],
    ["   ", "Enter a pressure."],
    ["1e3", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
    ["1,5", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
    ["14.7 psi", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
    ["1".repeat(31), "Use at most 30 digits before the decimal point and 24 after it."],
    ["1".repeat(65), "Use at most 30 digits before the decimal point and 24 after it."],
    ["-1", NEGATIVE],
    ["-0.000000000000000000000001", NEGATIVE],
])("rejects %j with an associated, focused error and no event", async (input, message) => {
    await render();
    await convert(input);
    expect(errorText("pressure-value")).toBe(message);
    expect($("#pressure-value-error")!.getAttribute("role")).toBe("alert");
    expect(valueInput().getAttribute("aria-invalid")).toBe("true");
    expect(valueInput().getAttribute("aria-describedby")).toBe("pressure-value-error pressure-limit");
    expect(document.activeElement).toBe(valueInput());
    expect(valueInput().value).toBe(input);
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it("rejects a negative same-unit request rather than echoing it", async () => {
    await render();
    await choose(fromSelect(), "kpa");
    await convert("-101.325");
    expect(errorText("pressure-value")).toBe(NEGATIVE);
    expect(result()).toBeNull();
});

it("accepts negative zero as zero", async () => {
    await render();
    await convert("-0");
    expect(result()).toBe("0 kPa");
    expect(errorText("pressure-value")).toBeNull();
});

it("removes a previous result when a later submission is invalid", async () => {
    await render();
    await convert("1");
    await convert("abc");
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(1);
});

it("reports unsupported arithmetic without a stale result and without moving focus", async () => {
    await render();
    await type("1");
    vi.stubGlobal("BigInt", undefined);
    await click("Convert");
    expect($("#pressure-general-error")!.textContent).toBe("This browser does not support the exact arithmetic this converter needs.");
    expect($("#pressure-general-error")!.getAttribute("role")).toBe("alert");
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it.each([
    ["the value", () => type("2")],
    ["the From unit", () => choose(fromSelect(), "bar")],
    ["the To unit", () => choose(toSelect(), "torr")],
])("clears the result and copy status when %s changes, without converting", async (_name, edit) => {
    await render();
    await convert("1");
    await copy();
    expect(copyButton()!.textContent).toBe("Copied");
    await edit();
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(host.textContent).not.toContain("Result copied");
    expect(executed()).toHaveLength(1);
});

it.each([["From", "pressure-from"], ["To", "pressure-to"]] as const)("rejects an unknown unit on the %s field and focuses it", async (_name, id) => {
    await render();
    await type("1");
    // A unit id outside the list reaches the domain module, which refuses it.
    await choose($<HTMLSelectElement>(`#${id}`)!, "mmhg");
    await click("Convert");
    expect(errorText(id)).toBe("Choose a unit from the list.");
    expect($(`#${id}`)!.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe($(`#${id}`));
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it("clears a field error as soon as the form is edited", async () => {
    await render();
    await convert("-5");
    await type("5");
    expect(errorText("pressure-value")).toBeNull();
    expect(valueInput().getAttribute("aria-invalid")).toBe("false");
});

it("swaps units, keeps the exact raw amount and does not convert", async () => {
    await render();
    await convert(" +014.70 ");
    expect(executed()).toHaveLength(1);
    await click("Swap units");
    expect(fromSelect().value).toBe("kpa");
    expect(toSelect().value).toBe("psi");
    expect(valueInput().value).toBe(" +014.70 ");
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(1);
    await click("Convert");
    expect(result()).toBe("2.13205474463407546 psi");
});

it("resets to the blank default and focuses Value", async () => {
    await render();
    await choose(fromSelect(), "atm");
    await choose(toSelect(), "torr");
    await convert("-1");
    await click("Reset");
    expect(valueInput().value).toBe("");
    expect(fromSelect().value).toBe("psi");
    expect(toSelect().value).toBe("kpa");
    expect(errorText("pressure-value")).toBeNull();
    expect(result()).toBeNull();
    expect(document.activeElement).toBe(valueInput());
    expect(executed()).toHaveLength(0);
});

it("does not send an event on mount, edit, swap or reset", async () => {
    await render();
    await type("3");
    await choose(fromSelect(), "bar");
    await click("Swap units");
    await click("Reset");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
});

it.each([
    ["1", "bar", "kpa", "100 kPa"],
    ["760", "torr", "atm", "1 atm"],
    ["1", "atm", "pa", "101325 Pa"],
    ["1", "psi", "kpa", "6.89475729316836134 kPa"],
    ["1", "atm", "psi", "14.6959487755134487 psi"],
    ["1013.25", "mbar", "torr", "760 Torr"],
    ["1", "mpa", "bar", "10 bar"],
])("copies exactly the number and unit for %s %s to %s, without the rounding marker", async (input, from, to, expected) => {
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
    writeText.mockRejectedValue(new Error("denied for 101.325"));
    await render();
    await choose(fromSelect(), "atm");
    await convert("1");
    await copy();
    expect(alertText()).toContain("Copying failed.");
    expect(result()).toBe("101.325 kPa");
    expect(copied()).toHaveLength(0);
    expect(obs.captureError).toHaveBeenCalledExactlyOnceWith(new Error("Clipboard write failed"), { toolId: "pressure-converter", boundary: "PressureConverterTool.handleCopy" });
});

it.each(["resolve", "reject"] as const)("ignores a stale clipboard %s after the result changes", async outcome => {
    const pending = deferred();
    writeText.mockReturnValue(pending.promise);
    await render();
    await choose(toSelect(), "pa");
    await convert("1");
    await copy();
    await convert("2");
    await act(async () => { if (outcome === "resolve") pending.resolve(); else pending.reject(new Error("late")); });
    expect(result()).toBe("13789.5145863367227 Pa");
    expect(copyButton()!.textContent).toBe("Copy result");
    expect(host.textContent).not.toContain("Result copied");
    expect(alertText()).toBe("");
    expect(copied()).toHaveLength(0);
    expect(obs.captureError).not.toHaveBeenCalled();
});

it("keeps input, units and result across a theme change and rerender", async () => {
    await render();
    await choose(toSelect(), "pa");
    await convert("2");
    document.documentElement.dataset.theme = "onedark";
    await render();
    expect(valueInput().value).toBe("2");
    expect(toSelect().value).toBe("pa");
    expect(result()).toBe("13789.5145863367227 Pa");
    delete document.documentElement.dataset.theme;
});

it("wraps a very long exact result", async () => {
    await render();
    await choose(fromSelect(), "mpa");
    await choose(toSelect(), "pa");
    await convert(`${"9".repeat(30)}.${"9".repeat(24)}`);
    // (10^30 - 10^-24) × 10^6, written exactly.
    expect(result()).toBe(`${"9".repeat(36)}.${"9".repeat(18)} Pa`);
    expect($("#pressure-result-value")!.parentElement!.className).toContain("[overflow-wrap:anywhere]");
});

it("never reads or writes the page query, storage or the network, and sends no values in events", async () => {
    await render({ value: "999", from: "bar", to: "torr" });
    expect(valueInput().value).toBe("");
    expect(fromSelect().value).toBe("psi");
    await convert("12345");
    await copy();
    await click("Swap units");
    await click("Reset");
    expect(setQuery).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(obs.logEvent).not.toHaveBeenCalled();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY], ["tool_result_copied", IDENTITY]]);
    // 12345 psi is about 85115.7787841634207 kPa; neither the input, the units nor the result appears in any event.
    expect(JSON.stringify(obs.trackEvent.mock.calls)).not.toMatch(/12345|psi|kpa|kPa|85115/);
});
