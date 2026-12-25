/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PowerConverterTool } from "./PowerConverterTool";

// The real power domain module, converter form and clipboard hook are used; only observability is mocked.
const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

const IDENTITY = { toolId: "power-converter", slug: "power-converter" };
const UNIT_OPTION = [
    ["w", "Watts (W)"], ["kw", "Kilowatts (kW)"], ["mw", "Megawatts (MW)"],
    ["hp-mech", "Mechanical horsepower"], ["hp-metric", "Metric horsepower"],
];
const NOTE = "Enter a positive or negative power value, or zero. Mechanical and metric horsepower are different units. This tool does not calculate energy or duration.";
const INVALID = "Enter a plain decimal number, such as -2, 0.5 or 1250.";
const OUT_OF_RANGE = "Use at most 30 digits before the decimal point and 24 after it.";

let host: HTMLDivElement, root: Root;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();
let setItem: ReturnType<typeof vi.spyOn>;

const $ = <T extends Element = HTMLElement>(selector: string) => host.querySelector<T>(selector);
const valueInput = () => $<HTMLInputElement>("#power-value")!;
const fromSelect = () => $<HTMLSelectElement>("#power-from")!;
const toSelect = () => $<HTMLSelectElement>("#power-to")!;
const label = (id: string) => $(`label[for="${id}"]`)?.textContent?.trim();
const result = () => $("#power-result-value")?.textContent ?? null;
const roundedNotice = () => $("#power-rounded-notice")?.textContent ?? null;
const errorText = (id: string) => $(`#${id}-error`)?.textContent ?? null;
const copyButton = () => $<HTMLButtonElement>("#power-copy");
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
    await act(async () => root.render(createElement(PowerConverterTool, { toolId: "power-converter", query, setQuery })));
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
    const html = renderToString(createElement(PowerConverterTool, { toolId: "power-converter" }));
    expect(html).toMatch(/id="power-value"[^>]*value=""/);
    expect(html).not.toContain('id="power-result-value"');
    expect(html).not.toContain("Copy result");
});

it("starts blank with mechanical horsepower to kW, visible labels, the five ordered units, the power note and no event", async () => {
    await render();
    expect(valueInput().value).toBe("");
    expect(valueInput().type).toBe("text");
    expect(fromSelect().value).toBe("hp-mech");
    expect(toSelect().value).toBe("kw");
    expect(["power-value", "power-from", "power-to"].map(label)).toEqual(["Value", "From", "To"]);
    for (const select of [fromSelect(), toSelect()]) {
        expect([...select.options].map(option => [option.value, option.textContent])).toEqual(UNIT_OPTION);
    }
    expect(button("Convert").type).toBe("submit");
    expect(button("Swap units").type).toBe("button");
    expect(button("Reset").type).toBe("button");
    expect($("form")!.hasAttribute("novalidate")).toBe(true);
    expect($("#power-limit")!.textContent).toBe(NOTE);
    expect(valueInput().getAttribute("aria-describedby")).toBe("power-limit");
    expect(host.textContent).toContain("Enter a power value and select Convert.");
    expect(host.textContent).toContain("does not establish measurement accuracy");
    expect([...host.querySelectorAll("[aria-label]")].map(element => element.getAttribute("aria-label"))).toEqual(["Power conversion", "Power result"]);
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(alertText()).toBe("");
    expect(obs.trackEvent).not.toHaveBeenCalled();
});

it("converts only on Convert and shows the exact mechanical horsepower result with one identity-only event", async () => {
    await render();
    await type("1");
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
    await click("Convert");
    expect(result()).toBe("0.74569987158227022 kW");
    expect(roundedNotice()).toBeNull();
    expect(host.textContent).not.toContain("approximately");
    expect($("#power-result-value")!.closest('[role="status"]')).not.toBeNull();
    expect(executed()).toEqual([["tool_execution_succeeded", IDENTITY]]);
});

it.each([
    ["1", "hp-metric", "kw", "0.73549875 kW"],
    ["1", "mw", "kw", "1000 kW"],
    ["1", "kw", "w", "1000 W"],
    ["1", "hp-mech", "w", "745.69987158227022 W"],
    ["1", "hp-metric", "w", "735.49875 W"],
    ["1", "hp-mech", "hp-metric", "1.013869665424 hp (metric)"],
])("converts %s %s to %s exactly", async (input, from, to, expected) => {
    await render();
    await choose(fromSelect(), from);
    await choose(toSelect(), to);
    await convert(input);
    expect(result()).toBe(expected);
    expect(roundedNotice()).toBeNull();
});

