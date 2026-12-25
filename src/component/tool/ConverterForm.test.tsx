/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi, type Mock } from "vitest";
import { ConverterForm, type ConverterFormProp } from "./ConverterForm";

// Deliberately not a real quantity: the form must render any display-ready input it is given.
const OPTION = [
    { value: "alpha", label: "Alpha units (a)" },
    { value: "beta-long", label: "Beta units with a deliberately very long descriptive name (US liquid long label)" },
    { value: "gamma", label: "Gamma units (g)" },
];

let host: HTMLDivElement, root: Root;
interface Callback {
    onValueChange: Mock<(value: string) => void>;
    onFromChange: Mock<(unit: string) => void>;
    onToChange: Mock<(unit: string) => void>;
    onSubmit: Mock<() => void>;
    onSwap: Mock<() => void>;
    onReset: Mock<() => void>;
    onCopy: Mock<() => void>;
}
let callback: Callback;

const $ = <T extends Element = HTMLElement>(selector: string) => host.querySelector<T>(selector);
const button = (name: string) => [...host.querySelectorAll("button")].find(value => value.textContent === name) ?? null;

function prop(override: Partial<ConverterFormProp> = {}): ConverterFormProp {
    return {
        idPrefix: "sample",
        workLabel: "Sample conversion",
        resultLabel: "Sample result",
        value: "",
        unitOption: OPTION,
        from: "alpha",
        to: "gamma",
        valueError: null,
        fromError: null,
        toError: null,
        generalError: null,
        note: "Sample domain note.",
        emptyResultText: "Enter a sample, choose the units and select Convert.",
        result: null,
        roundedNotice: "Rounded to 18 significant digits",
        copyState: "idle",
        ...callback,
        ...override,
    };
}

async function render(override: Partial<ConverterFormProp> = {}) {
    await act(async () => root.render(createElement(ConverterForm, prop(override))));
}

beforeEach(() => {
    callback = {
        onValueChange: vi.fn<(value: string) => void>(),
        onFromChange: vi.fn<(unit: string) => void>(),
        onToChange: vi.fn<(unit: string) => void>(),
        onSubmit: vi.fn<() => void>(),
        onSwap: vi.fn<() => void>(),
        onReset: vi.fn<() => void>(),
        onCopy: vi.fn<() => void>(),
    };
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
});
afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
});

it("renders visible Value, From and To labels bound to stable control ids", async () => {
    await render();
    const label = [...host.querySelectorAll("label")].map(one => [one.textContent?.trim(), one.getAttribute("for")]);
    expect(label).toEqual([["Value", "sample-value"], ["From", "sample-from"], ["To", "sample-to"]]);
    for (const id of ["sample-value", "sample-from", "sample-to", "sample-limit", "sample-convert", "sample-swap", "sample-reset"]) {
        expect($(`#${id}`), id).not.toBeNull();
    }
    expect($("form")!.hasAttribute("novalidate")).toBe(true);
    expect([...host.querySelectorAll("section, [aria-label]")].map(one => one.getAttribute("aria-label")).filter(Boolean)).toEqual(["Sample conversion", "Sample result"]);
});

