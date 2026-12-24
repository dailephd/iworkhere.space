/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AgeCalculatorTool } from "./AgeCalculatorTool";

const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

const IDENTITY = { toolId: "age-calculator", slug: "age-calculator" };
// Local-time constructor arguments, so the browser-local date is the same in every host time zone.
const LOCAL_NOON_2026_12_03 = new Date(2026, 11, 3, 12, 0, 0);

let host: HTMLDivElement, root: Root;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();
let setItem: ReturnType<typeof vi.spyOn>;

const $ = <T extends Element = HTMLInputElement>(selector: string) => host.querySelector<T>(selector);
const birthInput = () => $("#age-birth-date")!;
const referenceInput = () => $("#age-reference-date")!;
const result = (id: string) => $(`#age-result-${id}`)?.textContent ?? null;
const resultSurface = () => $('[aria-label="Age result"]')!;
const button = (name: string) => [...host.querySelectorAll("button")].find(value => value.textContent === name) ?? null;
const copyButton = () => $<HTMLButtonElement>("#age-copy-summary");
const fieldAlert = (id: string) => $(`#${id}-error`)?.textContent ?? null;
const statusText = () => resultSurface().querySelector('[role="status"]')!.textContent;
const copyAlertText = () => resultSurface().querySelector('[role="alert"]')!.textContent;

async function type(element: HTMLInputElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { setter.call(element, value); element.dispatchEvent(new Event("input", { bubbles: true })); });
}
async function click(name: string) { await act(async () => button(name)!.click()); }
async function submitWithEnter() { await act(async () => $<HTMLFormElement>("form")!.requestSubmit()); }
async function copy() { await act(async () => copyButton()!.click()); }
async function calculate(birth: string, reference: string) {
    await type(birthInput(), birth);
    await type(referenceInput(), reference);
    await click("Calculate age");
}

function deferred() {
    let resolve!: () => void, reject!: (error: unknown) => void;
    const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}

async function render(query?: Record<string, string>) {
    await act(async () => root.render(createElement(AgeCalculatorTool, { toolId: "age-calculator", query, setQuery })));
}

beforeEach(async () => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(LOCAL_NOON_2026_12_03);
    setItem = vi.spyOn(Storage.prototype, "setItem"); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } }); writeText.mockResolvedValue(undefined);
    host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => {
    await act(async () => root.unmount()); host.remove();
    vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});

it("renders the same empty initial state on the server, with no fabricated date or result", () => {
    const html = renderToString(createElement(AgeCalculatorTool, { toolId: "age-calculator" }));
    expect(html).toContain('id="age-birth-date"');
    expect(html).toMatch(/id="age-reference-date"[^>]*value=""/);
    expect(html).not.toContain("2026-12-03");
    expect(html).not.toContain('id="age-result-years"');
    expect(html).not.toContain("Copy summary");
});

it("starts with an empty birth date, browser-local today as Age on, labels, actions and no result", async () => {
    await render();
    expect($('label[for="age-birth-date"]')!.textContent!.trim()).toBe("Date of birth");
    expect($('label[for="age-reference-date"]')!.textContent!.trim()).toBe("Age on");
    expect(birthInput().type).toBe("text");
    expect(referenceInput().type).toBe("text");
    expect(birthInput().placeholder).toBe("YYYY-MM-DD");
    expect(referenceInput().placeholder).toBe("YYYY-MM-DD");
    expect(birthInput().value).toBe("");
    expect(referenceInput().value).toBe("2026-12-03");
    expect(birthInput().getAttribute("aria-describedby")).toBe("age-birth-date-hint");
    expect($("#age-birth-date-hint")!.textContent).toContain("YYYY-MM-DD");
    expect(button("Calculate age")!.type).toBe("submit");
    expect(button("Use today")!.type).toBe("button");
    expect(button("Reset")!.type).toBe("button");
    expect(result("years")).toBeNull();
    expect(copyButton()).toBeNull();
    expect(resultSurface().textContent).toContain("then select Calculate age");
    expect(resultSurface().textContent).not.toMatch(/\b0 years\b/);
    expect(statusText()).toBe(""); expect(copyAlertText()).toBe("");
    expect(obs.trackEvent).not.toHaveBeenCalled();
});

