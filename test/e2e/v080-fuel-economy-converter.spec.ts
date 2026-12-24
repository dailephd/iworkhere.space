import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { waitForHydration } from "./support/hydration";

/**
 * v0.8.0: Fuel Economy Converter (fuel-economy-converter) in the real production build.
 * Every expected value is hand-written from the published definitions (international mile 1.609344 km, US liquid
 * gallon 231 cubic inches of 0.0254 m = 3.785411784 L, Imperial gallon 4.54609 L, per NIST Handbook 44 and the UK
 * Weights and Measures Act 1985) and an independent fraction calculation; none is derived from production code.
 * Efficiency (mpg, km/L) and consumption (L/100 km) are reciprocal, and every value must be greater than zero.
 */

const ROUTE = "/tool/fuel-economy-converter";
type Unit = "mpg-us" | "mpg-imp" | "km-l" | "l-100km";
const OPTION = ["Miles per US liquid gallon (mpg US)", "Miles per Imperial gallon (mpg Imperial)", "Kilometres per litre (km/L)", "Litres per 100 kilometres (L/100 km)"];
const NOTE = "Enter a value greater than zero. US and Imperial mpg use different gallons. Higher distance-per-volume efficiency means lower fuel consumption in litres per 100 kilometres.";
const NON_POSITIVE = "Enter a fuel economy value greater than zero.";
const INVALID = "Enter a plain decimal number, such as 2, 0.5 or 1250.";
const RATIONALE = "Use Fuel Economy Converter to compare US or Imperial miles per gallon, kilometres per litre and litres per 100 kilometres.";
const LARGEST = `${"9".repeat(30)}.${"9".repeat(24)}`;

async function open(page: Page): Promise<void> {
    await page.goto(ROUTE);
    await expect(page.getByRole("heading", { level: 1, name: "Fuel Economy Converter" })).toBeVisible();
    await waitForHydration(page);
}
const value = (page: Page) => page.locator("#fuel-economy-result-value");
const notice = (page: Page) => page.locator("#fuel-economy-rounded-notice");
// The copy-failure live region stays mounted while empty; only announced (non-empty) alerts count.
const toolAlert = (page: Page) => page.locator("[data-tool-ui] [role=alert]").filter({ hasText: /\S/ });
const documentOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function convert(page: Page, amount: string, from: Unit, to: Unit): Promise<void> {
    await page.locator("#fuel-economy-from").selectOption(from);
    await page.locator("#fuel-economy-to").selectOption(to);
    await page.locator("#fuel-economy-value").fill(amount);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
}

