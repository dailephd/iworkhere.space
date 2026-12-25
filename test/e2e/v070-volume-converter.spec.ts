import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { waitForHydration } from "./support/hydration";

/**
 * v0.7.0 B2: Volume Converter (volume-converter) in the real production build.
 * Every expected value is hand-written from the published reference values; none is derived from production code.
 */

const ROUTE = "/tool/volume-converter";
type Unit = "ml" | "l" | "m3" | "cm3" | "us-fl-oz" | "us-pt" | "us-qt" | "us-gal" | "imp-fl-oz" | "imp-pt" | "imp-qt" | "imp-gal";
const OPTION = [
    "Millilitres (mL)", "Litres (L)", "Cubic metres (m³)", "Cubic centimetres (cm³)",
    "US fluid ounces (US fl oz)", "US liquid pints (US liquid pt)", "US liquid quarts (US liquid qt)", "US liquid gallons (US liquid gal)",
    "Imperial fluid ounces (imp fl oz)", "Imperial pints (imp pt)", "Imperial quarts (imp qt)", "Imperial gallons (imp gal)",
];

async function open(page: Page): Promise<void> {
    await page.goto(ROUTE);
    await expect(page.getByRole("heading", { level: 1, name: "Volume Converter" })).toBeVisible();
    await waitForHydration(page);
}
const value = (page: Page) => page.locator("#volume-result-value");
// The copy-failure live region stays mounted while empty; only announced (non-empty) alerts count.
const toolAlert = (page: Page) => page.locator("[data-tool-ui] [role=alert]").filter({ hasText: /\S/ });
const documentOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function convert(page: Page, amount: string, from: Unit, to: Unit): Promise<void> {
    await page.locator("#volume-from").selectOption(from);
    await page.locator("#volume-to").selectOption(to);
    await page.locator("#volume-value").fill(amount);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
}

