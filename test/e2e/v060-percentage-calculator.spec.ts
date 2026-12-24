import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";

/**
 * v0.6.0 B3: Percentage Calculator in the real production build.
 * Every expected value below is exact decimal text from the frozen B3 contract; none is derived from floating point.
 * Appearance checks resolve all thirteen appearances through the stored palette/theme preference, then measure
 * Original Light, Original Dark and One Dark in detail at 1280x720, 1440x900, 390x844 and 320x844.
 */

const ROUTE = "/tool/percentage-calculator";
type Mode = "percent-of" | "part-of-whole" | "percent-change" | "adjust-by-percent" | "percent-difference";

async function open(page: Page): Promise<void> {
    await page.goto(ROUTE);
    await expect(page.getByRole("heading", { level: 1, name: "Percentage Calculator" })).toBeVisible();
    await expect(page.locator("#percentage-calculate")).toBeVisible();
}
// The copy-failure live region stays mounted while empty; only announced (non-empty) alerts count.
const toolAlert = (page: Page) => page.locator("[data-tool-ui] [role=alert]").filter({ hasText: /\S/ });
const value = (page: Page) => page.locator("#percentage-result-value");

async function calculate(page: Page, mode: Mode, a: string, b: string, direction?: "increase" | "decrease"): Promise<void> {
    if (await page.locator("#percentage-mode").inputValue() !== mode) await page.locator("#percentage-mode").selectOption(mode);
    if (direction) await page.locator("#percentage-direction").selectOption(direction);
    await page.locator("#percentage-a").fill(a);
    await page.locator("#percentage-b").fill(b);
    await page.locator("#percentage-calculate").click();
}

