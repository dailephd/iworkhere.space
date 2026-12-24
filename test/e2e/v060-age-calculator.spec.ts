import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";

/**
 * v0.6.0 B2: Age Calculator in the real production build.
 * Browser-local "today" is asserted under explicit Playwright time zones and fixed Playwright clocks; calendar results
 * are time-zone independent. Appearance checks resolve all thirteen appearances through the stored palette/theme
 * preference, then measure Original Light, Original Dark and One Dark in detail at 1440x900, 390x844 and 320x844.
 */

const ROUTE = "/tool/age-calculator";
type ResultKey = "years" | "months" | "days" | "total-months" | "total-weeks" | "total-days" | "next-birthday" | "days-until-birthday";

async function open(page: Page): Promise<void> {
    await page.goto(ROUTE);
    await expect(page.getByRole("heading", { level: 1, name: "Age Calculator" })).toBeVisible();
    await expect(page.locator("#age-calculate")).toBeVisible();
}
const result = (page: Page, key: ResultKey) => page.locator(`#age-result-${key}`);
// The copy-failure live region stays mounted while empty; only announced (non-empty) alerts count.
const toolAlert = (page: Page) => page.locator("[data-tool-ui] [role=alert]").filter({ hasText: /\S/ });

async function calculate(page: Page, birth: string, reference: string): Promise<void> {
    await page.locator("#age-birth-date").fill(birth);
    await page.locator("#age-reference-date").fill(reference);
    await page.locator("#age-calculate").click();
}
async function expectResult(page: Page, expected: Partial<Record<ResultKey, string>>): Promise<void> {
    for (const [key, text] of Object.entries(expected) as [ResultKey, string][]) await expect(result(page, key)).toHaveText(text);
}

