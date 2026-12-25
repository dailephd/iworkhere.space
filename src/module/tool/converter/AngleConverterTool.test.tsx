/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AngleConversionResult } from "./angleConverter";
import { AngleConverterTool } from "./AngleConverterTool";

// The real angle domain module, converter form and clipboard hook are used; only observability is mocked. The domain
// result can be replaced for one test at a time, solely to present precision-unresolved, which no accepted input is
// known to reach; every other test runs the real conversion.
const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);
const domain = vi.hoisted(() => ({ replacement: null as AngleConversionResult | null }));
vi.mock("./angleConverter", async importOriginal => {
    const actual = await importOriginal<typeof import("./angleConverter")>();
    return {
        ...actual,
        convertAngle: (...argument: Parameters<typeof actual.convertAngle>) => domain.replacement ?? actual.convertAngle(...argument),
    };
});

const IDENTITY = { toolId: "angle-converter", slug: "angle-converter" };
const UNIT_OPTION = [
    ["deg", "Degrees (°)"],
    ["rad", "Radians (rad)"],
    ["gon", "Gradians (gon)"],
    ["turn", "Turns (turn)"],
    ["arcmin", "Arcminutes (arcmin)"],
    ["arcsec", "Arcseconds (arcsec)"],
];
const NOTE = "Enter a positive or negative angle, or zero. Angles are not normalized to one revolution. Conversions involving radians may require approximation because pi is irrational.";
const DISCLAIMER = "Conversions involving radians may be approximate. Mathematical precision does not establish measurement accuracy.";
const DEFAULT_DISCLAIMER = "Exact mathematical conversion of the entered value does not establish measurement accuracy.";
const ORDINARY = "Rounded to 18 significant digits";
const APPROXIMATE = "Approximate result, rounded to 18 significant digits.";
const INVALID = "Enter a plain decimal number, such as -90, 0.5 or 360.";
const OUT_OF_RANGE = "Use at most 30 digits before the decimal point and 24 after it.";
const UNRESOLVED = "The angle result could not be determined at the supported precision.";
const LARGEST = `${"9".repeat(30)}.${"9".repeat(24)}`;

let host: HTMLDivElement, root: Root;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();
let setItem: ReturnType<typeof vi.spyOn>;

const $ = <T extends Element = HTMLElement>(selector: string) => host.querySelector<T>(selector);
const valueInput = () => $<HTMLInputElement>("#angle-value")!;
const fromSelect = () => $<HTMLSelectElement>("#angle-from")!;
const toSelect = () => $<HTMLSelectElement>("#angle-to")!;
const label = (id: string) => $(`label[for="${id}"]`)?.textContent?.trim();
const result = () => $("#angle-result-value")?.textContent ?? null;
const roundedNotice = () => $("#angle-rounded-notice")?.textContent ?? null;
const errorText = (id: string) => $(`#${id}-error`)?.textContent ?? null;
const copyButton = () => $<HTMLButtonElement>("#angle-copy");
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
async function pair(from: string, to: string) { await choose(fromSelect(), from); await choose(toSelect(), to); }
function deferred() {
    let resolve!: () => void, reject!: (error: unknown) => void;
    const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}
async function render(query?: Record<string, string>) {
    await act(async () => root.render(createElement(AngleConverterTool, { toolId: "angle-converter", query, setQuery })));
}

