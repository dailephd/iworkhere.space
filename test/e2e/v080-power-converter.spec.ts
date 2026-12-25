import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { waitForHydration } from "./support/hydration";

/**
 * v0.8.0: Power Converter (power-converter) in the real production build.
 * Every expected value is hand-written from the published definitions (550 ft·lbf/s for mechanical horsepower and
 * 75 kgf·m/s for metric horsepower, with the international foot and pound and standard gravity, per OIML D 2,
 * NIST SP 811 and NIST Handbook 44) and an independent fraction calculation; none is derived from production code.
 */

const ROUTE = "/tool/power-converter";
type Unit = "w" | "kw" | "mw" | "hp-mech" | "hp-metric";
const OPTION = ["Watts (W)", "Kilowatts (kW)", "Megawatts (MW)", "Mechanical horsepower", "Metric horsepower"];
const NOTE = "Enter a positive or negative power value, or zero. Mechanical and metric horsepower are different units. This tool does not calculate energy or duration.";
const INVALID = "Enter a plain decimal number, such as -2, 0.5 or 1250.";
const RATIONALE = "Converts positive or negative power between watts, kilowatts, megawatts, mechanical horsepower and metric horsepower using exact defining factors, keeping the two horsepower units distinct; energy, duration, torque, efficiency and electricity cost calculations are not included.";
const LARGEST = `${"9".repeat(30)}.${"9".repeat(24)}`;

async function open(page: Page): Promise<void> {
    await page.goto(ROUTE);
    await expect(page.getByRole("heading", { level: 1, name: "Power Converter" })).toBeVisible();
    await waitForHydration(page);
}
const value = (page: Page) => page.locator("#power-result-value");
const notice = (page: Page) => page.locator("#power-rounded-notice");
// The copy-failure live region stays mounted while empty; only announced (non-empty) alerts count.
const toolAlert = (page: Page) => page.locator("[data-tool-ui] [role=alert]").filter({ hasText: /\S/ });
const documentOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function convert(page: Page, amount: string, from: Unit, to: Unit): Promise<void> {
    await page.locator("#power-from").selectOption(from);
    await page.locator("#power-to").selectOption(to);
    await page.locator("#power-value").fill(amount);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
}