it("uses local date getters for today, not the UTC calendar date", async () => {
    // 2026-12-03T02:00Z is still 2026-12-02 in New York; the getters report that local date.
    vi.setSystemTime(new Date("2026-12-03T02:00:00.000Z"));
    vi.spyOn(Date.prototype, "getFullYear").mockReturnValue(2026);
    vi.spyOn(Date.prototype, "getMonth").mockReturnValue(11);
    vi.spyOn(Date.prototype, "getDate").mockReturnValue(2);
    const toISOString = vi.spyOn(Date.prototype, "toISOString");
    await render();
    expect(referenceInput().value).toBe("2026-12-02");
    expect(toISOString).not.toHaveBeenCalled();
});

it("calculates only on explicit Calculate age and shows coherent primary and secondary results", async () => {
    await render();
    await type(birthInput(), "1990-06-15");
    expect(result("years")).toBeNull();
    await click("Calculate age");
    expect([result("years"), result("months"), result("days")]).toEqual(["36", "5", "18"]);
    expect(result("total-months")).toBe("437");
    expect(result("total-weeks")).toBe("1902");
    expect(result("total-days")).toBe("13320");
    expect(result("next-birthday")).toBe("2027-06-15");
    expect(result("days-until-birthday")).toBe("194");
    expect($("#age-result-heading")!.textContent).toBe("Age on 2026-12-03");
    expect($("#age-birthday-today")).toBeNull();
    const labels = [...resultSurface().querySelectorAll("dt")].map(dt => dt.textContent);
    expect(labels).toEqual(["Years", "Months", "Days", "Completed calendar months", "Completed weeks", "Elapsed days", "Next birthday", "Days until birthday"]);
    expect(copyButton()!.textContent).toBe("Copy summary");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY]]);
});

it("submits with Enter using the exact current field values", async () => {
    await render();
    await type(birthInput(), "2025-01-31");
    await type(referenceInput(), " 2025-02-28 ");
    await submitWithEnter();
    expect([result("years"), result("months"), result("days")]).toEqual(["0", "1", "0"]);
    expect($("#age-result-heading")!.textContent).toBe("Age on 2025-02-28");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY]]);
});

it.each([
    ["missing birth date", "", "2024-01-01", "age-birth-date", "Enter a date of birth as YYYY-MM-DD."],
    ["missing Age on date", "2000-01-01", "", "age-reference-date", "Enter the Age on date as YYYY-MM-DD, or select Use today."],
    ["oversized birth date", " ".repeat(23) + "2000-01-01", "2024-01-01", "age-birth-date", "Date fields allow at most 32 characters."],
    ["oversized Age on date", "2000-01-01", "2".repeat(33), "age-reference-date", "Date fields allow at most 32 characters."],
    ["invalid birth date", "2023-02-29", "2024-01-01", "age-birth-date", "Enter a real calendar date as YYYY-MM-DD, from 0001-01-01 to 9999-12-31."],
    ["year zero", "0000-01-01", "2024-01-01", "age-birth-date", "Enter a real calendar date as YYYY-MM-DD, from 0001-01-01 to 9999-12-31."],
    ["free-form Age on date", "2000-01-01", "Jan 1 2024", "age-reference-date", "Enter a real calendar date as YYYY-MM-DD, from 0001-01-01 to 9999-12-31."],
    ["Age on before birth", "2024-01-02", "2024-01-01", "age-reference-date", "The Age on date must be the same as or later than the date of birth."],
])("rejects a %s at its field, focuses it and reports nothing", async (_name, birth, reference, fieldId, message) => {
    await render();
    await calculate(birth, reference);
    expect(fieldAlert(fieldId)).toBe(message);
    const field = $(`#${fieldId}`)!;
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(field.getAttribute("aria-describedby")).toBe(`${fieldId}-error ${fieldId}-hint`);
    expect(document.activeElement).toBe(field);
    expect($(`#${fieldId}-error`)!.getAttribute("role")).toBe("alert");
    expect(host.querySelectorAll('[id$="-error"]')).toHaveLength(1);
    expect(result("years")).toBeNull();
    expect(copyButton()).toBeNull();
    expect(resultSurface().textContent).not.toMatch(/\b0 years\b/);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
    expect(obs.captureError).not.toHaveBeenCalled();
});