beforeEach(async () => {
    vi.clearAllMocks();
    domain.replacement = null;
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
    domain.replacement = null;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it("renders a blank initial state on the server with no result and the Angle disclaimer", () => {
    const html = renderToString(createElement(AngleConverterTool, { toolId: "angle-converter" }));
    expect(html).toMatch(/id="angle-value"[^>]*value=""/);
    expect(html).not.toContain('id="angle-result-value"');
    expect(html).not.toContain("Copy result");
    expect(html).toContain(DISCLAIMER);
    expect(html).not.toContain(DEFAULT_DISCLAIMER);
});

it("starts blank with degrees to radians, visible labels, the six ordered units, the note, the disclaimer and no event", async () => {
    await render();
    expect(valueInput().value).toBe("");
    expect(valueInput().type).toBe("text");
    expect(fromSelect().value).toBe("deg");
    expect(toSelect().value).toBe("rad");
    expect(["angle-value", "angle-from", "angle-to"].map(label)).toEqual(["Value", "From", "To"]);
    for (const select of [fromSelect(), toSelect()]) {
        expect([...select.options].map(option => [option.value, option.textContent])).toEqual(UNIT_OPTION);
    }
    expect(button("Convert").type).toBe("submit");
    expect(["#angle-convert", "#angle-swap", "#angle-reset"].map(id => $(id)?.textContent)).toEqual(["Convert", "Swap units", "Reset"]);
    expect($("#angle-limit")!.textContent).toBe(NOTE);
    expect(valueInput().getAttribute("aria-describedby")).toBe("angle-limit");
    expect(host.textContent).toContain("Enter an angle and select Convert.");
    expect($('[aria-label="Angle result"]')!.lastElementChild!.textContent).toBe(DISCLAIMER);
    expect(host.textContent).not.toContain(DEFAULT_DISCLAIMER);
    expect([...host.querySelectorAll("[aria-label]")].map(element => element.getAttribute("aria-label"))).toEqual(["Angle conversion", "Angle result"]);
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(alertText()).toBe("");
    expect(obs.trackEvent).not.toHaveBeenCalled();
});

it("converts only on Convert and shows the approximate default result with its notice and one identity-only event", async () => {
    await render();
    await type("180");
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
    await click("Convert");
    expect(result()).toBe("3.14159265358979324 rad");
    expect(roundedNotice()).toBe(APPROXIMATE);
    const line = $("#angle-result-value")!.parentElement!;
    expect(line.querySelector('[aria-hidden="true"]')!.textContent).toBe("≈ ");
    expect(line.querySelector(".sr-only")!.textContent).toBe("approximately ");
    expect($("#angle-result-value")!.closest('[role="status"]')).not.toBeNull();
    expect(executed()).toEqual([["tool_execution_succeeded", IDENTITY]]);
});

it("converts on form submission, which is what Enter performs, and counts each successful submission", async () => {
    await render();
    await type("90");
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(result()).toBe("1.57079632679489662 rad");
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(executed()).toHaveLength(2);
});

it.each([
    ["360", "deg", "turn", "1 turn"],
    ["360", "deg", "gon", "400 gon"],
    ["1", "deg", "arcsec", "3600 arcsec"],
    ["1", "arcmin", "arcsec", "60 arcsec"],
    ["1", "gon", "deg", "0.9 °"],
    ["-720", "deg", "turn", "-2 turn"],
    ["1080", "deg", "turn", "3 turn"],
    ["1.5", "turn", "deg", "540 °"],
    ["1", "rad", "rad", "1 rad"],
    ["-2.5", "rad", "rad", "-2.5 rad"],
    ["0", "deg", "rad", "0 rad"],
    ["-0", "rad", "deg", "0 °"],
    ["0", "rad", "arcsec", "0 arcsec"],
])("converts %s %s to %s exactly with no notice", async (input, from, to, expected) => {
    await render();
    await pair(from, to);
    await convert(input);
    expect(result()).toBe(expected);
    expect(roundedNotice()).toBeNull();
    expect(host.textContent).not.toContain("approximately");
});

it.each([
    ["1", "deg", "gon", "1.11111111111111111 gon"],
    ["1", "deg", "turn", "0.00277777777777777778 turn"],
    ["-1", "deg", "turn", "-0.00277777777777777778 turn"],
])("marks the ordinary rational rounding of %s %s to %s", async (input, from, to, expected) => {
    await render();
    await pair(from, to);
    await convert(input);
    expect(result()).toBe(expected);
    expect(roundedNotice()).toBe(ORDINARY);
    expect(host.textContent).toContain("approximately");
});

it.each([
    ["-180", "deg", "rad", "-3.14159265358979324 rad"],
    ["1", "turn", "rad", "6.28318530717958648 rad"],
    ["-0.5", "turn", "rad", "-3.14159265358979324 rad"],
    ["1", "rad", "deg", "57.2957795130823209 °"],
    ["-1", "rad", "deg", "-57.2957795130823209 °"],
    ["2", "rad", "gon", "127.323954473516269 gon"],
    ["3", "rad", "turn", "0.477464829275686007 turn"],
    ["1", "arcsec", "rad", "0.00000484813681109535994 rad"],
])("marks the π-based conversion of %s %s to %s as approximate", async (input, from, to, expected) => {
    await render();
    await pair(from, to);
    await convert(input);
    expect(result()).toBe(expected);
    expect(roundedNotice()).toBe(APPROXIMATE);
    expect(host.textContent).toContain("approximately");
});

it("chooses the notice from the converted pair, never one left over from an earlier conversion", async () => {
    await render();
    await convert("1");
    expect(roundedNotice()).toBe(APPROXIMATE);
    await choose(toSelect(), "gon");
    expect(roundedNotice()).toBeNull();
    await click("Convert");
    expect(roundedNotice()).toBe(ORDINARY);
    await choose(toSelect(), "turn");
    await convert("360");
    expect(result()).toBe("1 turn");
    expect(roundedNotice()).toBeNull();
    await choose(toSelect(), "rad");
    await convert("0");
    expect(result()).toBe("0 rad");
    expect(roundedNotice()).toBeNull();
    await convert("1");
    expect(roundedNotice()).toBe(APPROXIMATE);
    await type("2");
    expect(roundedNotice()).toBeNull();
    expect(result()).toBeNull();
});

it.each([
    ["", "Enter an angle."],
    ["   ", "Enter an angle."],
    ["pi", INVALID],
    ["π", INVALID],
    ["2pi", INVALID],
    ["180°", INVALID],
    ["10°30'", INVALID],
    ["10 30 15", INVALID],
    ["10:30:15", INVALID],
    ["1e3", INVALID],
    ["−90", INVALID],
    ["1".repeat(31), OUT_OF_RANGE],
    [`1.${"1".repeat(25)}`, OUT_OF_RANGE],
    ["1".repeat(65), OUT_OF_RANGE],
])("rejects %j with an associated, focused error and no event", async (input, message) => {
    await render();
    await convert(input);
    expect(errorText("angle-value")).toBe(message);
    expect($("#angle-value-error")!.getAttribute("role")).toBe("alert");
    expect(valueInput().getAttribute("aria-invalid")).toBe("true");
    expect(valueInput().getAttribute("aria-describedby")).toBe("angle-value-error angle-limit");
    expect(document.activeElement).toBe(valueInput());
    expect(valueInput().value).toBe(input);
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it.each([["From", "angle-from"], ["To", "angle-to"]] as const)("rejects an unknown unit on the %s field and focuses it", async (_name, id) => {
    await render();
    await type("90");
    await choose($<HTMLSelectElement>(`#${id}`)!, "grad");
    await click("Convert");
    expect(errorText(id)).toBe("Choose a unit from the list.");
    expect($(`#${id}`)!.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe($(`#${id}`));
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it("presents a precision-unresolved domain result as a general error without focus, result or event", async () => {
    await render();
    await convert("1");
    expect(executed()).toHaveLength(1);
    await type("1");
    await act(async () => valueInput().blur());
    domain.replacement = { ok: false, code: "precision-unresolved", field: "result" };
    await click("Convert");
    expect($("#angle-general-error")!.textContent).toBe(UNRESOLVED);
    expect($("#angle-general-error")!.getAttribute("role")).toBe("alert");
    expect(valueInput().getAttribute("aria-invalid")).toBe("false");
    expect(document.activeElement).not.toBe(valueInput());
    expect(result()).toBeNull();
    expect(roundedNotice()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(1);
    expect(JSON.stringify(obs.trackEvent.mock.calls)).not.toContain("precision");
});

it("reports unsupported arithmetic as a general error without a stale result", async () => {
    await render();
    await convert("180");
    await type("180");
    vi.stubGlobal("BigInt", undefined);
    await click("Convert");
    expect($("#angle-general-error")!.textContent).toBe("This browser does not support the exact arithmetic this converter needs.");
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(1);
});

it.each([
    ["the value", () => type("181")],
    ["the From unit", () => choose(fromSelect(), "gon")],
    ["the To unit", () => choose(toSelect(), "turn")],
])("clears the result, notice and copy status when %s changes, without converting", async (_name, edit) => {
    await render();
    await convert("180");
    await copy();
    expect(copyButton()!.textContent).toBe("Copied");
    await edit();
    expect(result()).toBeNull();
    expect(roundedNotice()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(host.textContent).not.toContain("Result copied");
    expect(executed()).toHaveLength(1);
});

it("swaps units, keeps the exact raw value rather than the previous result, and does not convert", async () => {
    await render();
    await convert(" 090.0 ");
    expect(result()).toBe("1.57079632679489662 rad");
    await click("Swap units");
    expect(fromSelect().value).toBe("rad");
    expect(toSelect().value).toBe("deg");
    expect(valueInput().value).toBe(" 090.0 ");
    expect(result()).toBeNull();
    expect(roundedNotice()).toBeNull();
    expect(executed()).toHaveLength(1);
    await click("Convert");
    expect(result()).toBe("5156.62015617740888 °");
    expect(roundedNotice()).toBe(APPROXIMATE);
});

it("resets to the blank default and focuses Value", async () => {
    await render();
    await pair("gon", "arcmin");
    await convert("pi");
    await click("Reset");
    expect(valueInput().value).toBe("");
    expect(fromSelect().value).toBe("deg");
    expect(toSelect().value).toBe("rad");
    expect(errorText("angle-value")).toBeNull();
    expect(result()).toBeNull();
    expect(document.activeElement).toBe(valueInput());
    expect(executed()).toHaveLength(0);
});

it("does not send an event on mount, edit, swap or reset", async () => {
    await render();
    await type("45");
    await choose(fromSelect(), "gon");
    await click("Swap units");
    await click("Reset");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
});

it.each([
    ["360", "deg", "turn", "1 turn"],
    ["1", "deg", "arcsec", "3600 arcsec"],
    ["1", "deg", "arcmin", "60 arcmin"],
    ["1", "gon", "deg", "0.9 °"],
    ["180", "deg", "rad", "3.14159265358979324 rad"],
    ["1", "rad", "deg", "57.2957795130823209 °"],
    ["1", "deg", "gon", "1.11111111111111111 gon"],
])("copies exactly the number and the destination symbol for %s %s to %s, without markers or notices", async (input, from, to, expected) => {
    await render();
    await pair(from, to);
    await convert(input);
    await copy();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(expected);
    expect(writeText.mock.calls[0][0]).not.toMatch(/≈|approx|Rounded|significant/i);
    expect(copied()).toEqual([["tool_result_copied", IDENTITY]]);
    expect(host.textContent).toContain("Result copied to the clipboard.");
});

it("reports a rejected clipboard write without content", async () => {
    writeText.mockRejectedValue(new Error("denied for 3.14159265358979324"));
    await render();
    await convert("180");
    await copy();
    expect(alertText()).toContain("Copying failed.");
    expect(result()).toBe("3.14159265358979324 rad");
    expect(copied()).toHaveLength(0);
    expect(obs.captureError).toHaveBeenCalledExactlyOnceWith(new Error("Clipboard write failed"), { toolId: "angle-converter", boundary: "AngleConverterTool.handleCopy" });
});

it.each(["resolve", "reject"] as const)("ignores a stale clipboard %s after the result changes", async outcome => {
    const pending = deferred();
    writeText.mockReturnValue(pending.promise);
    await render();
    await convert("180");
    await copy();
    await convert("90");
    await act(async () => { if (outcome === "resolve") pending.resolve(); else pending.reject(new Error("late")); });
    expect(result()).toBe("1.57079632679489662 rad");
    expect(copyButton()!.textContent).toBe("Copy result");
    expect(host.textContent).not.toContain("Result copied");
    expect(alertText()).toBe("");
    expect(copied()).toHaveLength(0);
    expect(obs.captureError).not.toHaveBeenCalled();
});

it("keeps input, units, result and notice across a theme change and rerender", async () => {
    await render();
    await choose(toSelect(), "gon");
    await convert("1");
    document.documentElement.dataset.theme = "onedark";
    await render();
    expect(valueInput().value).toBe("1");
    expect(toSelect().value).toBe("gon");
    expect(result()).toBe("1.11111111111111111 gon");
    expect(roundedNotice()).toBe(ORDINARY);
    delete document.documentElement.dataset.theme;
});

it("wraps very long signed exact and approximate results", async () => {
    await render();
    await pair("turn", "arcsec");
    await convert(`-${LARGEST}`);
    expect(result()).toBe("-1295999999999999999999999999999999999.999999999999999998704 arcsec");
    expect($("#angle-result-value")!.parentElement!.className).toContain("[overflow-wrap:anywhere]");
    expect($("#angle-result-value")!.parentElement!.className).toContain("min-w-0");
    await pair("deg", "rad");
    await convert(`-${LARGEST}`);
    expect(result()).toBe("-17453292519943295800000000000 rad");
    expect(roundedNotice()).toBe(APPROXIMATE);
});

it("never reads or writes the page query, storage or the network, and sends no values in events", async () => {
    await render({ value: "999", from: "rad", to: "gon" });
    expect(valueInput().value).toBe("");
    expect(fromSelect().value).toBe("deg");
    await convert("12345");
    await copy();
    await convert("pi");
    await click("Swap units");
    await click("Reset");
    expect(setQuery).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(obs.logEvent).not.toHaveBeenCalled();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY], ["tool_result_copied", IDENTITY]]);
    // 12345° is about 215.460896158699986 rad; neither the input, the units, the result nor the error appears.
    expect(JSON.stringify(obs.trackEvent.mock.calls)).not.toMatch(/12345|"deg"|"rad"|215\.46|°|invalid|value/);
});
