/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EnergyConverterTool } from "./EnergyConverterTool";

// The real energy domain module, converter form and clipboard hook are used; only observability is mocked.
const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

const IDENTITY = { toolId: "energy-converter", slug: "energy-converter" };
const UNIT_OPTION = [
    ["j", "Joules (J)"], ["kj", "Kilojoules (kJ)"], ["mj", "Megajoules (MJ)"], ["wh", "Watt-hours (Wh)"],
    ["kwh", "Kilowatt-hours (kWh)"], ["cal-th", "Thermochemical calories (cal (th))"],
    ["kcal-th", "Thermochemical kilocalories (kcal (th))"], ["btu-it", "International Table British thermal units (BTU (IT))"],
];
const NOTE = "Enter a positive or negative energy value, or zero. Signed values can represent energy change or transfer; this tool does not calculate power or duration.";
const INVALID = "Enter a plain decimal number, such as -2, 0.5 or 1250.";
const OUT_OF_RANGE = "Use at most 30 digits before the decimal point and 24 after it.";

let host: HTMLDivElement, root: Root;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();
let setItem: ReturnType<typeof vi.spyOn>;

const $ = <T extends Element = HTMLElement>(selector: string) => host.querySelector<T>(selector);
const valueInput = () => $<HTMLInputElement>("#energy-value")!;
const fromSelect = () => $<HTMLSelectElement>("#energy-from")!;
const toSelect = () => $<HTMLSelectElement>("#energy-to")!;
const label = (id: string) => $(`label[for="${id}"]`)?.textContent?.trim();
const result = () => $("#energy-result-value")?.textContent ?? null;
const roundedNotice = () => $("#energy-rounded-notice")?.textContent ?? null;
const errorText = (id: string) => $(`#${id}-error`)?.textContent ?? null;
const copyButton = () => $<HTMLButtonElement>("#energy-copy");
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
    await act(async () => root.render(createElement(EnergyConverterTool, { toolId: "energy-converter", query, setQuery })));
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
    const html = renderToString(createElement(EnergyConverterTool, { toolId: "energy-converter" }));
    expect(html).toMatch(/id="energy-value"[^>]*value=""/);
    expect(html).not.toContain('id="energy-result-value"');
    expect(html).not.toContain("Copy result");
});

it("starts blank with kWh to MJ, visible labels, ordered full unit names, the signed-energy note and no event", async () => {
    await render();
    expect(valueInput().value).toBe("");
    expect(valueInput().type).toBe("text");
    expect(fromSelect().value).toBe("kwh");
    expect(toSelect().value).toBe("mj");
    expect(["energy-value", "energy-from", "energy-to"].map(label)).toEqual(["Value", "From", "To"]);
    for (const select of [fromSelect(), toSelect()]) {
        expect([...select.options].map(option => [option.value, option.textContent])).toEqual(UNIT_OPTION);
    }
    expect(button("Convert").type).toBe("submit");
    expect(button("Swap units").type).toBe("button");
    expect(button("Reset").type).toBe("button");
    expect($("form")!.hasAttribute("novalidate")).toBe(true);
    expect($("#energy-limit")!.textContent).toBe(NOTE);
    expect(valueInput().getAttribute("aria-describedby")).toBe("energy-limit");
    expect(host.textContent).toContain("Enter an energy value and select Convert.");
    expect(host.textContent).toContain("does not establish measurement accuracy");
    expect([...host.querySelectorAll("[aria-label]")].map(element => element.getAttribute("aria-label"))).toEqual(["Energy conversion", "Energy result"]);
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(alertText()).toBe("");
    expect(obs.trackEvent).not.toHaveBeenCalled();
});

it("converts only on Convert and shows the exact result with one identity-only event", async () => {
    await render();
    await type("1");
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
    await click("Convert");
    expect(result()).toBe("3.6 MJ");
    expect(roundedNotice()).toBeNull();
    expect(host.textContent).not.toContain("approximately");
    expect($("#energy-result-value")!.closest('[role="status"]')).not.toBeNull();
    expect(executed()).toEqual([["tool_execution_succeeded", IDENTITY]]);
});

