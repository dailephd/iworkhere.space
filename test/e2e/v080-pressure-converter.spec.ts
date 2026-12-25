import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { waitForHydration } from "./support/hydration";

/**
 * v0.8.0: Pressure Converter (pressure-converter) in the real production build.
 * Every expected value is hand-written from the published definitions (NIST SP 811, the SI Brochure and
 * NIST Handbook 44) and an independent fraction calculation; none is derived from production code.
 */

const ROUTE = "/tool/pressure-converter";
type Unit = "pa" | "kpa" | "mpa" | "bar" | "mbar" | "atm" | "psi" | "torr";
const OPTION = [
    "Pascals (Pa)", "Kilopascals (kPa)", "Megapascals (MPa)", "Bar (bar)", "Millibar (mbar)",
    "Standard atmospheres (atm)", "Pounds per square inch (psi)", "Torr (Torr)",
];
const NOTE = "Enter an absolute pressure of zero or greater. This tool does not convert between gauge and absolute pressure.";
const NEGATIVE = "Absolute pressure cannot be negative. Enter zero or a positive amount.";
const RATIONALE = "Converts absolute pressures between pascals, kilopascals, megapascals, bar, millibar, standard atmospheres, psi and Torr using exact defining factors; gauge pressure, millimetres of mercury and altitude or weather corrections are not included.";

async function open(page: Page): Promise<void> {
    await page.goto(ROUTE);
    await expect(page.getByRole("heading", { level: 1, name: "Pressure Converter" })).toBeVisible();
    await waitForHydration(page);
}
const value = (page: Page) => page.locator("#pressure-result-value");
const notice = (page: Page) => page.locator("#pressure-rounded-notice");
// The copy-failure live region stays mounted while empty; only announced (non-empty) alerts count.
const toolAlert = (page: Page) => page.locator("[data-tool-ui] [role=alert]").filter({ hasText: /\S/ });
const documentOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function convert(page: Page, amount: string, from: Unit, to: Unit): Promise<void> {
    await page.locator("#pressure-from").selectOption(from);
    await page.locator("#pressure-to").selectOption(to);
    await page.locator("#pressure-value").fill(amount);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
}