test("is reached from the Converters category and renders its heading, metadata and blank labelled controls", async ({ page, request }) => {
    const html = await (await request.get(ROUTE)).text();
    expect(html).toMatch(/id="volume-value"[^>]*value=""/);
    expect(html).not.toContain('id="volume-result-value"');

    await page.goto("/category/converter");
    await waitForHydration(page);
    await page.getByRole("main").locator(`a[href="${ROUTE}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Volume Converter" })).toBeVisible();
    await expect(page).toHaveTitle("Volume Converter - iworkhere");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Convert litres, millilitres, cubic metres and US liquid or Imperial volume units locally in your browser.");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://iworkhere.space${ROUTE}`);

    await expect(page.getByLabel("Value", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Value", { exact: true })).toHaveAttribute("type", "text");
    await expect(page.getByLabel("From", { exact: true })).toHaveValue("l");
    await expect(page.getByLabel("To", { exact: true })).toHaveValue("us-gal");
    for (const select of ["#volume-from", "#volume-to"]) await expect(page.locator(`${select} option`)).toHaveText(OPTION);
    for (const name of ["Convert", "Swap units", "Reset"]) await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy result", exact: true })).toHaveCount(0);
    await expect(page.getByText("1 US liquid gallon is 3.785411784 L and 1 Imperial gallon is 4.54609 L.")).toBeVisible();
    await expect(value(page)).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");
});

test("converts exact values, keeps US liquid and Imperial apart and discloses rounding only for repeating results", async ({ page }) => {
    await open(page);
    const exact: Array<[string, Unit, Unit, string]> = [
        ["1", "us-gal", "l", "3.785411784 L"],
        ["1", "imp-gal", "l", "4.54609 L"],
        ["1", "l", "ml", "1000 mL"],
        ["1", "cm3", "ml", "1 mL"],
        ["1", "m3", "l", "1000 L"],
        ["1", "us-fl-oz", "ml", "29.5735295625 mL"],
        ["1", "imp-fl-oz", "ml", "28.4130625 mL"],
        ["1", "imp-pt", "ml", "568.26125 mL"],
        ["1", "us-gal", "us-fl-oz", "128 US fl oz"],
        ["1", "imp-gal", "imp-fl-oz", "160 imp fl oz"],
        ["5", "us-gal", "l", "18.92705892 L"],
        ["3.785411784", "l", "us-gal", "1 US liquid gal"],
        ["-0", "l", "us-gal", "0 US liquid gal"],
        ["12.5", "imp-qt", "imp-qt", "12.5 imp qt"],
    ];
    for (const [amount, from, to, expected] of exact) {
        await convert(page, amount, from, to);
        await expect(value(page), `${amount} ${from} to ${to}`).toHaveText(expected);
        await expect(page.locator("#volume-rounded-notice")).toHaveCount(0);
    }
    await convert(page, "1", "l", "us-gal");
    await expect(value(page)).toHaveText("0.264172052358148415 US liquid gal");
    await expect(page.locator("#volume-rounded-notice")).toHaveText("Rounded to 18 significant digits");
    await convert(page, "1", "us-gal", "imp-gal");
    await expect(value(page)).toHaveText("0.832674184628988867 imp gal");
});

test("rejects negative and malformed input with a focused, associated error and no stale result", async ({ page }) => {
    await open(page);
    await convert(page, "1", "l", "ml");
    await expect(value(page)).toHaveText("1000 mL");
    const cases: Array<[string, string]> = [
        ["-1", "A volume cannot be negative. Enter zero or a positive amount."],
        ["-0.000000000000000000000001", "A volume cannot be negative. Enter zero or a positive amount."],
        ["", "Enter a volume."],
        ["1e3", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
        ["1,5", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
        ["1".repeat(31), "Use at most 30 digits before the decimal point and 24 after it."],
    ];
    for (const [amount, message] of cases) {
        await convert(page, amount, "l", "us-gal");
        await expect(page.locator("#volume-value-error"), amount).toHaveText(message);
        await expect(toolAlert(page)).toHaveCount(1);
        await expect(page.locator("#volume-value")).toHaveAttribute("aria-invalid", "true");
        await expect(page.locator("#volume-value")).toBeFocused();
        await expect(value(page)).toHaveCount(0);
        await expect(page.locator("#volume-copy")).toHaveCount(0);
    }
});

test("editing invalidates the result, Swap does not convert and Reset restores the defaults", async ({ page }) => {
    await open(page);
    await convert(page, "1", "l", "ml");
    await expect(value(page)).toHaveText("1000 mL");
    await page.locator("#volume-value").fill("2");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("2000 mL");
    await page.locator("#volume-to").selectOption("imp-pt");
    await expect(value(page)).toHaveCount(0);

    await convert(page, "5", "l", "us-gal");
    await page.getByRole("button", { name: "Swap units", exact: true }).click();
    await expect(page.locator("#volume-from")).toHaveValue("us-gal");
    await expect(page.locator("#volume-to")).toHaveValue("l");
    await expect(page.locator("#volume-value")).toHaveValue("5");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("18.92705892 L");

    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.locator("#volume-value")).toHaveValue("");
    await expect(page.locator("#volume-value")).toBeFocused();
    await expect(page.locator("#volume-from")).toHaveValue("l");
    await expect(page.locator("#volume-to")).toHaveValue("us-gal");
    await expect(value(page)).toHaveCount(0);
});

test("works from the keyboard alone, including Enter", async ({ page }) => {
    await open(page);
    await page.locator("#volume-value").focus();
    await page.keyboard.type("2");
    await page.keyboard.press("Enter");
    await expect(value(page)).toHaveText("0.528344104716296831 US liquid gal");
    await page.keyboard.press("Tab");
    await expect(page.locator("#volume-from")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#volume-to")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Convert", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Swap units", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#volume-from")).toHaveValue("us-gal");
    await expect(value(page)).toHaveCount(0);
});

test("copies exactly the displayed number and system-qualified unit symbol", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page);
    for (const [amount, from, to, expected] of [
        ["1", "us-gal", "l", "3.785411784 L"],
        ["1", "imp-gal", "imp-fl-oz", "160 imp fl oz"],
        ["1", "l", "us-gal", "0.264172052358148415 US liquid gal"],
    ] as const) {
        await convert(page, amount, from, to);
        await page.getByRole("button", { name: "Copy result", exact: true }).click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    }
});

for (const viewport of [{ width: 320, height: 844 }, { width: 390, height: 844 }, { width: 1280, height: 720 }, { width: 1440, height: 900 }]) {
    test(`keeps long unit labels and results within ${viewport.width}x${viewport.height} without horizontal overflow`, async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the explicit viewport matrix.");
        await page.setViewportSize(viewport);
        await open(page);
        // The longest labels in each measurement system are selected while measuring.
        await page.locator("#volume-from").selectOption("imp-fl-oz");
        await page.locator("#volume-to").selectOption("us-gal");
        await expect(page.locator("#volume-from option:checked")).toHaveText("Imperial fluid ounces (imp fl oz)");
        await expect(page.locator("#volume-to option:checked")).toHaveText("US liquid gallons (US liquid gal)");
        const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
        const [amount, from, to] = [await box("#volume-value"), await box("#volume-from"), await box("#volume-to")];
        if (viewport.width >= 640) {
            expect(Math.abs(amount.y - from.y)).toBeLessThanOrEqual(1);
            expect(Math.abs(from.y - to.y)).toBeLessThanOrEqual(1);
            expect(amount.x + amount.width).toBeLessThanOrEqual(from.x);
            expect(from.x + from.width).toBeLessThanOrEqual(to.x);
        } else {
            expect(amount.y + amount.height).toBeLessThanOrEqual(from.y);
            expect(from.y + from.height).toBeLessThanOrEqual(to.y);
        }
        for (const selector of ["#volume-value", "#volume-from", "#volume-to", "#volume-convert", "#volume-swap", "#volume-reset"]) {
            const one = await box(selector);
            expect(one.height, selector).toBeGreaterThanOrEqual(44);
            expect(one.x, selector).toBeGreaterThanOrEqual(0);
            expect(one.x + one.width, selector).toBeLessThanOrEqual(viewport.width);
        }
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
        // The longest supported exact input, with a long destination symbol, must wrap rather than widen the page.
        const long = `${"9".repeat(30)}.${"9".repeat(24)}`;
        await convert(page, long, "imp-gal", "imp-fl-oz");
        await expect(value(page)).toHaveText(`15${"9".repeat(31)}.${"9".repeat(21)}84 imp fl oz`);
        const result = await box("#volume-result-value");
        expect(result.x + result.width).toBeLessThanOrEqual(viewport.width);
        expect((await box("#volume-copy")).height).toBeGreaterThanOrEqual(44);
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
    });
}

test("changing the appearance keeps the entered value, units and result", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the theme switch.");
    await open(page);
    await convert(page, "2", "l", "ml");
    await expect(value(page)).toHaveText("2000 mL");
    await page.getByRole("button", { name: "Themes", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Appearance settings" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radio", { name: "One Dark", exact: true }).check();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "onedark");
    await expect(page.locator("#volume-value")).toHaveValue("2");
    await expect(page.locator("#volume-to")).toHaveValue("ml");
    await expect(value(page)).toHaveText("2000 mL");
});

test("is found through search and recommended by the Guide finder", async ({ page }) => {
    for (const query of ["volume", "litre", "gallon"]) {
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
    await finder.getByRole("button", { name: "Volume or liquid capacity", exact: true }).click();
    await expect(finder).toContainText("Converts metric volumes and US liquid or Imperial measures, which differ in size, using exact defining factors; dry and cup measures are not included.");
    await finder.locator(`a[href="${ROUTE}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
});
