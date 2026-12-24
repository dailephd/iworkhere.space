/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TimestampDateConverterTool } from "./TimestampDateConverterTool";

const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

const IDENTITY = { toolId: "timestamp-date-converter", slug: "timestamp-date-converter" };
const LOCAL_PATTERN = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3} UTC[+-]\d{2}:\d{2}(:\d{2})? \(.+\)$/;

let host: HTMLDivElement, root: Root;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();
let setItem: ReturnType<typeof vi.spyOn>;

const $ = <T extends Element = HTMLInputElement>(selector: string) => host.querySelector<T>(selector);
const result = (field: string) => $(`#timestamp-result-${field}`)?.textContent ?? null;
const resultSurface = () => $('[aria-label="Conversion result"]')!;
const copyButton = (label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="Copy ${label}"]`);
const button = (name: string) => [...host.querySelectorAll("button")].find(value => value.textContent === name)!;
const fieldAlert = (id: string) => $(`#${id}-error`)?.textContent ?? null;
const statusText = () => resultSurface().querySelector('[role="status"]')!.textContent;
const copyAlertText = () => resultSurface().querySelector('[role="alert"]')!.textContent;

async function type(selector: string, value: string) {
    const element = $(selector)!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { setter.call(element, value); element.dispatchEvent(new Event("input", { bubbles: true })); });
}
async function choose(selector: string, value: string) {
    const element = $<HTMLSelectElement>(selector)!;
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
    await act(async () => { setter.call(element, value); element.dispatchEvent(new Event("change", { bubbles: true })); });
}
async function click(name: string) { await act(async () => button(name).click()); }
async function submitWithEnter() { await act(async () => $<HTMLFormElement>("form")!.requestSubmit()); }
async function copy(label: string) { await act(async () => copyButton(label)!.click()); }

function deferred() {
    let resolve!: () => void, reject!: (error: unknown) => void;
    const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}

async function render(query?: Record<string, string>) {
    await act(async () => root.render(createElement(TimestampDateConverterTool, { toolId: "timestamp-date-converter", query, setQuery })));
}

beforeEach(async () => {
    vi.clearAllMocks(); setItem = vi.spyOn(Storage.prototype, "setItem"); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } }); writeText.mockResolvedValue(undefined);
    host = document.createElement("div"); document.body.append(host); root = createRoot(host);
    await render();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("starts in Timestamp to date with Seconds, empty input, date defaults and no result", async () => {
    expect($<HTMLSelectElement>("#timestamp-mode")!.value).toBe("timestamp-to-date");
    expect($('label[for="timestamp-mode"]')!.textContent!.trim()).toBe("Conversion mode");
    expect($('label[for="timestamp-input"]')!.textContent!.trim()).toBe("Unix timestamp");
    expect($('label[for="timestamp-unit"]')!.textContent!.trim()).toBe("Timestamp unit");
    expect($("#timestamp-input")!.value).toBe("");
    expect($("#timestamp-input")!.type).toBe("text");
    expect($<HTMLSelectElement>("#timestamp-unit")!.value).toBe("seconds");
    expect($("#timestamp-date")).toBeNull();
    expect(result("utc")).toBeNull();
    expect(resultSurface().textContent).toContain("Enter a timestamp or a date, then select Convert.");
    expect(host.querySelectorAll('button[aria-label^="Copy"]')).toHaveLength(0);
    expect(statusText()).toBe(""); expect(copyAlertText()).toBe("");
    expect(obs.trackEvent).not.toHaveBeenCalled();
    await choose("#timestamp-mode", "date-to-timestamp");
    expect($("#timestamp-date")!.value).toBe("");
    expect($("#timestamp-time")!.value).toBe("00:00");
    expect($("#timestamp-offset")!.value).toBe("Z");
    expect([...host.querySelectorAll("label")].map(label => label.textContent!.trim())).toEqual(["Conversion mode", "Date", "Time", "UTC offset"]);
    expect($("#timestamp-input")).toBeNull();
});

it("converts a timestamp only on explicit Convert and reports one identity-only execution", async () => {
    await type("#timestamp-input", "1704067200");
    expect(result("utc")).toBeNull();
    await click("Convert");
    expect(result("utc")).toBe("2024-01-01T00:00:00.000Z");
    expect(result("seconds")).toBe("1704067200");
    expect(result("milliseconds")).toBe("1704067200000");
    expect(result("local")).toMatch(LOCAL_PATTERN);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY]]);
});

