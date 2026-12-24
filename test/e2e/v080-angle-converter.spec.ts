import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { waitForHydration } from "./support/hydration";

/**
 * v0.8.0: Angle Converter (angle-converter) in the real production build.
 * Every expected value comes from the defining relationships (one turn = 360 degrees = 400 gradians = 2π radians,
 * 1 degree = 60 arcminutes = 3600 arcseconds) and an independent fraction calculation that encloses π with Machin's
 * formula; none is derived from production code. Rational results are exact where the decimal expansion ends and
 * otherwise rounded once to 18 significant digits; nonzero results between radians and another unit are approximate.
 */

const ROUTE = "/tool/angle-converter";
type Unit = "deg" | "rad" | "gon" | "turn" | "arcmin" | "arcsec";
const OPTION = ["Degrees (°)", "Radians (rad)", "Gradians (gon)", "Turns (turn)", "Arcminutes (arcmin)", "Arcseconds (arcsec)"];
const NOTE = "Enter a positive or negative angle, or zero. Angles are not normalized to one revolution. Conversions involving radians may require approximation because pi is irrational.";
const INVALID = "Enter a plain decimal number, such as -90, 0.5 or 360.";
const ROUNDED = "Rounded to 18 significant digits";
const APPROXIMATE = "Approximate result, rounded to 18 significant digits.";
const ANGLE_DISCLAIMER = "Conversions involving radians may be approximate. Mathematical precision does not establish measurement accuracy.";
const DEFAULT_DISCLAIMER = "Exact mathematical conversion of the entered value does not establish measurement accuracy.";
const RATIONALE = "Use Angle Converter to convert signed angles between degrees, radians, gradians, turns, arcminutes and arcseconds without normalizing multiple revolutions.";
const LARGEST = `${"9".repeat(30)}.${"9".repeat(24)}`;
const SMALLEST = `0.${"0".repeat(23)}1`;

async function open(page: Page): Promise<void> {
    await page.goto(ROUTE);
    await expect(page.getByRole("heading", { level: 1, name: "Angle Converter" })).toBeVisible();
    await waitForHydration(page);
}
const value = (page: Page) => page.locator("#angle-result-value");
const notice = (page: Page) => page.locator("#angle-rounded-notice");
const disclaimer = (page: Page, resultLabel: string) => page.locator(`[aria-label="${resultLabel}"] > p:last-child`);
// The copy-failure live region stays mounted while empty; only announced (non-empty) alerts count.
const toolAlert = (page: Page) => page.locator("[data-tool-ui] [role=alert]").filter({ hasText: /\S/ });
const documentOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function convert(page: Page, amount: string, from: Unit, to: Unit): Promise<void> {
    await page.locator("#angle-from").selectOption(from);
    await page.locator("#angle-to").selectOption(to);
    await page.locator("#angle-value").fill(amount);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
}

