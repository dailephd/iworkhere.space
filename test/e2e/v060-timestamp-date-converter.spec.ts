import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";

/**
 * v0.6.0 B1: Timestamp / Date Converter in the real production build.
 * Browser-local output is asserted under explicit Playwright time zones; Use now runs under a fixed Playwright clock.
 * Appearance checks resolve all thirteen appearances through the stored palette/theme preference, then measure
 * Original Light, Original Dark and One Dark in detail at 1440x900, 390x844 and 320x844.
 */

const ROUTE = "/tool/timestamp-date-converter";
type ResultKey = "utc" | "local" | "seconds" | "milliseconds";

async function open(page: Page): Promise<void> {
    await page.goto(ROUTE);
    await expect(page.getByRole("heading", { level: 1, name: "Timestamp / Date Converter" })).toBeVisible();
    await expect(page.locator("#timestamp-convert")).toBeVisible();
}
const result = (page: Page, key: ResultKey) => page.locator(`#timestamp-result-${key}`);
// The copy-failure live region stays mounted while empty; only announced (non-empty) alerts count.
const toolAlert = (page: Page) => page.locator("[data-tool-ui] [role=alert]").filter({ hasText: /\S/ });

async function convertTimestamp(page: Page, value: string, unit: "seconds" | "milliseconds"): Promise<void> {
    await page.locator("#timestamp-mode").selectOption("timestamp-to-date");
    await page.locator("#timestamp-unit").selectOption(unit);
    await page.locator("#timestamp-input").fill(value);
    await page.locator("#timestamp-convert").click();
    await expect(result(page, "utc")).toBeVisible();
}
async function convertDate(page: Page, date: string, time: string, offset: string): Promise<void> {
    await page.locator("#timestamp-mode").selectOption("date-to-timestamp");
    await page.locator("#timestamp-date").fill(date);
    await page.locator("#timestamp-time").fill(time);
    await page.locator("#timestamp-offset").fill(offset);
    await page.locator("#timestamp-convert").click();
    await expect(result(page, "utc")).toBeVisible();
}
async function expectResult(page: Page, expected: Partial<Record<ResultKey, string>>): Promise<void> {
    for (const [key, text] of Object.entries(expected) as [ResultKey, string][]) await expect(result(page, key)).toHaveText(text);
}

test.describe("UTC browser", () => {
    test.use({ timezoneId: "UTC" });

    test("converts the documented examples in both directions and both units", async ({ page }) => {
        await open(page);
        expect(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toMatch(/^(UTC|Etc\/UTC)$/);
        const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
        await convertTimestamp(page, "1704067200", "seconds");
        await expectResult(page, { utc: "2024-01-01T00:00:00.000Z", local: `2024-01-01 00:00:00.000 UTC+00:00 (${zone})`, seconds: "1704067200", milliseconds: "1704067200000" });
        await convertTimestamp(page, "1704067200000", "milliseconds");
        await expectResult(page, { utc: "2024-01-01T00:00:00.000Z", seconds: "1704067200", milliseconds: "1704067200000" });
        await convertTimestamp(page, "-0.001", "seconds");
        await expectResult(page, { utc: "1969-12-31T23:59:59.999Z", seconds: "-0.001", milliseconds: "-1" });
        await convertTimestamp(page, "-1", "milliseconds");
        await expectResult(page, { utc: "1969-12-31T23:59:59.999Z", seconds: "-0.001", milliseconds: "-1" });
        await convertDate(page, "2024-01-01", "08:00", "+08:00");
        await expectResult(page, { utc: "2024-01-01T00:00:00.000Z", seconds: "1704067200", milliseconds: "1704067200000" });
        // The unit is never inferred from the digit count.
        await convertTimestamp(page, "1704067200", "milliseconds");
        await expectResult(page, { utc: "1970-01-20T17:21:07.200Z", seconds: "1704067.2" });
        expect(new URL(page.url()).search).toBe("");
    });

    test("rejects invalid input on its field, removes the stale result and recovers", async ({ page }) => {
        await open(page);
        await convertTimestamp(page, "1704067200", "seconds");
        await page.locator("#timestamp-input").fill("1.7e9");
        await expect(result(page, "utc")).toHaveCount(0);
        await page.locator("#timestamp-input").press("Enter");
        await expect(toolAlert(page)).toHaveCount(1);
        await expect(page.locator("#timestamp-input")).toHaveAttribute("aria-invalid", "true");
        await expect(page.locator("#timestamp-input")).toBeFocused();
        await expect(page.locator("#timestamp-input")).toHaveAttribute("aria-describedby", /timestamp-input-error/);

        await page.locator("#timestamp-mode").selectOption("date-to-timestamp");
        await expect(toolAlert(page)).toHaveCount(0);
        await page.locator("#timestamp-date").fill("2024-01-01");
        await page.locator("#timestamp-time").fill("08:00");
        for (const [offset, message] of [
            ["-00:00", "-00:00 does not state a known offset. Select Z for UTC."],
            ["+14:01", "UTC offsets range from -14:00 to +14:00."],
        ] as const) {
            await page.locator("#timestamp-offset").fill(offset);
            await page.locator("#timestamp-convert").click();
            await expect(toolAlert(page)).toHaveText(message);
            await expect(page.locator("#timestamp-offset")).toBeFocused();
            await expect(result(page, "utc")).toHaveCount(0);
        }
        await page.locator("#timestamp-date").fill("9999-12-31");
        await page.locator("#timestamp-time").fill("23:00");
        await page.locator("#timestamp-offset").fill("-01:00");
        await page.locator("#timestamp-convert").click();
        await expect(toolAlert(page)).toHaveText("The resulting UTC date must be between 0001-01-01 and 9999-12-31.");
        await page.locator("#timestamp-offset").fill("+01:00");
        await page.locator("#timestamp-convert").click();
        await expectResult(page, { utc: "9999-12-31T22:00:00.000Z" });
        await expect(toolAlert(page)).toHaveCount(0);

        await page.locator("#timestamp-reset").click();
        await expect(page.locator("#timestamp-mode")).toHaveValue("timestamp-to-date");
        await expect(page.locator("#timestamp-input")).toHaveValue("");
        await expect(page.locator("#timestamp-input")).toBeFocused();
        await expect(result(page, "utc")).toHaveCount(0);
    });

    test("copies each displayed value exactly and announces it", async ({ page, context }) => {
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        await open(page);
        await convertTimestamp(page, "-0.001", "seconds");
        for (const [key, label] of [["utc", "UTC / ISO 8601"], ["local", "Browser-local time"], ["seconds", "Unix seconds"], ["milliseconds", "Unix milliseconds"]] as const) {
            const shown = await result(page, key).textContent();
            await page.getByRole("button", { name: `Copy ${label}`, exact: true }).click();
            await expect(page.locator("[data-tool-ui] [role=status]").filter({ hasText: `${label} copied to the clipboard.` })).toBeVisible();
            expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shown);
        }
    });
});