test.describe("UTC browser", () => {
    test.use({ timezoneId: "UTC" });

    test("calculates the documented examples, completed periods and the next birthday", async ({ page }) => {
        await open(page);
        await calculate(page, "1990-06-15", "2026-12-03");
        await expect(page.locator("#age-result-heading")).toHaveText("Age on 2026-12-03");
        await expectResult(page, {
            years: "36", months: "5", days: "18", "total-months": "437", "total-weeks": "1902", "total-days": "13320",
            "next-birthday": "2027-06-15", "days-until-birthday": "194",
        });
        await expect(page.locator("#age-birthday-today")).toHaveCount(0);

        // Month ends: the anniversary is clamped from the birth date itself, never chained.
        await calculate(page, "2025-01-31", "2025-02-28");
        await expectResult(page, { years: "0", months: "1", days: "0", "total-days": "28", "total-weeks": "4" });
        await calculate(page, "2025-01-31", "2025-03-31");
        await expectResult(page, { years: "0", months: "2", days: "0" });
        await calculate(page, "2025-01-31", "2025-03-30");
        await expectResult(page, { years: "0", months: "1", days: "30" });

        // Same-day calculation is valid and is a birthday.
        await calculate(page, "2024-05-05", "2024-05-05");
        await expectResult(page, { years: "0", months: "0", days: "0", "total-days": "0", "next-birthday": "2024-05-05", "days-until-birthday": "0" });
        await expect(page.locator("#age-birthday-today")).toHaveText("Birthday today: the selected Age on date, 2024-05-05, is a birthday. It may differ from today's actual date.");

        // Whole range: the next birthday is outside the supported range.
        await calculate(page, "0001-01-01", "9999-12-31");
        await expectResult(page, {
            years: "9998", months: "11", days: "30", "total-days": "3652058",
            "next-birthday": "Next birthday is outside the supported date range.", "days-until-birthday": "Unavailable",
        });
    });

    test("applies the February 29 convention and leap-year elapsed days", async ({ page }) => {
        await open(page);
        await calculate(page, "2020-02-29", "2021-02-28");
        await expectResult(page, { years: "1", months: "0", days: "0", "next-birthday": "2021-02-28", "days-until-birthday": "0" });
        await expect(page.locator("#age-birthday-today")).toBeVisible();
        await calculate(page, "2020-02-29", "2021-03-01");
        await expectResult(page, { years: "1", months: "0", days: "1", "next-birthday": "2022-02-28", "days-until-birthday": "364" });
        await calculate(page, "2020-02-29", "2023-03-01");
        await expectResult(page, { "next-birthday": "2024-02-29", "days-until-birthday": "365" });
        await calculate(page, "2024-02-28", "2024-03-01");
        await expectResult(page, { "total-days": "2", "total-weeks": "0" });
        await calculate(page, "2024-01-01", "2024-01-08");
        await expectResult(page, { "total-days": "7", "total-weeks": "1" });
    });

    test("validates every field with an associated, focused error and clears stale results", async ({ page }) => {
        await open(page);
        await calculate(page, "1990-06-15", "2026-12-03");
        await expect(result(page, "years")).toHaveText("36");

        const cases: Array<{ birth: string; reference: string; field: "birth" | "reference"; message: string }> = [
            { birth: "", reference: "2026-12-03", field: "birth", message: "Enter a date of birth as YYYY-MM-DD." },
            { birth: "1990-06-15", reference: "   ", field: "reference", message: "Enter the Age on date as YYYY-MM-DD, or select Use today." },
            { birth: "2023-02-29", reference: "2026-12-03", field: "birth", message: "Enter a real calendar date as YYYY-MM-DD, from 0001-01-01 to 9999-12-31." },
            { birth: "1990-6-15", reference: "2026-12-03", field: "birth", message: "Enter a real calendar date as YYYY-MM-DD, from 0001-01-01 to 9999-12-31." },
            { birth: "1990-06-15", reference: "0000-12-31", field: "reference", message: "Enter a real calendar date as YYYY-MM-DD, from 0001-01-01 to 9999-12-31." },
            { birth: "1990-06-15", reference: "2026-12-03T00:00", field: "reference", message: "Enter a real calendar date as YYYY-MM-DD, from 0001-01-01 to 9999-12-31." },
            { birth: " ".repeat(30) + "1990", reference: "2026-12-03", field: "birth", message: "Date fields allow at most 32 characters." },
            { birth: "1990-06-15", reference: "1990-06-14", field: "reference", message: "The Age on date must be the same as or later than the date of birth." },
        ];
        for (const one of cases) {
            await calculate(page, one.birth, one.reference);
            const id = one.field === "birth" ? "age-birth-date" : "age-reference-date";
            await expect(page.locator(`#${id}-error`), one.message).toHaveText(one.message);
            await expect(toolAlert(page)).toHaveCount(1);
            await expect(page.locator(`#${id}`)).toHaveAttribute("aria-invalid", "true");
            await expect(page.locator(`#${id}`)).toHaveAttribute("aria-describedby", `${id}-error ${id}-hint`);
            await expect(page.locator(`#${id}`)).toBeFocused();
            await expect(result(page, "years")).toHaveCount(0);
        }
        // Leading and trailing spaces inside the limit are trimmed; Enter submits the form.
        await page.locator("#age-birth-date").fill("  1990-06-15  ");
        await page.locator("#age-reference-date").fill(" 2026-12-03 ");
        await page.locator("#age-reference-date").press("Enter");
        await expectResult(page, { years: "36", months: "5", days: "18" });
        await expect(page.locator("#age-result-heading")).toHaveText("Age on 2026-12-03");
        await expect(toolAlert(page)).toHaveCount(0);
        // Editing either field removes the stale result.
        await page.locator("#age-birth-date").fill("1990-06-16");
        await expect(result(page, "years")).toHaveCount(0);
    });

    test("copies the exact newline-delimited summary without the date of birth", async ({ page, context }) => {
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        // Record the exact string the page writes; the operating system clipboard may rewrite line endings on read.
        await page.addInitScript(() => {
            const original = navigator.clipboard.writeText.bind(navigator.clipboard);
            Object.assign(window, { writtenClipboard: [] as string[] });
            navigator.clipboard.writeText = (value: string) => {
                (Reflect.get(window, "writtenClipboard") as string[]).push(value);
                return original(value);
            };
        });
        const lastWritten = () => page.evaluate(() => (Reflect.get(window, "writtenClipboard") as string[]).at(-1) ?? "");
        await open(page);
        await calculate(page, "1990-06-15", "2026-12-03");
        await page.getByRole("button", { name: "Copy summary", exact: true }).click();
        await expect(page.getByRole("status").filter({ hasText: "Summary copied to the clipboard." })).toBeVisible();
        await expect(page.locator("#age-copy-summary")).toHaveText("Copied");
        const text = await lastWritten();
        // The system clipboard holds the same six lines (line endings may be platform-normalized there).
        expect((await page.evaluate(() => navigator.clipboard.readText())).split(/\r?\n/)).toEqual(text.split("\n"));
        expect(text).toBe([
            "Age on 2026-12-03: 36 years, 5 months, 18 days",
            "Completed months: 437",
            "Completed weeks: 1902",
            "Elapsed days: 13320",
            "Next birthday: 2027-06-15",
            "Days until birthday: 194",
        ].join("\n"));
        expect(text).not.toContain("1990-06-15");
        await calculate(page, "0001-01-01", "9999-12-31");
        await page.getByRole("button", { name: "Copy summary", exact: true }).click();
        await expect(page.locator("#age-copy-summary")).toHaveText("Copied");
        const range = await lastWritten();
        expect(range.split("\n").slice(-2)).toEqual(["Next birthday: Outside supported range", "Days until birthday: Unavailable"]);
    });

    test("shows a recoverable message when the clipboard rejects the write, with only a fixed content-free diagnostic", async ({ createIsolatedContext }, testInfo) => {
        // Own context: the expected captureError diagnostic is asserted exactly here instead of by the shared
        // no-console-error fixture.
        const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL, timezoneId: "UTC" });
        const consoleError: string[] = [];
        const pageError: string[] = [];
        try {
            const page = await context.newPage();
            page.on("console", message => { if (message.type() === "error") consoleError.push(message.text()); });
            page.on("pageerror", error => pageError.push(error.message));
            await page.addInitScript(() => {
                Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("denied 1990-06-15")) } });
            });
            await open(page);
            await calculate(page, "1990-06-15", "2026-12-03");
            await page.getByRole("button", { name: "Copy summary", exact: true }).click();
            await expect(toolAlert(page)).toHaveText("Copying failed. Select the results above and copy them manually.");
            await expect(page.getByRole("status").filter({ hasText: /\S/ })).toHaveCount(0);
            await expect(result(page, "years")).toHaveText("36");
            await expect.poll(() => consoleError.length).toBe(1);
            expect(consoleError[0]).toContain("Clipboard write failed");
            for (const value of ["1990-06-15", "2026-12-03", "denied", "2027-06-15"]) expect(consoleError[0]).not.toContain(value);
            expect(pageError).toEqual([]);
        } finally {
            await context.close();
        }
    });
});

