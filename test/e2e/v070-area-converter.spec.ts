import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { waitForHydration } from "./support/hydration";

/**
 * v0.7.0 B2: Area Converter (area-converter) in the real production build.
 * Every expected value is hand-written from the published reference values; none is derived from production code.
 */

const ROUTE = "/tool/area-converter";
type Unit = "mm2" | "cm2" | "m2" | "km2" | "ha" | "in2" | "ft2" | "yd2" | "acre" | "mi2";
const OPTION = [
    "Square millimetres (mm²)", "Square centimetres (cm²)", "Square metres (m²)", "Square kilometres (km²)", "Hectares (ha)",
    "Square inches (in²)", "Square feet (ft²)", "Square yards (yd²)", "International acres (ac)", "Square miles (mi²)",
];

async function open(page: Page): Promise<void> {
    await page.goto(ROUTE);
    await expect(page.getByRole("heading", { level: 1, name: "Area Converter" })).toBeVisible();
    await waitForHydration(page);
}
const value = (page: Page) => page.locator("#area-result-value");
// The copy-failure live region stays mounted while empty; only announced (non-empty) alerts count.
const toolAlert = (page: Page) => page.locator("[data-tool-ui] [role=alert]").filter({ hasText: /\S/ });
const documentOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function convert(page: Page, amount: string, from: Unit, to: Unit): Promise<void> {
    await page.locator("#area-from").selectOption(from);
    await page.locator("#area-to").selectOption(to);
    await page.locator("#area-value").fill(amount);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
}