it("submits with Enter and converts negative fractional seconds exactly", async () => {
    await type("#timestamp-input", "-0.001");
    await submitWithEnter();
    expect(result("utc")).toBe("1969-12-31T23:59:59.999Z");
    expect(result("seconds")).toBe("-0.001");
    expect(result("milliseconds")).toBe("-1");
});

it("converts a date with an explicit offset to a timestamp", async () => {
    await choose("#timestamp-mode", "date-to-timestamp");
    await type("#timestamp-date", "2024-01-01");
    await type("#timestamp-time", "08:00");
    await type("#timestamp-offset", "+08:00");
    await click("Convert");
    expect(result("utc")).toBe("2024-01-01T00:00:00.000Z");
    expect(result("seconds")).toBe("1704067200");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY]]);
});

it.each([
    ["", "timestamp", "Enter a Unix timestamp to convert."],
    ["1e9", "timestamp", "Enter digits with an optional + or - sign. Seconds allow up to 12 digits and up to 3 decimal places; milliseconds allow up to 15 digits and no decimal point."],
    ["1".repeat(65), "timestamp", "The timestamp field allows at most 64 characters."],
    ["253402300800", "timestamp", "The resulting UTC date must be between 0001-01-01 and 9999-12-31."],
])("rejects timestamp %j with field feedback, focus and no execution event", async (text, _field, message) => {
    await type("#timestamp-input", "0"); await click("Convert");
    expect(result("utc")).not.toBeNull();
    obs.trackEvent.mockClear();
    await type("#timestamp-input", text);
    await click("Convert");
    expect(fieldAlert("timestamp-input")).toBe(message);
    expect($("#timestamp-input")!.getAttribute("aria-invalid")).toBe("true");
    expect($("#timestamp-input")!.getAttribute("aria-describedby")).toBe("timestamp-input-error timestamp-input-hint");
    expect(document.activeElement).toBe($("#timestamp-input"));
    expect(result("utc")).toBeNull();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
    expect(JSON.stringify(obs.captureError.mock.calls)).not.toContain(text || "never-empty");
});