it("removes a stale result when a later submission is invalid", async () => {
    await render();
    await calculate("2000-01-01", "2024-01-01");
    expect(result("years")).toBe("24");
    await type(referenceInput(), "1999-12-31");
    await click("Calculate age");
    expect(result("years")).toBeNull();
    expect(fieldAlert("age-reference-date")).toBe("The Age on date must be the same as or later than the date of birth.");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY]]);
});

it.each([
    ["birth date", () => birthInput(), "2000-01-02", "2000-01-03"],
    ["Age on date", () => referenceInput(), "2024-01-02", "2024-01-03"],
])("editing the %s clears the result, errors and copy notices", async (_name, field, next, later) => {
    await render();
    await calculate("2000-01-01", "2024-01-01");
    await copy();
    expect(statusText()).toBe("Summary copied to the clipboard.");
    await type(field(), next);
    expect(result("years")).toBeNull();
    expect(copyButton()).toBeNull();
    expect(statusText()).toBe("");
    await type(birthInput(), "bad");
    await click("Calculate age");
    expect(fieldAlert("age-birth-date")).not.toBeNull();
    await type(field(), later);
    expect(fieldAlert("age-birth-date")).toBeNull();
    expect(birthInput().getAttribute("aria-invalid")).toBe("false");
});

it("Use today sets today's date without calculating or reporting an execution", async () => {
    await render();
    await calculate("2000-01-01", "2024-01-01");
    obs.trackEvent.mockClear();
    vi.setSystemTime(new Date(2026, 11, 4, 0, 0, 30));
    await click("Use today");
    expect(referenceInput().value).toBe("2026-12-04");
    expect(birthInput().value).toBe("2000-01-01");
    expect(result("years")).toBeNull();
    expect(copyButton()).toBeNull();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
    await click("Calculate age");
    expect($("#age-result-heading")!.textContent).toBe("Age on 2026-12-04");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY]]);
});

it("keeps the selected Age on date when the clock passes midnight", async () => {
    await render();
    vi.setSystemTime(new Date(2026, 11, 4, 0, 1, 0));
    await type(birthInput(), "2000-01-01");
    await click("Calculate age");
    expect(referenceInput().value).toBe("2026-12-03");
    expect($("#age-result-heading")!.textContent).toBe("Age on 2026-12-03");
});

it("Reset clears the birth date and results, resamples today and focuses the birth date", async () => {
    await render();
    await calculate("2000-01-01", "2024-01-01");
    vi.setSystemTime(new Date(2027, 0, 1, 9, 0, 0));
    obs.trackEvent.mockClear();
    await click("Reset");
    expect(birthInput().value).toBe("");
    expect(referenceInput().value).toBe("2027-01-01");
    expect(result("years")).toBeNull();
    expect(copyButton()).toBeNull();
    expect(document.activeElement).toBe(birthInput());
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
});

it("presents a birthday on the selected Age on date", async () => {
    await render();
    await calculate("2020-02-29", "2021-02-28");
    expect([result("years"), result("months"), result("days")]).toEqual(["1", "0", "0"]);
    expect(result("next-birthday")).toBe("2021-02-28");
    expect(result("days-until-birthday")).toBe("0");
    expect($("#age-birthday-today")!.textContent).toBe(
        "Birthday today: the selected Age on date, 2021-02-28, is a birthday. It may differ from today's actual date.",
    );
});

it("keeps the age when the next birthday is outside the supported range", async () => {
    await render();
    await calculate("0001-01-01", "9999-12-31");
    expect([result("years"), result("months"), result("days")]).toEqual(["9998", "11", "30"]);
    expect(result("total-days")).toBe("3652058");
    expect(result("next-birthday")).toBe("Next birthday is outside the supported date range.");
    expect(result("days-until-birthday")).toBe("Unavailable");
});