test("is reached from the Converters category and renders its heading, metadata, note and blank labelled controls", async ({ page, request }) => {
    const html = await (await request.get(ROUTE)).text();
    expect(html).toMatch(/id="power-value"[^>]*value=""/);
    expect(html).not.toContain('id="power-result-value"');

    await page.goto("/category/converter");
    await waitForHydration(page);
    await page.getByRole("main").locator(`a[href="${ROUTE}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Power Converter" })).toBeVisible();
    await expect(page).toHaveTitle("Power Converter - iworkhere");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Convert watts, kilowatts, megawatts, mechanical horsepower and metric horsepower locally in your browser.");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://iworkhere.space${ROUTE}`);

    await expect(page.getByRole("region", { name: "Power conversion" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Power result" })).toBeVisible();
    await expect(page.getByLabel("Value", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Value", { exact: true })).toHaveAttribute("type", "text");
    await expect(page.getByLabel("From", { exact: true })).toHaveValue("hp-mech");
    await expect(page.getByLabel("To", { exact: true })).toHaveValue("kw");
    for (const select of ["#power-from", "#power-to"]) await expect(page.locator(`${select} option`)).toHaveText(OPTION);
    for (const name of ["Convert", "Swap units", "Reset"]) await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy result", exact: true })).toHaveCount(0);
    await expect(page.locator("#power-limit")).toHaveText(NOTE);
    await expect(page.getByText("Enter a power value and select Convert.")).toBeVisible();
    await expect(value(page)).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");
});

test("converts positive, negative and zero values exactly and discloses rounding only for repeating results", async ({ page }) => {
    await open(page);
    const exact: Array<[string, Unit, Unit, string]> = [
        ["1", "hp-mech", "kw", "0.74569987158227022 kW"],
        ["1", "hp-metric", "kw", "0.73549875 kW"],
        ["1", "mw", "kw", "1000 kW"],
        ["1", "kw", "w", "1000 W"],
        ["1", "hp-mech", "w", "745.69987158227022 W"],
        ["1", "hp-metric", "w", "735.49875 W"],
        ["-5", "kw", "w", "-5000 W"],
        ["-1", "hp-mech", "w", "-745.69987158227022 W"],
        ["1", "hp-mech", "hp-metric", "1.013869665424 hp (metric)"],
        ["0", "mw", "w", "0 W"],
        ["-0", "hp-mech", "kw", "0 kW"],
        ["-12.5", "hp-metric", "hp-metric", "-12.5 hp (metric)"],
    ];
    for (const [amount, from, to, expected] of exact) {
        await convert(page, amount, from, to);
        await expect(value(page), `${amount} ${from} to ${to}`).toHaveText(expected);
        await expect(notice(page)).toHaveCount(0);
        await expect(toolAlert(page)).toHaveCount(0);
    }
    // The inverse horsepower ratio and both watt-to-horsepower ratios never terminate.
    for (const [amount, from, to, expected] of [
        ["1", "hp-metric", "hp-mech", "0.986320070619531052 hp (mechanical)"],
        ["-1", "hp-metric", "hp-mech", "-0.986320070619531052 hp (mechanical)"],
        ["1", "w", "hp-mech", "0.00134102208959502793 hp (mechanical)"],
        ["1", "w", "hp-metric", "0.00135962161730390432 hp (metric)"],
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
    await convert(page, "1", "mw", "kw");
    await expect(value(page)).toHaveText("1000 kW");
    const cases: Array<[string, string]> = [
        ["1e3", INVALID],
        ["1,5", INVALID],
        ["-.5", INVALID],
        ["--2", INVALID],
        ["746 W", INVALID],
        ["", "Enter a power value."],
        ["1".repeat(31), "Use at most 30 digits before the decimal point and 24 after it."],
        [`-${"1".repeat(31)}`, "Use at most 30 digits before the decimal point and 24 after it."],
    ];
    for (const [amount, message] of cases) {
        await convert(page, amount, "hp-mech", "kw");
        await expect(page.locator("#power-value-error"), amount).toHaveText(message);
        await expect(toolAlert(page)).toHaveCount(1);
        await expect(page.locator("#power-value")).toHaveAttribute("aria-invalid", "true");
        await expect(page.locator("#power-value")).toBeFocused();
        await expect(value(page)).toHaveCount(0);
        await expect(page.locator("#power-copy")).toHaveCount(0);
    }
    // A negative value is never rejected.
    await convert(page, "-0.000000000000000000000001", "kw", "w");
    await expect(value(page)).toHaveText("-0.000000000000000000001 W");
    await expect(toolAlert(page)).toHaveCount(0);
    // A unit id outside the list (an altered option in the page, here an unqualified horsepower) is refused by the domain.
    await page.locator("#power-from option[value=hp-mech]").evaluate(option => { (option as HTMLOptionElement).value = "hp"; });
    await page.locator("#power-from").selectOption("hp");
    await page.locator("#power-value").fill("1");
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(page.locator("#power-from-error")).toHaveText("Choose a unit from the list.");
    await expect(page.locator("#power-from")).toBeFocused();
    await expect(value(page)).toHaveCount(0);
});

test("editing invalidates the result, Swap keeps the signed input without converting and Reset restores the defaults", async ({ page }) => {
    await open(page);
    await convert(page, "1", "hp-mech", "kw");
    await expect(value(page)).toHaveText("0.74569987158227022 kW");
    await page.locator("#power-value").fill("2");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("1.49139974316454044 kW");
    await page.locator("#power-to").selectOption("w");
    await expect(value(page)).toHaveCount(0);

    await convert(page, "-7.5", "hp-metric", "hp-mech");
    await expect(value(page)).toHaveText("-7.39740052964648289 hp (mechanical)");
    await page.getByRole("button", { name: "Swap units", exact: true }).click();
    await expect(page.locator("#power-from")).toHaveValue("hp-mech");
    await expect(page.locator("#power-to")).toHaveValue("hp-metric");
    await expect(page.locator("#power-value")).toHaveValue("-7.5");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("-7.60402249068 hp (metric)");
    await expect(notice(page)).toHaveCount(0);

    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.locator("#power-value")).toHaveValue("");
    await expect(page.locator("#power-value")).toBeFocused();
    await expect(page.locator("#power-from")).toHaveValue("hp-mech");
    await expect(page.locator("#power-to")).toHaveValue("kw");
    await expect(value(page)).toHaveCount(0);
    await expect(toolAlert(page)).toHaveCount(0);
});

test("works from the keyboard alone, including Enter", async ({ page }) => {
    await open(page);
    await page.locator("#power-value").focus();
    await page.keyboard.type("-2");
    await page.keyboard.press("Enter");
    await expect(value(page)).toHaveText("-1.49139974316454044 kW");
    await page.keyboard.press("Tab");
    await expect(page.locator("#power-from")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#power-to")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Convert", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Swap units", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#power-from")).toHaveValue("kw");
    await expect(value(page)).toHaveCount(0);
});

test("copies exactly the displayed number and the named horsepower variant, without the rounding marker", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page);
    for (const [amount, from, to, expected] of [
        ["1", "hp-mech", "kw", "0.74569987158227022 kW"],
        ["1", "hp-metric", "kw", "0.73549875 kW"],
        ["1", "mw", "kw", "1000 kW"],
        ["-5", "kw", "w", "-5000 W"],
        ["1", "hp-mech", "hp-metric", "1.013869665424 hp (metric)"],
        ["1", "w", "hp-mech", "0.00134102208959502793 hp (mechanical)"],
        ["-1", "kw", "hp-metric", "-1.35962161730390432 hp (metric)"],
    ] as const) {
        await convert(page, amount, from, to);
        await page.getByRole("button", { name: "Copy result", exact: true }).click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    }
    // A later edit invalidates the copied state.
    await page.locator("#power-value").fill("2");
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
            Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: () => Promise.reject(new Error("denied 745.69987158227022")) } });
        });
        await open(page);
        await convert(page, "1", "hp-mech", "w");
        await page.getByRole("button", { name: "Copy result", exact: true }).click();
        await expect(toolAlert(page)).toHaveText("Copying failed. Select the result above and copy it manually.");
        await expect(value(page)).toHaveText("745.69987158227022 W");
        await expect.poll(() => consoleError.length).toBe(1);
        expect(consoleError[0]).toContain("Clipboard write failed");
        for (const leaked of ["745.69987158227022", "denied", "hp-mech", "mechanical"]) expect(consoleError[0]).not.toContain(leaked);
        expect(pageError).toEqual([]);
    } finally {
        await context.close();
    }
});