it.each([
    ["2023-02-29", "00:00", "Z", "timestamp-date", "Enter a real calendar date as YYYY-MM-DD, from 0001-01-01 to 9999-12-31."],
    ["", "00:00", "Z", "timestamp-date", "Enter a date to convert."],
    ["2024-01-01", "24:00", "Z", "timestamp-time", "Enter a 24-hour time as HH:mm, HH:mm:ss or HH:mm:ss.SSS, such as 08:00 or 23:59:59.999."],
    ["2024-01-01", "", "Z", "timestamp-time", "Enter a time, such as 00:00."],
    ["2024-01-01", "00:00", "z", "timestamp-offset", "Enter Z for UTC, or a sign with hours and minutes such as +08:00 or -06:00."],
    ["2024-01-01", "00:00", "+14:01", "timestamp-offset", "UTC offsets range from -14:00 to +14:00."],
    ["2024-01-01", "00:00", "-00:00", "timestamp-offset", "-00:00 does not state a known offset. Select Z for UTC."],
    ["2024-01-01", "00:00", "Z".padStart(17, " "), "timestamp-offset", "The UTC offset field allows at most 16 characters."],
    ["9999-12-31", "23:59", "-00:01", "timestamp-date", "The resulting UTC date must be between 0001-01-01 and 9999-12-31."],
])("rejects date %j time %j offset %j at the right field", async (date, time, offset, id, message) => {
    await choose("#timestamp-mode", "date-to-timestamp");
    await type("#timestamp-date", date); await type("#timestamp-time", time); await type("#timestamp-offset", offset);
    await click("Convert");
    expect(fieldAlert(id)).toBe(message);
    expect($(`#${id}`)!.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe($(`#${id}`));
    expect(host.querySelectorAll('p[role="alert"]')).toHaveLength(1);
    expect(result("utc")).toBeNull();
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
});

it("clears a previous result, errors and copy notices on input edits and unit changes", async () => {
    await type("#timestamp-input", "1704067200"); await click("Convert");
    await copy("UTC / ISO 8601");
    expect(statusText()).toBe("UTC / ISO 8601 copied to the clipboard.");
    await type("#timestamp-input", "17040672001");
    expect(result("utc")).toBeNull(); expect(statusText()).toBe("");
    await click("Convert");
    expect(result("utc")).toBe("2509-12-31T00:00:01.000Z"); // independent: new Date(17040672001000).toISOString()
    await choose("#timestamp-unit", "milliseconds");
    expect(result("utc")).toBeNull();
    expect($("#timestamp-input")!.value).toBe("17040672001");
    await click("Convert");
    expect(result("utc")).toBe("1970-07-17T05:31:12.001Z");
    await type("#timestamp-input", "x"); await click("Convert");
    expect(fieldAlert("timestamp-input")).not.toBeNull();
    await type("#timestamp-input", "1");
    expect(fieldAlert("timestamp-input")).toBeNull();
    expect($("#timestamp-input")!.getAttribute("aria-invalid")).toBe("false");
});

it("resets both input sets on mode changes without converting or emitting a mode event", async () => {
    await type("#timestamp-input", "1704067200"); await choose("#timestamp-unit", "milliseconds"); await click("Convert");
    obs.trackEvent.mockClear();
    await choose("#timestamp-mode", "date-to-timestamp");
    expect(result("utc")).toBeNull();
    await type("#timestamp-date", "2024-01-01"); await type("#timestamp-offset", "+01:00");
    await choose("#timestamp-mode", "timestamp-to-date");
    expect($("#timestamp-input")!.value).toBe("");
    expect($<HTMLSelectElement>("#timestamp-unit")!.value).toBe("seconds");
    await choose("#timestamp-mode", "date-to-timestamp");
    expect($("#timestamp-date")!.value).toBe(""); expect($("#timestamp-offset")!.value).toBe("Z");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
});

it("Reset restores every default and focuses the timestamp input", async () => {
    await choose("#timestamp-mode", "date-to-timestamp");
    await type("#timestamp-date", "2024-01-01"); await click("Convert");
    expect(result("utc")).not.toBeNull();
    obs.trackEvent.mockClear();
    await click("Reset");
    expect($<HTMLSelectElement>("#timestamp-mode")!.value).toBe("timestamp-to-date");
    expect($<HTMLSelectElement>("#timestamp-unit")!.value).toBe("seconds");
    expect($("#timestamp-input")!.value).toBe("");
    expect(result("utc")).toBeNull();
    expect(document.activeElement).toBe($("#timestamp-input"));
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
});

/** Clicks Use now while every clock read (including React's own scheduling reads) returns a later instant. */
async function useNowWithAdvancingClock(start: number): Promise<number[]> {
    const sampled: number[] = [];
    await act(async () => {
        let next = start;
        vi.spyOn(Date, "now").mockImplementation(() => { sampled.push(next); return next++; });
        button("Use now").click();
    });
    vi.mocked(Date.now).mockRestore();
    return sampled;
}

it.each(["seconds", "milliseconds"])("Use now in %s populates the input and every result from one sampled instant", async (unit) => {
    await choose("#timestamp-unit", unit);
    const sampled = await useNowWithAdvancingClock(1704067200123);
    const used = Number(result("milliseconds"));
    expect(sampled).toContain(used);
    const secondsText = `${Math.trunc(used / 1000)}.${String(used % 1000).padStart(3, "0")}`.replace(/\.?0+$/, "");
    expect($("#timestamp-input")!.value).toBe(unit === "seconds" ? secondsText : String(used));
    expect(result("seconds")).toBe(secondsText);
    expect(result("utc")).toBe(new Date(used).toISOString());
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY]]);
});

it("Use now in date mode fills UTC date, time with milliseconds and Z from one sampled instant", async () => {
    await choose("#timestamp-mode", "date-to-timestamp");
    await type("#timestamp-offset", "+05:45");
    const sampled = await useNowWithAdvancingClock(-6);
    const used = Number(result("milliseconds"));
    expect(sampled).toContain(used);
    expect(used).toBeLessThan(0);
    const iso = new Date(used).toISOString();
    expect($("#timestamp-date")!.value).toBe(iso.slice(0, 10));
    expect($("#timestamp-time")!.value).toBe(iso.slice(11, 23));
    expect($("#timestamp-date")!.value).toBe("1969-12-31");
    expect($("#timestamp-offset")!.value).toBe("Z");
    expect(result("utc")).toBe(iso);
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([["tool_execution_attempted", IDENTITY], ["tool_execution_succeeded", IDENTITY]]);
});