test("is reached from the Converters category and renders its heading, metadata, note, defaults and four units", async ({ page, request }) => {
    const html = await (await request.get(ROUTE)).text();
    expect(html).toMatch(/id="fuel-economy-value"[^>]*value=""/);
    expect(html).not.toContain('id="fuel-economy-result-value"');

    await page.goto("/category/converter");
    await waitForHydration(page);
    await page.getByRole("main").locator(`a[href="${ROUTE}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Fuel Economy Converter" })).toBeVisible();
    await expect(page).toHaveTitle("Fuel Economy Converter - iworkhere");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Convert US mpg, Imperial mpg, kilometres per litre and litres per 100 kilometres locally in your browser.");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://iworkhere.space${ROUTE}`);

    await expect(page.getByRole("region", { name: "Fuel economy conversion" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Fuel economy result" })).toBeVisible();
    await expect(page.getByLabel("Value", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Value", { exact: true })).toHaveAttribute("type", "text");
    await expect(page.getByLabel("From", { exact: true })).toHaveValue("mpg-us");
    await expect(page.getByLabel("To", { exact: true })).toHaveValue("l-100km");
    for (const select of ["#fuel-economy-from", "#fuel-economy-to"]) await expect(page.locator(`${select} option`)).toHaveText(OPTION);
    for (const id of ["#fuel-economy-convert", "#fuel-economy-swap", "#fuel-economy-reset"]) await expect(page.locator(id)).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy result", exact: true })).toHaveCount(0);
    await expect(page.locator("#fuel-economy-limit")).toHaveText(NOTE);
    await expect(page.getByText("Enter a fuel economy value and select Convert.")).toBeVisible();
    await expect(value(page)).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");
});

test("converts through the reciprocal and linear paths, exactly where the expansion ends and rounded otherwise", async ({ page }) => {
    await open(page);
    // Default pair: 30 US mpg = 112903/14400 L/100 km, which never terminates.
    await page.locator("#fuel-economy-value").fill("30");
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("7.84048611111111111 L/100 km");
    await expect(notice(page)).toHaveText("Rounded to 18 significant digits");
    const line = value(page).locator("xpath=..");
    await expect(line.locator('[aria-hidden="true"]')).toHaveText("≈");
    await expect(line.locator(".sr-only")).toHaveText("approximately");

    for (const [amount, from, to, expected] of [
        ["10", "km-l", "l-100km", "10 L/100 km"],
        ["20", "km-l", "l-100km", "5 L/100 km"],
        ["5", "l-100km", "km-l", "20 km/L"],
        ["2.5", "l-100km", "km-l", "40 km/L"],
        ["30", "km-l", "mpg-us", "70.564375 mpg (US)"],
        ["12.5", "mpg-imp", "mpg-imp", "12.5 mpg (Imperial)"],
        ["0.000000000000000000000001", "l-100km", "km-l", "100000000000000000000000000 km/L"],
    ] as const) {
        await convert(page, amount, from, to);
        await expect(value(page), `${amount} ${from} to ${to}`).toHaveText(expected);
        await expect(notice(page)).toHaveCount(0);
        await expect(toolAlert(page)).toHaveCount(0);
    }
    for (const [amount, from, to, expected] of [
        ["1", "mpg-us", "l-100km", "235.214583333333333 L/100 km"],
        ["1", "mpg-us", "mpg-imp", "1.20094992550485493 mpg (Imperial)"],
        ["8", "l-100km", "mpg-us", "29.4018229166666667 mpg (US)"],
    ] as const) {
        await convert(page, amount, from, to);
        await expect(value(page), `${amount} ${from} to ${to}`).toHaveText(expected);
        await expect(notice(page)).toHaveText("Rounded to 18 significant digits");
    }
});

test("keeps US and Imperial mpg distinct", async ({ page }) => {
    await open(page);
    await convert(page, "25", "mpg-us", "l-100km");
    await expect(value(page)).toHaveText("9.40858333333333333 L/100 km");
    await convert(page, "25", "mpg-imp", "l-100km");
    await expect(value(page)).toHaveText("11.2992374532728863 L/100 km");
});

test("rejects zero, negative zero and negative values in every direction, including same-unit requests, and focuses Value", async ({ page }) => {
    await open(page);
    await convert(page, "30", "mpg-us", "l-100km");
    await expect(value(page)).toHaveText("7.84048611111111111 L/100 km");
    for (const [amount, from, to] of [
        ["0", "mpg-us", "l-100km"],
        ["-0", "l-100km", "km-l"],
        ["+0", "km-l", "mpg-imp"],
        ["-30", "mpg-us", "l-100km"],
        ["-0.000000000000000000000001", "l-100km", "km-l"],
        ["0", "km-l", "km-l"],
        ["-12.5", "l-100km", "l-100km"],
    ] as const) {
        await convert(page, amount, from, to);
        await expect(page.locator("#fuel-economy-value-error"), `${amount} ${from} to ${to}`).toHaveText(NON_POSITIVE);
        await expect(toolAlert(page)).toHaveCount(1);
        await expect(page.locator("#fuel-economy-value")).toHaveAttribute("aria-invalid", "true");
        await expect(page.locator("#fuel-economy-value")).toBeFocused();
        await expect(value(page)).toHaveCount(0);
        await expect(page.locator("#fuel-economy-copy")).toHaveCount(0);
    }
});

test("rejects malformed, missing, oversized and unknown input with a focused, associated error and no stale result", async ({ page }) => {
    await open(page);
    await convert(page, "10", "km-l", "l-100km");
    await expect(value(page)).toHaveText("10 L/100 km");
    for (const [amount, message] of [
        ["1e3", INVALID],
        ["1,5", INVALID],
        ["30 mpg", INVALID],
        ["-.5", INVALID],
        ["", "Enter a fuel economy value."],
        ["1".repeat(31), "Use at most 30 digits before the decimal point and 24 after it."],
    ] as const) {
        await convert(page, amount, "mpg-us", "l-100km");
        await expect(page.locator("#fuel-economy-value-error"), amount).toHaveText(message);
        await expect(page.locator("#fuel-economy-value")).toBeFocused();
        await expect(value(page)).toHaveCount(0);
    }
    // An identity request with malformed input is refused the same way.
    await convert(page, "abc", "km-l", "km-l");
    await expect(page.locator("#fuel-economy-value-error")).toHaveText(INVALID);
    // A unit id outside the list (an altered option in the page, here an unqualified mpg) is refused by the domain.
    await page.locator("#fuel-economy-from option[value=mpg-us]").evaluate(option => { (option as HTMLOptionElement).value = "mpg"; });
    await page.locator("#fuel-economy-from").selectOption("mpg");
    await page.locator("#fuel-economy-value").fill("30");
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(page.locator("#fuel-economy-from-error")).toHaveText("Choose a unit from the list.");
    await expect(page.locator("#fuel-economy-from")).toBeFocused();
    await expect(value(page)).toHaveCount(0);
});

test("Swap keeps the raw input and does not convert, and Reset restores the defaults and focuses Value", async ({ page }) => {
    await open(page);
    await convert(page, " 030.0 ", "mpg-us", "km-l");
    await expect(value(page)).toHaveText("12.7543112229081601 km/L");
    await page.getByRole("button", { name: "Swap units", exact: true }).click();
    await expect(page.locator("#fuel-economy-from")).toHaveValue("km-l");
    await expect(page.locator("#fuel-economy-to")).toHaveValue("mpg-us");
    // The raw entry stays; it is not replaced by the previous result.
    await expect(page.locator("#fuel-economy-value")).toHaveValue(" 030.0 ");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("70.564375 mpg (US)");

    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.locator("#fuel-economy-value")).toHaveValue("");
    await expect(page.locator("#fuel-economy-value")).toBeFocused();
    await expect(page.locator("#fuel-economy-from")).toHaveValue("mpg-us");
    await expect(page.locator("#fuel-economy-to")).toHaveValue("l-100km");
    await expect(value(page)).toHaveCount(0);
    await expect(toolAlert(page)).toHaveCount(0);
});

test("works from the keyboard alone, including Enter", async ({ page }) => {
    await open(page);
    await page.locator("#fuel-economy-value").focus();
    await page.keyboard.type("2");
    await page.keyboard.press("Enter");
    await expect(value(page)).toHaveText("117.607291666666667 L/100 km");
    await page.keyboard.press("Tab");
    await expect(page.locator("#fuel-economy-from")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#fuel-economy-to")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#fuel-economy-convert")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#fuel-economy-swap")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#fuel-economy-from")).toHaveValue("l-100km");
    await expect(value(page)).toHaveCount(0);
});

test("copies the displayed number with an unambiguous unit, including both mpg variants and L/100 km", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page);
    for (const [amount, from, to, expected] of [
        ["30", "km-l", "mpg-us", "70.564375 mpg (US)"],
        ["1", "mpg-us", "mpg-imp", "1.20094992550485493 mpg (Imperial)"],
        ["30", "mpg-us", "l-100km", "7.84048611111111111 L/100 km"],
        ["5", "l-100km", "km-l", "20 km/L"],
    ] as const) {
        await convert(page, amount, from, to);
        await page.locator("#fuel-economy-copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    }
    // A later edit invalidates the copied state.
    await page.locator("#fuel-economy-value").fill("6");
    await expect(page.getByText("Result copied to the clipboard.")).toHaveCount(0);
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
            Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("denied 7.84048611111111111")) } });
        });
        await open(page);
        await convert(page, "30", "mpg-us", "l-100km");
        await page.locator("#fuel-economy-copy").click();
        await expect(toolAlert(page)).toHaveText("Copying failed. Select the result above and copy it manually.");
        await expect(value(page)).toHaveText("7.84048611111111111 L/100 km");
        await expect.poll(() => consoleError.length).toBe(1);
        expect(consoleError[0]).toContain("Clipboard write failed");
        for (const leaked of ["7.84048611111111111", "denied", "mpg-us", "L/100"]) expect(consoleError[0]).not.toContain(leaked);
        expect(pageError).toEqual([]);
    } finally {
        await context.close();
    }
});

