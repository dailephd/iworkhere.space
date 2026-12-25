/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PercentageCalculatorTool } from "./PercentageCalculatorTool";

// The real percentageCalculator domain module is used; only observability is mocked.
const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

const IDENTITY = { toolId: "percentage-calculator", slug: "percentage-calculator" };

let host: HTMLDivElement, root: Root;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();
let setItem: ReturnType<typeof vi.spyOn>;

const $ = <T extends Element = HTMLInputElement>(selector: string) => host.querySelector<T>(selector);
const inputA = () => $("#percentage-a")!;
const inputB = () => $("#percentage-b")!;
const modeSelect = () => $<HTMLSelectElement>("#percentage-mode")!;
const directionSelect = () => $<HTMLSelectElement>("#percentage-direction");
const label = (id: string) => $(`label[for="${id}"]`)?.textContent?.trim() ?? null;
const resultValue = () => $("#percentage-result-value")?.textContent ?? null;
const comparison = () => $("#percentage-result-comparison")?.textContent ?? null;
const roundedNotice = () => $("#percentage-rounded-notice")?.textContent ?? null;
const formula = () => $("#percentage-formula")?.textContent ?? null;
const resultSurface = () => $('[aria-label="Percentage result"]')!;
const copyButton = () => $<HTMLButtonElement>("#percentage-copy");
const fieldAlert = (id: string) => $(`#${id}-error`)?.textContent ?? null;
const statusText = () => resultSurface().querySelector('[role="status"]')!.textContent;
const copyAlertText = () => resultSurface().querySelector(':scope > [role="alert"]')!.textContent;
const button = (name: string) => [...host.querySelectorAll("button")].find(value => value.textContent === name) ?? null;
const executedEvents = () => obs.trackEvent.mock.calls.filter(([event]) => event === "tool_execution_succeeded");
const copiedEvents = () => obs.trackEvent.mock.calls.filter(([event]) => event === "tool_result_copied");

async function type(element: HTMLInputElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { setter.call(element, value); element.dispatchEvent(new Event("input", { bubbles: true })); });
}
async function choose(element: HTMLSelectElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
    await act(async () => { setter.call(element, value); element.dispatchEvent(new Event("change", { bubbles: true })); });
}
async function click(name: string) { await act(async () => button(name)!.click()); }
async function submitWithEnter() { await act(async () => $<HTMLFormElement>("form")!.requestSubmit()); }
async function copy() { await act(async () => copyButton()!.click()); }
async function calculate(a: string, b: string) {
    await type(inputA(), a);
    await type(inputB(), b);
    await click("Calculate");
}

function deferred() {
    let resolve!: () => void, reject!: (error: unknown) => void;
    const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}

async function render(query?: Record<string, string>) {
    await act(async () => root.render(createElement(PercentageCalculatorTool, { toolId: "percentage-calculator", query, setQuery })));
}

beforeEach(async () => {
    vi.clearAllMocks();
    setItem = vi.spyOn(Storage.prototype, "setItem"); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } }); writeText.mockResolvedValue(undefined);
    host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => {
    await act(async () => root.unmount()); host.remove();
    vi.restoreAllMocks(); vi.unstubAllGlobals();
});

it("renders an empty initial state on the server with no result or misleading zero", () => {
    const html = renderToString(createElement(PercentageCalculatorTool, { toolId: "percentage-calculator" }));
    expect(html).toContain('id="percentage-mode"');
    expect(html).toMatch(/id="percentage-a"[^>]*value=""/);
    expect(html).not.toContain('id="percentage-result-value"');
    expect(html).not.toContain("Copy result");
    expect(html).not.toContain('id="percentage-direction"');
});