test("is reached from the Converters category and renders its heading, metadata, note and blank labelled controls", async ({ page, request }) => {
    const html = await (await request.get(ROUTE)).text();
    expect(html).toMatch(/id="pressure-value"[^>]*value=""/);
    expect(html).not.toContain('id="pressure-result-value"');

    await page.goto("/category/converter");
    await waitForHydration(page);
    await page.getByRole("main").locator(`a[href="${ROUTE}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Pressure Converter" })).toBeVisible();
    await expect(page).toHaveTitle("Pressure Converter - iworkhere");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Convert pascals, kilopascals, megapascals, bar, millibar, atmospheres, psi and Torr locally in your browser.");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://iworkhere.space${ROUTE}`);

    await expect(page.getByRole("region", { name: "Pressure conversion" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Pressure result" })).toBeVisible();
    await expect(page.getByLabel("Value", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Value", { exact: true })).toHaveAttribute("type", "text");
    await expect(page.getByLabel("From", { exact: true })).toHaveValue("psi");
    await expect(page.getByLabel("To", { exact: true })).toHaveValue("kpa");
    for (const select of ["#pressure-from", "#pressure-to"]) await expect(page.locator(`${select} option`)).toHaveText(OPTION);
    for (const name of ["Convert", "Swap units", "Reset"]) await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy result", exact: true })).toHaveCount(0);
    await expect(page.locator("#pressure-limit")).toHaveText(NOTE);
    await expect(page.getByText("Enter a pressure and select Convert.")).toBeVisible();
    await expect(value(page)).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");
});

test("converts the defining reference values exactly and discloses rounding only for repeating results", async ({ page }) => {
    await open(page);
    const exact: Array<[string, Unit, Unit, string]> = [
        ["1", "bar", "kpa", "100 kPa"],
        ["1", "atm", "pa", "101325 Pa"],
        ["760", "torr", "atm", "1 atm"],
        ["1", "mpa", "kpa", "1000 kPa"],
        ["1", "mbar", "pa", "100 Pa"],
        ["1013.25", "mbar", "atm", "1 atm"],
        ["1290320", "psi", "kpa", "8896443.230521 kPa"],
        ["-0", "psi", "kpa", "0 kPa"],
        ["12.5", "bar", "bar", "12.5 bar"],
    ];
    for (const [amount, from, to, expected] of exact) {
        await convert(page, amount, from, to);
        await expect(value(page), `${amount} ${from} to ${to}`).toHaveText(expected);
        await expect(notice(page)).toHaveCount(0);
    }
    for (const [amount, from, to, expected] of [
        ["1", "psi", "pa", "6894.75729316836134 Pa"],
        ["1", "psi", "kpa", "6.89475729316836134 kPa"],
        ["1", "atm", "psi", "14.6959487755134487 psi"],
        ["1", "torr", "pa", "133.322368421052632 Pa"],
    ] as const) {
        await convert(page, amount, from, to);
        await expect(value(page), `${amount} ${from} to ${to}`).toHaveText(expected);
        await expect(notice(page)).toHaveText("Rounded to 18 significant digits");
        // The visible marker and the screen-reader word both announce the approximation.
        const line = value(page).locator("xpath=..");
        await expect(line.locator('[aria-hidden="true"]')).toHaveText("≈");
        await expect(line.locator(".sr-only")).toHaveText("approximately");
    }
});

test("rejects negative, malformed and unknown input with a focused, associated error and no stale result", async ({ page }) => {
    await open(page);
    await convert(page, "1", "bar", "kpa");
    await expect(value(page)).toHaveText("100 kPa");
    const cases: Array<[string, Unit, string]> = [
        ["-1", "psi", NEGATIVE],
        ["-0.000000000000000000000001", "psi", NEGATIVE],
        ["-14.7", "kpa", NEGATIVE],
        ["", "psi", "Enter a pressure."],
        ["1e3", "psi", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
        ["1,5", "psi", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
        ["14.7 psi", "psi", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
        ["1".repeat(31), "psi", "Use at most 30 digits before the decimal point and 24 after it."],
    ];
    for (const [amount, from, message] of cases) {
        await convert(page, amount, from, "kpa");
        await expect(page.locator("#pressure-value-error"), amount).toHaveText(message);
        await expect(toolAlert(page)).toHaveCount(1);
        await expect(page.locator("#pressure-value")).toHaveAttribute("aria-invalid", "true");
        await expect(page.locator("#pressure-value")).toBeFocused();
        await expect(value(page)).toHaveCount(0);
        await expect(page.locator("#pressure-copy")).toHaveCount(0);
    }
    // A unit id outside the list (an altered option in the page) is refused by the domain, not converted.
    await page.locator("#pressure-from option[value=psi]").evaluate(option => { (option as HTMLOptionElement).value = "mmhg"; });
    await page.locator("#pressure-from").selectOption("mmhg");
    await page.locator("#pressure-value").fill("1");
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(page.locator("#pressure-from-error")).toHaveText("Choose a unit from the list.");
    await expect(page.locator("#pressure-from")).toBeFocused();
    await expect(value(page)).toHaveCount(0);
});

test("editing invalidates the result, Swap keeps the input without converting and Reset restores the defaults", async ({ page }) => {
    await open(page);
    await convert(page, "1", "bar", "kpa");
    await expect(value(page)).toHaveText("100 kPa");
    await page.locator("#pressure-value").fill("2");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("200 kPa");
    await page.locator("#pressure-to").selectOption("mbar");
    await expect(value(page)).toHaveCount(0);

    await convert(page, "5", "psi", "kpa");
    await expect(value(page)).toHaveText("34.4737864658418067 kPa");
    await page.getByRole("button", { name: "Swap units", exact: true }).click();
    await expect(page.locator("#pressure-from")).toHaveValue("kpa");
    await expect(page.locator("#pressure-to")).toHaveValue("psi");
    await expect(page.locator("#pressure-value")).toHaveValue("5");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("0.725188688651046076 psi");

    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.locator("#pressure-value")).toHaveValue("");
    await expect(page.locator("#pressure-value")).toBeFocused();
    await expect(page.locator("#pressure-from")).toHaveValue("psi");
    await expect(page.locator("#pressure-to")).toHaveValue("kpa");
    await expect(value(page)).toHaveCount(0);
    await expect(toolAlert(page)).toHaveCount(0);
});

test("works from the keyboard alone, including Enter", async ({ page }) => {
    await open(page);
    await page.locator("#pressure-value").focus();
    await page.keyboard.type("2");
    await page.keyboard.press("Enter");
    await expect(value(page)).toHaveText("13.7895145863367227 kPa");
    await page.keyboard.press("Tab");
    await expect(page.locator("#pressure-from")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#pressure-to")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Convert", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Swap units", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#pressure-from")).toHaveValue("kpa");
    await expect(value(page)).toHaveCount(0);
});

test("copies exactly the displayed number and pressure unit symbol, without the rounding marker", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page);
    for (const [amount, from, to, expected] of [
        ["1", "bar", "kpa", "100 kPa"],
        ["760", "torr", "atm", "1 atm"],
        ["1", "psi", "kpa", "6.89475729316836134 kPa"],
        ["1", "atm", "torr", "760 Torr"],
    ] as const) {
        await convert(page, amount, from, to);
        await page.getByRole("button", { name: "Copy result", exact: true }).click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    }
    // A later edit invalidates the copied state.
    await page.locator("#pressure-value").fill("2");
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
            Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("denied 101.325")) } });
        });
        await open(page);
        await convert(page, "1", "atm", "kpa");
        await page.getByRole("button", { name: "Copy result", exact: true }).click();
        await expect(toolAlert(page)).toHaveText("Copying failed. Select the result above and copy it manually.");
        await expect(value(page)).toHaveText("101.325 kPa");
        await expect.poll(() => consoleError.length).toBe(1);
        expect(consoleError[0]).toContain("Clipboard write failed");
        for (const leaked of ["101.325", "denied", "kPa", "atm"]) expect(consoleError[0]).not.toContain(leaked);
        expect(pageError).toEqual([]);
    } finally {
        await context.close();
    }
});