for (const viewport of [{ width: 320, height: 844 }, { width: 390, height: 844 }, { width: 1280, height: 720 }, { width: 1440, height: 900 }]) {
    test(`keeps the longest unit labels and long results within ${viewport.width}x${viewport.height} without horizontal overflow`, async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the explicit viewport matrix.");
        await page.setViewportSize(viewport);
        await open(page);
        // The two longest labels are selected while measuring.
        await page.locator("#fuel-economy-from").selectOption("mpg-imp");
        await page.locator("#fuel-economy-to").selectOption("l-100km");
        await expect(page.locator("#fuel-economy-from option:checked")).toHaveText("Miles per Imperial gallon (mpg Imperial)");
        const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
        const [amount, from, to] = [await box("#fuel-economy-value"), await box("#fuel-economy-from"), await box("#fuel-economy-to")];
        if (viewport.width >= 640) {
            expect(Math.abs(amount.y - from.y)).toBeLessThanOrEqual(1);
            expect(Math.abs(from.y - to.y)).toBeLessThanOrEqual(1);
            expect(amount.x + amount.width).toBeLessThanOrEqual(from.x);
            expect(from.x + from.width).toBeLessThanOrEqual(to.x);
        } else {
            expect(amount.y + amount.height).toBeLessThanOrEqual(from.y);
            expect(from.y + from.height).toBeLessThanOrEqual(to.y);
        }
        for (const selector of ["#fuel-economy-value", "#fuel-economy-from", "#fuel-economy-to", "#fuel-economy-convert", "#fuel-economy-swap", "#fuel-economy-reset"]) {
            const one = await box(selector);
            expect(one.height, selector).toBeGreaterThanOrEqual(44);
            expect(one.x, selector).toBeGreaterThanOrEqual(0);
            expect(one.x + one.width, selector).toBeLessThanOrEqual(viewport.width);
        }
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
        // The longest accepted input, shown exactly (30 + 24 digits), must wrap.
        await convert(page, LARGEST, "km-l", "km-l");
        await expect(value(page)).toHaveText(`${LARGEST} km/L`);
        expect((await box("#fuel-economy-result-value")).x + (await box("#fuel-economy-result-value")).width).toBeLessThanOrEqual(viewport.width);
        // A long rounded reciprocal result also wraps.
        await convert(page, "0.000000000000000000000001", "mpg-imp", "l-100km");
        await expect(value(page)).toHaveText("282480936331822159000000000 L/100 km");
        expect((await box("#fuel-economy-result-value")).x + (await box("#fuel-economy-result-value")).width).toBeLessThanOrEqual(viewport.width);
        // Every control stays reachable by scrolling, including Copy below a long result.
        for (const selector of ["#fuel-economy-value", "#fuel-economy-reset", "#fuel-economy-copy"]) {
            await page.locator(selector).scrollIntoViewIfNeeded();
            await expect(page.locator(selector)).toBeInViewport();
        }
        const copyHeight = (await box("#fuel-economy-copy")).height;
        // Chromium can report a 44px box as 43.999969px when subtracting fractional edge coordinates.
        const roundedCopyHeight = Math.round(copyHeight * 10_000) / 10_000;
        expect(roundedCopyHeight).toBeGreaterThanOrEqual(44);
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
    });
}

