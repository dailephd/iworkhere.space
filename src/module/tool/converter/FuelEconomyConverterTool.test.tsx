/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FuelEconomyConverterTool } from "./FuelEconomyConverterTool";

// The real fuel economy domain module, converter form and clipboard hook are used; only observability is mocked.
const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

const IDENTITY = { toolId: "fuel-economy-converter", slug: "fuel-economy-converter" };
const UNIT_OPTION = [
    ["mpg-us", "Miles per US liquid gallon (mpg US)"],
    ["mpg-imp", "Miles per Imperial gallon (mpg Imperial)"],
    ["km-l", "Kilometres per litre (km/L)"],
    ["l-100km", "Litres per 100 kilometres (L/100 km)"],
];
const NOTE = "Enter a value greater than zero. US and Imperial mpg use different gallons. Higher distance-per-volume efficiency means lower fuel consumption in litres per 100 kilometres.";
const NON_POSITIVE = "Enter a fuel economy value greater than zero.";
const INVALID = "Enter a plain decimal number, such as 2, 0.5 or 1250.";
const OUT_OF_RANGE = "Use at most 30 digits before the decimal point and 24 after it.";
const LARGEST = `${"9".repeat(30)}.${"9".repeat(24)}`;

let host: HTMLDivElement, root: Root;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();
let setItem: ReturnType<typeof vi.spyOn>;

const $ = <T extends Element = HTMLElement>(selector: string) => host.querySelector<T>(selector);
const valueInput = () => $<HTMLInputElement>("#fuel-economy-value")!;
const fromSelect = () => $<HTMLSelectElement>("#fuel-economy-from")!;
const toSelect = () => $<HTMLSelectElement>("#fuel-economy-to")!;
const label = (id: string) => $(`label[for="${id}"]`)?.textContent?.trim();
const result = () => $("#fuel-economy-result-value")?.textContent ?? null;
const roundedNotice = () => $("#fuel-economy-rounded-notice")?.textContent ?? null;
const errorText = (id: string) => $(`#${id}-error`)?.textContent ?? null;
const copyButton = () => $<HTMLButtonElement>("#fuel-economy-copy");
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
    await act(async () => root.render(createElement(FuelEconomyConverterTool, { toolId: "fuel-economy-converter", query, setQuery })));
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
    const html = renderToString(createElement(FuelEconomyConverterTool, { toolId: "fuel-economy-converter" }));
    expect(html).toMatch(/id="fuel-economy-value"[^>]*value=""/);
    expect(html).not.toContain('id="fuel-economy-result-value"');
    expect(html).not.toContain("Copy result");
});

it("starts blank with US mpg to L/100 km, visible labels, the four ordered units, the note and no event", async () => {
    await render();
    expect(valueInput().value).toBe("");
    expect(valueInput().type).toBe("text");
    expect(fromSelect().value).toBe("mpg-us");
    expect(toSelect().value).toBe("l-100km");
    expect(["fuel-economy-value", "fuel-economy-from", "fuel-economy-to"].map(label)).toEqual(["Value", "From", "To"]);
    for (const select of [fromSelect(), toSelect()]) {
        expect([...select.options].map(option => [option.value, option.textContent])).toEqual(UNIT_OPTION);
    }
    expect(button("Convert").type).toBe("submit");
    expect(button("Swap units").type).toBe("button");
    expect(button("Reset").type).toBe("button");
    expect(["#fuel-economy-convert", "#fuel-economy-swap", "#fuel-economy-reset"].map(id => $(id)?.textContent)).toEqual(["Convert", "Swap units", "Reset"]);
    expect($("form")!.hasAttribute("novalidate")).toBe(true);
    expect($("#fuel-economy-limit")!.textContent).toBe(NOTE);
    expect(valueInput().getAttribute("aria-describedby")).toBe("fuel-economy-limit");
    expect(host.textContent).toContain("Enter a fuel economy value and select Convert.");
    expect(host.textContent).toContain("does not establish measurement accuracy");
    expect([...host.querySelectorAll("[aria-label]")].map(element => element.getAttribute("aria-label"))).toEqual(["Fuel economy conversion", "Fuel economy result"]);
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(alertText()).toBe("");
    expect(obs.trackEvent).not.toHaveBeenCalled();
});