test("is reached from the Converters category and renders its heading, metadata, note, defaults, six units and disclaimer", async ({ page, request }) => {
    const html = await (await request.get(ROUTE)).text();
    expect(html).toMatch(/id="angle-value"[^>]*value=""/);
    expect(html).not.toContain('id="angle-result-value"');

    await page.goto("/category/converter");
    await waitForHydration(page);
    await page.getByRole("main").locator(`a[href="${ROUTE}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Angle Converter" })).toBeVisible();
    await expect(page).toHaveTitle("Angle Converter - iworkhere");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Convert degrees, radians, gradians, turns, arcminutes and arcseconds locally in your browser, with clearly identified approximate results.");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://iworkhere.space${ROUTE}`);

    await expect(page.getByRole("region", { name: "Angle conversion" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Angle result" })).toBeVisible();
    await expect(page.getByLabel("Value", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Value", { exact: true })).toHaveAttribute("type", "text");
    await expect(page.getByLabel("From", { exact: true })).toHaveValue("deg");
    await expect(page.getByLabel("To", { exact: true })).toHaveValue("rad");
    for (const select of ["#angle-from", "#angle-to"]) await expect(page.locator(`${select} option`)).toHaveText(OPTION);
    for (const id of ["#angle-convert", "#angle-swap", "#angle-reset"]) await expect(page.locator(id)).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy result", exact: true })).toHaveCount(0);
    await expect(page.locator("#angle-limit")).toHaveText(NOTE);
    await expect(page.getByText("Enter an angle and select Convert.")).toBeVisible();
    // The Angle Converter supplies its own disclaimer in the shared disclaimer position; the default text is absent.
    await expect(disclaimer(page, "Angle result")).toHaveText(ANGLE_DISCLAIMER);
    await expect(page.getByRole("main")).not.toContainText(DEFAULT_DISCLAIMER);
    await expect(value(page)).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");
});

test("shows exact rational results in full, with no notice and no approximation marker", async ({ page }) => {
    await open(page);
    for (const [amount, from, to, expected] of [
        ["360", "deg", "turn", "1 turn"],
        ["1", "deg", "arcsec", "3600 arcsec"],
        ["360", "deg", "gon", "400 gon"],
        ["1", "gon", "deg", "0.9 °"],
        ["1", "arcmin", "arcsec", "60 arcsec"],
        ["1", "turn", "arcmin", "21600 arcmin"],
        // Zero is exact for every pair, radians included, and -0 is shown as 0.
        ["0", "deg", "rad", "0 rad"],
        ["-0", "rad", "deg", "0 °"],
        // A same-unit request, radians included, returns the number unchanged.
        ["1.5", "rad", "rad", "1.5 rad"],
    ] as const) {
        await convert(page, amount, from, to);
        await expect(value(page), `${amount} ${from} to ${to}`).toHaveText(expected);
        await expect(notice(page)).toHaveCount(0);
        await expect(value(page).locator("xpath=..").locator('[aria-hidden="true"]')).toHaveCount(0);
        await expect(toolAlert(page)).toHaveCount(0);
    }
});

test("keeps the sign and never wraps multiple revolutions", async ({ page }) => {
    await open(page);
    for (const [amount, from, to, expected] of [
        ["-720", "deg", "turn", "-2 turn"],
        ["720", "deg", "turn", "2 turn"],
        ["450", "deg", "deg", "450 °"],
        ["-1", "turn", "deg", "-360 °"],
    ] as const) {
        await convert(page, amount, from, to);
        await expect(value(page), `${amount} ${from} to ${to}`).toHaveText(expected);
        await expect(notice(page)).toHaveCount(0);
    }
    await convert(page, "-90", "deg", "rad");
    await expect(value(page)).toHaveText("-1.57079632679489662 rad");
    await expect(notice(page)).toHaveText(APPROXIMATE);
});

test("labels nonterminating rational results as rounded, and radian results as approximate", async ({ page }) => {
    await open(page);
    // Ordinary rational rounding: no π is involved, so the notice is the shared rounding notice.
    for (const [amount, from, to, expected] of [
        ["1", "deg", "turn", "0.00277777777777777778 turn"],
        ["1", "arcsec", "deg", "0.000277777777777777778 °"],
        ["1", "arcmin", "gon", "0.0185185185185185185 gon"],
    ] as const) {
        await convert(page, amount, from, to);
        await expect(value(page), `${amount} ${from} to ${to}`).toHaveText(expected);
        await expect(notice(page)).toHaveText(ROUNDED);
    }
    // Radians: both ends of the certified interval around π round to the same 18 digits, labelled approximate.
    for (const [amount, from, to, expected] of [
        ["180", "deg", "rad", "3.14159265358979324 rad"],
        ["1", "rad", "deg", "57.2957795130823209 °"],
        ["1", "turn", "rad", "6.28318530717958648 rad"],
        ["1", "rad", "arcsec", "206264.806247096355 arcsec"],
        ["200", "gon", "rad", "3.14159265358979324 rad"],
        ["2", "rad", "turn", "0.318309886183790672 turn"],
    ] as const) {
        await convert(page, amount, from, to);
        await expect(value(page), `${amount} ${from} to ${to}`).toHaveText(expected);
        await expect(notice(page)).toHaveText(APPROXIMATE);
        const line = value(page).locator("xpath=..");
        await expect(line.locator('[aria-hidden="true"]')).toHaveText("≈");
        await expect(line.locator(".sr-only")).toHaveText("approximately");
    }
    // A radian value close to π still gives an approximate result, even when the rounded digits look whole.
    await convert(page, "3.14159265358979323846", "rad", "deg");
    await expect(value(page)).toHaveText("180 °");
    await expect(notice(page)).toHaveText(APPROXIMATE);
    // The disclaimer never changes with the result.
    await expect(disclaimer(page, "Angle result")).toHaveText(ANGLE_DISCLAIMER);
});

test("rejects symbolic, degrees-minutes-seconds, malformed, missing, oversized and unknown input with a focused, associated error and no stale result", async ({ page }) => {
    await open(page);
    await convert(page, "360", "deg", "turn");
    await expect(value(page)).toHaveText("1 turn");
    for (const [amount, message] of [
        ["pi", INVALID],
        ["π", INVALID],
        ["2pi", INVALID],
        ["180°", INVALID],
        ["10°30′", INVALID],
        ["10 30", INVALID],
        ["1e3", INVALID],
        ["1,5", INVALID],
        ["45 deg", INVALID],
        ["", "Enter an angle."],
        ["1".repeat(31), "Use at most 30 digits before the decimal point and 24 after it."],
        [`0.${"1".repeat(25)}`, "Use at most 30 digits before the decimal point and 24 after it."],
    ] as const) {
        await convert(page, amount, "deg", "rad");
        await expect(page.locator("#angle-value-error"), amount).toHaveText(message);
        await expect(toolAlert(page)).toHaveCount(1);
        await expect(page.locator("#angle-value")).toHaveAttribute("aria-invalid", "true");
        await expect(page.locator("#angle-value")).toBeFocused();
        await expect(value(page)).toHaveCount(0);
        await expect(page.locator("#angle-copy")).toHaveCount(0);
    }
    // A unit id outside the list (an altered option in the page, here an unqualified "grad") is refused by the domain.
    await page.locator("#angle-from option[value=gon]").evaluate(option => { (option as HTMLOptionElement).value = "grad"; });
    await page.locator("#angle-from").selectOption("grad");
    await page.locator("#angle-value").fill("100");
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(page.locator("#angle-from-error")).toHaveText("Choose a unit from the list.");
    await expect(page.locator("#angle-from")).toBeFocused();
    await expect(value(page)).toHaveCount(0);
});

test("Swap keeps the raw input and does not convert, and Reset restores the defaults and focuses Value", async ({ page }) => {
    await open(page);
    await convert(page, " 090.0 ", "deg", "gon");
    await expect(value(page)).toHaveText("100 gon");
    await page.getByRole("button", { name: "Swap units", exact: true }).click();
    await expect(page.locator("#angle-from")).toHaveValue("gon");
    await expect(page.locator("#angle-to")).toHaveValue("deg");
    // The raw entry stays; it is not replaced by the previous result.
    await expect(page.locator("#angle-value")).toHaveValue(" 090.0 ");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("81 °");

    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.locator("#angle-value")).toHaveValue("");
    await expect(page.locator("#angle-value")).toBeFocused();
    await expect(page.locator("#angle-from")).toHaveValue("deg");
    await expect(page.locator("#angle-to")).toHaveValue("rad");
    await expect(value(page)).toHaveCount(0);
    await expect(toolAlert(page)).toHaveCount(0);
});

test("a later unit change never relabels an earlier result's notice", async ({ page }) => {
    await open(page);
    await convert(page, "180", "deg", "rad");
    await expect(notice(page)).toHaveText(APPROXIMATE);
    // Changing a unit clears the result instead of keeping it under a notice chosen for another pair.
    await page.locator("#angle-to").selectOption("turn");
    await expect(value(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("0.5 turn");
    await expect(notice(page)).toHaveCount(0);
});

test("works from the keyboard alone, including Enter", async ({ page }) => {
    await open(page);
    await page.locator("#angle-value").focus();
    await page.keyboard.type("180");
    await page.keyboard.press("Enter");
    await expect(value(page)).toHaveText("3.14159265358979324 rad");
    await page.keyboard.press("Tab");
    await expect(page.locator("#angle-from")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#angle-to")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#angle-convert")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#angle-swap")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#angle-from")).toHaveValue("rad");
    await expect(value(page)).toHaveCount(0);
});

test("copies the displayed number with its unit symbol, never the marker or a notice", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page);
    for (const [amount, from, to, expected] of [
        ["1", "rad", "deg", "57.2957795130823209 °"],
        ["-720", "deg", "turn", "-2 turn"],
        ["1", "deg", "arcsec", "3600 arcsec"],
        ["1", "deg", "turn", "0.00277777777777777778 turn"],
        ["180", "deg", "rad", "3.14159265358979324 rad"],
    ] as const) {
        await convert(page, amount, from, to);
        await page.locator("#angle-copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    }
    // A later edit invalidates the copied state.
    await page.locator("#angle-value").fill("6");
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
            Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("denied 57.2957795130823209")) } });
        });
        await open(page);
        await convert(page, "1", "rad", "deg");
        await page.locator("#angle-copy").click();
        await expect(toolAlert(page)).toHaveText("Copying failed. Select the result above and copy it manually.");
        await expect(value(page)).toHaveText("57.2957795130823209 °");
        await expect.poll(() => consoleError.length).toBe(1);
        expect(consoleError[0]).toContain("Clipboard write failed");
        for (const leaked of ["57.2957795130823209", "denied", "rad", "°"]) expect(consoleError[0]).not.toContain(leaked);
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
        await page.locator("#angle-from").selectOption("arcsec");
        await page.locator("#angle-to").selectOption("arcmin");
        await expect(page.locator("#angle-from option:checked")).toHaveText("Arcseconds (arcsec)");
        const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
        const [amount, from, to] = [await box("#angle-value"), await box("#angle-from"), await box("#angle-to")];
        if (viewport.width >= 640) {
            expect(Math.abs(amount.y - from.y)).toBeLessThanOrEqual(1);
            expect(Math.abs(from.y - to.y)).toBeLessThanOrEqual(1);
            expect(amount.x + amount.width).toBeLessThanOrEqual(from.x);
            expect(from.x + from.width).toBeLessThanOrEqual(to.x);
        } else {
            expect(amount.y + amount.height).toBeLessThanOrEqual(from.y);
            expect(from.y + from.height).toBeLessThanOrEqual(to.y);
        }
        for (const selector of ["#angle-value", "#angle-from", "#angle-to", "#angle-convert", "#angle-swap", "#angle-reset"]) {
            const one = await box(selector);
            expect(one.height, selector).toBeGreaterThanOrEqual(44);
            expect(one.x, selector).toBeGreaterThanOrEqual(0);
            expect(one.x + one.width, selector).toBeLessThanOrEqual(viewport.width);
        }
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
        // The longest accepted input, shown exactly (30 + 24 digits), must wrap.
        await convert(page, LARGEST, "deg", "deg");
        await expect(value(page)).toHaveText(`${LARGEST} °`);
        expect((await box("#angle-result-value")).x + (await box("#angle-result-value")).width).toBeLessThanOrEqual(viewport.width);
        // A long rounded result with many leading zeros also wraps.
        await convert(page, SMALLEST, "arcsec", "turn");
        await expect(value(page)).toHaveText(`0.${"0".repeat(30)}771604938271604938 turn`);
        expect((await box("#angle-result-value")).x + (await box("#angle-result-value")).width).toBeLessThanOrEqual(viewport.width);
        // The largest radian result is approximate and still fits.
        await convert(page, LARGEST, "deg", "rad");
        await expect(value(page)).toHaveText("17453292519943295800000000000 rad");
        await expect(notice(page)).toHaveText(APPROXIMATE);
        // Every control stays reachable by scrolling, including Copy below a long result.
        for (const selector of ["#angle-value", "#angle-reset", "#angle-copy"]) {
            await page.locator(selector).scrollIntoViewIfNeeded();
            await expect(page.locator(selector)).toBeInViewport();
        }
        expect((await box("#angle-copy")).height).toBeGreaterThanOrEqual(44);
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
    });
}