it("copies the exact summary without the date of birth and reports one identity-only copy", async () => {
    await render();
    await calculate("1990-06-15", "2026-12-03");
    await copy();
    expect(writeText).toHaveBeenCalledTimes(1);
    const payload = writeText.mock.calls[0][0] as string;
    expect(payload).toBe([
        "Age on 2026-12-03: 36 years, 5 months, 18 days",
        "Completed months: 437",
        "Completed weeks: 1902",
        "Elapsed days: 13320",
        "Next birthday: 2027-06-15",
        "Days until birthday: 194",
    ].join("\n"));
    expect(payload).not.toContain("1990-06-15");
    expect(copyButton()!.textContent).toBe("Copied");
    expect(statusText()).toBe("Summary copied to the clipboard.");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY], ["tool_result_copied", IDENTITY]]);
});

it("copies ungrouped integers and the unavailable-birthday wording", async () => {
    await render();
    await calculate("0001-01-01", "9999-12-31");
    await copy();
    expect(writeText.mock.calls[0][0]).toBe([
        "Age on 9999-12-31: 9998 years, 11 months, 30 days",
        "Completed months: 119987",
        "Completed weeks: 521722",
        "Elapsed days: 3652058",
        "Next birthday: Outside supported range",
        "Days until birthday: Unavailable",
    ].join("\n"));
});

it("keeps the result and gives fixed manual-copy feedback when the clipboard fails", async () => {
    await render();
    await calculate("2000-01-01", "2024-01-01");
    writeText.mockRejectedValueOnce(new Error("denied 2000-01-01"));
    await copy();
    expect(result("years")).toBe("24");
    expect(copyAlertText()).toBe("Copying failed. Select the results above and copy them manually.");
    expect(statusText()).toBe("");
    expect(obs.captureError).toHaveBeenCalledTimes(1);
    const [error, meta] = obs.captureError.mock.calls[0];
    expect((error as Error).message).toBe("Clipboard write failed");
    expect(JSON.stringify(meta)).not.toContain("2000-01-01");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY]]);
});

it("ignores a clipboard success that settles after an edit", async () => {
    await render();
    await calculate("2000-01-01", "2024-01-01");
    const pending = deferred();
    writeText.mockReturnValueOnce(pending.promise);
    await copy();
    await type(birthInput(), "2000-01-02");
    await act(async () => { pending.resolve(); await pending.promise; });
    expect(statusText()).toBe("");
    expect(copyButton()).toBeNull();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY]]);
});

it("ignores a clipboard failure that settles after a new calculation", async () => {
    await render();
    await calculate("2000-01-01", "2024-01-01");
    const pending = deferred();
    writeText.mockReturnValueOnce(pending.promise);
    await copy();
    await click("Calculate age");
    await act(async () => { pending.reject(new Error("late")); await pending.promise.catch(() => undefined); });
    expect(copyAlertText()).toBe("");
    expect(copyButton()!.textContent).toBe("Copy summary");
    expect(obs.captureError).not.toHaveBeenCalled();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY], ["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY]]);
});

it("ignores a clipboard success that settles after Reset", async () => {
    await render();
    await calculate("2000-01-01", "2024-01-01");
    const pending = deferred();
    writeText.mockReturnValueOnce(pending.promise);
    await copy();
    await click("Reset");
    await act(async () => { pending.resolve(); await pending.promise; });
    expect(statusText()).toBe("");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY]]);
});

it("ignores a clipboard operation still pending at unmount", async () => {
    await render();
    await calculate("2000-01-01", "2024-01-01");
    const pending = deferred();
    writeText.mockReturnValueOnce(pending.promise);
    await copy();
    await act(async () => root.unmount());
    await act(async () => { pending.resolve(); await pending.promise; });
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY]]);
    expect(obs.captureError).not.toHaveBeenCalled();
    root = createRoot(host);
});

it("ignores query values and never writes the address, storage or network", async () => {
    await render({ birth: "1987-11-23", reference: "2031-04-09", "age-birth-date": "1987-11-23" });
    expect(birthInput().value).toBe("");
    expect(referenceInput().value).toBe("2026-12-03");
    await calculate("1987-11-23", "2031-04-09");
    await copy();
    await click("Use today");
    await click("Reset");
    expect(setQuery).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    for (const [, payload] of obs.trackEvent.mock.calls) {
        expect(payload).toEqual(IDENTITY);
    }
    expect(obs.logEvent).not.toHaveBeenCalled();
});