for (const viewport of [{ width: 320, height: 844 }, { width: 390, height: 844 }, { width: 1280, height: 720 }, { width: 1440, height: 900 }]) {
    test(`keeps the unit labels and long signed results within ${viewport.width}x${viewport.height} without horizontal overflow`, async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the explicit viewport matrix.");
        await page.setViewportSize(viewport);
        await open(page);
        // The two longest labels are selected while measuring.
        await page.locator("#power-from").selectOption("hp-mech");
        await page.locator("#power-to").selectOption("hp-metric");
        await expect(page.locator("#power-from option:checked")).toHaveText("Mechanical horsepower");
        await expect(page.locator("#power-to option:checked")).toHaveText("Metric horsepower");
        const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
        const [amount, from, to] = [await box("#power-value"), await box("#power-from"), await box("#power-to")];
        if (viewport.width >= 640) {
            expect(Math.abs(amount.y - from.y)).toBeLessThanOrEqual(1);
            expect(Math.abs(from.y - to.y)).toBeLessThanOrEqual(1);
            expect(amount.x + amount.width).toBeLessThanOrEqual(from.x);
            expect(from.x + from.width).toBeLessThanOrEqual(to.x);
        } else {
            expect(amount.y + amount.height).toBeLessThanOrEqual(from.y);
            expect(from.y + from.height).toBeLessThanOrEqual(to.y);
        }
        for (const selector of ["#power-value", "#power-from", "#power-to", "#power-convert", "#power-swap", "#power-reset"]) {
            const one = await box(selector);
            expect(one.height, selector).toBeGreaterThanOrEqual(44);
            expect(one.x, selector).toBeGreaterThanOrEqual(0);
            expect(one.x + one.width, selector).toBeLessThanOrEqual(viewport.width);
        }
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
        // The longest supported negative input in mechanical horsepower, shown exactly in watts (33 + 38 digits), must wrap.
        await convert(page, `-${LARGEST}`, "hp-mech", "w");
        await expect(value(page)).toHaveText(`-745699871582270219999999999999999.${"9".repeat(21)}25430012841772978 W`);
        const result = await box("#power-result-value");
        expect(result.x + result.width).toBeLessThanOrEqual(viewport.width);
        // A long rounded negative result with a horsepower symbol also wraps.
        await convert(page, `-${LARGEST}`, "mw", "hp-metric");
        await expect(value(page)).toHaveText(`-135962161730390432${"0".repeat(16)} hp (metric)`);
        expect((await box("#power-result-value")).x + (await box("#power-result-value")).width).toBeLessThanOrEqual(viewport.width);
        // Every control stays reachable by scrolling, including Copy below a long result.
        for (const selector of ["#power-value", "#power-reset", "#power-copy"]) {
            await page.locator(selector).scrollIntoViewIfNeeded();
            await expect(page.locator(selector)).toBeInViewport();
        }
        expect((await box("#power-copy")).height).toBeGreaterThanOrEqual(44);
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
    });
}