test("changing the appearance keeps the entered value, units and result", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the theme switch.");
    await open(page);
    await convert(page, "1", "rad", "deg");
    await expect(value(page)).toHaveText("57.2957795130823209 °");
    await page.getByRole("button", { name: "Themes", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Appearance settings" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radio", { name: "One Dark", exact: true }).check();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "onedark");
    await expect(page.locator("#angle-value")).toHaveValue("1");
    await expect(page.locator("#angle-from")).toHaveValue("rad");
    await expect(page.locator("#angle-to")).toHaveValue("deg");
    await expect(value(page)).toHaveText("57.2957795130823209 °");
    await expect(notice(page)).toHaveText(APPROXIMATE);
});

test("the nine existing converters keep the default disclaimer", async ({ page }) => {
    for (const [slug, resultLabel] of [
        ["temperature-converter", "Temperature result"],
        ["volume-converter", "Volume result"],
        ["area-converter", "Area result"],
        ["speed-converter", "Speed result"],
        ["data-storage-converter", "Data storage result"],
        ["pressure-converter", "Pressure result"],
        ["energy-converter", "Energy result"],
        ["power-converter", "Power result"],
        ["fuel-economy-converter", "Fuel economy result"],
    ] as const) {
        await page.goto(`/tool/${slug}`);
        await waitForHydration(page);
        await expect(disclaimer(page, resultLabel), slug).toHaveText(DEFAULT_DISCLAIMER);
        await expect(page.getByRole("main"), slug).not.toContainText(ANGLE_DISCLAIMER);
    }
});