test.describe("server and client first render", () => {
    test.use({ timezoneId: "UTC" });

    test("the server renders an empty Age on date and the client fills browser-local today without hydration warnings", async ({ page, request }) => {
        const html = await (await request.get(ROUTE)).text();
        expect(html).toMatch(/id="age-reference-date"[^>]*value=""/);
        expect(html).toMatch(/id="age-birth-date"[^>]*value=""/);
        expect(html).not.toContain('id="age-result-years"');
        const warning: string[] = [];
        page.on("console", message => { if (/hydrat|did not match|server rendered/i.test(message.text())) warning.push(message.text()); });
        page.on("pageerror", error => warning.push(error.message));
        await page.clock.setFixedTime(new Date("2026-12-03T12:00:00.000Z"));
        await open(page);
        await expect(page.locator("#age-reference-date")).toHaveValue("2026-12-03");
        await expect(page.locator("#age-birth-date")).toHaveValue("");
        await expect(result(page, "years")).toHaveCount(0);
        expect(new URL(page.url()).search).toBe("");
        expect(warning).toEqual([]);
    });
});

for (const [timezoneId, expected] of [["America/New_York", "2026-12-02"], ["Asia/Tokyo", "2026-12-03"]] as const) {
    test.describe(`${timezoneId} browser`, () => {
        test.use({ timezoneId });

        test(`today is the browser-local date ${expected} at 2026-12-03T02:00:00.000Z`, async ({ page }) => {
            await page.clock.setFixedTime(new Date("2026-12-03T02:00:00.000Z"));
            await open(page);
            await expect(page.locator("#age-reference-date")).toHaveValue(expected);
            await page.locator("#age-reference-date").fill("2000-01-01");
            await page.locator("#age-use-today").click();
            await expect(page.locator("#age-reference-date")).toHaveValue(expected);
            // Use today only sets the date; nothing is calculated until Calculate age.
            await expect(result(page, "years")).toHaveCount(0);
            await page.locator("#age-birth-date").fill("2026-12-02");
            await page.locator("#age-calculate").click();
            await expectResult(page, { "total-days": expected === "2026-12-02" ? "0" : "1" });
        });
    });
}