it.each([
    ["-5", "kw", "w", "-5000 W"],
    ["-1", "hp-mech", "w", "-745.69987158227022 W"],
    ["-2.5", "hp-metric", "kw", "-1.838746875 kW"],
    ["-3.5", "hp-mech", "kw", "-2.60994955053794577 kW"],
])("accepts the negative value %s %s and shows the exact signed result", async (input, from, to, expected) => {
    await render();
    await choose(fromSelect(), from);
    await choose(toSelect(), to);
    await convert(input);
    expect(result()).toBe(expected);
    expect(errorText("power-value")).toBeNull();
    expect(alertText()).toBe("");
    expect(roundedNotice()).toBeNull();
    expect(executed()).toHaveLength(1);
});

it("converts on form submission, which is what Enter performs, and counts each successful submission", async () => {
    await render();
    await choose(toSelect(), "w");
    await type("2");
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(result()).toBe("1491.39974316454044 W");
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(executed()).toHaveLength(2);
});

it.each([
    ["1", "w", "hp-mech", "0.00134102208959502793 hp (mechanical)"],
    ["-1", "w", "hp-mech", "-0.00134102208959502793 hp (mechanical)"],
    ["1", "w", "hp-metric", "0.00135962161730390432 hp (metric)"],
    ["1", "hp-metric", "hp-mech", "0.986320070619531052 hp (mechanical)"],
    ["-1", "hp-metric", "hp-mech", "-0.986320070619531052 hp (mechanical)"],
])("marks the rounded result of %s %s to %s visibly and for screen readers, and discloses the precision", async (input, from, to, expected) => {
    await render();
    await choose(fromSelect(), from);
    await choose(toSelect(), to);
    await convert(input);
    expect(result()).toBe(expected);
    expect(roundedNotice()).toBe("Rounded to 18 significant digits");
    const line = $("#power-result-value")!.parentElement!;
    expect(line.querySelector('[aria-hidden="true"]')!.textContent).toBe("≈ ");
    expect(line.querySelector(".sr-only")!.textContent).toBe("approximately ");
});

it.each(["0", "-0", "+0.000", "  -0.0  "])("shows %j as canonical zero without an error", async input => {
    await render();
    await convert(input);
    expect(result()).toBe("0 kW");
    expect(roundedNotice()).toBeNull();
    expect(errorText("power-value")).toBeNull();
});