test("is listed on the homepage and the Converters category, found through search and recommended by the Guide finder", async ({ page }) => {
    await page.goto("/");
    await waitForHydration(page);
    const homeCard = page.getByRole("main").locator(`a[href="${ROUTE}"]`);
    await expect(homeCard).toHaveCount(1);
    await expect(homeCard).toContainText("Angle Converter");
    await expect(homeCard).toContainText("Convert between degrees, radians, gradians, turns and angular subdivisions.");

    await page.goto("/category/converter");
    await waitForHydration(page);
    await expect(page.getByRole("main")).toContainText("Convert units of measure and estimate currency conversions using ECB reference rates.");
    await expect(page.getByRole("main")).toContainText("You have a positive, negative or multi-turn angle in degrees, radians, gradians, turns, arcminutes or arcseconds.");
    await expect(page.getByRole("main").locator(`a[href="${ROUTE}"]`).first()).toBeVisible();

    // Search indexes the authored name, slug, tags and description. Each query reaches the Angle Converter first;
    // other tools may legitimately match a query too, so the list is not required to be exclusive.
    for (const query of ["angle", "radian", "arcsecond"]) {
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
    await finder.getByRole("button", { name: "Angle", exact: true }).click();
    await expect(finder).toContainText(RATIONALE);
    await finder.locator(`a[href="${ROUTE}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
});

test("relates the Area Converter and Calculator, and the guide explains units, signs, rounding and the pi interval", async ({ page }) => {
    await open(page);
    expect(await page.locator("[data-tool-related] a").evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual(["/tool/area-converter", "/tool/calculator"]);
    for (const heading of ["Enter and convert an angle", "Supported units and defining relationships", "Signed and multi-turn angles", "Exact rational conversion and rounding", "Radian approximation and the certified pi interval", "Input limits and privacy"]) {
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
    const main = page.getByRole("main");
    await expect(main).toContainText("360 with From Degrees (°) and To Turns (turn) gives 1 turn");
    await expect(main).toContainText("1 with From Degrees (°) and To Arcseconds (arcsec) gives 3600 arcsec");
    await expect(main).toContainText("-720 degrees gives -2 turns");
    await expect(main).toContainText("180 degrees is approximately 3.14159265358979324 rad");
    await expect(main).toContainText("the stored value is not π itself");
    await expect(main).toContainText("does not read degrees-minutes-seconds notation");
    await expect(main).toContainText("not saved, placed in the page address or sent to site analytics or diagnostics");

    await page.locator('[data-tool-related] a[href="/tool/area-converter"]').click();
    await expect(page).toHaveURL(/\/tool\/area-converter$/);
    await expect(page.getByRole("heading", { level: 1, name: "Area Converter" })).toBeVisible();
});

test("the current catalog includes Currency Converter", async ({ page, request }) => {
    expect((await request.get(ROUTE)).status()).toBe(200);
    expect((await request.get("/tool/currency-converter")).status()).toBe(200);
    await page.goto("/category/converter");
    await expect(page.getByRole("main").locator('a[href="/tool/currency-converter"]')).toHaveCount(1);
});