it("starts in Percentage of a number with empty text operands, Increase default and no result", async () => {
    await render();
    expect(modeSelect().value).toBe("percent-of");
    expect([...modeSelect().options].map(option => [option.value, option.textContent])).toEqual([
        ["percent-of", "Percentage of a number"],
        ["part-of-whole", "One number as a percentage of another"],
        ["percent-change", "Percentage change"],
        ["adjust-by-percent", "Increase or decrease by a percentage"],
        ["percent-difference", "Percentage difference"],
    ]);
    expect(label("percentage-mode")).toBe("Calculation type");
    expect(label("percentage-a")).toBe("Percentage (%)");
    expect(label("percentage-b")).toBe("Number");
    expect(inputA().type).toBe("text");
    expect(inputB().type).toBe("text");
    expect(inputA().value).toBe("");
    expect(inputB().value).toBe("");
    expect(inputA().getAttribute("aria-describedby")).toBe("percentage-a-hint");
    expect(directionSelect()).toBeNull();
    expect(button("Calculate")!.type).toBe("submit");
    expect(button("Reset")!.type).toBe("button");
    expect(resultValue()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(resultSurface().textContent).toContain("select Calculate");
    expect(statusText()).toBe(""); expect(copyAlertText()).toBe("");
    expect(obs.trackEvent).not.toHaveBeenCalled();
});

describe("modes", () => {
    it.each([
        ["percent-of", "Percentage (%)", "Number", "15", "240", "36", null, null, "Result = Percentage × Number ÷ 100"],
        ["part-of-whole", "Part", "Whole", "45", "180", "25%", null, null, "Result (%) = 100 × Part ÷ Whole"],
        ["percent-change", "Original value", "New value", "80", "100", "25%", "Increase", null, "Result (%) = 100 × (New value - Original value) ÷ Original value"],
        ["adjust-by-percent", "Original value", "Percentage (%)", "250", "20", "300", null, null, "Result = Original value × (1 + Percentage ÷ 100)"],
        ["percent-difference", "First value", "Second value", "80", "100", "22.222222222222%", null, "Rounded to 12 decimal places", "Result (%) = 200 × |First value - Second value| ÷ (First value + Second value)"],
    ])("%s labels, calculates, shows the unit, formula and status", async (mode, labelA, labelB, a, b, value, direction, rounded, formulaExpected) => {
        await render();
        await choose(modeSelect(), mode);
        expect(label("percentage-a")).toBe(labelA);
        expect(label("percentage-b")).toBe(labelB);
        expect(directionSelect() !== null).toBe(mode === "adjust-by-percent");
        await calculate(a, b);
        expect(resultValue()).toBe(value);
        expect(comparison()).toBe(direction);
        expect(roundedNotice()).toBe(rounded);
        expect(formula()).toBe(formulaExpected);
        expect(executedEvents()).toEqual([["tool_execution_succeeded", IDENTITY]]);
    });

    it("shows Decrease and No change for percentage change", async () => {
        await render();
        await choose(modeSelect(), "percent-change");
        await calculate("100", "80");
        expect(resultValue()).toBe("-20%");
        expect(comparison()).toBe("Decrease");
        await calculate("100", "100");
        expect(resultValue()).toBe("0%");
        expect(comparison()).toBe("No change");
    });

    it("keeps Decrease and the rounded notice when an exact negative change displays as 0%", async () => {
        await render();
        await choose(modeSelect(), "percent-change");
        await calculate("999999999999999.999999999999", "999999999999999.999999999998");
        expect(resultValue()).toBe("0%");
        expect(comparison()).toBe("Decrease");
        expect(roundedNotice()).toBe("Rounded to 12 decimal places");
    });

    it("calculates both adjustment directions with matching formulas", async () => {
        await render();
        await choose(modeSelect(), "adjust-by-percent");
        expect(label("percentage-direction")).toBe("Adjustment direction");
        expect(directionSelect()!.value).toBe("increase");
        expect([...directionSelect()!.options].map(option => option.textContent)).toEqual(["Increase", "Decrease"]);
        await type(inputA(), "250");
        await type(inputB(), "20");
        await choose(directionSelect()!, "decrease");
        await click("Calculate");
        expect(resultValue()).toBe("200");
        expect(formula()).toBe("Result = Original value × (1 - Percentage ÷ 100)");
        await type(inputB(), "120");
        await click("Calculate");
        expect(resultValue()).toBe("-50");
    });

    it("shows the percent suffix only for percentage-unit modes and normalizes signed zero", async () => {
        await render();
        await calculate("-0", "100");
        expect(resultValue()).toBe("0");
        await choose(modeSelect(), "part-of-whole");
        await calculate("-0", "-5");
        expect(resultValue()).toBe("0%");
    });

    it("shows the rounded notice for a repeating part-of-whole result", async () => {
        await render();
        await choose(modeSelect(), "part-of-whole");
        await calculate("1", "3");
        expect(resultValue()).toBe("33.333333333333%");
        expect(roundedNotice()).toBe("Rounded to 12 decimal places");
        await calculate("1", "8");
        expect(resultValue()).toBe("12.5%");
        expect(roundedNotice()).toBeNull();
    });

    it("renders the 30-digit boundary in full", async () => {
        await render();
        await choose(modeSelect(), "percent-change");
        await calculate("0.000000000001", "-999999999999999.999999999999");
        expect(resultValue()).toBe("-100000000000000000000000000000%");
        expect(comparison()).toBe("Decrease");
        expect(roundedNotice()).toBeNull();
        expect($("#percentage-result-value")!.className).toContain("[overflow-wrap:anywhere]");
    });
});

describe("validation", () => {
    it.each([
        ["percent-of", "", "240", "a", "Enter a value for Percentage (%)."],
        ["percent-of", "15", "  ", "b", "Enter a value for Number."],
        ["percent-of", "1e3", "240", "a", "Enter a plain decimal number, such as 15, -2.5 or .75, without commas, spaces, exponents or a % sign."],
        ["percent-of", "15%", "240", "a", "Enter a plain decimal number, such as 15, -2.5 or .75, without commas, spaces, exponents or a % sign."],
        ["percent-of", "1,000", "240", "a", "Enter a plain decimal number, such as 15, -2.5 or .75, without commas, spaces, exponents or a % sign."],
        ["percent-of", "15", "x".repeat(65), "b", "Each value allows at most 64 characters."],
        ["percent-of", "1".repeat(16), "1", "a", "Use at most 15 digits before the decimal point."],
        ["percent-of", "1", `0.${"0".repeat(13)}`, "b", "Use at most 12 digits after the decimal point."],
        ["part-of-whole", "10", "0", "b", "Whole cannot be zero, because the part is divided by it."],
        ["percent-change", "0", "100", "a", "Original value cannot be zero. Percentage change needs an original value greater than zero."],
        ["percent-change", "-100", "-50", "a", "Original value must be greater than zero. Percentage change from a negative value is not supported."],
        ["adjust-by-percent", "-250", "20", "a", "Original value cannot be negative."],
        ["adjust-by-percent", "250", "-20", "b", "Percentage cannot be negative. Choose Decrease to reduce the value."],
        ["percent-difference", "0", "0", "a", "First value and Second value cannot both be zero."],
        ["percent-difference", "5", "-1", "b", "Second value cannot be negative."],
    ])("%s with %j and %j fails on field %s", async (mode, a, b, field, message) => {
        await render();
        await choose(modeSelect(), mode);
        await calculate(a, b);
        const id = `percentage-${field}`;
        expect(fieldAlert(id)).toBe(message);
        expect($(`#${id}`)!.getAttribute("aria-invalid")).toBe("true");
        expect($(`#${id}`)!.getAttribute("aria-describedby")).toBe(`${id}-error ${id}-hint`);
        expect($(`#${id}-error`)!.getAttribute("role")).toBe("alert");
        expect(document.activeElement).toBe($(`#${id}`));
        expect(resultValue()).toBeNull();
        expect(host.querySelectorAll('[role="alert"]:not(:empty)')).toHaveLength(1);
        expect(executedEvents()).toEqual([]);
        // Raw input never appears in a message.
        if (a.length > 3) expect(fieldAlert(id)).not.toContain(a);
    });

    it("removes a stale result when a later calculation fails, and recovers", async () => {
        await render();
        await calculate("15", "240");
        expect(resultValue()).toBe("36");
        await type(inputA(), "abc");
        await click("Calculate");
        expect(resultValue()).toBeNull();
        expect(fieldAlert("percentage-a")).not.toBeNull();
        await type(inputA(), "15");
        expect(fieldAlert("percentage-a")).toBeNull();
        expect($("#percentage-a")!.getAttribute("aria-invalid")).toBe("false");
        await click("Calculate");
        expect(resultValue()).toBe("36");
        expect(executedEvents()).toHaveLength(2);
    });

    it("reports unsupported exact arithmetic with one fixed general alert and no telemetry", async () => {
        vi.stubGlobal("BigInt", undefined);
        await render();
        await calculate("15", "240");
        expect(resultValue()).toBeNull();
        expect($("#percentage-general-error")!.textContent).toBe(
            "This browser cannot do exact decimal arithmetic, so no result was calculated. Other tools on this site still work.",
        );
        expect(executedEvents()).toEqual([]);
        await type(inputA(), "16");
        expect($("#percentage-general-error")).toBeNull();
    });
});

describe("interaction", () => {
    it("submits the same explicit action with Enter", async () => {
        await render();
        await type(inputA(), "15");
        await type(inputB(), "240");
        await submitWithEnter();
        expect(resultValue()).toBe("36");
        expect(executedEvents()).toEqual([["tool_execution_succeeded", IDENTITY]]);
    });

    it("never calculates automatically while typing or changing mode or direction", async () => {
        await render();
        await type(inputA(), "15");
        await type(inputB(), "240");
        expect(resultValue()).toBeNull();
        await choose(modeSelect(), "adjust-by-percent");
        await choose(directionSelect()!, "decrease");
        expect(resultValue()).toBeNull();
        expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
    });

    it("clears the result, errors and copy notices when an operand is edited", async () => {
        await render();
        await calculate("15", "240");
        await copy();
        expect(statusText()).toBe("Result copied to the clipboard.");
        await type(inputB(), "241");
        expect(resultValue()).toBeNull();
        expect(statusText()).toBe("");
        expect(inputA().value).toBe("15");
    });

    it("resets both operands and the direction, and clears state, on a mode change", async () => {
        await render();
        await choose(modeSelect(), "adjust-by-percent");
        await choose(directionSelect()!, "decrease");
        await calculate("250", "20");
        expect(resultValue()).toBe("200");
        await choose(modeSelect(), "percent-change");
        expect(inputA().value).toBe("");
        expect(inputB().value).toBe("");
        expect(resultValue()).toBeNull();
        await choose(modeSelect(), "adjust-by-percent");
        expect(directionSelect()!.value).toBe("increase");
        expect(executedEvents()).toHaveLength(1);
    });

    it("keeps operands but clears the result and errors on a direction change", async () => {
        await render();
        await choose(modeSelect(), "adjust-by-percent");
        await calculate("250", "-20");
        expect(fieldAlert("percentage-b")).not.toBeNull();
        await choose(directionSelect()!, "decrease");
        expect(fieldAlert("percentage-b")).toBeNull();
        expect(inputA().value).toBe("250");
        expect(inputB().value).toBe("-20");
        await type(inputB(), "20");
        await click("Calculate");
        expect(resultValue()).toBe("200");
        await choose(directionSelect()!, "increase");
        expect(resultValue()).toBeNull();
        expect(inputB().value).toBe("20");
    });

    it("Reset restores every default, clears the result and focuses the first operand", async () => {
        await render();
        await choose(modeSelect(), "adjust-by-percent");
        await choose(directionSelect()!, "decrease");
        await calculate("250", "20");
        await click("Reset");
        expect(modeSelect().value).toBe("percent-of");
        expect(directionSelect()).toBeNull();
        expect(inputA().value).toBe("");
        expect(inputB().value).toBe("");
        expect(resultValue()).toBeNull();
        expect(document.activeElement).toBe(inputA());
        await choose(modeSelect(), "adjust-by-percent");
        expect(directionSelect()!.value).toBe("increase");
        expect(executedEvents()).toHaveLength(1);
    });

    it("emits no telemetry for edits, mode or direction changes, Reset or invalid submissions", async () => {
        await render();
        await type(inputA(), "x");
        await click("Calculate");
        await choose(modeSelect(), "adjust-by-percent");
        await choose(directionSelect()!, "decrease");
        await click("Reset");
        expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
        expect(obs.trackEvent.mock.calls.some(([event]) => event === "tool_mode_changed" || event === "tool_opened")).toBe(false);
    });

    it("ignores supplied query values and never writes the query, storage or network", async () => {
        await render({ a: "15", b: "240", mode: "part-of-whole" });
        expect(modeSelect().value).toBe("percent-of");
        expect(inputA().value).toBe("");
        await calculate("15.123456789", "240.987654321");
        await copy();
        expect(setQuery).not.toHaveBeenCalled();
        expect(setItem).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
        for (const [, payload] of obs.trackEvent.mock.calls) expect(payload).toEqual(IDENTITY);
    });
});

describe("copy", () => {
    it.each([
        ["percent-of", "15", "240", "36"],
        ["part-of-whole", "45", "180", "25%"],
        ["part-of-whole", "1", "3", "33.333333333333%"],
        ["percent-change", "100", "80", "-20%"],
    ])("%s copies exactly the displayed value", async (mode, a, b, expected) => {
        await render();
        await choose(modeSelect(), mode);
        await calculate(a, b);
        await copy();
        expect(writeText).toHaveBeenCalledWith(expected);
        expect(copyButton()!.textContent).toBe("Copied");
        expect(statusText()).toBe("Result copied to the clipboard.");
        expect(copiedEvents()).toEqual([["tool_result_copied", IDENTITY]]);
    });

    it("keeps the result and offers manual selection when the clipboard rejects", async () => {
        writeText.mockRejectedValueOnce(new Error("Denied: 15 240 private"));
        await render();
        await calculate("15", "240");
        await copy();
        expect(resultValue()).toBe("36");
        expect(copyAlertText()).toBe("Copying failed. Select the result above and copy it manually.");
        expect(obs.captureError).toHaveBeenCalledTimes(1);
        const [error, meta] = obs.captureError.mock.calls[0];
        expect((error as Error).message).toBe("Clipboard write failed");
        expect(meta).toEqual({ toolId: "percentage-calculator", boundary: "PercentageCalculatorTool.handleCopy" });
        expect(copiedEvents()).toEqual([]);
    });

    it.each([
        ["an operand edit", async () => { await type(inputA(), "16"); }],
        ["a mode change", async () => { await choose(modeSelect(), "part-of-whole"); }],
        ["Reset", async () => { await click("Reset"); }],
        ["a new calculation", async () => { await click("Calculate"); }],
    ])("ignores a copy success that settles after %s", async (_name, action) => {
        const pending = deferred();
        writeText.mockReturnValueOnce(pending.promise);
        await render();
        await calculate("15", "240");
        await copy();
        await action();
        await act(async () => { pending.resolve(); await pending.promise; });
        expect(statusText()).toBe("");
        expect(copiedEvents()).toEqual([]);
    });

    it("ignores a copy success that settles after a direction change", async () => {
        const pending = deferred();
        writeText.mockReturnValueOnce(pending.promise);
        await render();
        await choose(modeSelect(), "adjust-by-percent");
        await calculate("250", "20");
        await copy();
        await choose(directionSelect()!, "decrease");
        await act(async () => { pending.resolve(); await pending.promise; });
        expect(statusText()).toBe("");
        expect(copiedEvents()).toEqual([]);
    });

    it("ignores a stale copy failure without capturing an error", async () => {
        const pending = deferred();
        writeText.mockReturnValueOnce(pending.promise);
        await render();
        await calculate("15", "240");
        await copy();
        await type(inputA(), "16");
        await act(async () => { pending.reject(new Error("late")); await pending.promise.catch(() => undefined); });
        expect(copyAlertText()).toBe("");
        expect(obs.captureError).not.toHaveBeenCalled();
    });

    it("does nothing when a pending copy settles after unmount", async () => {
        const pending = deferred();
        writeText.mockReturnValueOnce(pending.promise);
        const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
        await render();
        await calculate("15", "240");
        await copy();
        await act(async () => root.unmount());
        await act(async () => { pending.resolve(); await pending.promise; });
        expect(copiedEvents()).toEqual([]);
        expect(errors).not.toHaveBeenCalled();
        root = createRoot(host);
    });
});

describe("signed input and keyboard hint", () => {
    const MODES = ["percent-of", "part-of-whole", "percent-change", "adjust-by-percent", "percent-difference"];

    // A decimal or numeric virtual keyboard may have no minus key, so both operands ask for the text keyboard.
    function expectTextKeyboard() {
        for (const input of [inputA(), inputB()]) {
            expect(input.getAttribute("type")).toBe("text");
            expect(input.getAttribute("inputmode")).toBe("text");
            expect(label(input.id)).toBeTruthy();
        }
    }

    it("requests the text keyboard for both operands in every mode, after transitions and after Reset", async () => {
        await render();
        expectTextKeyboard();
        for (const mode of [...MODES, ...[...MODES].reverse()]) {
            await choose(modeSelect(), mode);
            expectTextKeyboard();
        }
        await choose(modeSelect(), "adjust-by-percent");
        await click("Reset");
        expect(modeSelect().value).toBe("percent-of");
        expectTextKeyboard();
    });

    it.each([
        ["percent-of", "-10", "100", "-10", null],
        ["percent-of", "10", "-100", "-10", null],
        ["percent-of", "+10", "+100", "10", null],
        ["part-of-whole", "-10", "20", "-50%", null],
        ["part-of-whole", "10", "-20", "-50%", null],
        ["percent-change", "100", "-50", "-150%", "Decrease"],
    ])("%s keeps the signed entry %s and %s", async (mode, a, b, value, direction) => {
        await render();
        await choose(modeSelect(), mode);
        await calculate(a, b);
        expect(inputA().value).toBe(a);
        expect(inputB().value).toBe(b);
        expect(resultValue()).toBe(value);
        expect(comparison()).toBe(direction);
    });

    it.each([
        ["percent-change", "-100", "50", "percentage-a", "Original value must be greater than zero. Percentage change from a negative value is not supported."],
        ["adjust-by-percent", "-1", "10", "percentage-a", "Original value cannot be negative."],
        ["adjust-by-percent", "1", "-10", "percentage-b", "Percentage cannot be negative. Choose Decrease to reduce the value."],
        ["percent-difference", "-1", "10", "percentage-a", "First value cannot be negative."],
        ["percent-difference", "1", "-10", "percentage-b", "Second value cannot be negative."],
    ])("%s still rejects the operands %s and %s", async (mode, a, b, field, message) => {
        await render();
        await choose(modeSelect(), mode);
        await calculate(a, b);
        expect(fieldAlert(field)).toBe(message);
        expect(resultValue()).toBeNull();
        expect(executedEvents()).toEqual([]);
        expectTextKeyboard();
    });
});