it.each([
    ["-2", "kwh", "mj", "-7.2 MJ"],
    ["-1", "wh", "j", "-3600 J"],
    ["-1", "kcal-th", "j", "-4184 J"],
    ["-0.25", "kcal-th", "cal-th", "-250 cal (th)"],
])("accepts the negative value %s %s and shows the exact signed result", async (input, from, to, expected) => {
    await render();
    await choose(fromSelect(), from);
    await choose(toSelect(), to);
    await convert(input);
    expect(result()).toBe(expected);
    expect(errorText("energy-value")).toBeNull();
    expect(alertText()).toBe("");
    expect(roundedNotice()).toBeNull();
    expect(executed()).toHaveLength(1);
});

it("converts on form submission, which is what Enter performs, and counts each successful submission", async () => {
    await render();
    await choose(toSelect(), "j");
    await type("2");
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(result()).toBe("7200000 J");
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(executed()).toHaveLength(2);
});

it.each([
    ["1", "0.000277777777777777778 Wh"],
    ["-1", "-0.000277777777777777778 Wh"],
])("marks the rounded result of %s J to Wh visibly and for screen readers, and discloses the precision", async (input, expected) => {
    await render();
    await choose(fromSelect(), "j");
    await choose(toSelect(), "wh");
    await convert(input);
    expect(result()).toBe(expected);
    expect(roundedNotice()).toBe("Rounded to 18 significant digits");
    const line = $("#energy-result-value")!.parentElement!;
    expect(line.querySelector('[aria-hidden="true"]')!.textContent).toBe("≈ ");
    expect(line.querySelector(".sr-only")!.textContent).toBe("approximately ");
});

it.each(["0", "-0", "+0.000", "  -0.0  "])("shows %j as canonical zero without an error", async input => {
    await render();
    await convert(input);
    expect(result()).toBe("0 MJ");
    expect(roundedNotice()).toBeNull();
    expect(errorText("energy-value")).toBeNull();
});

