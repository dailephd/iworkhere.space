import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { waitForHydration } from "./support/hydration";

/**
 * v0.8.0: Energy Converter (energy-converter) in the real production build.
 * Every expected value is hand-written from the published definitions (NIST SP 811, the SI Brochure and
 * NIST Handbook 44) and an independent fraction calculation; none is derived from production code.
 */

const ROUTE = "/tool/energy-converter";
type Unit = "j" | "kj" | "mj" | "wh" | "kwh" | "cal-th" | "kcal-th" | "btu-it";
const OPTION = [
    "Joules (J)", "Kilojoules (kJ)", "Megajoules (MJ)", "Watt-hours (Wh)", "Kilowatt-hours (kWh)",
    "Thermochemical calories (cal (th))", "Thermochemical kilocalories (kcal (th))", "International Table British thermal units (BTU (IT))",
];
const NOTE = "Enter a positive or negative energy value, or zero. Signed values can represent energy change or transfer; this tool does not calculate power or duration.";
const INVALID = "Enter a plain decimal number, such as -2, 0.5 or 1250.";
const RATIONALE = "Converts positive or negative energy amounts between joules, kilojoules, megajoules, watt-hours, kilowatt-hours, thermochemical calories and International Table BTU using exact defining factors; power, electricity cost, duration and nutrition calculations are not included.";
const LARGEST = `${"9".repeat(30)}.${"9".repeat(24)}`;

async function open(page: Page): Promise<void> {
    await page.goto(ROUTE);
    await expect(page.getByRole("heading", { level: 1, name: "Energy Converter" })).toBeVisible();
    await waitForHydration(page);
}
const value = (page: Page) => page.locator("#energy-result-value");
const notice = (page: Page) => page.locator("#energy-rounded-notice");
// The copy-failure live region stays mounted while empty; only announced (non-empty) alerts count.
const toolAlert = (page: Page) => page.locator("[data-tool-ui] [role=alert]").filter({ hasText: /\S/ });
const documentOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function convert(page: Page, amount: string, from: Unit, to: Unit): Promise<void> {
    await page.locator("#energy-from").selectOption(from);
    await page.locator("#energy-to").selectOption(to);
    await page.locator("#energy-value").fill(amount);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
}

