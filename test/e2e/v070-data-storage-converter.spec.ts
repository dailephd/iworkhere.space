import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { waitForHydration } from "./support/hydration";

/**
 * v0.7.0 B4: Data Storage Converter (data-storage-converter) in the real production build.
 * Every expected value is hand-written from the defining ratios (1 B = 8 bit, 1000^n and 1024^n bytes) with exact
 * integer arithmetic; none is derived from production code.
 */

const ROUTE = "/tool/data-storage-converter";
type Unit = "bit" | "B" | "kB" | "MB" | "GB" | "TB" | "PB" | "KiB" | "MiB" | "GiB" | "TiB" | "PiB";
const OPTION = [
    "Bit (bit)", "Byte (B)", "Kilobyte (kB)", "Megabyte (MB)", "Gigabyte (GB)", "Terabyte (TB)", "Petabyte (PB)",
    "Kibibyte (KiB)", "Mebibyte (MiB)", "Gibibyte (GiB)", "Tebibyte (TiB)", "Pebibyte (PiB)",
];
const OPTION_VALUE = ["bit", "B", "kB", "MB", "GB", "TB", "PB", "KiB", "MiB", "GiB", "TiB", "PiB"];
const NEGATIVE_MESSAGE = "A data storage amount cannot be negative. Enter zero or a positive amount.";
const LARGEST = `${"9".repeat(30)}.${"9".repeat(24)}`;
const SMALLEST = "0.000000000000000000000001";

async function open(page: Page): Promise<void> {
    await page.goto(ROUTE);
    await expect(page.getByRole("heading", { level: 1, name: "Data Storage Converter" })).toBeVisible();
    await waitForHydration(page);
}
const value = (page: Page) => page.locator("#data-storage-result-value");
const roundedNotice = (page: Page) => page.locator("#data-storage-rounded-notice");
// The copy-failure live region stays mounted while empty; only announced (non-empty) alerts count.
const toolAlert = (page: Page) => page.locator("[data-tool-ui] [role=alert]").filter({ hasText: /\S/ });
const documentOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function convert(page: Page, amount: string, from: Unit, to: Unit): Promise<void> {
    await page.locator("#data-storage-from").selectOption(from);
    await page.locator("#data-storage-to").selectOption(to);
    await page.locator("#data-storage-value").fill(amount);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
}

