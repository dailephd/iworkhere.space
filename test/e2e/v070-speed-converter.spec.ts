import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { waitForHydration } from "./support/hydration";

/**
 * v0.7.0 B3: Speed Converter (speed-converter) in the real production build.
 * Every expected value is hand-written from the published reference values; none is derived from production code.
 */

const ROUTE = "/tool/speed-converter";
type Unit = "m-s" | "km-h" | "mph" | "ft-s" | "knot";
const OPTION = ["Metres per second (m/s)", "Kilometres per hour (km/h)", "Miles per hour (mph)", "Feet per second (ft/s)", "Knots (kn)"];

async function open(page: Page): Promise<void> {
    await page.goto(ROUTE);
    await expect(page.getByRole("heading", { level: 1, name: "Speed Converter" })).toBeVisible();
    await waitForHydration(page);
}
const value = (page: Page) => page.locator("#speed-result-value");
// The copy-failure live region stays mounted while empty; only announced (non-empty) alerts count.
const toolAlert = (page: Page) => page.locator("[data-tool-ui] [role=alert]").filter({ hasText: /\S/ });
const documentOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function convert(page: Page, amount: string, from: Unit, to: Unit): Promise<void> {
    await page.locator("#speed-from").selectOption(from);
    await page.locator("#speed-to").selectOption(to);
    await page.locator("#speed-value").fill(amount);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
}