test("is reached from the Converters category and renders its heading, metadata, note and blank labelled controls", async ({ page, request }) => {
    const html = await (await request.get(ROUTE)).text();
    expect(html).toMatch(/id="energy-value"[^>]*value=""/);
    expect(html).not.toContain('id="energy-result-value"');

    await page.goto("/category/converter");
    await waitForHydration(page);
    await page.getByRole("main").locator(`a[href="${ROUTE}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Energy Converter" })).toBeVisible();
    await expect(page).toHaveTitle("Energy Converter - iworkhere");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Convert joules, kilojoules, megajoules, watt-hours, kilowatt-hours, thermochemical calories and International Table BTU locally in your browser.");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://iworkhere.space${ROUTE}`);

    await expect(page.getByRole("region", { name: "Energy conversion" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Energy result" })).toBeVisible();
    await expect(page.getByLabel("Value", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Value", { exact: true })).toHaveAttribute("type", "text");
    await expect(page.getByLabel("From", { exact: true })).toHaveValue("kwh");
    await expect(page.getByLabel("To", { exact: true })).toHaveValue("mj");
    for (const select of ["#energy-from", "#energy-to"]) await expect(page.locator(`${select} option`)).toHaveText(OPTION);
    for (const name of ["Convert", "Swap units", "Reset"]) await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy result", exact: true })).toHaveCount(0);
    await expect(page.locator("#energy-limit")).toHaveText(NOTE);
    await expect(page.getByText("Enter an energy value and select Convert.")).toBeVisible();
    await expect(value(page)).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");
});

test("converts positive, negative and zero values exactly and discloses rounding only for repeating results", async ({ page }) => {
    await open(page);
    const exact: Array<[string, Unit, Unit, string]> = [
        ["1", "kwh", "mj", "3.6 MJ"],
        ["-2", "kwh", "mj", "-7.2 MJ"],
        ["1", "kwh", "j", "3600000 J"],
        ["1", "wh", "j", "3600 J"],
        ["-1", "wh", "j", "-3600 J"],
        ["1", "kcal-th", "j", "4184 J"],
        ["1", "cal-th", "j", "4.184 J"],
        ["1000", "cal-th", "kcal-th", "1 kcal (th)"],
        ["1", "btu-it", "j", "1055.05585262 J"],
        ["0", "btu-it", "kwh", "0 kWh"],
        ["-0", "kwh", "mj", "0 MJ"],
        ["-12.5", "cal-th", "cal-th", "-12.5 cal (th)"],
    ];
    for (const [amount, from, to, expected] of exact) {
        await convert(page, amount, from, to);
        await expect(value(page), `${amount} ${from} to ${to}`).toHaveText(expected);
        await expect(notice(page)).toHaveCount(0);
        await expect(toolAlert(page)).toHaveCount(0);
    }
    for (const [amount, from, to, expected] of [
        ["1", "j", "wh", "0.000277777777777777778 Wh"],
        ["-1", "j", "wh", "-0.000277777777777777778 Wh"],
        ["1", "kwh", "btu-it", "3412.14163312794192 BTU (IT)"],
        ["1", "j", "cal-th", "0.239005736137667304 cal (th)"],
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

test("rejects malformed, missing, oversized and unknown input with a focused, associated error and no stale result", async ({ page }) => {
    await open(page);
    await convert(page, "1", "kwh", "mj");
    await expect(value(page)).toHaveText("3.6 MJ");
    const cases: Array<[string, string]> = [
        ["1e3", INVALID],
        ["1,5", INVALID],
        ["-.5", INVALID],
        ["--2", INVALID],
        ["3.6 MJ", INVALID],
        ["", "Enter an energy value."],
        ["1".repeat(31), "Use at most 30 digits before the decimal point and 24 after it."],
        [`-${"1".repeat(31)}`, "Use at most 30 digits before the decimal point and 24 after it."],
    ];
    for (const [amount, message] of cases) {
        await convert(page, amount, "kwh", "mj");
        await expect(page.locator("#energy-value-error"), amount).toHaveText(message);
        await expect(toolAlert(page)).toHaveCount(1);
        await expect(page.locator("#energy-value")).toHaveAttribute("aria-invalid", "true");
        await expect(page.locator("#energy-value")).toBeFocused();
        await expect(value(page)).toHaveCount(0);
        await expect(page.locator("#energy-copy")).toHaveCount(0);
    }
    // A negative value is never rejected.
    await convert(page, "-0.000000000000000000000001", "kwh", "j");
    await expect(value(page)).toHaveText("-0.0000000000000000036 J");
    await expect(toolAlert(page)).toHaveCount(0);
    // A unit id outside the list (an altered option in the page) is refused by the domain, not converted.
    await page.locator("#energy-from option[value=kwh]").evaluate(option => { (option as HTMLOptionElement).value = "cal"; });
    await page.locator("#energy-from").selectOption("cal");
    await page.locator("#energy-value").fill("1");
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(page.locator("#energy-from-error")).toHaveText("Choose a unit from the list.");
    await expect(page.locator("#energy-from")).toBeFocused();
    await expect(value(page)).toHaveCount(0);
});

test("editing invalidates the result, Swap keeps the signed input without converting and Reset restores the defaults", async ({ page }) => {
    await open(page);
    await convert(page, "1", "kwh", "mj");
    await expect(value(page)).toHaveText("3.6 MJ");
    await page.locator("#energy-value").fill("2");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("7.2 MJ");
    await page.locator("#energy-to").selectOption("kj");
    await expect(value(page)).toHaveCount(0);

    await convert(page, "-3.6", "mj", "kwh");
    await expect(value(page)).toHaveText("-1 kWh");
    await page.getByRole("button", { name: "Swap units", exact: true }).click();
    await expect(page.locator("#energy-from")).toHaveValue("kwh");
    await expect(page.locator("#energy-to")).toHaveValue("mj");
    await expect(page.locator("#energy-value")).toHaveValue("-3.6");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("-12.96 MJ");

    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.locator("#energy-value")).toHaveValue("");
    await expect(page.locator("#energy-value")).toBeFocused();
    await expect(page.locator("#energy-from")).toHaveValue("kwh");
    await expect(page.locator("#energy-to")).toHaveValue("mj");
    await expect(value(page)).toHaveCount(0);
    await expect(toolAlert(page)).toHaveCount(0);
});

test("works from the keyboard alone, including Enter", async ({ page }) => {
    await open(page);
    await page.locator("#energy-value").focus();
    await page.keyboard.type("-2");
    await page.keyboard.press("Enter");
    await expect(value(page)).toHaveText("-7.2 MJ");
    await page.keyboard.press("Tab");
    await expect(page.locator("#energy-from")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#energy-to")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Convert", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Swap units", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#energy-from")).toHaveValue("mj");
    await expect(value(page)).toHaveCount(0);
});

test("copies exactly the displayed number and an unambiguous energy unit symbol, without the rounding marker", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page);
    for (const [amount, from, to, expected] of [
        ["1", "kwh", "mj", "3.6 MJ"],
        ["-2", "kwh", "mj", "-7.2 MJ"],
        ["4184", "j", "kcal-th", "1 kcal (th)"],
        ["1", "kwh", "btu-it", "3412.14163312794192 BTU (IT)"],
        ["1", "j", "cal-th", "0.239005736137667304 cal (th)"],
    ] as const) {
        await convert(page, amount, from, to);
        await page.getByRole("button", { name: "Copy result", exact: true }).click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    }
    // A later edit invalidates the copied state.
    await page.locator("#energy-value").fill("2");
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
            Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("denied 1055.05585262")) } });
        });
        await open(page);
        await convert(page, "1", "btu-it", "j");
        await page.getByRole("button", { name: "Copy result", exact: true }).click();
        await expect(toolAlert(page)).toHaveText("Copying failed. Select the result above and copy it manually.");
        await expect(value(page)).toHaveText("1055.05585262 J");
        await expect.poll(() => consoleError.length).toBe(1);
        expect(consoleError[0]).toContain("Clipboard write failed");
        for (const leaked of ["1055.05585262", "denied", "BTU", "btu"]) expect(consoleError[0]).not.toContain(leaked);
        expect(pageError).toEqual([]);
    } finally {
        await context.close();
    }
});