test("changing the appearance keeps the entered value, units and result", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the theme switch.");
    await open(page);
    await convert(page, "30", "mpg-us", "km-l");
    await expect(value(page)).toHaveText("12.7543112229081601 km/L");
    await page.getByRole("button", { name: "Themes", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Appearance settings" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radio", { name: "One Dark", exact: true }).check();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "onedark");
    await expect(page.locator("#fuel-economy-value")).toHaveValue("30");
    await expect(page.locator("#fuel-economy-to")).toHaveValue("km-l");
    await expect(value(page)).toHaveText("12.7543112229081601 km/L");
});

test("is listed on the homepage and the Converters category, found through search and recommended by the Guide finder", async ({ page }) => {
    await page.goto("/");
    await waitForHydration(page);
    const homeCard = page.getByRole("main").locator(`a[href="${ROUTE}"]`);
    await expect(homeCard).toHaveCount(1);
    await expect(homeCard).toContainText("Fuel Economy Converter");
    await expect(homeCard).toContainText("Convert vehicle fuel efficiency and consumption between US, Imperial and metric units.");

    await page.goto("/category/converter");
    await waitForHydration(page);
    await expect(page.getByRole("main")).toContainText("Convert units of measure and estimate currency conversions using ECB reference rates.");
    await expect(page.getByRole("main")).toContainText("You have a positive fuel efficiency in US or Imperial miles per gallon or kilometres per litre, or a fuel consumption in litres per 100 kilometres.");
    await expect(page.getByRole("main")).not.toContainText("no Mach numbers, pace or fuel economy");
    await expect(page.getByRole("main").locator(`a[href="${ROUTE}"]`).first()).toBeVisible();

    // Search indexes the authored name, slug, tags and description. Each query reaches the Fuel Economy Converter first;
    // other tools may legitimately match a query too, so the list is not required to be exclusive.
    for (const query of ["fuel economy", "mpg", "fuel consumption"]) {
        await page.goto("/discover");
        await waitForHydration(page);
        await page.getByLabel("Search", { exact: true }).fill(query);
        await expect.poll(() => page.locator("main .ds-results li a").first().getAttribute("href"), { message: query }).toBe(ROUTE);
    }
    await page.locator("main .ds-results li a").first().click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));

    await page.goto("/guide");
    await waitForHydration(page);
    const finder = page.locator("[data-guide-finder]");
    await finder.getByRole("button", { name: "Converters", exact: true }).click();
    await expect(finder).toContainText("What do you want to convert?");
    await expect(finder.locator("[data-guide-choice]")).toHaveCount(13);
    await finder.getByRole("button", { name: "Fuel economy or consumption", exact: true }).click();
    await expect(finder).toContainText(RATIONALE);
    await finder.locator(`a[href="${ROUTE}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
});

test("relates the Speed and Volume Converters, and the guide explains efficiency, consumption, gallons and positivity", async ({ page }) => {
    await open(page);
    expect(await page.locator("[data-tool-related] a").evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual(["/tool/speed-converter", "/tool/volume-converter"]);
    for (const heading of ["Convert a fuel economy figure", "Efficiency and consumption", "US and Imperial gallons, defining factors and sources", "Values greater than zero", "Exact arithmetic and rounding", "Input format and privacy"]) {
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
    const main = page.getByRole("main");
    await expect(main).toContainText("10 with From Kilometres per litre (km/L) and To Litres per 100 kilometres (L/100 km) gives 10 L/100 km");
    await expect(main).toContainText("gives about 7.840486 L/100 km");
    await expect(main).toContainText("L/100 km is 100 divided by km/L");
    await expect(main).toContainText("The US liquid gallon is 231 cubic inches, with the inch exactly 0.0254 m, which is exactly 3.785411784 L.");
    await expect(main).toContainText("The Imperial gallon is exactly 4.54609 L.");
    await expect(main).toContainText("not a claim that fuel use cannot be zero");
    await expect(main).toContainText("not saved, placed in the page address or sent to site analytics or diagnostics");

    // The Speed Converter links to the Fuel Economy Converter and says it does not convert fuel economy itself.
    await page.locator('[data-tool-related] a[href="/tool/speed-converter"]').click();
    await expect(page).toHaveURL(/\/tool\/speed-converter$/);
    await expect(page.getByRole("heading", { level: 1, name: "Speed Converter" })).toBeVisible();
    await expect(page.getByRole("main")).toContainText("It does not convert fuel economy either");
    await page.locator(`[data-tool-related] a[href="${ROUTE}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Fuel Economy Converter" })).toBeVisible();
});

test("the current catalog includes Currency Converter", async ({ page, request }) => {
    expect((await request.get(ROUTE)).status()).toBe(200);
    expect((await request.get("/tool/currency-converter")).status()).toBe(200);
    await page.goto("/category/converter");
    await expect(page.getByRole("main").locator('a[href="/tool/currency-converter"]')).toHaveCount(1);
});