test.describe("midnight and daylight-saving boundaries", () => {
    test.use({ timezoneId: "America/New_York" });

    test("the loaded today snapshot does not follow the clock past local midnight; Use today and Reset resample it", async ({ page }) => {
        // 23:59:59 local on 2026-12-03 in New York.
        await page.clock.setFixedTime(new Date("2026-12-04T04:59:59.000Z"));
        await open(page);
        await expect(page.locator("#age-reference-date")).toHaveValue("2026-12-03");
        await page.locator("#age-birth-date").fill("2026-12-01");
        await page.clock.setFixedTime(new Date("2026-12-04T05:00:01.000Z"));
        await page.waitForTimeout(300);
        await expect(page.locator("#age-reference-date")).toHaveValue("2026-12-03");
        await page.locator("#age-calculate").click();
        await expectResult(page, { "total-days": "2" });
        await page.locator("#age-use-today").click();
        await expect(page.locator("#age-reference-date")).toHaveValue("2026-12-04");
        await page.locator("#age-reference-date").fill("2030-01-01");
        await page.locator("#age-reset").click();
        await expect(page.locator("#age-reference-date")).toHaveValue("2026-12-04");
        await expect(page.locator("#age-birth-date")).toHaveValue("");
        await expect(page.locator("#age-birth-date")).toBeFocused();
    });

    test("daylight-saving transition days resolve to the local calendar date and calendar spans are unaffected", async ({ page }) => {
        // 03:30 EDT on the spring-forward day and 01:30 EST after the fall-back repeat.
        for (const [instant, local] of [["2026-03-08T07:30:00.000Z", "2026-03-08"], ["2026-11-01T06:30:00.000Z", "2026-11-01"]] as const) {
            await page.clock.setFixedTime(new Date(instant));
            await open(page);
            await expect(page.locator("#age-reference-date")).toHaveValue(local);
        }
        await calculate(page, "2026-03-01", "2026-03-15");
        await expectResult(page, { "total-days": "14", "total-weeks": "2", days: "14" });
        await calculate(page, "2026-10-25", "2026-11-08");
        await expectResult(page, { "total-days": "14", "total-weeks": "2" });
    });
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
            const value = getComputedStyle(current).backgroundColor;
            if (value !== "rgba(0, 0, 0, 0)" && value !== "transparent") { parentBg = rgb(value); break; }
        }
        const style = getComputedStyle(node);
        const width = style.outlineStyle === "none" ? 0 : parseFloat(style.outlineWidth);
        const [hi, lo] = [luminance(rgb(style.outlineColor)), luminance(parentBg)].sort((x, y) => y - x);
        return { ratio: (hi + 0.05) / (lo + 0.05), width };
    });
}

test.describe("appearances", () => {
    test.use({ timezoneId: "UTC" });

    for (const appearance of APPEARANCE) {
        test(`${appearance.id}: renders the tool with legible text and a populated result`, async ({ page }, testInfo) => {
            test.skip(testInfo.project.name !== "desktop-chromium", "Viewports are set explicitly; one project covers every appearance.");
            await page.setViewportSize({ width: 1440, height: 900 });
            await applyAppearance(page, appearance);
            await openAppearance(page, appearance);
            await calculate(page, "2020-02-29", "2021-02-28");
            await expect(page.locator("#age-birthday-today")).toBeVisible();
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
                for (const selector of ["#age-birth-date", "#age-reference-date", "#age-calculate", "#age-use-today", "#age-reset"]) {
                    const focus = await focusIndicator(page, selector);
                    if (focus.width < 2 || focus.ratio < 3) failures.push(`focus ${selector} width ${focus.width} ratio ${focus.ratio.toFixed(2)}`);
                }
                // Longest supported values in every result row, including the out-of-range birthday message.
                await calculate(page, "0001-01-01", "9999-12-31");
                await expectResult(page, { years: "9998", "total-days": "3652058" });
                await check("long-result");
                await calculate(page, "2020-02-29", "2021-02-28");
                await expect(page.locator("#age-birthday-today")).toBeVisible();
                await check("birthday-today");
                const copyFocus = await focusIndicator(page, "#age-copy-summary");
                if (copyFocus.width < 2 || copyFocus.ratio < 3) failures.push(`focus copy width ${copyFocus.width} ratio ${copyFocus.ratio.toFixed(2)}`);
                await calculate(page, " ".repeat(40), "2026-12-03");
                await expect(toolAlert(page)).toHaveCount(1);
                await check("error");
                await testInfo.attach(`${appearanceId}-${viewport.id}-failures`, { body: JSON.stringify(failures, null, 2), contentType: "application/json" });
                expect(failures).toEqual([]);
            });
        }
    }

    test("changing the appearance keeps the entered dates and the result", async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the theme switch.");
        await applyAppearance(page, APPEARANCE.find(one => one.id === "original-light")!);
        await open(page);
        await calculate(page, "1990-06-15", "2026-12-03");
        await expect(result(page, "years")).toHaveText("36");
        await page.getByRole("button", { name: "Themes", exact: true }).click();
        const dialog = page.getByRole("dialog", { name: "Appearance settings" });
        await expect(dialog).toBeVisible();
        await dialog.getByRole("radio", { name: "One Dark", exact: true }).check();
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        await expect(page.locator("html")).toHaveAttribute("data-theme", "onedark");
        await expect(page.locator("#age-birth-date")).toHaveValue("1990-06-15");
        await expect(page.locator("#age-reference-date")).toHaveValue("2026-12-03");
        await expectResult(page, { years: "36", months: "5", days: "18" });
    });
});