test("changing the appearance keeps the entered value, units and result", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the theme switch.");
    await open(page);
    await convert(page, "-2", "hp-mech", "w");
    await expect(value(page)).toHaveText("-1491.39974316454044 W");
    await page.getByRole("button", { name: "Themes", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Appearance settings" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radio", { name: "One Dark", exact: true }).check();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "onedark");
    await expect(page.locator("#power-value")).toHaveValue("-2");
    await expect(page.locator("#power-to")).toHaveValue("w");
    await expect(value(page)).toHaveText("-1491.39974316454044 W");
});

test("is listed on the homepage and the Converters category, found through search and recommended by the Guide finder", async ({ page }) => {
    await page.goto("/");
    await waitForHydration(page);
    const homeCard = page.getByRole("main").locator(`a[href="${ROUTE}"]`);
    await expect(homeCard).toHaveCount(1);
    await expect(homeCard).toContainText("Power Converter");
    await expect(homeCard).toContainText("Convert between watts, kilowatts, megawatts and distinct horsepower units.");

    await page.goto("/category/converter");
    await waitForHydration(page);
    await expect(page.getByRole("main")).toContainText("You have a positive or negative power in W, kW, MW, mechanical horsepower or metric horsepower.");
    await expect(page.getByRole("main").locator(`a[href="${ROUTE}"]`).first()).toBeVisible();

    // Search indexes the authored name, slug, tags and description. Each assigned tag reaches the Power Converter first;
    // "watt" also reaches the Energy Converter through "watt-hours" in its description, and nothing else.
    for (const [query, expected] of [
        ["power", [ROUTE]],
        ["watt", [ROUTE, "/tool/energy-converter"]],
        ["kilowatt", [ROUTE]],
        ["megawatt", [ROUTE]],
        ["horsepower", [ROUTE]],
    ] as const) {
        await page.goto("/discover");
        await waitForHydration(page);
        await page.getByLabel("Search", { exact: true }).fill(query);
        await expect(page.locator("main .ds-results li a"), query).toHaveCount(expected.length);
        await expect.poll(() => page.locator("main .ds-results li a").evaluateAll(list => list.map(a => a.getAttribute("href"))), { message: query }).toEqual([...expected]);
    }
    await page.locator("main .ds-results li a").first().click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));

    await page.goto("/guide");
    await waitForHydration(page);
    const finder = page.locator("[data-guide-finder]");
    await finder.getByRole("button", { name: "Converters", exact: true }).click();
    await expect(finder).toContainText("What do you want to convert?");
    await expect(finder.locator("[data-guide-choice]")).toHaveCount(13);
    await finder.getByRole("button", { name: "Power", exact: true }).click();
    await expect(finder).toContainText(RATIONALE);
    await finder.locator(`a[href="${ROUTE}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
});

test("relates the Energy Converter and the Percentage Calculator, and the guide explains signed power, both horsepower units and power versus energy", async ({ page }) => {
    await open(page);
    expect(await page.locator("[data-tool-related] a").evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual(["/tool/energy-converter", "/tool/percentage-calculator"]);
    for (const heading of ["Convert a power", "Positive, negative and zero values", "Mechanical and metric horsepower", "Power, not energy", "Exact arithmetic and rounding", "Input format and privacy"]) {
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
    const main = page.getByRole("main");
    await expect(main).toContainText("1 with From Megawatts (MW) and To Kilowatts (kW) gives 1000 kW");
    await expect(main).toContainText("1 mechanical horsepower is exactly 745.69987158227022 W");
    await expect(main).toContainText("1 metric horsepower is exactly 735.49875 W");
    await expect(main).toContainText("so -5 kW gives -5000 W");
    await expect(main).toContainText("electrical and boiler horsepower are not offered");
    await expect(main).toContainText("it does not convert watts to watt-hours");

    // The relationship is reciprocal: the Energy Converter links back to the Power Converter.
    await page.locator('[data-tool-related] a[href="/tool/energy-converter"]').click();
    await expect(page).toHaveURL(/\/tool\/energy-converter$/);
    await expect(page.getByRole("heading", { level: 1, name: "Energy Converter" })).toBeVisible();
    await page.locator('[data-tool-related] a[href="/tool/power-converter"]').click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Power Converter" })).toBeVisible();
});

test("the current catalog includes Currency Converter", async ({ page, request }) => {
    expect((await request.get("/tool/currency-converter")).status()).toBe(200);
    await page.goto("/category/converter");
    await expect(page.getByRole("main").locator('a[href="/tool/currency-converter"]')).toHaveCount(1);
});