it("keeps the US and Imperial options distinct and never offers an unqualified mpg", async () => {
    await render();
    const labels = [...fromSelect().options].map(option => option.textContent ?? "");
    expect(labels.filter(text => text.includes("US liquid gallon"))).toHaveLength(1);
    expect(labels.filter(text => text.includes("Imperial gallon"))).toHaveLength(1);
    expect([...fromSelect().options].map(option => option.value)).not.toContain("mpg");
});

it("converts only on Convert and shows the rounded reciprocal default result with one identity-only event", async () => {
    await render();
    await type("30");
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
    await click("Convert");
    expect(result()).toBe("7.84048611111111111 L/100 km");
    expect(roundedNotice()).toBe("Rounded to 18 significant digits");
    expect($("#fuel-economy-result-value")!.closest('[role="status"]')).not.toBeNull();
    expect(executed()).toEqual([["tool_execution_succeeded", IDENTITY]]);
});

it.each([
    ["10", "km-l", "l-100km", "10 L/100 km"],
    ["20", "km-l", "l-100km", "5 L/100 km"],
    ["5", "l-100km", "km-l", "20 km/L"],
    ["2.5", "l-100km", "km-l", "40 km/L"],
    ["30", "km-l", "mpg-us", "70.564375 mpg (US)"],
    ["0.000000000000000000000001", "l-100km", "km-l", "100000000000000000000000000 km/L"],
])("converts %s %s to %s exactly, through the reciprocal or linear path", async (input, from, to, expected) => {
    await render();
    await choose(fromSelect(), from);
    await choose(toSelect(), to);
    await convert(input);
    expect(result()).toBe(expected);
    expect(roundedNotice()).toBeNull();
    expect(host.textContent).not.toContain("approximately");
});

it("converts on form submission, which is what Enter performs, and counts each successful submission", async () => {
    await render();
    await type("2");
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(result()).toBe("117.607291666666667 L/100 km");
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(executed()).toHaveLength(2);
});

it.each([
    ["30", "mpg-us", "l-100km", "7.84048611111111111 L/100 km"],
    ["1", "mpg-us", "mpg-imp", "1.20094992550485493 mpg (Imperial)"],
    ["30", "mpg-us", "km-l", "12.7543112229081601 km/L"],
    ["40", "mpg-imp", "l-100km", "7.06202340829555396 L/100 km"],
    ["8", "l-100km", "mpg-us", "29.4018229166666667 mpg (US)"],
])("marks the rounded result of %s %s to %s visibly and for screen readers, and discloses the precision", async (input, from, to, expected) => {
    await render();
    await choose(fromSelect(), from);
    await choose(toSelect(), to);
    await convert(input);
    expect(result()).toBe(expected);
    expect(roundedNotice()).toBe("Rounded to 18 significant digits");
    const line = $("#fuel-economy-result-value")!.parentElement!;
    expect(line.querySelector('[aria-hidden="true"]')!.textContent).toBe("≈ ");
    expect(line.querySelector(".sr-only")!.textContent).toBe("approximately ");
});

it("gives different results for the same figure in US and Imperial mpg", async () => {
    await render();
    await convert("25");
    expect(result()).toBe("9.40858333333333333 L/100 km");
    await choose(fromSelect(), "mpg-imp");
    await click("Convert");
    expect(result()).toBe("11.2992374532728863 L/100 km");
});

it.each(["0", "-0", "+0", "0.000", "  -0.0  ", "-1", "-30", "-0.000000000000000000000001"])(
    "rejects the nonpositive value %j with the positivity message, focus and no event",
    async input => {
        await render();
        await convert(input);
        expect(errorText("fuel-economy-value")).toBe(NON_POSITIVE);
        expect($("#fuel-economy-value-error")!.getAttribute("role")).toBe("alert");
        expect(valueInput().getAttribute("aria-invalid")).toBe("true");
        expect(valueInput().getAttribute("aria-describedby")).toBe("fuel-economy-value-error fuel-economy-limit");
        expect(document.activeElement).toBe(valueInput());
        expect(valueInput().value).toBe(input);
        expect(result()).toBeNull();
        expect(copyButton()).toBeNull();
        expect(executed()).toHaveLength(0);
    },
);