it("copies exactly each displayed value and reports one identity-only copy event each", async () => {
    await type("#timestamp-input", "-1.234"); await click("Convert");
    obs.trackEvent.mockClear();
    const expected: Array<[string, string]> = [
        ["UTC / ISO 8601", "1969-12-31T23:59:58.766Z"],
        ["Browser-local time", result("local")!],
        ["Unix seconds", "-1.234"],
        ["Unix milliseconds", "-1234"],
    ];
    for (const [label, value] of expected) {
        await copy(label);
        expect(writeText).toHaveBeenLastCalledWith(value);
        expect(statusText()).toBe(`${label} copied to the clipboard.`);
        expect(copyButton(label)!.textContent).toBe("Copied");
    }
    expect(expected[1][1]).toMatch(LOCAL_PATTERN);
    expect(obs.trackEvent.mock.calls).toEqual(expected.map(() => ["tool_result_copied", IDENTITY]));
});

it("shows an unavailable local time without a Copy control while UTC and Unix values remain", async () => {
    vi.spyOn(Date.prototype, "getFullYear").mockReturnValue(0);
    await choose("#timestamp-unit", "milliseconds");
    await type("#timestamp-input", "-62135596800000"); await click("Convert");
    expect(result("local")).toBe("Local time unavailable for this instant");
    expect(copyButton("Browser-local time")).toBeNull();
    expect(result("utc")).toBe("0001-01-01T00:00:00.000Z");
    expect(host.querySelectorAll('button[aria-label^="Copy"]')).toHaveLength(3);
});

it("keeps the result and offers manual selection when the clipboard rejects", async () => {
    writeText.mockRejectedValue(new Error("secret 1704067200 denied"));
    await type("#timestamp-input", "1704067200"); await click("Convert");
    obs.trackEvent.mockClear();
    await copy("Unix seconds");
    expect(copyAlertText()).toBe("Copying failed. Select the value above and copy it manually.");
    expect(result("seconds")).toBe("1704067200");
    expect($("#timestamp-result-seconds")!.className).toContain("select-all");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
    expect(obs.captureError).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(obs.captureError.mock.calls)).not.toContain("1704067200");
    expect((obs.captureError.mock.calls[0][0] as Error).message).toBe("Clipboard write failed");
});

it("ignores a clipboard success that settles after the input changed", async () => {
    const pending = deferred(); writeText.mockReturnValue(pending.promise);
    await type("#timestamp-input", "1"); await click("Convert");
    obs.trackEvent.mockClear();
    await copy("Unix seconds");
    await type("#timestamp-input", "2"); await click("Convert");
    obs.trackEvent.mockClear();
    await act(async () => { pending.resolve(); await pending.promise; });
    expect(statusText()).toBe("");
    expect(copyButton("Unix seconds")!.textContent).toBe("Copy");
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
});

it("ignores a clipboard failure that settles after Reset", async () => {
    const pending = deferred(); writeText.mockReturnValue(pending.promise);
    await type("#timestamp-input", "1"); await click("Convert");
    await copy("Unix seconds");
    await click("Reset");
    await act(async () => { pending.reject(new Error("late")); await pending.promise.catch(() => undefined); });
    expect(copyAlertText()).toBe("");
    expect(obs.captureError).not.toHaveBeenCalled();
});

it("ignores a clipboard completion after unmount", async () => {
    const pending = deferred(); writeText.mockReturnValue(pending.promise);
    await type("#timestamp-input", "1"); await click("Convert");
    obs.trackEvent.mockClear();
    await copy("Unix seconds");
    await act(async () => root.unmount());
    await act(async () => { pending.resolve(); await pending.promise; });
    expect(obs.trackEvent.mock.calls.filter(([event]) => event !== "tool_interacted")).toEqual([]);
    root = createRoot(host);
});

it("ignores supplied query state and never persists, shares or sends input", async () => {
    await act(async () => root.unmount()); root = createRoot(host);
    await render({ timestamp: "1704067200", mode: "date-to-timestamp", unit: "milliseconds" });
    expect($("#timestamp-input")!.value).toBe("");
    expect($<HTMLSelectElement>("#timestamp-mode")!.value).toBe("timestamp-to-date");
    await type("#timestamp-input", "-987654.321"); await click("Convert"); await copy("Unix seconds");
    expect(setQuery).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(obs.logEvent).not.toHaveBeenCalled();
    expect(obs.trackEvent.mock.calls.map(call => call[0])).toEqual(["tool_interacted", "tool_execution_attempted", "tool_execution_succeeded", "tool_result_copied"]);
    expect(obs.trackEvent.mock.calls.every(call => JSON.stringify(call[1]) === JSON.stringify(IDENTITY))).toBe(true);
    expect(obs.trackEvent.mock.calls.some(call => call[0] === "tool_opened")).toBe(false);
});