test("is reached from the Converters category and renders its heading, metadata and blank labelled controls", async ({ page, request }) => {
    const html = await (await request.get(ROUTE)).text();
    expect(html).toMatch(/id="speed-value"[^>]*value=""/);
    expect(html).not.toContain('id="speed-result-value"');

    await page.goto("/category/converter");
    await waitForHydration(page);
    await page.getByRole("main").locator(`a[href="${ROUTE}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Speed Converter" })).toBeVisible();
    await expect(page).toHaveTitle("Speed Converter - iworkhere");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Convert metres per second, kilometres per hour, miles per hour, feet per second and knots locally in your browser.");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://iworkhere.space${ROUTE}`);

    await expect(page.getByLabel("Value", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Value", { exact: true })).toHaveAttribute("type", "text");
    await expect(page.getByLabel("From", { exact: true })).toHaveValue("km-h");
    await expect(page.getByLabel("To", { exact: true })).toHaveValue("mph");
    for (const select of ["#speed-from", "#speed-to"]) await expect(page.locator(`${select} option`)).toHaveText(OPTION);
    for (const name of ["Convert", "Swap units", "Reset"]) await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy result", exact: true })).toHaveCount(0);
    await expect(page.getByText("Speed is a magnitude and cannot be negative. 1 mph is exactly 1.609344 km/h and 1 knot is exactly 1.852 km/h.")).toBeVisible();
    await expect(value(page)).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");
});

test("converts the defining reference values exactly and discloses rounding only for repeating results", async ({ page }) => {
    await open(page);
    const exact: Array<[string, Unit, Unit, string]> = [
        ["1", "m-s", "km-h", "3.6 km/h"],
        ["1", "mph", "m-s", "0.44704 m/s"],
        ["1", "mph", "km-h", "1.609344 km/h"],
        ["1", "knot", "km-h", "1.852 km/h"],
        ["1", "ft-s", "m-s", "0.3048 m/s"],
        ["1", "ft-s", "km-h", "1.09728 km/h"],
        ["60", "mph", "km-h", "96.56064 km/h"],
        ["15", "mph", "ft-s", "22 ft/s"],
        ["900", "knot", "m-s", "463 m/s"],
        ["-0", "km-h", "mph", "0 mph"],
        ["12.5", "knot", "knot", "12.5 kn"],
    ];
    for (const [amount, from, to, expected] of exact) {
        await convert(page, amount, from, to);
        await expect(value(page), `${amount} ${from} to ${to}`).toHaveText(expected);
        await expect(page.locator("#speed-rounded-notice")).toHaveCount(0);
    }
    await convert(page, "100", "km-h", "mph");
    await expect(value(page)).toHaveText("62.137119223733397 mph");
    await expect(page.locator("#speed-rounded-notice")).toHaveText("Rounded to 18 significant digits");
    await convert(page, "1", "knot", "m-s");
    await expect(value(page)).toHaveText("0.514444444444444444 m/s");
    await expect(page.locator("#speed-rounded-notice")).toHaveText("Rounded to 18 significant digits");
});

test("rejects negative and malformed input with a focused, associated error and no stale result", async ({ page }) => {
    await open(page);
    await convert(page, "1", "m-s", "km-h");
    await expect(value(page)).toHaveText("3.6 km/h");
    const cases: Array<[string, string]> = [
        ["-1", "A speed cannot be negative. Enter zero or a positive amount."],
        ["-0.000000000000000000000001", "A speed cannot be negative. Enter zero or a positive amount."],
        ["", "Enter a speed."],
        ["1e3", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
        ["1,5", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
        ["1".repeat(31), "Use at most 30 digits before the decimal point and 24 after it."],
    ];
    for (const [amount, message] of cases) {
        await convert(page, amount, "km-h", "mph");
        await expect(page.locator("#speed-value-error"), amount).toHaveText(message);
        await expect(toolAlert(page)).toHaveCount(1);
        await expect(page.locator("#speed-value")).toHaveAttribute("aria-invalid", "true");
        await expect(page.locator("#speed-value")).toBeFocused();
        await expect(value(page)).toHaveCount(0);
        await expect(page.locator("#speed-copy")).toHaveCount(0);
    }
});

test("editing invalidates the result, Swap does not convert and Reset restores the defaults", async ({ page }) => {
    await open(page);
    await convert(page, "1", "m-s", "km-h");
    await expect(value(page)).toHaveText("3.6 km/h");
    await page.locator("#speed-value").fill("2");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("7.2 km/h");
    await page.locator("#speed-to").selectOption("ft-s");
    await expect(value(page)).toHaveCount(0);

    await convert(page, "5", "km-h", "mph");
    await expect(value(page)).toHaveText("3.10685596118666985 mph");
    await page.getByRole("button", { name: "Swap units", exact: true }).click();
    await expect(page.locator("#speed-from")).toHaveValue("mph");
    await expect(page.locator("#speed-to")).toHaveValue("km-h");
    await expect(page.locator("#speed-value")).toHaveValue("5");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("8.04672 km/h");

    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.locator("#speed-value")).toHaveValue("");
    await expect(page.locator("#speed-value")).toBeFocused();
    await expect(page.locator("#speed-from")).toHaveValue("km-h");
    await expect(page.locator("#speed-to")).toHaveValue("mph");
    await expect(value(page)).toHaveCount(0);
});

test("works from the keyboard alone, including Enter", async ({ page }) => {
    await open(page);
    await page.locator("#speed-value").focus();
    await page.keyboard.type("2");
    await page.keyboard.press("Enter");
    await expect(value(page)).toHaveText("1.24274238447466794 mph");
    await page.keyboard.press("Tab");
    await expect(page.locator("#speed-from")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#speed-to")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Convert", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Swap units", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#speed-from")).toHaveValue("mph");
    await expect(value(page)).toHaveCount(0);
});

test("copies exactly the displayed number and speed unit symbol", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page);
    for (const [amount, from, to, expected] of [
        ["60", "mph", "km-h", "96.56064 km/h"],
        ["1", "knot", "km-h", "1.852 km/h"],
        ["100", "km-h", "mph", "62.137119223733397 mph"],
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
        // The two longest labels are selected while measuring.
        await page.locator("#speed-from").selectOption("km-h");
        await page.locator("#speed-to").selectOption("m-s");
        await expect(page.locator("#speed-from option:checked")).toHaveText("Kilometres per hour (km/h)");
        await expect(page.locator("#speed-to option:checked")).toHaveText("Metres per second (m/s)");
        const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
        const [amount, from, to] = [await box("#speed-value"), await box("#speed-from"), await box("#speed-to")];
        if (viewport.width >= 640) {
            expect(Math.abs(amount.y - from.y)).toBeLessThanOrEqual(1);
            expect(Math.abs(from.y - to.y)).toBeLessThanOrEqual(1);
            expect(amount.x + amount.width).toBeLessThanOrEqual(from.x);
            expect(from.x + from.width).toBeLessThanOrEqual(to.x);
        } else {
            expect(amount.y + amount.height).toBeLessThanOrEqual(from.y);
            expect(from.y + from.height).toBeLessThanOrEqual(to.y);
        }
        for (const selector of ["#speed-value", "#speed-from", "#speed-to", "#speed-convert", "#speed-swap", "#speed-reset"]) {
            const one = await box(selector);
            expect(one.height, selector).toBeGreaterThanOrEqual(44);
            expect(one.x, selector).toBeGreaterThanOrEqual(0);
            expect(one.x + one.width, selector).toBeLessThanOrEqual(viewport.width);
        }
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
        // The longest supported exact input with the largest factor ratio (1 m/s = 3.6 km/h) must wrap rather than widen the page.
        const long = `${"9".repeat(30)}.${"9".repeat(24)}`;
        await convert(page, long, "m-s", "km-h");
        await expect(value(page)).toHaveText("3599999999999999999999999999999.9999999999999999999999964 km/h");
        const result = await box("#speed-result-value");
        expect(result.x + result.width).toBeLessThanOrEqual(viewport.width);
        expect((await box("#speed-copy")).height).toBeGreaterThanOrEqual(44);
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
    });
}

test("changing the appearance keeps the entered value, units and result", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the theme switch.");
    await open(page);
    await convert(page, "2", "km-h", "m-s");
    await expect(value(page)).toHaveText("0.555555555555555556 m/s");
    await page.getByRole("button", { name: "Themes", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Appearance settings" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radio", { name: "One Dark", exact: true }).check();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "onedark");
    await expect(page.locator("#speed-value")).toHaveValue("2");
    await expect(page.locator("#speed-to")).toHaveValue("m-s");
    await expect(value(page)).toHaveText("0.555555555555555556 m/s");
});

test("is found through search and recommended by the Guide finder", async ({ page }) => {
    for (const query of ["speed", "knot", "mph"]) {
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
    await finder.getByRole("button", { name: "Speed", exact: true }).click();
    await expect(finder).toContainText("Converts speeds between metres per second, kilometres per hour, miles per hour, feet per second and knots using exact defining factors; Mach numbers, pace and fuel economy are not included.");
    await finder.locator(`a[href="${ROUTE}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
});

test("related tools are the Length Converter, Time Arithmetic and the Fuel Economy Converter, and the guide names its sources", async ({ page }) => {
    await open(page);
    expect(await page.locator("[data-tool-related] a").evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual(["/tool/length-converter", "/tool/time-arithmetic", "/tool/fuel-economy-converter"]);
    for (const heading of ["Convert a speed", "Defining factors and sources", "Supported speeds and limits", "Exact arithmetic and rounding", "Input format and privacy"]) {
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
    await expect(page.getByRole("main")).toContainText("1 knot, one nautical mile per hour, is exactly 1.852 km/h or 463/900 m/s");
    // The Speed Converter does not convert fuel economy; the guide points to the Fuel Economy Converter instead.
    await expect(page.getByRole("main")).toContainText("It does not convert fuel economy either: for miles per gallon, kilometres per litre or litres per 100 kilometres, use the Fuel Economy Converter.");
    await expect(page.getByRole("main")).not.toContainText("Data Storage");
});
