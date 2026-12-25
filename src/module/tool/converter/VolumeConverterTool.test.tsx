/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { VolumeConverterTool } from "./VolumeConverterTool";

// The real volume domain module and clipboard hook are used; only observability is mocked.
const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

const IDENTITY = { toolId: "volume-converter", slug: "volume-converter" };
const UNIT_OPTION = [
    ["ml", "Millilitres (mL)"], ["l", "Litres (L)"], ["m3", "Cubic metres (m³)"], ["cm3", "Cubic centimetres (cm³)"],
    ["us-fl-oz", "US fluid ounces (US fl oz)"], ["us-pt", "US liquid pints (US liquid pt)"], ["us-qt", "US liquid quarts (US liquid qt)"],
    ["us-gal", "US liquid gallons (US liquid gal)"], ["imp-fl-oz", "Imperial fluid ounces (imp fl oz)"], ["imp-pt", "Imperial pints (imp pt)"],
    ["imp-qt", "Imperial quarts (imp qt)"], ["imp-gal", "Imperial gallons (imp gal)"],
];

let host: HTMLDivElement, root: Root;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();
let setItem: ReturnType<typeof vi.spyOn>;

const $ = <T extends Element = HTMLElement>(selector: string) => host.querySelector<T>(selector);
const valueInput = () => $<HTMLInputElement>("#volume-value")!;
const fromSelect = () => $<HTMLSelectElement>("#volume-from")!;
const toSelect = () => $<HTMLSelectElement>("#volume-to")!;
const label = (id: string) => $(`label[for="${id}"]`)?.textContent?.trim();
const result = () => $("#volume-result-value")?.textContent ?? null;
const roundedNotice = () => $("#volume-rounded-notice")?.textContent ?? null;
const errorText = (id: string) => $(`#${id}-error`)?.textContent ?? null;
const copyButton = () => $<HTMLButtonElement>("#volume-copy");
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
    await act(async () => root.render(createElement(VolumeConverterTool, { toolId: "volume-converter", query, setQuery })));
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
    const html = renderToString(createElement(VolumeConverterTool, { toolId: "volume-converter" }));
    expect(html).toMatch(/id="volume-value"[^>]*value=""/);
    expect(html).not.toContain('id="volume-result-value"');
    expect(html).not.toContain("Copy result");
});

it("starts blank with litres to US liquid gallons, visible labels, ordered full unit names and no event", async () => {
    await render();
    expect(valueInput().value).toBe("");
    expect(valueInput().type).toBe("text");
    expect(fromSelect().value).toBe("l");
    expect(toSelect().value).toBe("us-gal");
    expect(["volume-value", "volume-from", "volume-to"].map(label)).toEqual(["Value", "From", "To"]);
    for (const select of [fromSelect(), toSelect()]) {
        expect([...select.options].map(option => [option.value, option.textContent])).toEqual(UNIT_OPTION);
    }
    expect(button("Convert").type).toBe("submit");
    expect(button("Swap units").type).toBe("button");
    expect(button("Reset").type).toBe("button");
    expect($("form")!.hasAttribute("novalidate")).toBe(true);
    expect(host.textContent).toContain("1 US liquid gallon is 3.785411784 L and 1 Imperial gallon is 4.54609 L.");
    expect(host.textContent).toContain("does not establish measurement accuracy");
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(alertText()).toBe("");
    expect(obs.trackEvent).not.toHaveBeenCalled();
});

it("converts only on Convert and shows the exact result with one identity-only event", async () => {
    await render();
    await type("3.785411784");
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
    await click("Convert");
    expect(result()).toBe("1 US liquid gal");
    expect(roundedNotice()).toBeNull();
    expect($("#volume-result-value")!.closest('[role="status"]')).not.toBeNull();
    expect(executed()).toEqual([["tool_execution_succeeded", IDENTITY]]);
});

it("converts on form submission, which is what Enter performs, and counts each successful submission", async () => {
    await render();
    await choose(toSelect(), "ml");
    await type("2");
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(result()).toBe("2000 mL");
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(executed()).toHaveLength(2);
});

it("marks a rounded result and discloses the precision", async () => {
    await render();
    await convert("1");
    expect(result()).toBe("0.264172052358148415 US liquid gal");
    expect(roundedNotice()).toBe("Rounded to 18 significant digits");
    expect(host.textContent).toContain("approximately");
});