it("is controlled: it shows exactly the given value, units and option order, and reports raw edits without changing them", async () => {
    await render({ value: " +007.50 ", from: "beta-long", to: "alpha" });
    expect($<HTMLInputElement>("#sample-value")!.value).toBe(" +007.50 ");
    expect($<HTMLInputElement>("#sample-value")!.type).toBe("text");
    expect($<HTMLSelectElement>("#sample-from")!.value).toBe("beta-long");
    expect($<HTMLSelectElement>("#sample-to")!.value).toBe("alpha");
    for (const id of ["#sample-from", "#sample-to"]) {
        expect([...$<HTMLSelectElement>(id)!.options].map(option => [option.value, option.textContent])).toEqual(OPTION.map(one => [one.value, one.label]));
    }

    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => { setter.call($("#sample-value"), "1e3 "); $("#sample-value")!.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(callback.onValueChange).toHaveBeenCalledExactlyOnceWith("1e3 ");
    // Still controlled: without a new value from the owner the field keeps showing the old one.
    expect($<HTMLInputElement>("#sample-value")!.value).toBe(" +007.50 ");

    const selectSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
    await act(async () => { selectSetter.call($("#sample-from"), "gamma"); $("#sample-from")!.dispatchEvent(new Event("change", { bubbles: true })); });
    await act(async () => { selectSetter.call($("#sample-to"), "beta-long"); $("#sample-to")!.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(callback.onFromChange).toHaveBeenCalledExactlyOnceWith("gamma");
    expect(callback.onToChange).toHaveBeenCalledExactlyOnceWith("beta-long");
});

it("renders long unit labels in full", async () => {
    await render({ from: "beta-long", to: "beta-long" });
    for (const id of ["#sample-from", "#sample-to"]) {
        expect($<HTMLSelectElement>(id)!.selectedOptions[0].textContent).toBe("Beta units with a deliberately very long descriptive name (US liquid long label)");
    }
    expect($("#sample-from")!.parentElement!.className).toContain("min-w-0");
});

it("submits through Convert and form submission (what Enter performs) without navigating, and nothing else submits", async () => {
    await render({ value: "5" });
    expect(button("Convert")!.type).toBe("submit");
    expect(button("Swap units")!.type).toBe("button");
    expect(button("Reset")!.type).toBe("button");
    let defaultPrevented: boolean | null = null;
    $("form")!.addEventListener("submit", event => { queueMicrotask(() => { defaultPrevented = event.defaultPrevented; }); });
    await act(async () => button("Convert")!.click());
    expect(defaultPrevented).toBe(true);
    await act(async () => $<HTMLFormElement>("form")!.requestSubmit());
    expect(callback.onSubmit).toHaveBeenCalledTimes(2);
    expect(callback.onSubmit.mock.calls).toEqual([[], []]);
    await act(async () => button("Swap units")!.click());
    await act(async () => button("Reset")!.click());
    expect(callback.onSwap).toHaveBeenCalledOnce();
    expect(callback.onReset).toHaveBeenCalledOnce();
    expect(callback.onSubmit).toHaveBeenCalledTimes(2);
    expect(callback.onValueChange).not.toHaveBeenCalled();
});

it("offers no copy action and no result without a result, and shows the empty-state text", async () => {
    await render();
    expect(button("Copy result")).toBeNull();
    expect($("#sample-copy")).toBeNull();
    expect($("#sample-result-value")).toBeNull();
    expect(host.textContent).toContain("Enter a sample, choose the units and select Convert.");
    expect([...host.querySelectorAll('[role="alert"]')].map(one => one.textContent).join("")).toBe("");
});

it("shows exactly the given result text, with a copy callback and copy states", async () => {
    // Nothing is parsed, recomputed or reformatted: the text is displayed as given.
    await render({ result: { text: "0001.500 odd unit", rounded: false } });
    expect($("#sample-result-value")!.textContent).toBe("0001.500 odd unit");
    expect($("#sample-result-value")!.closest('[role="status"]')).not.toBeNull();
    expect($("#sample-rounded-notice")).toBeNull();
    expect(host.textContent).not.toContain("approximately");
    await act(async () => $<HTMLButtonElement>("#sample-copy")!.click());
    expect(callback.onCopy).toHaveBeenCalledOnce();
    expect($("#sample-copy")!.textContent).toBe("Copy result");

    await render({ result: { text: "1 a", rounded: false }, copyState: "copied" });
    expect($("#sample-copy")!.textContent).toBe("Copied");
    expect(host.textContent).toContain("Result copied to the clipboard.");

    await render({ result: { text: "1 a", rounded: false }, copyState: "failed" });
    expect($("#sample-copy")!.textContent).toBe("Copy result");
    expect([...host.querySelectorAll('[role="alert"]')].map(one => one.textContent).join("")).toBe("Copying failed. Select the result above and copy it manually.");
});

it("discloses a rounded result with an approximation marker and the given notice", async () => {
    await render({ result: { text: "0.333333333333333333 a", rounded: true }, roundedNotice: "Rounded to 18 significant digits" });
    expect($("#sample-result-value")!.textContent).toBe("0.333333333333333333 a");
    expect($("#sample-rounded-notice")!.textContent).toBe("Rounded to 18 significant digits");
    expect(host.textContent).toContain("approximately");
    expect(host.querySelector('[aria-hidden="true"]')!.textContent).toBe("≈ ");
});

it("wraps a very long result instead of widening the page", async () => {
    const long = `${"9".repeat(48)}.${"9".repeat(100)} US liquid gal`;
    await render({ result: { text: long, rounded: false } });
    expect($("#sample-result-value")!.textContent).toBe(long);
    expect($("#sample-result-value")!.parentElement!.className).toContain("[overflow-wrap:anywhere]");
    expect($("#sample-result-value")!.parentElement!.className).toContain("min-w-0");
});

it("associates field errors with their controls as alerts", async () => {
    await render({ valueError: "Enter a sample.", fromError: "Choose a unit from the list.", toError: "Choose a unit from the list." });
    const input = $<HTMLInputElement>("#sample-value")!;
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe("sample-value-error sample-limit");
    expect($("#sample-value-error")!.getAttribute("role")).toBe("alert");
    expect($("#sample-value-error")!.textContent).toBe("Enter a sample.");
    for (const id of ["sample-from", "sample-to"]) {
        expect($(`#${id}`)!.getAttribute("aria-invalid")).toBe("true");
        expect($(`#${id}`)!.getAttribute("aria-describedby")).toBe(`${id}-error`);
        expect($(`#${id}-error`)!.getAttribute("role")).toBe("alert");
    }
});

it("references the domain note without an error and shows a general error separately", async () => {
    await render({ generalError: "This result is outside the supported range." });
    const input = $<HTMLInputElement>("#sample-value")!;
    expect(input.getAttribute("aria-invalid")).toBe("false");
    expect(input.getAttribute("aria-describedby")).toBe("sample-limit");
    expect($("#sample-limit")!.textContent).toBe("Sample domain note.");
    expect($("#sample-value-error")).toBeNull();
    expect($("#sample-general-error")!.getAttribute("role")).toBe("alert");
    expect($("#sample-general-error")!.textContent).toBe("This result is outside the supported range.");
    expect($("#sample-from")!.hasAttribute("aria-describedby")).toBe(false);
});

it("lets the owner focus any control through its stable id", async () => {
    await render();
    for (const id of ["sample-value", "sample-from", "sample-to"]) {
        document.getElementById(id)!.focus();
        expect(document.activeElement).toBe($(`#${id}`));
    }
});

it("renders the same blank form on the server", () => {
    const html = renderToString(createElement(ConverterForm, prop()));
    expect(html).toMatch(/id="sample-value"[^>]*value=""/);
    expect(html).not.toContain('id="sample-result-value"');
    expect(html).not.toContain("Copy result");
});

it("imports nothing from the module layer and contains no conversion, telemetry, clipboard or persistence code", () => {
    const source = readFileSync(path.join(__dirname, "ConverterForm.tsx"), "utf8");
    const specifier = [...source.matchAll(/from\s+["']([^"']+)["']/g)].map(match => match[1]);
    expect(specifier).toEqual(["react", "./ToolSurface"]);
    for (const forbidden of ["@/module", "BigInt", "Rational", "parseFloat", "Number(", "trackEvent", "logEvent", "captureError", "navigator", "writeText", "localStorage", "sessionStorage", "useState", "useEffect", "useRouter", "searchParams"]) {
        expect(source, forbidden).not.toContain(forbidden);
    }
});

// v0.8.0: the optional result disclaimer. The default sentence is written out here, not read from the component.
const DEFAULT_DISCLAIMER = "Exact mathematical conversion of the entered value does not establish measurement accuracy.";
const disclaimerOf = () => $('[aria-label="Sample result"]')!.lastElementChild!;

it("renders the existing default disclaimer when resultDisclaimer is omitted, with or without a result", async () => {
    await render();
    expect(disclaimerOf().tagName).toBe("P");
    expect(disclaimerOf().textContent).toBe(DEFAULT_DISCLAIMER);
    expect(disclaimerOf().className).toBe("text-xs text-[var(--text-muted)]");
    await render({ result: { text: "0.333333333333333333 a", rounded: true } });
    expect(disclaimerOf().textContent).toBe(DEFAULT_DISCLAIMER);
    expect(host.textContent!.split(DEFAULT_DISCLAIMER).length).toBe(2);
    expect(renderToString(createElement(ConverterForm, prop()))).toContain(DEFAULT_DISCLAIMER);
});

it("renders a supplied resultDisclaimer in the same element, place and style instead of the default", async () => {
    const custom = "A supplied sample disclaimer about approximation.";
    await render({ resultDisclaimer: custom });
    expect(disclaimerOf().tagName).toBe("P");
    expect(disclaimerOf().textContent).toBe(custom);
    expect(disclaimerOf().className).toBe("text-xs text-[var(--text-muted)]");
    expect(disclaimerOf().hasAttribute("role")).toBe(false);
    expect(disclaimerOf().hasAttribute("id")).toBe(false);
    expect(host.textContent).not.toContain(DEFAULT_DISCLAIMER);
    await render({ resultDisclaimer: custom, result: { text: "1 a", rounded: true }, roundedNotice: "A sample notice." });
    expect(disclaimerOf().textContent).toBe(custom);
    // The disclaimer never replaces or alters the rounding disclosure, the result or the copy action.
    expect($("#sample-rounded-notice")!.textContent).toBe("A sample notice.");
    expect($("#sample-result-value")!.textContent).toBe("1 a");
    expect($("#sample-copy")).not.toBeNull();
    expect(renderToString(createElement(ConverterForm, prop({ resultDisclaimer: custom })))).not.toContain(DEFAULT_DISCLAIMER);
});

it("keeps the same result-surface structure whether or not a disclaimer is supplied", async () => {
    await render({ result: { text: "1 a", rounded: true } });
    const defaultShape = [...$('[aria-label="Sample result"]')!.children].map(child => `${child.tagName}.${child.className}`);
    await render({ result: { text: "1 a", rounded: true }, resultDisclaimer: "Other text." });
    const suppliedShape = [...$('[aria-label="Sample result"]')!.children].map(child => `${child.tagName}.${child.className}`);
    expect(suppliedShape).toEqual(defaultShape);
});