it.each(["mpg-us", "mpg-imp", "km-l", "l-100km"])("rejects zero and a negative value on the same-unit request %s", async unit => {
    await render();
    await choose(fromSelect(), unit);
    await choose(toSelect(), unit);
    await convert("0");
    expect(errorText("fuel-economy-value")).toBe(NON_POSITIVE);
    await convert("-12.5");
    expect(errorText("fuel-economy-value")).toBe(NON_POSITIVE);
    await convert("12.5");
    expect(result()).toBe(`12.5 ${unit === "mpg-us" ? "mpg (US)" : unit === "mpg-imp" ? "mpg (Imperial)" : unit === "km-l" ? "km/L" : "L/100 km"}`);
    expect(executed()).toHaveLength(1);
});

it.each([
    ["", "Enter a fuel economy value."],
    ["   ", "Enter a fuel economy value."],
    ["1e3", INVALID],
    ["1,5", INVALID],
    ["-.5", INVALID],
    ["--2", INVALID],
    ["−2", INVALID],
    ["30 mpg", INVALID],
    ["1".repeat(31), OUT_OF_RANGE],
    [`1.${"1".repeat(25)}`, OUT_OF_RANGE],
    ["1".repeat(65), OUT_OF_RANGE],
])("rejects %j with an associated, focused error and no event", async (input, message) => {
    await render();
    await convert(input);
    expect(errorText("fuel-economy-value")).toBe(message);
    expect($("#fuel-economy-value-error")!.getAttribute("role")).toBe("alert");
    expect(valueInput().getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(valueInput());
    expect(valueInput().value).toBe(input);
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it("removes a previous result when a later submission is nonpositive", async () => {
    await render();
    await convert("30");
    await convert("0");
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(1);
});

it("reports an exact reciprocal beyond the display bound as a result error without moving focus", async () => {
    await render();
    await choose(fromSelect(), "km-l");
    await type("830767497365572420564879412675.21536");
    await act(async () => valueInput().blur());
    await click("Convert");
    expect($("#fuel-economy-general-error")!.textContent).toBe("This result is outside the supported range.");
    expect($("#fuel-economy-general-error")!.getAttribute("role")).toBe("alert");
    expect(document.activeElement).not.toBe(valueInput());
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it("reports unsupported arithmetic without a stale result and without moving focus", async () => {
    await render();
    await type("30");
    vi.stubGlobal("BigInt", undefined);
    await click("Convert");
    expect($("#fuel-economy-general-error")!.textContent).toBe("This browser does not support the exact arithmetic this converter needs.");
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it.each([
    ["the value", () => type("31")],
    ["the From unit", () => choose(fromSelect(), "mpg-imp")],
    ["the To unit", () => choose(toSelect(), "km-l")],
])("clears the result and copy status when %s changes, without converting", async (_name, edit) => {
    await render();
    await convert("30");
    await copy();
    expect(copyButton()!.textContent).toBe("Copied");
    await edit();
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(host.textContent).not.toContain("Result copied");
    expect(executed()).toHaveLength(1);
});

it.each([["From", "fuel-economy-from"], ["To", "fuel-economy-to"]] as const)("rejects an unknown unit on the %s field and focuses it", async (_name, id) => {
    await render();
    await type("30");
    // A unit id outside the list, such as an unqualified mpg, reaches the domain module, which refuses it.
    await choose($<HTMLSelectElement>(`#${id}`)!, "mpg");
    await click("Convert");
    expect(errorText(id)).toBe("Choose a unit from the list.");
    expect($(`#${id}`)!.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe($(`#${id}`));
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it("swaps units, keeps the exact raw amount rather than the previous result, and does not convert", async () => {
    await render();
    await choose(toSelect(), "km-l");
    await convert(" 030.0 ");
    expect(result()).toBe("12.7543112229081601 km/L");
    expect(executed()).toHaveLength(1);
    await click("Swap units");
    expect(fromSelect().value).toBe("km-l");
    expect(toSelect().value).toBe("mpg-us");
    expect(valueInput().value).toBe(" 030.0 ");
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(1);
    await click("Convert");
    expect(result()).toBe("70.564375 mpg (US)");
});

it("resets to the blank default and focuses Value", async () => {
    await render();
    await choose(fromSelect(), "km-l");
    await choose(toSelect(), "mpg-imp");
    await convert("0");
    await click("Reset");
    expect(valueInput().value).toBe("");
    expect(fromSelect().value).toBe("mpg-us");
    expect(toSelect().value).toBe("l-100km");
    expect(errorText("fuel-economy-value")).toBeNull();
    expect(result()).toBeNull();
    expect(document.activeElement).toBe(valueInput());
    expect(executed()).toHaveLength(0);
});

it("does not send an event on mount, edit, swap or reset", async () => {
    await render();
    await type("30");
    await choose(fromSelect(), "km-l");
    await click("Swap units");
    await click("Reset");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
});

it.each([
    ["30", "km-l", "mpg-us", "70.564375 mpg (US)"],
    ["1", "mpg-us", "mpg-imp", "1.20094992550485493 mpg (Imperial)"],
    ["30", "mpg-us", "l-100km", "7.84048611111111111 L/100 km"],
    ["5", "l-100km", "km-l", "20 km/L"],
    ["6.5", "l-100km", "mpg-imp", "43.4586055895111013 mpg (Imperial)"],
])("copies exactly the number and the unambiguous unit for %s %s to %s, without the rounding marker", async (input, from, to, expected) => {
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
    writeText.mockRejectedValue(new Error("denied for 7.84048611111111111"));
    await render();
    await convert("30");
    await copy();
    expect(alertText()).toContain("Copying failed.");
    expect(result()).toBe("7.84048611111111111 L/100 km");
    expect(copied()).toHaveLength(0);
    expect(obs.captureError).toHaveBeenCalledExactlyOnceWith(new Error("Clipboard write failed"), { toolId: "fuel-economy-converter", boundary: "FuelEconomyConverterTool.handleCopy" });
});

it.each(["resolve", "reject"] as const)("ignores a stale clipboard %s after the result changes", async outcome => {
    const pending = deferred();
    writeText.mockReturnValue(pending.promise);
    await render();
    await convert("30");
    await copy();
    await convert("2");
    await act(async () => { if (outcome === "resolve") pending.resolve(); else pending.reject(new Error("late")); });
    expect(result()).toBe("117.607291666666667 L/100 km");
    expect(copyButton()!.textContent).toBe("Copy result");
    expect(host.textContent).not.toContain("Result copied");
    expect(alertText()).toBe("");
    expect(copied()).toHaveLength(0);
    expect(obs.captureError).not.toHaveBeenCalled();
});

it("keeps input, units and result across a theme change and rerender", async () => {
    await render();
    await choose(toSelect(), "km-l");
    await convert("30");
    document.documentElement.dataset.theme = "onedark";
    await render();
    expect(valueInput().value).toBe("30");
    expect(toSelect().value).toBe("km-l");
    expect(result()).toBe("12.7543112229081601 km/L");
    delete document.documentElement.dataset.theme;
});

it("wraps very long exact and rounded results", async () => {
    await render();
    await choose(fromSelect(), "km-l");
    await choose(toSelect(), "km-l");
    await convert(LARGEST);
    expect(result()).toBe(`${LARGEST} km/L`);
    expect($("#fuel-economy-result-value")!.parentElement!.className).toContain("[overflow-wrap:anywhere]");
    await choose(fromSelect(), "mpg-imp");
    await choose(toSelect(), "l-100km");
    await convert("0.000000000000000000000001");
    expect(result()).toBe("282480936331822159000000000 L/100 km");
    expect(roundedNotice()).toBe("Rounded to 18 significant digits");
});

it("never reads or writes the page query, storage or the network, and sends no values in events", async () => {
    await render({ value: "999", from: "km-l", to: "mpg-imp" });
    expect(valueInput().value).toBe("");
    expect(fromSelect().value).toBe("mpg-us");
    await convert("12345");
    await copy();
    await click("Swap units");
    await click("Reset");
    expect(setQuery).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(obs.logEvent).not.toHaveBeenCalled();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY], ["tool_result_copied", IDENTITY]]);
    // 12345 US mpg is about 0.0190534291886053733 L/100 km; neither the input, the units nor the result appears.
    expect(JSON.stringify(obs.trackEvent.mock.calls)).not.toMatch(/12345|mpg-us|l-100km|mpg|L\/100|0190534/);
});