it.each([
    ["", "Enter a power value."],
    ["   ", "Enter a power value."],
    ["1e3", INVALID],
    ["1,5", INVALID],
    ["-.5", INVALID],
    ["--2", INVALID],
    ["−2", INVALID],
    ["746 W", INVALID],
    ["1".repeat(31), OUT_OF_RANGE],
    [`-${"1".repeat(31)}`, OUT_OF_RANGE],
    ["1".repeat(65), OUT_OF_RANGE],
])("rejects %j with an associated, focused error and no event", async (input, message) => {
    await render();
    await convert(input);
    expect(errorText("power-value")).toBe(message);
    expect($("#power-value-error")!.getAttribute("role")).toBe("alert");
    expect(valueInput().getAttribute("aria-invalid")).toBe("true");
    expect(valueInput().getAttribute("aria-describedby")).toBe("power-value-error power-limit");
    expect(document.activeElement).toBe(valueInput());
    expect(valueInput().value).toBe(input);
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it("converts a negative same-unit request rather than rejecting it", async () => {
    await render();
    await choose(fromSelect(), "kw");
    await convert("-3.6");
    expect(result()).toBe("-3.6 kW");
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
    expect($("#power-general-error")!.textContent).toBe("This browser does not support the exact arithmetic this converter needs.");
    expect($("#power-general-error")!.getAttribute("role")).toBe("alert");
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it.each([
    ["the value", () => type("2")],
    ["the From unit", () => choose(fromSelect(), "hp-metric")],
    ["the To unit", () => choose(toSelect(), "w")],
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

it.each([["From", "power-from"], ["To", "power-to"]] as const)("rejects an unknown unit on the %s field and focuses it", async (_name, id) => {
    await render();
    await type("1");
    // A unit id outside the list, such as an unqualified horsepower, reaches the domain module, which refuses it.
    await choose($<HTMLSelectElement>(`#${id}`)!, "hp");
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
    expect(errorText("power-value")).toBeNull();
    expect(valueInput().getAttribute("aria-invalid")).toBe("false");
});

it("swaps units, keeps the exact raw amount and does not convert", async () => {
    await render();
    await choose(fromSelect(), "kw");
    await choose(toSelect(), "hp-metric");
    await convert(" -002.50 ");
    expect(result()).toBe("-3.39905404325976081 hp (metric)");
    expect(executed()).toHaveLength(1);
    await click("Swap units");
    expect(fromSelect().value).toBe("hp-metric");
    expect(toSelect().value).toBe("kw");
    expect(valueInput().value).toBe(" -002.50 ");
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(1);
    await click("Convert");
    expect(result()).toBe("-1.838746875 kW");
});

it("resets to the blank default and focuses Value", async () => {
    await render();
    await choose(fromSelect(), "w");
    await choose(toSelect(), "hp-metric");
    await convert("abc");
    await click("Reset");
    expect(valueInput().value).toBe("");
    expect(fromSelect().value).toBe("hp-mech");
    expect(toSelect().value).toBe("kw");
    expect(errorText("power-value")).toBeNull();
    expect(result()).toBeNull();
    expect(document.activeElement).toBe(valueInput());
    expect(executed()).toHaveLength(0);
});

it("does not send an event on mount, edit, swap or reset", async () => {
    await render();
    await type("-3");
    await choose(fromSelect(), "mw");
    await click("Swap units");
    await click("Reset");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
});

it.each([
    ["1", "hp-mech", "kw", "0.74569987158227022 kW"],
    ["1", "hp-metric", "kw", "0.73549875 kW"],
    ["1", "mw", "kw", "1000 kW"],
    ["-5", "kw", "w", "-5000 W"],
    ["1", "hp-mech", "hp-metric", "1.013869665424 hp (metric)"],
    ["1", "w", "hp-mech", "0.00134102208959502793 hp (mechanical)"],
    ["-1", "kw", "hp-metric", "-1.35962161730390432 hp (metric)"],
    ["-1", "hp-metric", "hp-mech", "-0.986320070619531052 hp (mechanical)"],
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
    writeText.mockRejectedValue(new Error("denied for 745.69987158227022"));
    await render();
    await choose(toSelect(), "w");
    await convert("1");
    await copy();
    expect(alertText()).toContain("Copying failed.");
    expect(result()).toBe("745.69987158227022 W");
    expect(copied()).toHaveLength(0);
    expect(obs.captureError).toHaveBeenCalledExactlyOnceWith(new Error("Clipboard write failed"), { toolId: "power-converter", boundary: "PowerConverterTool.handleCopy" });
});

it.each(["resolve", "reject"] as const)("ignores a stale clipboard %s after the result changes", async outcome => {
    const pending = deferred();
    writeText.mockReturnValue(pending.promise);
    await render();
    await choose(toSelect(), "w");
    await convert("1");
    await copy();
    await convert("2");
    await act(async () => { if (outcome === "resolve") pending.resolve(); else pending.reject(new Error("late")); });
    expect(result()).toBe("1491.39974316454044 W");
    expect(copyButton()!.textContent).toBe("Copy result");
    expect(host.textContent).not.toContain("Result copied");
    expect(alertText()).toBe("");
    expect(copied()).toHaveLength(0);
    expect(obs.captureError).not.toHaveBeenCalled();
});

it("keeps input, units and result across a theme change and rerender", async () => {
    await render();
    await choose(toSelect(), "w");
    await convert("-2");
    document.documentElement.dataset.theme = "onedark";
    await render();
    expect(valueInput().value).toBe("-2");
    expect(toSelect().value).toBe("w");
    expect(result()).toBe("-1491.39974316454044 W");
    delete document.documentElement.dataset.theme;
});

it("wraps a very long signed exact result", async () => {
    await render();
    await choose(toSelect(), "w");
    await convert(`-${"9".repeat(30)}.${"9".repeat(24)}`);
    // -(10^30 - 10^-24) × 745.69987158227022, written exactly: 33 integer and 38 fractional digits.
    expect(result()).toBe(`-745699871582270219999999999999999.${"9".repeat(21)}25430012841772978 W`);
    expect($("#power-result-value")!.parentElement!.className).toContain("[overflow-wrap:anywhere]");
});

it("never reads or writes the page query, storage or the network, and sends no values in events", async () => {
    await render({ value: "999", from: "w", to: "hp-metric" });
    expect(valueInput().value).toBe("");
    expect(fromSelect().value).toBe("hp-mech");
    await convert("12345");
    await copy();
    await click("Swap units");
    await click("Reset");
    expect(setQuery).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(obs.logEvent).not.toHaveBeenCalled();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY], ["tool_result_copied", IDENTITY]]);
    // 12345 mechanical horsepower is exactly 9205.6649146831258659 kW; neither the input, the units nor the result appears.
    expect(JSON.stringify(obs.trackEvent.mock.calls)).not.toMatch(/12345|hp-mech|mechanical|"kw"|kW|9205/);
});