test.describe("America/New_York browser", () => {
    test.use({ timezoneId: "America/New_York" });

    test("shows winter, summer and both repeated 01:30 instants with the offset that applied", async ({ page }) => {
        await open(page);
        expect(await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe("America/New_York");
        await convertTimestamp(page, "1704067200", "seconds");
        await expectResult(page, { utc: "2024-01-01T00:00:00.000Z", local: "2023-12-31 19:00:00.000 UTC-05:00 (America/New_York)" });
        await convertTimestamp(page, "1719792000", "seconds");
        await expectResult(page, { utc: "2024-07-01T00:00:00.000Z", local: "2024-06-30 20:00:00.000 UTC-04:00 (America/New_York)" });
        await convertTimestamp(page, "1730611800", "seconds");
        await expectResult(page, { utc: "2024-11-03T05:30:00.000Z", local: "2024-11-03 01:30:00.000 UTC-04:00 (America/New_York)" });
        await convertTimestamp(page, "1730615400000", "milliseconds");
        await expectResult(page, { utc: "2024-11-03T06:30:00.000Z", local: "2024-11-03 01:30:00.000 UTC-05:00 (America/New_York)" });
        // The same wall-clock time is unambiguous only with the explicit offset; the browser zone never decides it.
        await convertDate(page, "2024-11-03", "01:30", "-04:00");
        await expectResult(page, { utc: "2024-11-03T05:30:00.000Z", seconds: "1730611800" });
        await convertDate(page, "2024-11-03", "01:30", "-05:00");
        await expectResult(page, { utc: "2024-11-03T06:30:00.000Z", seconds: "1730615400" });
    });
});

test.describe("Asia/Kathmandu browser", () => {
    test.use({ timezoneId: "Asia/Kathmandu" });

    test("shows the +05:45 local offset without changing UTC", async ({ page }) => {
        await open(page);
        await convertTimestamp(page, "1704067200", "seconds");
        // ICU may report the zone under its legacy identifier (Asia/Katmandu); the tool shows whatever the runtime reports.
        const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
        expect(zone).toMatch(/^Asia\/Kathmandu$|^Asia\/Katmandu$/);
        await expectResult(page, { utc: "2024-01-01T00:00:00.000Z", local: `2024-01-01 05:45:00.000 UTC+05:45 (${zone})` });
        await convertDate(page, "2024-01-01", "05:45", "+05:45");
        await expectResult(page, { utc: "2024-01-01T00:00:00.000Z", seconds: "1704067200" });
    });
});

test.describe("Europe/Paris browser in 1900", () => {
    test.use({ timezoneId: "Europe/Paris" });

    test("keeps a historical offset with seconds when the runtime supplies one", async ({ page }, testInfo) => {
        await open(page);
        await convertTimestamp(page, "-2208988800", "seconds");
        await expectResult(page, { utc: "1900-01-01T00:00:00.000Z", seconds: "-2208988800", milliseconds: "-2208988800000" });
        const runtime = await page.evaluate(() => {
            const instant = new Date(-2208988800000);
            return [instant.getHours(), instant.getMinutes(), instant.getSeconds()];
        });
        testInfo.annotations.push({ type: "paris-1900-runtime-local", description: runtime.join(":") });
        if (runtime.join(":") === "0:9:21") {
            await expect(result(page, "local")).toHaveText("1900-01-01 00:09:21.000 UTC+00:09:21 (Europe/Paris)");
        } else {
            // The runtime's tz data decides the historical offset; the displayed text must still follow its getters.
            const pad = (value: number) => String(value).padStart(2, "0");
            await expect(result(page, "local")).toContainText(`${pad(runtime[0])}:${pad(runtime[1])}:${pad(runtime[2])}.000`);
            await expect(result(page, "local")).toContainText("(Europe/Paris)");
        }
    });
});

test.describe("Use now under a fixed clock", () => {
    test.use({ timezoneId: "UTC" });

    test("samples the clock once in both modes and both units", async ({ page }) => {
        await page.clock.setFixedTime(new Date("2024-03-10T12:34:56.789Z"));
        await open(page);
        await page.locator("#timestamp-use-now").click();
        await expect(page.locator("#timestamp-input")).toHaveValue("1710074096.789");
        await expectResult(page, { utc: "2024-03-10T12:34:56.789Z", seconds: "1710074096.789", milliseconds: "1710074096789" });
        await page.locator("#timestamp-unit").selectOption("milliseconds");
        await expect(result(page, "utc")).toHaveCount(0);
        await page.locator("#timestamp-use-now").click();
        await expect(page.locator("#timestamp-input")).toHaveValue("1710074096789");
        await expectResult(page, { utc: "2024-03-10T12:34:56.789Z", seconds: "1710074096.789" });
        await page.locator("#timestamp-mode").selectOption("date-to-timestamp");
        await page.locator("#timestamp-use-now").click();
        await expect(page.locator("#timestamp-date")).toHaveValue("2024-03-10");
        await expect(page.locator("#timestamp-time")).toHaveValue("12:34:56.789");
        await expect(page.locator("#timestamp-offset")).toHaveValue("Z");
        await expectResult(page, { utc: "2024-03-10T12:34:56.789Z", milliseconds: "1710074096789" });
        // A fixed clock never advances the displayed result on its own.
        await page.waitForTimeout(1200);
        await expectResult(page, { utc: "2024-03-10T12:34:56.789Z" });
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
            await convertTimestamp(page, "1704067200", "seconds");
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
                for (const selector of ["#timestamp-mode", "#timestamp-input", "#timestamp-unit", "#timestamp-convert", "#timestamp-use-now", "#timestamp-reset"]) {
                    const focus = await focusIndicator(page, selector);
                    if (focus.width < 2 || focus.ratio < 3) failures.push(`focus ${selector} width ${focus.width} ratio ${focus.ratio.toFixed(2)}`);
                }
                // Longest supported values in every result row.
                await convertTimestamp(page, "-62135596800", "seconds");
                await expectResult(page, { utc: "0001-01-01T00:00:00.000Z", milliseconds: "-62135596800000" });
                await check("long-result");
                const copy = page.getByRole("button", { name: "Copy Unix milliseconds", exact: true });
                const focus = await focusIndicator(page, "[data-tool-ui] button[aria-label='Copy Unix milliseconds']");
                if (focus.width < 2 || focus.ratio < 3) failures.push(`focus copy width ${focus.width} ratio ${focus.ratio.toFixed(2)}`);
                await expect(copy).toBeVisible();
                await page.locator("#timestamp-input").fill("99999999999999999999");
                await page.locator("#timestamp-convert").click();
                await expect(toolAlert(page)).toHaveCount(1);
                await check("error");
                await page.locator("#timestamp-mode").selectOption("date-to-timestamp");
                await check("date-mode");
                for (const selector of ["#timestamp-date", "#timestamp-time", "#timestamp-offset"]) {
                    const indicator = await focusIndicator(page, selector);
                    if (indicator.width < 2 || indicator.ratio < 3) failures.push(`focus ${selector} width ${indicator.width} ratio ${indicator.ratio.toFixed(2)}`);
                }
                await testInfo.attach(`${appearanceId}-${viewport.id}-failures`, { body: JSON.stringify(failures, null, 2), contentType: "application/json" });
                expect(failures).toEqual([]);
            });
        }
    }
});