test("is reached from the Converters category and renders its heading, metadata and blank labelled controls", async ({ page, request }) => {
    const html = await (await request.get(ROUTE)).text();
    expect(html).toMatch(/id="data-storage-value"[^>]*value=""/);
    expect(html).not.toContain('id="data-storage-result-value"');

    await page.goto("/category/converter");
    await waitForHydration(page);
    await page.getByRole("main").locator(`a[href="${ROUTE}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Data Storage Converter" })).toBeVisible();
    await expect(page).toHaveTitle("Data Storage Converter - iworkhere");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", "Convert bits, bytes, kilobytes, gigabytes and binary storage units locally in your browser with exact arithmetic.");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://iworkhere.space${ROUTE}`);

    await expect(page.getByLabel("Value", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Value", { exact: true })).toHaveAttribute("type", "text");
    await expect(page.getByLabel("From", { exact: true })).toHaveValue("GB");
    await expect(page.getByLabel("To", { exact: true })).toHaveValue("GiB");
    for (const select of ["#data-storage-from", "#data-storage-to"]) {
        await expect(page.locator(`${select} option`)).toHaveText(OPTION);
        expect(await page.locator(`${select} option`).evaluateAll(list => list.map(option => (option as HTMLOptionElement).value))).toEqual(OPTION_VALUE);
    }
    for (const name of ["Convert", "Swap units", "Reset"]) await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy result", exact: true })).toHaveCount(0);
    await expect(page.getByText("1 byte (B) is 8 bits (bit). kB, MB, GB, TB and PB use powers of 1000; KiB, MiB, GiB, TiB and PiB use powers of 1024, so 1 GB is exactly 0.931322574615478515625 GiB.")).toBeVisible();
    await expect(value(page)).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");
});

test("converts decimal, binary, fractional and very large values exactly and never shows a rounding notice", async ({ page }) => {
    await open(page);
    const exact: Array<[string, Unit, Unit, string]> = [
        ["1", "GB", "GiB", "0.931322574615478515625 GiB"],
        ["1", "GiB", "GB", "1.073741824 GB"],
        ["1", "KiB", "kB", "1.024 kB"],
        ["1", "kB", "KiB", "0.9765625 KiB"],
        ["1", "KiB", "B", "1024 B"],
        ["1", "kB", "B", "1000 B"],
        ["1", "B", "bit", "8 bit"],
        ["0.5", "B", "bit", "4 bit"],
        ["0.125", "B", "bit", "1 bit"],
        ["1", "bit", "PB", "0.000000000000000125 PB"],
        ["1", "PiB", "bit", "9007199254740992 bit"],
        ["9007199254740993", "bit", "B", "1125899906842624.125 B"],
        ["-0", "GB", "GiB", "0 GiB"],
        ["12.5", "MiB", "MiB", "12.5 MiB"],
    ];
    for (const [amount, from, to, expected] of exact) {
        await convert(page, amount, from, to);
        await expect(value(page), `${amount} ${from} to ${to}`).toHaveText(expected);
        await expect(roundedNotice(page)).toHaveCount(0);
    }
});

test("rejects negative and malformed input with a focused, associated error and no stale result", async ({ page }) => {
    await open(page);
    await convert(page, "1", "KiB", "B");
    await expect(value(page)).toHaveText("1024 B");
    const cases: Array<[string, string]> = [
        ["-1", NEGATIVE_MESSAGE],
        [`-${SMALLEST}`, NEGATIVE_MESSAGE],
        ["", "Enter a data storage amount."],
        ["1e3", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
        ["1,5", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
        ["1 GB", "Enter a plain decimal number, such as 2, 0.5 or 1250."],
        ["1".repeat(31), "Use at most 30 digits before the decimal point and 24 after it."],
    ];
    for (const [amount, message] of cases) {
        await convert(page, amount, "GB", "GiB");
        await expect(page.locator("#data-storage-value-error"), amount).toHaveText(message);
        await expect(toolAlert(page)).toHaveCount(1);
        await expect(page.locator("#data-storage-value")).toHaveAttribute("aria-invalid", "true");
        await expect(page.locator("#data-storage-value")).toBeFocused();
        await expect(value(page)).toHaveCount(0);
        await expect(page.locator("#data-storage-copy")).toHaveCount(0);
    }
});

test("editing invalidates the result, Swap does not convert and Reset restores the defaults", async ({ page }) => {
    await open(page);
    await convert(page, "1", "KiB", "B");
    await expect(value(page)).toHaveText("1024 B");
    await page.locator("#data-storage-value").fill("2");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("2048 B");
    await page.locator("#data-storage-to").selectOption("bit");
    await expect(value(page)).toHaveCount(0);

    await convert(page, "5", "GB", "GiB");
    await expect(value(page)).toHaveText("4.656612873077392578125 GiB");
    await page.getByRole("button", { name: "Swap units", exact: true }).click();
    await expect(page.locator("#data-storage-from")).toHaveValue("GiB");
    await expect(page.locator("#data-storage-to")).toHaveValue("GB");
    await expect(page.locator("#data-storage-value")).toHaveValue("5");
    await expect(value(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Convert", exact: true }).click();
    await expect(value(page)).toHaveText("5.36870912 GB");

    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.locator("#data-storage-value")).toHaveValue("");
    await expect(page.locator("#data-storage-value")).toBeFocused();
    await expect(page.locator("#data-storage-from")).toHaveValue("GB");
    await expect(page.locator("#data-storage-to")).toHaveValue("GiB");
    await expect(value(page)).toHaveCount(0);
});

test("works from the keyboard alone, including Enter", async ({ page }) => {
    await open(page);
    await page.locator("#data-storage-value").focus();
    await page.keyboard.type("2");
    await page.keyboard.press("Enter");
    await expect(value(page)).toHaveText("1.86264514923095703125 GiB");
    await page.keyboard.press("Tab");
    await expect(page.locator("#data-storage-from")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#data-storage-to")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Convert", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Swap units", exact: true })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#data-storage-from")).toHaveValue("GiB");
    await expect(value(page)).toHaveCount(0);
});

test("copies exactly the displayed number and the case-preserved unit symbol", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page);
    for (const [amount, from, to, expected] of [
        ["1", "KiB", "B", "1024 B"],
        ["1", "PiB", "bit", "9007199254740992 bit"],
        ["1", "GB", "GiB", "0.931322574615478515625 GiB"],
        ["1", "bit", "PiB", "0.00000000000000011102230246251565404236316680908203125 PiB"],
    ] as const) {
        await convert(page, amount, from, to);
        await page.getByRole("button", { name: "Copy result", exact: true }).click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
    }
});

for (const viewport of [{ width: 320, height: 844 }, { width: 390, height: 844 }, { width: 1280, height: 720 }, { width: 1440, height: 900 }]) {
    test(`keeps full unit labels and long exact results within ${viewport.width}x${viewport.height} without horizontal overflow`, async ({ page, context }, testInfo) => {
        test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the explicit viewport matrix.");
        await context.grantPermissions(["clipboard-read", "clipboard-write"]);
        await page.setViewportSize(viewport);
        await open(page);
        // Two of the longest labels are selected while measuring.
        await page.locator("#data-storage-from").selectOption("MiB");
        await page.locator("#data-storage-to").selectOption("TiB");
        await expect(page.locator("#data-storage-from option:checked")).toHaveText("Mebibyte (MiB)");
        await expect(page.locator("#data-storage-to option:checked")).toHaveText("Tebibyte (TiB)");
        const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
        const [amount, from, to] = [await box("#data-storage-value"), await box("#data-storage-from"), await box("#data-storage-to")];
        if (viewport.width >= 640) {
            expect(Math.abs(amount.y - from.y)).toBeLessThanOrEqual(1);
            expect(Math.abs(from.y - to.y)).toBeLessThanOrEqual(1);
            expect(amount.x + amount.width).toBeLessThanOrEqual(from.x);
            expect(from.x + from.width).toBeLessThanOrEqual(to.x);
        } else {
            expect(amount.y + amount.height).toBeLessThanOrEqual(from.y);
            expect(from.y + from.height).toBeLessThanOrEqual(to.y);
        }
        for (const selector of ["#data-storage-value", "#data-storage-from", "#data-storage-to", "#data-storage-convert", "#data-storage-swap", "#data-storage-reset"]) {
            const one = await box(selector);
            expect(one.height, selector).toBeGreaterThanOrEqual(44);
            expect(one.x, selector).toBeGreaterThanOrEqual(0);
            expect(one.x + one.width, selector).toBeLessThanOrEqual(viewport.width);
        }
        expect(await documentOverflow(page)).toBeLessThanOrEqual(0);

        // Beyond the safe-integer limit, the widest integer output (46 digits), the longest fraction (77 places) with a
        // binary destination symbol: each wraps rather than widening the page, and copies in full.
        for (const [amountText, fromUnit, toUnit, expected] of [
            ["9007199254740993", "bit", "B", "1125899906842624.125 B"],
            [LARGEST, "PiB", "bit", "9007199254740991999999999999999999999999999999.999999990992800745259008 bit"],
            [SMALLEST, "bit", "PiB", "0.00000000000000000000000000000000000000011102230246251565404236316680908203125 PiB"],
        ] as const) {
            await convert(page, amountText, fromUnit, toUnit);
            await expect(value(page)).toHaveText(expected);
            await expect(roundedNotice(page)).toHaveCount(0);
            const result = await box("#data-storage-result-value");
            expect(result.x).toBeGreaterThanOrEqual(0);
            expect(result.x + result.width).toBeLessThanOrEqual(viewport.width);
            const copy = await box("#data-storage-copy");
            expect(copy.height).toBeGreaterThanOrEqual(44);
            expect(copy.x + copy.width).toBeLessThanOrEqual(viewport.width);
            expect(await documentOverflow(page)).toBeLessThanOrEqual(0);
            await page.getByRole("button", { name: "Copy result", exact: true }).click();
            await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
            expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(expected);
        }
    });
}

test("changing the appearance keeps the entered value, units and result", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop-chromium", "One project covers the theme switch.");
    await open(page);
    await convert(page, "2", "GB", "MiB");
    await expect(value(page)).toHaveText("1907.3486328125 MiB");
    await page.getByRole("button", { name: "Themes", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Appearance settings" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radio", { name: "One Dark", exact: true }).check();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "onedark");
    await expect(page.locator("#data-storage-value")).toHaveValue("2");
    await expect(page.locator("#data-storage-to")).toHaveValue("MiB");
    await expect(value(page)).toHaveText("1907.3486328125 MiB");
});

test("is found through search and recommended by the Guide finder", async ({ page }) => {
    for (const query of ["data storage", "gigabyte", "kilobyte"]) {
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
    await finder.getByRole("button", { name: "Data storage", exact: true }).click();
    await expect(finder).toContainText("Converts bits, bytes and decimal (kB, MB, GB) or binary (KiB, MiB, GiB) storage units exactly, keeping 1000-based and 1024-based prefixes distinct; transfer rates and times are not included.");
    await finder.locator(`a[href="${ROUTE}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${ROUTE}$`));
});

test("related tools are Base64 Encoder/Decoder and the Percentage Calculator, and the guide explains prefixes and names its sources", async ({ page }) => {
    await open(page);
    expect(await page.locator("[data-tool-related] a").evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual(["/tool/base64-encoder-decoder", "/tool/percentage-calculator"]);
    for (const heading of ["Convert a data storage amount", "Bits, bytes and the two kinds of prefix", "Fractions and what the tool does not cover", "Exact arithmetic and large values", "Input format and privacy"]) {
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
    const main = page.getByRole("main");
    await expect(main).toContainText("Lowercase bit is the bit and uppercase B is the byte, and 1 B is 8 bit.");
    await expect(main).toContainText("They are different units, not two spellings of the same one, so kB and KiB differ, as do GB and GiB");
    await expect(main).toContainText("gives 0.931322574615478515625 GiB");
    await expect(main).toContainText("A fractional bit is not something a device can address or store on its own.");
    await expect(main).toContainText("(NIST) SP 330");
    await expect(main).toContainText("International Electrotechnical Commission (IEC)");
    await expect(main).not.toContainText("Rounded to 18 significant digits");
});