it.each([
    ["", "Enter an energy value."],
    ["   ", "Enter an energy value."],
    ["1e3", INVALID],
    ["1,5", INVALID],
    ["-.5", INVALID],
    ["--2", INVALID],
    ["−2", INVALID],
    ["3.6 MJ", INVALID],
    ["1".repeat(31), OUT_OF_RANGE],
    [`-${"1".repeat(31)}`, OUT_OF_RANGE],
    ["1".repeat(65), OUT_OF_RANGE],
])("rejects %j with an associated, focused error and no event", async (input, message) => {
    await render();
    await convert(input);
    expect(errorText("energy-value")).toBe(message);
    expect($("#energy-value-error")!.getAttribute("role")).toBe("alert");
    expect(valueInput().getAttribute("aria-invalid")).toBe("true");
    expect(valueInput().getAttribute("aria-describedby")).toBe("energy-value-error energy-limit");
    expect(document.activeElement).toBe(valueInput());
    expect(valueInput().value).toBe(input);
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it("converts a negative same-unit request rather than rejecting it", async () => {
    await render();
    await choose(fromSelect(), "mj");
    await convert("-3.6");
    expect(result()).toBe("-3.6 MJ");
    expect(alertText()).toBe("");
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
    await type("-1");
    vi.stubGlobal("BigInt", undefined);
    await click("Convert");
    expect($("#energy-general-error")!.textContent).toBe("This browser does not support the exact arithmetic this converter needs.");
    expect($("#energy-general-error")!.getAttribute("role")).toBe("alert");
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it.each([
    ["the value", () => type("2")],
    ["the From unit", () => choose(fromSelect(), "wh")],
    ["the To unit", () => choose(toSelect(), "btu-it")],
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

it.each([["From", "energy-from"], ["To", "energy-to"]] as const)("rejects an unknown unit on the %s field and focuses it", async (_name, id) => {
    await render();
    await type("1");
    // A unit id outside the list reaches the domain module, which refuses it.
    await choose($<HTMLSelectElement>(`#${id}`)!, "cal");
    await click("Convert");
    expect(errorText(id)).toBe("Choose a unit from the list.");
    expect($(`#${id}`)!.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe($(`#${id}`));
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it("clears a field error as soon as the form is edited", async () => {
    await render();
    await convert("abc");
    await type("-5");
    expect(errorText("energy-value")).toBeNull();
    expect(valueInput().getAttribute("aria-invalid")).toBe("false");
});

it("swaps units, keeps the exact raw amount and does not convert", async () => {
    await render();
    await choose(fromSelect(), "mj");
    await choose(toSelect(), "kwh");
    await convert(" -002.50 ");
    expect(result()).toBe("-0.694444444444444444 kWh");
    expect(executed()).toHaveLength(1);
    await click("Swap units");
    expect(fromSelect().value).toBe("kwh");
    expect(toSelect().value).toBe("mj");
    expect(valueInput().value).toBe(" -002.50 ");
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(1);
    await click("Convert");
    expect(result()).toBe("-9 MJ");
});

it("resets to the blank default and focuses Value", async () => {
    await render();
    await choose(fromSelect(), "btu-it");
    await choose(toSelect(), "cal-th");
    await convert("abc");
    await click("Reset");
    expect(valueInput().value).toBe("");
    expect(fromSelect().value).toBe("kwh");
    expect(toSelect().value).toBe("mj");
    expect(errorText("energy-value")).toBeNull();
    expect(result()).toBeNull();
    expect(document.activeElement).toBe(valueInput());
    expect(executed()).toHaveLength(0);
});

it("does not send an event on mount, edit, swap or reset", async () => {
    await render();
    await type("-3");
    await choose(fromSelect(), "wh");
    await click("Swap units");
    await click("Reset");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
});

it.each([
    ["1", "kwh", "mj", "3.6 MJ"],
    ["-2", "kwh", "mj", "-7.2 MJ"],
    ["1", "kcal-th", "j", "4184 J"],
    ["4184", "j", "kcal-th", "1 kcal (th)"],
    ["1", "j", "cal-th", "0.239005736137667304 cal (th)"],
    ["1", "btu-it", "j", "1055.05585262 J"],
    ["1", "kwh", "btu-it", "3412.14163312794192 BTU (IT)"],
    ["-1", "kwh", "btu-it", "-3412.14163312794192 BTU (IT)"],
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
    writeText.mockRejectedValue(new Error("denied for 1055.05585262"));
    await render();
    await choose(fromSelect(), "btu-it");
    await choose(toSelect(), "j");
    await convert("1");
    await copy();
    expect(alertText()).toContain("Copying failed.");
    expect(result()).toBe("1055.05585262 J");
    expect(copied()).toHaveLength(0);
    expect(obs.captureError).toHaveBeenCalledExactlyOnceWith(new Error("Clipboard write failed"), { toolId: "energy-converter", boundary: "EnergyConverterTool.handleCopy" });
});

it.each(["resolve", "reject"] as const)("ignores a stale clipboard %s after the result changes", async outcome => {
    const pending = deferred();
    writeText.mockReturnValue(pending.promise);
    await render();
    await choose(toSelect(), "j");
    await convert("1");
    await copy();
    await convert("2");
    await act(async () => { if (outcome === "resolve") pending.resolve(); else pending.reject(new Error("late")); });
    expect(result()).toBe("7200000 J");
    expect(copyButton()!.textContent).toBe("Copy result");
    expect(host.textContent).not.toContain("Result copied");
    expect(alertText()).toBe("");
    expect(copied()).toHaveLength(0);
    expect(obs.captureError).not.toHaveBeenCalled();
});

it("keeps input, units and result across a theme change and rerender", async () => {
    await render();
    await choose(toSelect(), "j");
    await convert("-2");
    document.documentElement.dataset.theme = "onedark";
    await render();
    expect(valueInput().value).toBe("-2");
    expect(toSelect().value).toBe("j");
    expect(result()).toBe("-7200000 J");
    delete document.documentElement.dataset.theme;
});

it("wraps a very long signed exact result", async () => {
    await render();
    await choose(toSelect(), "j");
    await convert(`-${"9".repeat(30)}.${"9".repeat(24)}`);
    // -(10^30 - 10^-24) × 3600000, written exactly.
    expect(result()).toBe(`-35${"9".repeat(35)}.${"9".repeat(17)}64 J`);
    expect($("#energy-result-value")!.parentElement!.className).toContain("[overflow-wrap:anywhere]");
});

it("never reads or writes the page query, storage or the network, and sends no values in events", async () => {
    await render({ value: "999", from: "btu-it", to: "cal-th" });
    expect(valueInput().value).toBe("");
    expect(fromSelect().value).toBe("kwh");
    await convert("12345");
    await copy();
    await click("Swap units");
    await click("Reset");
    expect(setQuery).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(obs.logEvent).not.toHaveBeenCalled();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY], ["tool_result_copied", IDENTITY]]);
    // 12345 kWh is exactly 44442 MJ; neither the input, the units nor the result appears in any event.
    expect(JSON.stringify(obs.trackEvent.mock.calls)).not.toMatch(/12345|kwh|kWh|"mj"|MJ|44442/);
});
