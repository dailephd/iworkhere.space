import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { waitForHydration } from "./support/hydration";

/**
 * v0.7.0 B1: Temperature Converter (temperature-converter) in the real production build.
 * Every expected value is hand-written from the defining relationships; none is derived from production code.
 */

const ROUTE = "/tool/temperature-converter";
type Unit = "c" | "f" | "k";

async function open(page: Page): Promise<void> {
    await page.goto(ROUTE);
    await expect(page.getByRole("heading", { level: 1, name: "Temperature Converter" })).toBeVisible();
    await waitForHydration(page);
}
const value = (page: Page) => page.locator("#temperature-result-value");
// The copy-failure live region stays mounted while empty; only announced (non-empty) alerts count.
const toolAlert = (page: Page) => page.locator("[data-tool-ui] [role=alert]").filter({ hasText: /\S/ });
const documentOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function convert(page: Page, amount: string, from: Unit, to: Unit): Promise<void> {
    await page.locator("#temperature-from").selectOption(from);
    await page.locator("#temperature-to").selectOption(to);
    await page.locator("#temperature-value").fill(amount);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
}

test("is reached from the Converters category and renders its heading, metadata and blank labelled controls", async ({ page, request }) => {
    const html = await (await request.get(ROUTE)).text();
    expect(html).toMatch(/id="temperature-value"[^>]*value=""/);
    expect(html).not.toContain('id="temperature-result-value"');

    await page.goto("/category/converter");
    await waitForHydration(page);
    await page.getByRole("main").locator(`a[href="${ROUTE}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Temperature Converter" })).toBeVisible();
    await expect(page).toHaveTitle("Temperature Converter - iworkhere");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Convert Celsius, Fahrenheit and Kelvin temperatures locally in your browser, with absolute-zero validation.");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://iworkhere.space${ROUTE}`);

    await expect(page.getByLabel("Value", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Value", { exact: true })).toHaveAttribute("type", "text");
    await expect(page.getByLabel("From", { exact: true })).toHaveValue("c");
    await expect(page.getByLabel("To", { exact: true })).toHaveValue("f");
    for (const select of ["#temperature-from", "#temperature-to"]) {
        await expect(page.locator(`${select} option`)).toHaveText(["Celsius (°C)", "Fahrenheit (°F)", "Kelvin (K)"]);
    }
    for (const name of ["Convert", "Swap units", "Reset"]) await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy result", exact: true })).toHaveCount(0);
    await expect(page.getByText("Absolute temperatures cannot be below 0 K, -273.15 °C or -459.67 °F.")).toBeVisible();
    await expect(value(page)).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");
});

test("converts exact values and discloses rounding only for repeating results", async ({ page }) => {
    await open(page);
    const exact: Array<[string, Unit, Unit, string]> = [
        ["0", "c", "f", "32 °F"],
        ["0", "k", "c", "-273.15 °C"],
        ["100", "c", "k", "373.15 K"],
        ["-40", "f", "c", "-40 °C"],
        ["212", "f", "c", "100 °C"],
        ["-459.67", "f", "k", "0 K"],
        ["25", "c", "c", "25 °C"],
    ];
    for (const [amount, from, to, expected] of exact) {
        await convert(page, amount, from, to);
        await expect(value(page), `${amount} ${from} to ${to}`).toHaveText(expected);
        await expect(page.locator("#temperature-rounded-notice")).toHaveCount(0);
    }
    await convert(page, "1", "f", "c");
    await expect(value(page)).toHaveText("-17.2222222222222222 °C");
    await expect(page.locator("#temperature-rounded-notice")).toHaveText("Rounded to 18 significant digits");
});

test("rejects below-absolute-zero and malformed input with a focused, associated error and no stale result", async ({ page }) => {
    await open(page);
    await convert(page, "0", "c", "f");
    await expect(value(page)).toHaveText("32 °F");
    const cases: Array<[string, Unit, string]> = [
        ["-273.16", "c", "That is below absolute zero. Enter a higher temperature."],
        ["-459.68", "f", "That is below absolute zero. Enter a higher temperature."],
        ["-0.000000000000000000000001", "k", "That is below absolute zero. Enter a higher temperature."],
        ["", "c", "Enter a temperature."],
        ["1e3", "c", "Enter a plain decimal number, such as 25, -40 or 98.6."],
        ["1,5", "c", "Enter a plain decimal number, such as 25, -40 or 98.6."],
        ["1".repeat(31), "c", "Use at most 30 digits before the decimal point and 24 after it."],
    ];
    for (const [amount, from, message] of cases) {
        await convert(page, amount, from, "f");
        await expect(page.locator("#temperature-value-error"), amount).toHaveText(message);
        await expect(toolAlert(page)).toHaveCount(1);
        await expect(page.locator("#temperature-value")).toHaveAttribute("aria-invalid", "true");
        await expect(page.locator("#temperature-value")).toBeFocused();
        await expect(value(page)).toHaveCount(0);
        await expect(page.locator("#temperature-copy")).toHaveCount(0);
    }
});

test("editing invalidates the result, Swap does not convert and Reset restores the defaults", async ({ page }) => {
    await open(page);
    await convert(page, "100", "c", "f");
    await expect(value(page)).toHaveText("212 °F");
    await page.locator("#temperature-value").fill("101");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await page.locator("#temperature-to").selectOption("k");
    await expect(value(page)).toHaveCount(0);

    await convert(page, "100", "c", "f");
    await page.getByRole("button", { name: "Swap units", exact: true }).click();
    await expect(page.locator("#temperature-from")).toHaveValue("f");
    await expect(page.locator("#temperature-to")).toHaveValue("c");
    await expect(page.locator("#temperature-value")).toHaveValue("100");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("37.7777777777777778 °C");

    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.locator("#temperature-value")).toHaveValue("");
    await expect(page.locator("#temperature-value")).toBeFocused();
    await expect(page.locator("#temperature-from")).toHaveValue("c");
    await expect(page.locator("#temperature-to")).toHaveValue("f");
    await expect(value(page)).toHaveCount(0);
});

test("works from the keyboard alone, including a minus sign and Enter", async ({ page }) => {
    await open(page);
    await page.locator("#temperature-value").focus();
    await page.keyboard.type("-40");
    await expect(page.locator("#temperature-value")).toHaveValue("-40");
    await page.keyboard.press("Enter");
    await expect(value(page)).toHaveText("-40 °F");
    await page.keyboard.press("Tab");
    await expect(page.locator("#temperature-from")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#temperature-to")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Convert", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Swap units", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#temperature-from")).toHaveValue("f");
    await expect(value(page)).toHaveCount(0);
});

test("copies exactly the displayed number and unit symbol", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page);
    for (const [amount, from, to, expected] of [["0", "c", "f", "32 °F"], ["0", "c", "k", "273.15 K"], ["1", "f", "c", "-17.2222222222222222 °C"]] as const) {
        await convert(page, amount, from, to);
        await page.getByRole("button", { name: "Copy result", exact: true }).click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    }
});