for (const viewport of [{ width: 320, height: 844 }, { width: 390, height: 844 }, { width: 1280, height: 720 }, { width: 1440, height: 900 }]) {
    test(`keeps long unit labels and results within ${viewport.width}x${viewport.height} without horizontal overflow`, async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the explicit viewport matrix.");
        await page.setViewportSize(viewport);
        await open(page);
        // The two longest labels are selected while measuring.
        await page.locator("#pressure-from").selectOption("atm");
        await page.locator("#pressure-to").selectOption("psi");
        await expect(page.locator("#pressure-from option:checked")).toHaveText("Standard atmospheres (atm)");
        await expect(page.locator("#pressure-to option:checked")).toHaveText("Pounds per square inch (psi)");
        const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
        const [amount, from, to] = [await box("#pressure-value"), await box("#pressure-from"), await box("#pressure-to")];
        if (viewport.width >= 640) {
            expect(Math.abs(amount.y - from.y)).toBeLessThanOrEqual(1);
            expect(Math.abs(from.y - to.y)).toBeLessThanOrEqual(1);
            expect(amount.x + amount.width).toBeLessThanOrEqual(from.x);
            expect(from.x + from.width).toBeLessThanOrEqual(to.x);
        } else {
            expect(amount.y + amount.height).toBeLessThanOrEqual(from.y);
            expect(from.y + from.height).toBeLessThanOrEqual(to.y);
        }
        for (const selector of ["#pressure-value", "#pressure-from", "#pressure-to", "#pressure-convert", "#pressure-swap", "#pressure-reset"]) {
            const one = await box(selector);
            expect(one.height, selector).toBeGreaterThanOrEqual(44);
            expect(one.x, selector).toBeGreaterThanOrEqual(0);
            expect(one.x + one.width, selector).toBeLessThanOrEqual(viewport.width);
        }
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
        // The longest supported exact input with the largest exact ratio (1 MPa = 10^6 Pa) must wrap rather than widen the page.
        const long = `${"9".repeat(30)}.${"9".repeat(24)}`;
        await convert(page, long, "mpa", "pa");
        await expect(value(page)).toHaveText(`${"9".repeat(36)}.${"9".repeat(18)} Pa`);
        const result = await box("#pressure-result-value");
        expect(result.x + result.width).toBeLessThanOrEqual(viewport.width);
        // Every control stays reachable by scrolling, including Copy below a long result.
        for (const selector of ["#pressure-value", "#pressure-reset", "#pressure-copy"]) {
            await page.locator(selector).scrollIntoViewIfNeeded();
            await expect(page.locator(selector)).toBeInViewport();
        }
        expect((await box("#pressure-copy")).height).toBeGreaterThanOrEqual(44);
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
    });
}