it.each([
    ["", "Enter a volume."],
    ["1e3", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
    ["1,5", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
    ["1".repeat(65), "Use at most 30 digits before the decimal point and 24 after it."],
    ["-1", "A volume cannot be negative. Enter zero or a positive amount."],
    ["-0.000000000000000000000001", "A volume cannot be negative. Enter zero or a positive amount."],
])("rejects %j with an associated, focused error and no event", async (input, message) => {
    await render();
    await convert(input);
    expect(errorText("volume-value")).toBe(message);
    expect($("#volume-value-error")!.getAttribute("role")).toBe("alert");
    expect(valueInput().getAttribute("aria-invalid")).toBe("true");
    expect(valueInput().getAttribute("aria-describedby")).toContain("volume-value-error");
    expect(document.activeElement).toBe(valueInput());
    expect(valueInput().value).toBe(input);
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it("accepts negative zero as zero", async () => {
    await render();
    await convert("-0");
    expect(result()).toBe("0 US liquid gal");
    expect(errorText("volume-value")).toBeNull();
});

it("removes a previous result when a later submission is invalid", async () => {
    await render();
    await convert("1");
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
    expect($("#volume-general-error")!.textContent).toBe("This browser does not support the exact arithmetic this converter needs.");
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it.each([
    ["the value", () => type("2")],
    ["the From unit", () => choose(fromSelect(), "imp-gal")],
    ["the To unit", () => choose(toSelect(), "imp-pt")],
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

it("renders through the shared converter form with its own surfaces and rejects an unknown unit on the From field", async () => {
    await render();
    expect([...host.querySelectorAll("[aria-label]")].map(element => element.getAttribute("aria-label"))).toEqual(["Volume conversion", "Volume result"]);
    await type("1");
    // A unit id outside the list (here, an emptied select) reaches the domain module, which refuses it.
    await choose(fromSelect(), "not-a-unit");
    await click("Convert");
    expect(errorText("volume-from")).toBe("Choose a unit from the list.");
    expect(fromSelect().getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(fromSelect());
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it("clears a field error as soon as the form is edited", async () => {
    await render();
    await convert("-5");
    await type("5");
    expect(errorText("volume-value")).toBeNull();
    expect(valueInput().getAttribute("aria-invalid")).toBe("false");
});

it("swaps units, keeps the exact raw amount and does not convert", async () => {
    await render();
    await convert(" +007.50 ");
    await click("Swap units");
    expect(fromSelect().value).toBe("us-gal");
    expect(toSelect().value).toBe("l");
    expect(valueInput().value).toBe(" +007.50 ");
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(1);
});

it("resets to the blank default and focuses Value", async () => {
    await render();
    await choose(fromSelect(), "imp-qt");
    await choose(toSelect(), "us-qt");
    await convert("-1");
    await click("Reset");
    expect(valueInput().value).toBe("");
    expect(fromSelect().value).toBe("l");
    expect(toSelect().value).toBe("us-gal");
    expect(errorText("volume-value")).toBeNull();
    expect(result()).toBeNull();
    expect(document.activeElement).toBe(valueInput());
    expect(executed()).toHaveLength(0);
});

it.each([
    ["1", "us-gal", "l", "3.785411784 L"],
    ["1", "imp-gal", "imp-fl-oz", "160 imp fl oz"],
    ["1", "us-pt", "ml", "473.176473 mL"],
    ["1", "l", "us-gal", "0.264172052358148415 US liquid gal"],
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
    writeText.mockRejectedValue(new Error("denied for 3.785411784"));
    await render();
    await choose(fromSelect(), "us-gal");
    await choose(toSelect(), "l");
    await convert("1");
    await copy();
    expect(alertText()).toContain("Copying failed.");
    expect(result()).toBe("3.785411784 L");
    expect(copied()).toHaveLength(0);
    expect(obs.captureError).toHaveBeenCalledExactlyOnceWith(new Error("Clipboard write failed"), { toolId: "volume-converter", boundary: "VolumeConverterTool.handleCopy" });
});

it.each(["resolve", "reject"] as const)("ignores a stale clipboard %s after the result changes", async outcome => {
    const pending = deferred();
    writeText.mockReturnValue(pending.promise);
    await render();
    await choose(toSelect(), "ml");
    await convert("1");
    await copy();
    await convert("2");
    await act(async () => { if (outcome === "resolve") pending.resolve(); else pending.reject(new Error("late")); });
    expect(result()).toBe("2000 mL");
    expect(copyButton()!.textContent).toBe("Copy result");
    expect(host.textContent).not.toContain("Result copied");
    expect(alertText()).toBe("");
    expect(copied()).toHaveLength(0);
    expect(obs.captureError).not.toHaveBeenCalled();
});

it("keeps input, units and result across a theme change and rerender", async () => {
    await render();
    await choose(toSelect(), "ml");
    await convert("2");
    document.documentElement.dataset.theme = "onedark";
    await render();
    expect(valueInput().value).toBe("2");
    expect(toSelect().value).toBe("ml");
    expect(result()).toBe("2000 mL");
    delete document.documentElement.dataset.theme;
});

it("wraps a very long exact result with a long unit symbol", async () => {
    await render();
    await choose(fromSelect(), "imp-gal");
    await choose(toSelect(), "imp-fl-oz");
    await convert(`${"9".repeat(30)}.${"9".repeat(24)}`);
    // (10^30 - 10^-24) × 160 = 1.6 × 10^32 - 1.6 × 10^-22, written exactly.
    expect(result()).toBe(`15${"9".repeat(31)}.${"9".repeat(21)}84 imp fl oz`);
    expect($("#volume-result-value")!.parentElement!.className).toContain("[overflow-wrap:anywhere]");
});

it("never reads or writes the page query, storage or the network, and sends no values in events", async () => {
    await render({ value: "999", from: "ml", to: "imp-gal" });
    expect(valueInput().value).toBe("");
    expect(fromSelect().value).toBe("l");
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