for (const viewport of [{ width: 320, height: 844 }, { width: 390, height: 844 }, { width: 1280, height: 720 }, { width: 1440, height: 900 }]) {
    test(`keeps the controls reachable without horizontal overflow at ${viewport.width}x${viewport.height}`, async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the explicit viewport matrix.");
        await page.setViewportSize(viewport);
        await open(page);
        const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
        const [amount, from, to] = [await box("#temperature-value"), await box("#temperature-from"), await box("#temperature-to")];
        if (viewport.width >= 640) {
            // One aligned control row.
            expect(Math.abs(amount.y - from.y)).toBeLessThanOrEqual(1);
            expect(Math.abs(from.y - to.y)).toBeLessThanOrEqual(1);
            expect(amount.x + amount.width).toBeLessThanOrEqual(from.x);
            expect(from.x + from.width).toBeLessThanOrEqual(to.x);
        } else {
            expect(amount.y + amount.height).toBeLessThanOrEqual(from.y);
            expect(from.y + from.height).toBeLessThanOrEqual(to.y);
        }
        for (const selector of ["#temperature-value", "#temperature-from", "#temperature-to", "#temperature-convert", "#temperature-swap", "#temperature-reset"]) {
            const one = await box(selector);
            expect(one.height, selector).toBeGreaterThanOrEqual(44);
            expect(one.x, selector).toBeGreaterThanOrEqual(0);
            expect(one.x + one.width, selector).toBeLessThanOrEqual(viewport.width);
        }
        // The longest supported exact input and result must wrap rather than widen the page.
        const long = `${"9".repeat(30)}.${"9".repeat(24)}`;
        await convert(page, long, "c", "c");
        await expect(value(page)).toHaveText(`${long} °C`);
        const result = await box("#temperature-result-value");
        expect(result.x + result.width).toBeLessThanOrEqual(viewport.width);
        expect((await box("#temperature-copy")).height).toBeGreaterThanOrEqual(44);
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
    });
}

test("changing the appearance keeps the entered value, units and result", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the theme switch.");
    await open(page);
    await convert(page, "25", "c", "k");
    await expect(value(page)).toHaveText("298.15 K");
    await page.getByRole("button", { name: "Themes", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Appearance settings" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radio", { name: "One Dark", exact: true }).check();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "onedark");
    await expect(page.locator("#temperature-value")).toHaveValue("25");
    await expect(page.locator("#temperature-to")).toHaveValue("k");
    await expect(value(page)).toHaveText("298.15 K");
});

test("is found through search and recommended by the Guide finder", async ({ page }) => {
    for (const query of ["temperature", "celsius", "fahrenheit", "kelvin"]) {
        await page.goto("/discover");
        await waitForHydration(page);
        await page.getByLabel("Search", { exact: true }).fill(query);
        await expect(page.locator("main .ds-results li a").first(), query).toHaveAttribute("href", ROUTE);
    }
    await page.locator("main .ds-results li a").first().click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));

    await page.goto("/guide");
    await waitForHydration(page);
    const finder = page.locator("[data-guide-finder]");
    await finder.getByRole("button", { name: "Converters", exact: true }).click();
    await expect(finder).toContainText("What do you want to convert?");
    await expect(finder.locator("[data-guide-choice]")).toHaveCount(13);
    await finder.getByRole("button", { name: "Temperature", exact: true }).click();
    await expect(finder).toContainText("Converts temperature readings between Celsius, Fahrenheit and Kelvin, not temperature differences.");
    await finder.locator(`a[href="${ROUTE}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
});