test("changing the appearance keeps the entered value, units and result", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the theme switch.");
    await open(page);
    await convert(page, "2", "psi", "pa");
    await expect(value(page)).toHaveText("13789.5145863367227 Pa");
    await page.getByRole("button", { name: "Themes", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Appearance settings" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radio", { name: "One Dark", exact: true }).check();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "onedark");
    await expect(page.locator("#pressure-value")).toHaveValue("2");
    await expect(page.locator("#pressure-to")).toHaveValue("pa");
    await expect(value(page)).toHaveText("13789.5145863367227 Pa");
});

test("is listed on the homepage and the Converters category, found through search and recommended by the Guide finder", async ({ page }) => {
    await page.goto("/");
    await waitForHydration(page);
    const homeCard = page.getByRole("main").locator(`a[href="${ROUTE}"]`);
    await expect(homeCard).toHaveCount(1);
    await expect(homeCard).toContainText("Pressure Converter");
    await expect(homeCard).toContainText("Convert between metric and customary pressure units.");

    await page.goto("/category/converter");
    await waitForHydration(page);
    await expect(page.getByRole("main")).toContainText("You have an absolute pressure in Pa, kPa, MPa, bar, mbar, standard atmospheres, psi or Torr.");
    await expect(page.getByRole("main").locator(`a[href="${ROUTE}"]`).first()).toBeVisible();

    for (const query of ["pressure", "psi", "torr", "pascal", "atmosphere"]) {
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
    await finder.getByRole("button", { name: "Pressure", exact: true }).click();
    await expect(finder).toContainText(RATIONALE);
    await finder.locator(`a[href="${ROUTE}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
});

test("related tools are the Weight and Area Converters, and the guide explains absolute pressure, Torr and sources", async ({ page }) => {
    await open(page);
    expect(await page.locator("[data-tool-related] a").evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual(["/tool/weight-converter", "/tool/area-converter"]);
    for (const heading of ["Convert a pressure", "Absolute pressure, not gauge pressure", "Defining factors and sources", "Exact arithmetic and rounding", "Input format and privacy"]) {
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
    const main = page.getByRole("main");
    await expect(main).toContainText("1 with From Bar (bar) and To Kilopascals (kPa) gives 100 kPa");
    await expect(main).toContainText("so 760 Torr is 1 atm");
    await expect(main).toContainText("Torr is not treated as the conventional millimetre of mercury (mmHg)");
    await expect(main).toContainText("gauge units such as psig");
});