for (const viewport of [{ width: 320, height: 844 }, { width: 390, height: 844 }, { width: 1280, height: 720 }, { width: 1440, height: 900 }]) {
    test(`keeps long unit labels and long signed results within ${viewport.width}x${viewport.height} without horizontal overflow`, async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the explicit viewport matrix.");
        await page.setViewportSize(viewport);
        await open(page);
        // The two longest labels are selected while measuring.
        await page.locator("#energy-from").selectOption("btu-it");
        await page.locator("#energy-to").selectOption("kcal-th");
        await expect(page.locator("#energy-from option:checked")).toHaveText("International Table British thermal units (BTU (IT))");
        await expect(page.locator("#energy-to option:checked")).toHaveText("Thermochemical kilocalories (kcal (th))");
        const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
        const [amount, from, to] = [await box("#energy-value"), await box("#energy-from"), await box("#energy-to")];
        if (viewport.width >= 640) {
            expect(Math.abs(amount.y - from.y)).toBeLessThanOrEqual(1);
            expect(Math.abs(from.y - to.y)).toBeLessThanOrEqual(1);
            expect(amount.x + amount.width).toBeLessThanOrEqual(from.x);
            expect(from.x + from.width).toBeLessThanOrEqual(to.x);
        } else {
            expect(amount.y + amount.height).toBeLessThanOrEqual(from.y);
            expect(from.y + from.height).toBeLessThanOrEqual(to.y);
        }
        for (const selector of ["#energy-value", "#energy-from", "#energy-to", "#energy-convert", "#energy-swap", "#energy-reset"]) {
            const one = await box(selector);
            expect(one.height, selector).toBeGreaterThanOrEqual(44);
            expect(one.x, selector).toBeGreaterThanOrEqual(0);
            expect(one.x + one.width, selector).toBeLessThanOrEqual(viewport.width);
        }
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
        // The longest supported negative input with the largest exact ratio (1 kWh = 3600000 J) must wrap rather than widen the page.
        await convert(page, `-${LARGEST}`, "kwh", "j");
        await expect(value(page)).toHaveText(`-35${"9".repeat(35)}.${"9".repeat(17)}64 J`);
        const result = await box("#energy-result-value");
        expect(result.x + result.width).toBeLessThanOrEqual(viewport.width);
        // A long rounded negative result with the BTU symbol also wraps.
        await convert(page, `-${LARGEST}`, "kwh", "btu-it");
        await expect(value(page)).toHaveText(`-3412141633127941920${"0".repeat(15)} BTU (IT)`);
        expect((await box("#energy-result-value")).x + (await box("#energy-result-value")).width).toBeLessThanOrEqual(viewport.width);
        // Every control stays reachable by scrolling, including Copy below a long result.
        for (const selector of ["#energy-value", "#energy-reset", "#energy-copy"]) {
            await page.locator(selector).scrollIntoViewIfNeeded();
            await expect(page.locator(selector)).toBeInViewport();
        }
        expect((await box("#energy-copy")).height).toBeGreaterThanOrEqual(44);
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
    });
}

