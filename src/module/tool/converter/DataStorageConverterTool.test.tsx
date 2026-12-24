/** @vitest-environment jsdom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DataStorageConverterTool } from "./DataStorageConverterTool";

// The real data storage domain module, shared form and clipboard hook are used; only observability is mocked.
const obs = vi.hoisted(() => ({ trackEvent: vi.fn(), captureError: vi.fn(), logEvent: vi.fn() }));
vi.mock("@/module/observability", () => obs);

const IDENTITY = { toolId: "data-storage-converter", slug: "data-storage-converter" };
const UNIT_OPTION = [
    ["bit", "Bit (bit)"], ["B", "Byte (B)"], ["kB", "Kilobyte (kB)"], ["MB", "Megabyte (MB)"], ["GB", "Gigabyte (GB)"],
    ["TB", "Terabyte (TB)"], ["PB", "Petabyte (PB)"], ["KiB", "Kibibyte (KiB)"], ["MiB", "Mebibyte (MiB)"],
    ["GiB", "Gibibyte (GiB)"], ["TiB", "Tebibyte (TiB)"], ["PiB", "Pebibyte (PiB)"],
];
const SMALLEST = "0.000000000000000000000001";
const NEGATIVE_MESSAGE = "A data storage amount cannot be negative. Enter zero or a positive amount.";

let host: HTMLDivElement, root: Root;
const setQuery = vi.fn(), writeText = vi.fn(), fetchMock = vi.fn();
let setItem: ReturnType<typeof vi.spyOn>;

const $ = <T extends Element = HTMLElement>(selector: string) => host.querySelector<T>(selector);
const valueInput = () => $<HTMLInputElement>("#data-storage-value")!;
const fromSelect = () => $<HTMLSelectElement>("#data-storage-from")!;
const toSelect = () => $<HTMLSelectElement>("#data-storage-to")!;
const label = (id: string) => $(`label[for="${id}"]`)?.textContent?.trim();
const result = () => $("#data-storage-result-value")?.textContent ?? null;
const roundedNotice = () => $("#data-storage-rounded-notice")?.textContent ?? null;
const errorText = (id: string) => $(`#${id}-error`)?.textContent ?? null;
const copyButton = () => $<HTMLButtonElement>("#data-storage-copy");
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
async function convertBetween(value: string, from: string, to: string) { await choose(fromSelect(), from); await choose(toSelect(), to); await convert(value); }
function deferred() {
    let resolve!: () => void, reject!: (error: unknown) => void;
    const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}
async function render(query?: Record<string, string>) {
    await act(async () => root.render(createElement(DataStorageConverterTool, { toolId: "data-storage-converter", query, setQuery })));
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
    const html = renderToString(createElement(DataStorageConverterTool, { toolId: "data-storage-converter" }));
    expect(html).toMatch(/id="data-storage-value"[^>]*value=""/);
    expect(html).not.toContain('id="data-storage-result-value"');
    expect(html).not.toContain("Copy result");
});

it("starts blank with gigabytes to gibibytes, visible labels, all twelve units in canonical order and no event", async () => {
    await render();
    expect(valueInput().value).toBe("");
    expect(valueInput().type).toBe("text");
    expect(fromSelect().value).toBe("GB");
    expect(toSelect().value).toBe("GiB");
    expect(["data-storage-value", "data-storage-from", "data-storage-to"].map(label)).toEqual(["Value", "From", "To"]);
    for (const select of [fromSelect(), toSelect()]) {
        // Option values are the exact case-sensitive unit ids; decimal and binary units have distinct full names.
        expect([...select.options].map(option => [option.value, option.textContent])).toEqual(UNIT_OPTION);
    }
    expect(button("Convert").type).toBe("submit");
    expect(button("Swap units").type).toBe("button");
    expect(button("Reset").type).toBe("button");
    expect($("form")!.hasAttribute("novalidate")).toBe(true);
    expect(host.textContent).toContain("1 byte (B) is 8 bits (bit). kB, MB, GB, TB and PB use powers of 1000; KiB, MiB, GiB, TiB and PiB use powers of 1024, so 1 GB is exactly 0.931322574615478515625 GiB.");
    expect(host.textContent).toContain("does not establish measurement accuracy");
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(alertText()).toBe("");
    expect(obs.trackEvent).not.toHaveBeenCalled();
});

it("converts only on Convert and shows the exact result with one identity-only event and no rounding notice", async () => {
    await render();
    await type("1");
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
    await click("Convert");
    expect(result()).toBe("0.931322574615478515625 GiB");
    expect(roundedNotice()).toBeNull();
    expect(host.textContent).not.toContain("approximately");
    expect($("#data-storage-result-value")!.closest('[role="status"]')).not.toBeNull();
    expect(executed()).toEqual([["tool_execution_succeeded", IDENTITY]]);
});

it("converts on form submission, which is what Enter performs, and counts each successful submission", async () => {
    await render();
    await type("2");
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(result()).toBe("1.86264514923095703125 GiB");
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(executed()).toHaveLength(2);
});

it.each([
    ["1", "KiB", "B", "1024 B"],
    ["1", "kB", "B", "1000 B"],
    ["1", "KiB", "kB", "1.024 kB"],
    ["1", "kB", "KiB", "0.9765625 KiB"],
    ["1", "GiB", "GB", "1.073741824 GB"],
    ["0.5", "B", "bit", "4 bit"],
    ["0.125", "B", "bit", "1 bit"],
    ["0.5", "bit", "B", "0.0625 B"],
    ["1", "PiB", "bit", "9007199254740992 bit"],
    ["9007199254740993", "bit", "B", "1125899906842624.125 B"],
])("keeps decimal, binary, fractional and large values exact: %s %s to %s", async (input, from, to, expected) => {
    await render();
    await convertBetween(input, from, to);
    expect(result()).toBe(expected);
    expect(roundedNotice()).toBeNull();
});

it.each([
    ["", "Enter a data storage amount."],
    ["1e3", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
    ["1,5", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
    ["1 GB", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
    ["1".repeat(65), "Use at most 30 digits before the decimal point and 24 after it."],
    ["-1", NEGATIVE_MESSAGE],
    [`-${SMALLEST}`, NEGATIVE_MESSAGE],
])("rejects %j with an associated, focused error and no event", async (input, message) => {
    await render();
    await convert(input);
    expect(errorText("data-storage-value")).toBe(message);
    expect($("#data-storage-value-error")!.getAttribute("role")).toBe("alert");
    expect(valueInput().getAttribute("aria-invalid")).toBe("true");
    expect(valueInput().getAttribute("aria-describedby")).toContain("data-storage-value-error");
    expect(document.activeElement).toBe(valueInput());
    expect(valueInput().value).toBe(input);
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it("accepts negative zero as zero", async () => {
    await render();
    await convert("-0");
    expect(result()).toBe("0 GiB");
    expect(errorText("data-storage-value")).toBeNull();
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
    expect($("#data-storage-general-error")!.textContent).toBe("This browser does not support the exact arithmetic this converter needs.");
    expect(result()).toBeNull();
    expect(executed()).toHaveLength(0);
});

it.each([
    ["the value", () => type("2")],
    ["the From unit", () => choose(fromSelect(), "MiB")],
    ["the To unit", () => choose(toSelect(), "MB")],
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

it.each([["From", fromSelect, "data-storage-from"], ["To", toSelect, "data-storage-to"]] as const)(
    "renders through the shared converter form and rejects a unit outside the case-sensitive list on the %s field",
    async (_name, select, id) => {
        await render();
        expect([...host.querySelectorAll("[aria-label]")].map(element => element.getAttribute("aria-label"))).toEqual(["Data storage conversion", "Data storage result"]);
        await type("1");
        // An id outside the list (here "kb", which no option carries, so the select empties) reaches the domain module, which refuses it.
        await choose(select(), "kb");
        await click("Convert");
        expect(errorText(id)).toBe("Choose a unit from the list.");
        expect(select().getAttribute("aria-invalid")).toBe("true");
        expect(document.activeElement).toBe(select());
        expect(result()).toBeNull();
        expect(executed()).toHaveLength(0);
    },
);

it("clears a field error as soon as the form is edited", async () => {
    await render();
    await convert("-5");
    await type("5");
    expect(errorText("data-storage-value")).toBeNull();
    expect(valueInput().getAttribute("aria-invalid")).toBe("false");
});

it("swaps units, keeps the exact raw amount and does not convert", async () => {
    await render();
    await convert(" +007.50 ");
    await click("Swap units");
    expect(fromSelect().value).toBe("GiB");
    expect(toSelect().value).toBe("GB");
    expect(valueInput().value).toBe(" +007.50 ");
    expect(result()).toBeNull();
    expect(copyButton()).toBeNull();
    expect(executed()).toHaveLength(1);
});

it("resets to the blank default and focuses Value", async () => {
    await render();
    await choose(fromSelect(), "bit");
    await choose(toSelect(), "PiB");
    await convert("-1");
    await click("Reset");
    expect(valueInput().value).toBe("");
    expect(fromSelect().value).toBe("GB");
    expect(toSelect().value).toBe("GiB");
    expect(errorText("data-storage-value")).toBeNull();
    expect(result()).toBeNull();
    expect(document.activeElement).toBe(valueInput());
    expect(executed()).toHaveLength(0);
});

it.each([
    ["1", "KiB", "B", "1024 B"],
    ["1", "PiB", "bit", "9007199254740992 bit"],
    ["1", "GB", "GiB", "0.931322574615478515625 GiB"],
    ["1", "bit", "PiB", "0.00000000000000011102230246251565404236316680908203125 PiB"],
])("copies exactly the number and unit for %s %s to %s", async (input, from, to, expected) => {
    await render();
    await convertBetween(input, from, to);
    await copy();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(expected);
    expect(copied()).toEqual([["tool_result_copied", IDENTITY]]);
    expect(host.textContent).toContain("Result copied to the clipboard.");
});

it("reports a rejected clipboard write without content", async () => {
    writeText.mockRejectedValue(new Error("denied for 1.024 kB"));
    await render();
    await convertBetween("1", "KiB", "kB");
    await copy();
    expect(alertText()).toContain("Copying failed.");
    expect(result()).toBe("1.024 kB");
    expect(copied()).toHaveLength(0);
    expect(obs.captureError).toHaveBeenCalledExactlyOnceWith(new Error("Clipboard write failed"), { toolId: "data-storage-converter", boundary: "DataStorageConverterTool.handleCopy" });
});

it.each(["resolve", "reject"] as const)("ignores a stale clipboard %s after the result changes", async outcome => {
    const pending = deferred();
    writeText.mockReturnValue(pending.promise);
    await render();
    await convert("1");
    await copy();
    await convert("2");
    await act(async () => { if (outcome === "resolve") pending.resolve(); else pending.reject(new Error("late")); });
    expect(result()).toBe("1.86264514923095703125 GiB");
    expect(copyButton()!.textContent).toBe("Copy result");
    expect(host.textContent).not.toContain("Result copied");
    expect(alertText()).toBe("");
    expect(copied()).toHaveLength(0);
    expect(obs.captureError).not.toHaveBeenCalled();
});

it("keeps input, units and result across a theme change and rerender", async () => {
    await render();
    await choose(toSelect(), "MiB");
    await convert("2");
    document.documentElement.dataset.theme = "onedark";
    await render();
    expect(valueInput().value).toBe("2");
    expect(toSelect().value).toBe("MiB");
    expect(result()).toBe("1907.3486328125 MiB");
    delete document.documentElement.dataset.theme;
});

it("wraps the widest exact integer result and the longest exact fraction without a rounding notice", async () => {
    await render();
    await convertBetween(`${"9".repeat(30)}.${"9".repeat(24)}`, "PiB", "bit");
    // (10^30 − 10^−24) × 2^53, written exactly: 46 integer digits.
    expect(result()).toBe("9007199254740991999999999999999999999999999999.999999990992800745259008 bit");
    expect(roundedNotice()).toBeNull();
    expect($("#data-storage-result-value")!.parentElement!.className).toContain("[overflow-wrap:anywhere]");
    await convertBetween(SMALLEST, "bit", "PiB");
    // 10^−24 ÷ 2^53, written exactly: 77 fractional digits.
    expect(result()).toBe("0.00000000000000000000000000000000000000011102230246251565404236316680908203125 PiB");
    expect(roundedNotice()).toBeNull();
});

it("never reads or writes the page query, storage or the network, and sends no values in events", async () => {
    await render({ value: "999", from: "bit", to: "PiB" });
    expect(valueInput().value).toBe("");
    expect(fromSelect().value).toBe("GB");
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