test("renders an empty, labelled workspace on the server and hydrates without warnings or address state", async ({ page, request }) => {
    const html = await (await request.get(ROUTE)).text();
    expect(html).toMatch(/id="percentage-a"[^>]*value=""/);
    expect(html).toMatch(/id="percentage-b"[^>]*value=""/);
    expect(html).not.toContain('id="percentage-result-value"');
    const warning: string[] = [];
    page.on("console", message => { if (/hydrat|did not match|server rendered/i.test(message.text())) warning.push(message.text()); });
    page.on("pageerror", error => warning.push(error.message));
    await open(page);
    await expect(page.locator("#percentage-mode")).toHaveValue("percent-of");
    await expect(page.locator("#percentage-mode option")).toHaveText([
        "Percentage of a number", "One number as a percentage of another", "Percentage change",
        "Increase or decrease by a percentage", "Percentage difference",
    ]);
    await expect(page.getByLabel("Calculation type", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Percentage (%)", { exact: true })).toHaveAttribute("inputmode", "text");
    await expect(page.getByLabel("Number", { exact: true })).toHaveAttribute("inputmode", "text");
    await expect(page.locator("#percentage-direction")).toHaveCount(0);
    await expect(page.getByText("General percentage arithmetic, not financial, tax or legal advice.")).toBeVisible();
    expect(new URL(page.url()).search).toBe("");
    expect(warning).toEqual([]);
});

test("calculates the documented example for every calculation type with its formula", async ({ page }) => {
    await open(page);
    const cases: Array<{ mode: Mode; a: string; b: string; direction?: "increase" | "decrease"; expected: string; comparison?: string; formula: string }> = [
        { mode: "percent-of", a: "15", b: "240", expected: "36", formula: "Result = Percentage × Number ÷ 100" },
        { mode: "part-of-whole", a: "45", b: "180", expected: "25%", formula: "Result (%) = 100 × Part ÷ Whole" },
        { mode: "percent-change", a: "80", b: "100", expected: "25%", comparison: "Increase", formula: "Result (%) = 100 × (New value - Original value) ÷ Original value" },
        { mode: "percent-change", a: "100", b: "80", expected: "-20%", comparison: "Decrease", formula: "Result (%) = 100 × (New value - Original value) ÷ Original value" },
        { mode: "percent-change", a: "100", b: "100", expected: "0%", comparison: "No change", formula: "Result (%) = 100 × (New value - Original value) ÷ Original value" },
        { mode: "adjust-by-percent", a: "250", b: "20", direction: "increase", expected: "300", formula: "Result = Original value × (1 + Percentage ÷ 100)" },
        { mode: "adjust-by-percent", a: "250", b: "20", direction: "decrease", expected: "200", formula: "Result = Original value × (1 - Percentage ÷ 100)" },
        { mode: "adjust-by-percent", a: "250", b: "120", direction: "decrease", expected: "-50", formula: "Result = Original value × (1 - Percentage ÷ 100)" },
        { mode: "percent-difference", a: "80", b: "100", expected: "22.222222222222%", formula: "Result (%) = 200 × |First value - Second value| ÷ (First value + Second value)" },
        { mode: "percent-difference", a: "100", b: "80", expected: "22.222222222222%", formula: "Result (%) = 200 × |First value - Second value| ÷ (First value + Second value)" },
    ];
    for (const one of cases) {
        await calculate(page, one.mode, one.a, one.b, one.direction);
        await expect(value(page), `${one.mode} ${one.a} ${one.b}`).toHaveText(one.expected);
        await expect(page.locator("#percentage-formula")).toHaveText(one.formula);
        if (one.comparison) await expect(page.locator("#percentage-result-comparison")).toHaveText(one.comparison);
        else await expect(page.locator("#percentage-result-comparison")).toHaveCount(0);
    }
    // Exact decimal arithmetic: no binary floating-point artefact, and no rounding notice when the result is exact.
    await calculate(page, "percent-of", "0.1", "0.3");
    await expect(value(page)).toHaveText("0.0003");
    await expect(page.locator("#percentage-rounded-notice")).toHaveCount(0);
    // Repeating decimals are rounded once, to 12 places, and say so.
    await calculate(page, "part-of-whole", "1", "3");
    await expect(value(page)).toHaveText("33.333333333333%");
    await expect(page.locator("#percentage-rounded-notice")).toHaveText("Rounded to 12 decimal places");
    // Ties round away from zero; a nonzero remainder that displays as 0 is still flagged.
    await calculate(page, "percent-of", "0.00000000005", "1");
    await expect(value(page)).toHaveText("0.000000000001");
    await calculate(page, "percent-of", "0.000000000001", "0.000000000001");
    await expect(value(page)).toHaveText("0");
    await expect(page.locator("#percentage-rounded-notice")).toBeVisible();
    // Beyond Number.MAX_SAFE_INTEGER the digits stay exact.
    await calculate(page, "percent-of", "900719925474099.9", "1000");
    await expect(value(page)).toHaveText("9007199254740999");
    // The frozen boundary: the largest valid magnitude, 30 integer digits, not rounded.
    await calculate(page, "percent-change", "0.000000000001", "-999999999999999.999999999999");
    await expect(value(page)).toHaveText("-100000000000000000000000000000%");
    await expect(page.locator("#percentage-result-comparison")).toHaveText("Decrease");
    await expect(page.locator("#percentage-rounded-notice")).toHaveCount(0);
});

test("changing the calculation type relabels the fields, shows direction only for adjustments and clears values and result", async ({ page }) => {
    await open(page);
    await calculate(page, "percent-of", "15", "240");
    await expect(value(page)).toHaveText("36");
    const label: Array<[Mode, string, string]> = [
        ["part-of-whole", "Part", "Whole"],
        ["percent-change", "Original value", "New value"],
        ["adjust-by-percent", "Original value", "Percentage (%)"],
        ["percent-difference", "First value", "Second value"],
        ["percent-of", "Percentage (%)", "Number"],
    ];
    for (const [mode, labelA, labelB] of label) {
        await page.locator("#percentage-mode").selectOption(mode);
        await expect(page.locator('label[for="percentage-a"]')).toHaveText(labelA);
        await expect(page.locator('label[for="percentage-b"]')).toHaveText(labelB);
        await expect(page.locator("#percentage-a")).toHaveValue("");
        await expect(page.locator("#percentage-b")).toHaveValue("");
        await expect(value(page)).toHaveCount(0);
        await expect(page.locator("#percentage-direction")).toHaveCount(mode === "adjust-by-percent" ? 1 : 0);
        if (mode === "adjust-by-percent") {
            await expect(page.getByLabel("Adjustment direction", { exact: true })).toHaveValue("increase");
        }
    }
    // Editing a value or the direction removes a stale result.
    await calculate(page, "adjust-by-percent", "250", "20", "decrease");
    await expect(value(page)).toHaveText("200");
    await page.locator("#percentage-direction").selectOption("increase");
    await expect(value(page)).toHaveCount(0);
    await page.locator("#percentage-calculate").click();
    await expect(value(page)).toHaveText("300");
    await page.locator("#percentage-b").fill("21");
    await expect(value(page)).toHaveCount(0);
});

test("validates each field with an associated, focused error and no stale result", async ({ page }) => {
    await open(page);
    const cases: Array<{ mode: Mode; a: string; b: string; direction?: "increase" | "decrease"; field: "a" | "b"; message: string }> = [
        { mode: "percent-of", a: "", b: "240", field: "a", message: "Enter a value for Percentage (%)." },
        { mode: "percent-of", a: "15", b: "   ", field: "b", message: "Enter a value for Number." },
        { mode: "percent-of", a: "1,000", b: "2", field: "a", message: "Enter a plain decimal number, such as 15, -2.5 or .75, without commas, spaces, exponents or a % sign." },
        { mode: "percent-of", a: "15%", b: "2", field: "a", message: "Enter a plain decimal number, such as 15, -2.5 or .75, without commas, spaces, exponents or a % sign." },
        { mode: "percent-of", a: "15", b: "1e3", field: "b", message: "Enter a plain decimal number, such as 15, -2.5 or .75, without commas, spaces, exponents or a % sign." },
        { mode: "percent-of", a: "1234567890123456", b: "2", field: "a", message: "Use at most 15 digits before the decimal point." },
        { mode: "percent-of", a: "0.1234567890123", b: "2", field: "a", message: "Use at most 12 digits after the decimal point." },
        { mode: "percent-of", a: " ".repeat(63) + "15", b: "2", field: "a", message: "Each value allows at most 64 characters." },
        { mode: "part-of-whole", a: "10", b: "0", field: "b", message: "Whole cannot be zero, because the part is divided by it." },
        { mode: "percent-change", a: "0", b: "10", field: "a", message: "Original value cannot be zero. Percentage change needs an original value greater than zero." },
        { mode: "percent-change", a: "-100", b: "-50", field: "a", message: "Original value must be greater than zero. Percentage change from a negative value is not supported." },
        { mode: "adjust-by-percent", a: "-1", b: "20", direction: "increase", field: "a", message: "Original value cannot be negative." },
        { mode: "adjust-by-percent", a: "250", b: "-20", direction: "increase", field: "b", message: "Percentage cannot be negative. Choose Decrease to reduce the value." },
        { mode: "percent-difference", a: "0", b: "0", field: "a", message: "First value and Second value cannot both be zero." },
        { mode: "percent-difference", a: "10", b: "-1", field: "b", message: "Second value cannot be negative." },
    ];
    for (const one of cases) {
        await calculate(page, one.mode, one.a, one.b, one.direction);
        const id = one.field === "a" ? "percentage-a" : "percentage-b";
        await expect(page.locator(`#${id}-error`), one.message).toHaveText(one.message);
        await expect(toolAlert(page)).toHaveCount(1);
        await expect(page.locator(`#${id}`)).toHaveAttribute("aria-invalid", "true");
        await expect(page.locator(`#${id}`)).toHaveAttribute("aria-describedby", `${id}-error ${id}-hint`);
        await expect(page.locator(`#${id}`)).toBeFocused();
        await expect(value(page)).toHaveCount(0);
    }
    // Surrounding spaces inside the 64-character limit are trimmed; Enter submits the form.
    await page.locator("#percentage-mode").selectOption("percent-of");
    await page.locator("#percentage-a").fill("  15  ");
    await page.locator("#percentage-b").fill(" 240 ");
    await page.locator("#percentage-b").press("Enter");
    await expect(value(page)).toHaveText("36");
    await expect(toolAlert(page)).toHaveCount(0);
    await expect(page.locator("#percentage-a")).toHaveAttribute("aria-describedby", "percentage-a-hint");
});

test("accepts signed values typed on the keyboard, with the text keyboard hint in every mode", async ({ page }) => {
    await open(page);
    const operandA = page.locator("#percentage-a");
    const operandB = page.locator("#percentage-b");
    async function typeBoth(a: string, b: string): Promise<void> {
        for (const [field, text] of [[operandA, a], [operandB, b]] as const) {
            await field.click();
            await page.keyboard.press("ControlOrMeta+A");
            await page.keyboard.press("Backspace");
            await page.keyboard.type(text);
            await expect(field).toHaveValue(text);
        }
        await page.keyboard.press("Enter");
    }
    const cases: Array<[Mode, string, string, string]> = [
        ["percent-of", "-10", "100", "-10"],
        ["percent-of", "10", "-100", "-10"],
        ["percent-of", "+10", "+100", "10"],
        ["part-of-whole", "-10", "20", "-50%"],
        ["part-of-whole", "10", "-20", "-50%"],
        ["percent-change", "100", "-50", "-150%"],
    ];
    for (const [mode, a, b, expected] of cases) {
        await page.locator("#percentage-mode").selectOption(mode);
        await typeBoth(a, b);
        await expect(value(page), `${mode} ${a} ${b}`).toHaveText(expected);
    }
    await expect(page.locator("#percentage-result-comparison")).toHaveText("Decrease");
    for (const mode of ["percent-of", "part-of-whole", "percent-change", "adjust-by-percent", "percent-difference"] as const) {
        await page.locator("#percentage-mode").selectOption(mode);
        for (const field of [operandA, operandB]) {
            await expect(field).toHaveAttribute("type", "text");
            await expect(field).toHaveAttribute("inputmode", "text");
            await expect(field).toHaveAccessibleName(/\S/);
        }
    }
    await page.locator("#percentage-mode").selectOption("percent-change");
    await typeBoth("-100", "50");
    await expect(toolAlert(page)).toHaveText("Original value must be greater than zero. Percentage change from a negative value is not supported.");
    await expect(value(page)).toHaveCount(0);
    await page.locator("#percentage-mode").selectOption("percent-of");
    await typeBoth("1e3", "5");
    await expect(toolAlert(page)).toContainText("Enter a plain decimal number");
    await page.setViewportSize({ width: 320, height: 844 });
    await typeBoth("-999999999999999.999999999999", "-999999999999999.999999999999");
    await expect(value(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test("Reset restores the default calculation type, clears everything and focuses the first value", async ({ page }) => {
    await open(page);
    await calculate(page, "adjust-by-percent", "250", "120", "decrease");
    await expect(value(page)).toHaveText("-50");
    await page.locator("#percentage-reset").click();
    await expect(page.locator("#percentage-mode")).toHaveValue("percent-of");
    await expect(page.locator("#percentage-direction")).toHaveCount(0);
    await expect(page.locator("#percentage-a")).toHaveValue("");
    await expect(page.locator("#percentage-b")).toHaveValue("");
    await expect(value(page)).toHaveCount(0);
    await expect(page.locator("#percentage-a")).toBeFocused();
    expect(new URL(page.url()).search).toBe("");
});

test("is fully operable from the keyboard in visual order", async ({ page }) => {
    await open(page);
    await page.locator("#percentage-mode").focus();
    await page.keyboard.press("Tab");
    await expect(page.locator("#percentage-a")).toBeFocused();
    await page.keyboard.type("15");
    await page.keyboard.press("Tab");
    await expect(page.locator("#percentage-b")).toBeFocused();
    await page.keyboard.type("240");
    await page.keyboard.press("Tab");
    await expect(page.locator("#percentage-calculate")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(value(page)).toHaveText("36");
    await page.keyboard.press("Tab");
    await expect(page.locator("#percentage-reset")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#percentage-copy")).toBeFocused();
    // In adjustment mode the direction control sits between the type and the values.
    await page.locator("#percentage-mode").selectOption("adjust-by-percent");
    await page.locator("#percentage-mode").focus();
    await page.keyboard.press("Tab");
    await expect(page.locator("#percentage-direction")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#percentage-a")).toBeFocused();
});

test("copies exactly the displayed value, including the percent sign for percentage results", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.addInitScript(() => {
        const original = navigator.clipboard.writeText.bind(navigator.clipboard);
        Object.assign(window, { writtenClipboard: [] as string[] });
        navigator.clipboard.writeText = (text: string) => {
            (Reflect.get(window, "writtenClipboard") as string[]).push(text);
            return original(text);
        };
    });
    const lastWritten = () => page.evaluate(() => (Reflect.get(window, "writtenClipboard") as string[]).at(-1) ?? "");
    await open(page);
    await calculate(page, "percent-of", "15", "240");
    await page.getByRole("button", { name: "Copy result", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Result copied to the clipboard." })).toBeVisible();
    await expect(page.locator("#percentage-copy")).toHaveText("Copied");
    expect(await lastWritten()).toBe("36");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("36");
    await calculate(page, "part-of-whole", "1", "3");
    // A new result resets the Copied state.
    await expect(page.locator("#percentage-copy")).toHaveText("Copy result");
    await page.locator("#percentage-copy").click();
    await expect(page.locator("#percentage-copy")).toHaveText("Copied");
    expect(await lastWritten()).toBe("33.333333333333%");
});

test("shows a recoverable message when the clipboard rejects the write, with only a fixed content-free diagnostic", async ({ createIsolatedContext }, testInfo) => {
    // Own context: the expected captureError diagnostic is asserted exactly here instead of by the shared fixture.
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    const consoleError: string[] = [];
    const pageError: string[] = [];
    try {
        const page = await context.newPage();
        page.on("console", message => { if (message.type() === "error") consoleError.push(message.text()); });
        page.on("pageerror", error => pageError.push(error.message));
        await page.addInitScript(() => {
            Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("denied 7319.4628")) } });
        });
        await open(page);
        await calculate(page, "percent-change", "7319.4628", "8841.0373");
        await page.getByRole("button", { name: "Copy result", exact: true }).click();
        await expect(toolAlert(page)).toHaveText("Copying failed. Select the result above and copy it manually.");
        await expect(page.getByRole("status").filter({ hasText: /\S/ })).toHaveCount(0);
        await expect(value(page)).toHaveText("20.788062479121%");
        await expect.poll(() => consoleError.length).toBe(1);
        expect(consoleError[0]).toContain("Clipboard write failed");
        for (const leaked of ["7319.4628", "8841.0373", "denied", "20.788062479121"]) expect(consoleError[0]).not.toContain(leaked);
        expect(pageError).toEqual([]);
    } finally {
        await context.close();
    }
});

test("the guide, related link and breadcrumb describe the tool truthfully", async ({ page }) => {
    await open(page);
    await expect(page.locator('nav[aria-label="Breadcrumb"] a[href="/category/math"]')).toHaveText("Math Tools");
    for (const heading of ["How to use", "Five calculation types", "Difference versus change", "Negative values, zero and decreases beyond 100%", "Exact arithmetic and rounding", "Input format and limits", "Copy, Reset and privacy"]) {
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
    expect(await page.locator("[data-tool-related] a").evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual(["/tool/calculator"]);
    await page.locator('[data-tool-related] a[href="/tool/calculator"]').click();
    await expect(page).toHaveURL(/\/tool\/calculator$/);
});

/* ---------- appearances ---------- */
type Rgb = [number, number, number];
interface Appearance { id: string; palette: string; theme: string }
const PALETTE = ["original", "mineral", "oxblood", "signal", "cobalt", "amber"] as const;
const APPEARANCE: Appearance[] = [
    ...PALETTE.flatMap(palette => [
        { id: `${palette}-light`, palette, theme: "light" },
        { id: `${palette}-dark`, palette, theme: "dark" },
    ]),
    { id: "onedark", palette: "onedark", theme: "onedark" },
];
const DETAILED = ["original-light", "original-dark", "onedark"];
const VIEWPORT = [
    { id: "1280x720", width: 1280, height: 720 },
    { id: "1440x900", width: 1440, height: 900 },
    { id: "390x844", width: 390, height: 844 },
    { id: "320x844", width: 320, height: 844 },
] as const;

async function applyAppearance(page: Page, appearance: Appearance): Promise<void> {
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.addInitScript(({ palette, theme }) => {
        localStorage.setItem("palette", JSON.stringify(palette));
        localStorage.setItem("theme", JSON.stringify(theme));
    }, { palette: appearance.palette, theme: appearance.theme });
}
async function openAppearance(page: Page, appearance: Appearance): Promise<void> {
    await open(page);
    await expect(page.locator("html")).toHaveAttribute("data-palette", appearance.palette);
    await expect(page.locator("html")).toHaveAttribute("data-theme", appearance.theme);
}

interface Measured {
    text: { label: string; ratio: number }[];
    boundary: { label: string; ratio: number; fillDistance: number }[];
    tooSmall: { label: string; width: number; height: number }[];
    overflowing: string[];
    documentOverflow: number;
}
/** Measures every visible text-bearing node and control inside the tool workspace. */
async function measureWorkspace(page: Page): Promise<Measured> {
    return page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const context = canvas.getContext("2d", { willReadFrequently: true })!;
        const rgba = (color: string): [number, number, number, number] => {
            context.clearRect(0, 0, 1, 1);
            context.fillStyle = "#000";
            context.fillStyle = color;
            context.fillRect(0, 0, 1, 1);
            const data = context.getImageData(0, 0, 1, 1).data;
            return [data[0], data[1], data[2], data[3] / 255];
        };
        const effectiveBg = (element: Element | null): Rgb => {
            const chain: [number, number, number, number][] = [];
            for (let node = element; node; node = node.parentElement) chain.push(rgba(getComputedStyle(node).backgroundColor));
            let current: Rgb = [255, 255, 255];
            for (let i = chain.length - 1; i >= 0; i--) {
                const top = chain[i];
                current = [0, 1, 2].map(c => Math.round(top[c] * top[3] + current[c] * (1 - top[3]))) as Rgb;
            }
            return current;
        };
        const luminance = (c: Rgb) => {
            const [r, g, b] = c.map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const ratio = (a: Rgb, b: Rgb) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
        const visible = (node: HTMLElement) => {
            const box = node.getBoundingClientRect();
            const style = getComputedStyle(node);
            return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none";
        };
        const labelOf = (node: HTMLElement) => (node.id || node.getAttribute("aria-label") || node.textContent || node.tagName).trim().slice(0, 48);
        const scope = document.querySelector<HTMLElement>("[data-tool-ui]")!;
        const text: Measured["text"] = [];
        for (const node of Array.from(scope.querySelectorAll<HTMLElement>("*"))) {
            if (!visible(node)) continue;
            const ownText = Array.from(node.childNodes).some(child => child.nodeType === Node.TEXT_NODE && child.textContent!.trim() !== "");
            const isControl = node.matches("input, select, textarea");
            if (!ownText && !isControl) continue;
            text.push({ label: labelOf(node), ratio: ratio(rgba(getComputedStyle(node).color).slice(0, 3) as Rgb, effectiveBg(node)) });
        }
        const boundary: Measured["boundary"] = [];
        const tooSmall: Measured["tooSmall"] = [];
        for (const node of Array.from(scope.querySelectorAll<HTMLElement>("input, select, textarea, button"))) {
            if (!visible(node)) continue;
            const box = node.getBoundingClientRect();
            if (box.height < 44 || box.width < 44) tooSmall.push({ label: labelOf(node), width: box.width, height: box.height });
            if (node.matches("input, select, textarea")) {
                const bg = effectiveBg(node);
                const parent = effectiveBg(node.parentElement);
                boundary.push({
                    label: labelOf(node),
                    ratio: ratio(rgba(getComputedStyle(node).borderTopColor).slice(0, 3) as Rgb, parent),
                    fillDistance: Math.hypot(bg[0] - parent[0], bg[1] - parent[1], bg[2] - parent[2]),
                });
            }
        }
        const overflowing: string[] = [];
        const scopeRight = scope.getBoundingClientRect().right;
        for (const node of Array.from(scope.querySelectorAll<HTMLElement>("*"))) {
            if (!visible(node)) continue;
            if (node.getBoundingClientRect().right > scopeRight + 1 || node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).overflowX === "visible" && node.clientWidth > 0 && !node.matches("input, select, textarea")) {
                overflowing.push(`${labelOf(node)} right=${node.getBoundingClientRect().right.toFixed(1)} scope=${scopeRight.toFixed(1)} sw=${node.scrollWidth} cw=${node.clientWidth}`);
            }
        }
        return { text, boundary, tooSmall, overflowing, documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
}

async function focusIndicator(page: Page, selector: string): Promise<{ ratio: number; width: number }> {
    await page.locator(selector).focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(page.locator(selector)).toBeFocused();
    return page.locator(selector).evaluate(node => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const context = canvas.getContext("2d", { willReadFrequently: true })!;
        const rgb = (color: string) => { context.clearRect(0, 0, 1, 1); context.fillStyle = "#000"; context.fillStyle = color; context.fillRect(0, 0, 1, 1); return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3)); };
        const luminance = (c: number[]) => { const [r, g, b] = c.map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        let parentBg = [255, 255, 255];
        for (let current = node.parentElement; current; current = current.parentElement) {
            const background = getComputedStyle(current).backgroundColor;
            if (background !== "rgba(0, 0, 0, 0)" && background !== "transparent") { parentBg = rgb(background); break; }
        }
        const style = getComputedStyle(node);
        const width = style.outlineStyle === "none" ? 0 : parseFloat(style.outlineWidth);
        const [hi, lo] = [luminance(rgb(style.outlineColor)), luminance(parentBg)].sort((x, y) => y - x);
        return { ratio: (hi + 0.05) / (lo + 0.05), width };
    });
}

test.describe("appearances", () => {
    for (const appearance of APPEARANCE) {
        test(`${appearance.id}: renders the tool with legible text and a populated, rounded result`, async ({ page }, testInfo) => {
            test.skip(testInfo.project.name !== "desktop-chromium", "Viewports are set explicitly; one project covers every appearance.");
            await page.setViewportSize({ width: 1440, height: 900 });
            await applyAppearance(page, appearance);
            await openAppearance(page, appearance);
            await calculate(page, "percent-change", "3", "1");
            await expect(value(page)).toHaveText("-66.666666666667%");
            await expect(page.locator("#percentage-rounded-notice")).toBeVisible();
            const measured = await measureWorkspace(page);
            expect(measured.text.filter(one => one.ratio < 4.5), `${appearance.id} text contrast`).toEqual([]);
            expect(measured.documentOverflow, `${appearance.id} document overflow`).toBeLessThanOrEqual(1);
        });
    }

    for (const appearanceId of DETAILED) {
        for (const viewport of VIEWPORT) {
            test(`${appearanceId} at ${viewport.id}: 44 px targets, focus, contrast and containment`, async ({ page }, testInfo) => {
                test.skip(testInfo.project.name !== "desktop-chromium", "Viewports are set explicitly; one project covers the matrix.");
                const appearance = APPEARANCE.find(one => one.id === appearanceId)!;
                await page.setViewportSize({ width: viewport.width, height: viewport.height });
                await applyAppearance(page, appearance);
                await openAppearance(page, appearance);
                const failures: string[] = [];
                const check = async (state: string) => {
                    const measured = await measureWorkspace(page);
                    for (const one of measured.text.filter(item => item.ratio < 4.5)) failures.push(`${state} text ${one.label} ${one.ratio.toFixed(2)}:1`);
                    // Same boundary rule as the sitewide tool-theme acceptance: a 3:1 border or a distinct fill with a visible border.
                    for (const one of measured.boundary.filter(item => !(item.ratio >= 3 || (item.fillDistance >= 12 && item.ratio >= 1.5)))) {
                        failures.push(`${state} boundary ${one.label} ${one.ratio.toFixed(2)}:1 fill ${one.fillDistance.toFixed(0)}`);
                    }
                    for (const one of measured.tooSmall) failures.push(`${state} target ${one.label} ${one.width.toFixed(1)}x${one.height.toFixed(1)}`);
                    for (const one of measured.overflowing) failures.push(`${state} overflow ${one}`);
                    if (measured.documentOverflow > 1) failures.push(`${state} document overflow ${measured.documentOverflow}`);
                };
                await check("initial");
                for (const selector of ["#percentage-mode", "#percentage-a", "#percentage-b", "#percentage-calculate", "#percentage-reset"]) {
                    const focus = await focusIndicator(page, selector);
                    if (focus.width < 2 || focus.ratio < 3) failures.push(`focus ${selector} width ${focus.width} ratio ${focus.ratio.toFixed(2)}`);
                }
                // Adjustment mode adds the direction control.
                await calculate(page, "adjust-by-percent", "999999999999999.999999999999", "999999999999999.999999999999", "increase");
                await expect(value(page)).toHaveText("10000000000000999999999999979.999999999999");
                const directionFocus = await focusIndicator(page, "#percentage-direction");
                if (directionFocus.width < 2 || directionFocus.ratio < 3) failures.push(`focus direction width ${directionFocus.width} ratio ${directionFocus.ratio.toFixed(2)}`);
                await check("long-number");
                // The longest result: 30 integer digits, a percent sign and the comparison.
                await calculate(page, "percent-change", "0.000000000001", "-999999999999999.999999999999");
                await expect(value(page)).toHaveText("-100000000000000000000000000000%");
                await check("long-percent");
                // A long rounded result shows the warning-toned notice.
                await calculate(page, "part-of-whole", "-999999999999999.999999999999", "0.000000000007");
                await expect(value(page)).toHaveText("-14285714285714285714285714271.428571428571%");
                await expect(page.locator("#percentage-rounded-notice")).toBeVisible();
                await check("rounded");
                const copyFocus = await focusIndicator(page, "#percentage-copy");
                if (copyFocus.width < 2 || copyFocus.ratio < 3) failures.push(`focus copy width ${copyFocus.width} ratio ${copyFocus.ratio.toFixed(2)}`);
                await calculate(page, "percent-of", "1,000,000,000,000,000,000,000,000,000,000,000", "2");
                await expect(toolAlert(page)).toHaveCount(1);
                await check("error");
                await testInfo.attach(`${appearanceId}-${viewport.id}-failures`, { body: JSON.stringify(failures, null, 2), contentType: "application/json" });
                expect(failures).toEqual([]);
            });
        }
    }

    test("changing the appearance keeps the calculation type, entered values and result", async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the theme switch.");
        await applyAppearance(page, APPEARANCE.find(one => one.id === "original-light")!);
        await open(page);
        await calculate(page, "percent-difference", "80", "100");
        await expect(value(page)).toHaveText("22.222222222222%");
        await page.getByRole("button", { name: "Themes", exact: true }).click();
        const dialog = page.getByRole("dialog", { name: "Appearance settings" });
        await expect(dialog).toBeVisible();
        await dialog.getByRole("radio", { name: "One Dark", exact: true }).check();
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        await expect(page.locator("html")).toHaveAttribute("data-theme", "onedark");
        await expect(page.locator("#percentage-mode")).toHaveValue("percent-difference");
        await expect(page.locator("#percentage-a")).toHaveValue("80");
        await expect(page.locator("#percentage-b")).toHaveValue("100");
        await expect(value(page)).toHaveText("22.222222222222%");
    });
});