test("changing the appearance keeps the entered value, units and result", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the theme switch.");
    await open(page);
    await convert(page, "-2", "kwh", "j");
    await expect(value(page)).toHaveText("-7200000 J");
    await page.getByRole("button", { name: "Themes", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Appearance settings" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radio", { name: "One Dark", exact: true }).check();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "onedark");
    await expect(page.locator("#energy-value")).toHaveValue("-2");
    await expect(page.locator("#energy-to")).toHaveValue("j");
    await expect(value(page)).toHaveText("-7200000 J");
});

test("is listed on the homepage and the Converters category, found through search and recommended by the Guide finder", async ({ page }) => {
    await page.goto("/");
    await waitForHydration(page);
    const homeCard = page.getByRole("main").locator(`a[href="${ROUTE}"]`);
    await expect(homeCard).toHaveCount(1);
    await expect(homeCard).toContainText("Energy Converter");
    await expect(homeCard).toContainText("Convert between joules, watt-hours, calories and British thermal units.");

    await page.goto("/category/converter");
    await waitForHydration(page);
    await expect(page.getByRole("main")).toContainText("You have a positive or negative amount of energy in J, kJ, MJ, Wh, kWh, thermochemical calories or kilocalories, or International Table BTU.");
    await expect(page.getByRole("main").locator(`a[href="${ROUTE}"]`).first()).toBeVisible();

    // Each query is a registered name word or tag of the Energy Converter, and no other tool carries it.
    for (const query of ["energy", "joule", "kwh", "calorie", "btu"]) {
        await page.goto("/discover");
        await waitForHydration(page);
        await page.getByLabel("Search", { exact: true }).fill(query);
        await expect(page.locator("main .ds-results li a").first(), query).toHaveAttribute("href", ROUTE);
        await expect(page.locator("main .ds-results li a"), query).toHaveCount(1);
    }
    await page.locator("main .ds-results li a").first().click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));

    await page.goto("/guide");
    await waitForHydration(page);
    const finder = page.locator("[data-guide-finder]");
    await finder.getByRole("button", { name: "Converters", exact: true }).click();
    await expect(finder).toContainText("What do you want to convert?");
    await expect(finder.locator("[data-guide-choice]")).toHaveCount(13);
    await finder.getByRole("button", { name: "Energy", exact: true }).click();
    await expect(finder).toContainText(RATIONALE);
    await finder.locator(`a[href="${ROUTE}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
});

test("the related tools are the Percentage Calculator and the Power Converter, and the guide explains signed energy, energy versus power, variants and sources", async ({ page }) => {
    await open(page);
    expect(await page.locator("[data-tool-related] a").evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual(["/tool/percentage-calculator", "/tool/power-converter"]);
    for (const heading of ["Convert an energy amount", "Positive, negative and zero amounts", "Energy, not power", "Calorie and BTU variants, defining factors and sources", "Exact arithmetic and rounding", "Input format and privacy"]) {
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
    const main = page.getByRole("main");
    await expect(main).toContainText("1 with From Kilowatt-hours (kWh) and To Megajoules (MJ) gives 3.6 MJ");
    await expect(main).toContainText("1 with From Thermochemical kilocalories (kcal (th)) and To Joules (J) gives 4184 J");
    await expect(main).toContainText("so -2 kWh gives -7.2 MJ");
    await expect(main).toContainText("BTU (IT), is exactly 1055.05585262 J");
    await expect(main).toContainText("offers no unqualified calorie or BTU");
    await expect(main).toContainText("it does not convert watts or horsepower");
    // The Power Converter is now available and linked once, as a related tool; the energy guide prose is unchanged.
    await expect(page.locator('[data-tool-related] a[href="/tool/power-converter"]')).toHaveCount(1);
    await expect(page.locator('[data-tool-related] a[href="/tool/power-converter"]')).toContainText("Power Converter");
});