test("is reached from the Converters category and renders its heading, metadata and blank labelled controls", async ({ page, request }) => {
    const html = await (await request.get(ROUTE)).text();
    expect(html).toMatch(/id="area-value"[^>]*value=""/);
    expect(html).not.toContain('id="area-result-value"');

    await page.goto("/category/converter");
    await waitForHydration(page);
    await page.getByRole("main").locator(`a[href="${ROUTE}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Area Converter" })).toBeVisible();
    await expect(page).toHaveTitle("Area Converter - iworkhere");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Convert square metres, square feet, hectares, international acres and other supported area units locally in your browser.");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://iworkhere.space${ROUTE}`);

    await expect(page.getByLabel("Value", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Value", { exact: true })).toHaveAttribute("type", "text");
    await expect(page.getByLabel("From", { exact: true })).toHaveValue("m2");
    await expect(page.getByLabel("To", { exact: true })).toHaveValue("ft2");
    for (const select of ["#area-from", "#area-to"]) await expect(page.locator(`${select} option`)).toHaveText(OPTION);
    for (const name of ["Convert", "Swap units", "Reset"]) await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy result", exact: true })).toHaveCount(0);
    await expect(page.getByText("Acres are international acres: 1 acre is 43,560 square feet, or 4,046.8564224 m².")).toBeVisible();
    await expect(value(page)).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");
});

test("converts exact values by squared length factors and discloses rounding only for repeating results", async ({ page }) => {
    await open(page);
    const exact: Array<[string, Unit, Unit, string]> = [
        ["1", "m2", "mm2", "1000000 mm²"],
        ["1", "m2", "cm2", "10000 cm²"],
        ["1", "km2", "m2", "1000000 m²"],
        ["1", "ha", "m2", "10000 m²"],
        ["1", "ft2", "in2", "144 in²"],
        ["1", "ft2", "m2", "0.09290304 m²"],
        ["1", "yd2", "ft2", "9 ft²"],
        ["1", "acre", "ft2", "43560 ft²"],
        ["1", "acre", "m2", "4046.8564224 m²"],
        ["1", "mi2", "m2", "2589988.110336 m²"],
        ["1", "mi2", "acre", "640 ac"],
        ["0.09290304", "m2", "ft2", "1 ft²"],
        ["-0", "m2", "ft2", "0 ft²"],
        ["12.5", "ha", "ha", "12.5 ha"],
    ];
    for (const [amount, from, to, expected] of exact) {
        await convert(page, amount, from, to);
        await expect(value(page), `${amount} ${from} to ${to}`).toHaveText(expected);
        await expect(page.locator("#area-rounded-notice")).toHaveCount(0);
    }
    await convert(page, "1", "m2", "ft2");
    await expect(value(page)).toHaveText("10.7639104167097223 ft²");
    await expect(page.locator("#area-rounded-notice")).toHaveText("Rounded to 18 significant digits");
    await convert(page, "1", "ha", "acre");
    await expect(value(page)).toHaveText("2.47105381467165342 ac");
});

test("rejects negative and malformed input with a focused, associated error and no stale result", async ({ page }) => {
    await open(page);
    await convert(page, "1", "m2", "mm2");
    await expect(value(page)).toHaveText("1000000 mm²");
    const cases: Array<[string, string]> = [
        ["-1", "An area cannot be negative. Enter zero or a positive amount."],
        ["-0.000000000000000000000001", "An area cannot be negative. Enter zero or a positive amount."],
        ["", "Enter an area."],
        ["1e3", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
        ["1,5", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
        ["1".repeat(31), "Use at most 30 digits before the decimal point and 24 after it."],
    ];
    for (const [amount, message] of cases) {
        await convert(page, amount, "m2", "ft2");
        await expect(page.locator("#area-value-error"), amount).toHaveText(message);
        await expect(toolAlert(page)).toHaveCount(1);
        await expect(page.locator("#area-value")).toHaveAttribute("aria-invalid", "true");
        await expect(page.locator("#area-value")).toBeFocused();
        await expect(value(page)).toHaveCount(0);
        await expect(page.locator("#area-copy")).toHaveCount(0);
    }
});

test("editing invalidates the result, Swap does not convert and Reset restores the defaults", async ({ page }) => {
    await open(page);
    await convert(page, "1", "m2", "mm2");
    await expect(value(page)).toHaveText("1000000 mm²");
    await page.locator("#area-value").fill("2");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("2000000 mm²");
    await page.locator("#area-to").selectOption("yd2");
    await expect(value(page)).toHaveCount(0);

    await convert(page, "5", "m2", "ft2");
    await page.getByRole("button", { name: "Swap units", exact: true }).click();
    await expect(page.locator("#area-from")).toHaveValue("ft2");
    await expect(page.locator("#area-to")).toHaveValue("m2");
    await expect(page.locator("#area-value")).toHaveValue("5");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("0.4645152 m²");

    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.locator("#area-value")).toHaveValue("");
    await expect(page.locator("#area-value")).toBeFocused();
    await expect(page.locator("#area-from")).toHaveValue("m2");
    await expect(page.locator("#area-to")).toHaveValue("ft2");
    await expect(value(page)).toHaveCount(0);
});

test("works from the keyboard alone, including Enter", async ({ page }) => {
    await open(page);
    await page.locator("#area-value").focus();
    await page.keyboard.type("2");
    await page.keyboard.press("Enter");
    await expect(value(page)).toHaveText("21.5278208334194446 ft²");
    await page.keyboard.press("Tab");
    await expect(page.locator("#area-from")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#area-to")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Convert", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Swap units", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#area-from")).toHaveValue("ft2");
    await expect(value(page)).toHaveCount(0);
});

test("copies exactly the displayed number and square unit symbol", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page);
    for (const [amount, from, to, expected] of [
        ["1", "acre", "m2", "4046.8564224 m²"],
        ["1", "mi2", "acre", "640 ac"],
        ["1", "m2", "ft2", "10.7639104167097223 ft²"],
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
        // The longest metric and customary labels are selected while measuring.
        await page.locator("#area-from").selectOption("mm2");
        await page.locator("#area-to").selectOption("acre");
        await expect(page.locator("#area-from option:checked")).toHaveText("Square millimetres (mm²)");
        await expect(page.locator("#area-to option:checked")).toHaveText("International acres (ac)");
        const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
        const [amount, from, to] = [await box("#area-value"), await box("#area-from"), await box("#area-to")];
        if (viewport.width >= 640) {
            expect(Math.abs(amount.y - from.y)).toBeLessThanOrEqual(1);
            expect(Math.abs(from.y - to.y)).toBeLessThanOrEqual(1);
            expect(amount.x + amount.width).toBeLessThanOrEqual(from.x);
            expect(from.x + from.width).toBeLessThanOrEqual(to.x);
        } else {
            expect(amount.y + amount.height).toBeLessThanOrEqual(from.y);
            expect(from.y + from.height).toBeLessThanOrEqual(to.y);
        }
        for (const selector of ["#area-value", "#area-from", "#area-to", "#area-convert", "#area-swap", "#area-reset"]) {
            const one = await box(selector);
            expect(one.height, selector).toBeGreaterThanOrEqual(44);
            expect(one.x, selector).toBeGreaterThanOrEqual(0);
            expect(one.x + one.width, selector).toBeLessThanOrEqual(viewport.width);
        }
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
        // The longest supported exact input with the largest factor ratio must wrap rather than widen the page.
        const long = `${"9".repeat(30)}.${"9".repeat(24)}`;
        await convert(page, long, "mi2", "mm2");
        await expect(value(page)).toHaveText("2589988110335999999999999999999999999999999.999999999997410011889664 mm²");
        const result = await box("#area-result-value");
        expect(result.x + result.width).toBeLessThanOrEqual(viewport.width);
        expect((await box("#area-copy")).height).toBeGreaterThanOrEqual(44);
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
    });
}

test("changing the appearance keeps the entered value, units and result", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the theme switch.");
    await open(page);
    await convert(page, "2", "m2", "mm2");
    await expect(value(page)).toHaveText("2000000 mm²");
    await page.getByRole("button", { name: "Themes", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Appearance settings" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radio", { name: "One Dark", exact: true }).check();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "onedark");
    await expect(page.locator("#area-value")).toHaveValue("2");
    await expect(page.locator("#area-to")).toHaveValue("mm2");
    await expect(value(page)).toHaveText("2000000 mm²");
});

test("is found through search and recommended by the Guide finder", async ({ page }) => {
    for (const query of ["area", "hectare", "acre"]) {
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
    await finder.getByRole("button", { name: "Area", exact: true }).click();
    await expect(finder).toContainText("Converts metric and customary areas, including hectares and international acres, using exact defining factors; US survey units are not included.");
    await finder.locator(`a[href="${ROUTE}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
});
