import type { Page } from "@playwright/test";
import { expect, isolatedTest as test } from "./support/fixture";

// v0.6.1 M3 (DEF-03): catalog pages must not receive tool implementations, and a tool route receives only its own.
// A witness is a string literal that exists in exactly one tool implementation, so attribution never depends on
// chunk file names. Service workers are blocked so every script comes from the network of this run.
test.use({ serviceWorkers: "block" });

const WITNESS: Record<string, string> = {
    "merge-pdf": "PDF merge order",
    "compress-pdf": "Compression actions",
    "regex-tester": "Choose only the supported regular-expression flags.",
    "markdown-to-html": "Markdown input exceeds the 128 KiB UTF-8 limit.",
    "age-calculator": "Enter a date of birth as YYYY-MM-DD.",
    "json-formatter": "Paste strict JSON here...",
    "timestamp-date-converter": "The resulting UTC date must be between 0001-01-01 and 9999-12-31.",
    "password-generator": "Choose a whole-number password length from 8 to 128.",
    "temperature-converter": "That is below absolute zero. Enter a higher temperature.",
    "volume-converter": "A volume cannot be negative. Enter zero or a positive amount.",
    "area-converter": "An area cannot be negative. Enter zero or a positive amount.",
    "speed-converter": "A speed cannot be negative. Enter zero or a positive amount.",
    "data-storage-converter": "A data storage amount cannot be negative. Enter zero or a positive amount.",
    "pressure-converter": "Absolute pressure cannot be negative. Enter zero or a positive amount.",
    "energy-converter": "Enter a positive or negative energy value, or zero. Signed values can represent energy change or transfer; this tool does not calculate power or duration.",
    "power-converter": "Enter a positive or negative power value, or zero. Mechanical and metric horsepower are different units. This tool does not calculate energy or duration.",
    "fuel-economy-converter": "Enter a value greater than zero. US and Imperial mpg use different gallons. Higher distance-per-volume efficiency means lower fuel consumption in litres per 100 kilometres.",
    "angle-converter": "Enter a positive or negative angle, or zero. Angles are not normalized to one revolution. Conversions involving radians may require approximation because pi is irrational.",
};

async function loadedScriptText(page: Page, route: string): Promise<string> {
    const pending: Promise<string>[] = [];
    page.on("response", response => {
        const url = new URL(response.url());
        if (url.pathname.endsWith(".js") && url.pathname.startsWith("/_next/")) {
            pending.push(response.text().catch(() => ""));
        }
    });
    expect(await page.goto(route, { waitUntil: "networkidle" })).not.toBeNull();
    return (await Promise.all(pending)).join("\n");
}

function witnessIn(text: string): string[] {
    return Object.entries(WITNESS).filter(([, value]) => text.includes(value) || text.includes(JSON.stringify(value).slice(1, -1))).map(([id]) => id);
}

for (const route of ["/", "/discover", "/guide", "/about", "/category/math", "/category/document", "/category/converter", "/no-such-page"]) {
    test(`${route} receives no tool implementation`, async ({ page }) => {
        const text = await loadedScriptText(page, route);
        expect(text.length).toBeGreaterThan(0);
        expect(witnessIn(text)).toEqual([]);
    });
}

for (const toolId of ["age-calculator", "merge-pdf", "regex-tester", "json-formatter", "temperature-converter", "volume-converter", "area-converter", "speed-converter", "data-storage-converter", "pressure-converter", "energy-converter", "power-converter", "fuel-economy-converter", "angle-converter"]) {
    test(`/tool/${toolId} receives only its own implementation and renders it`, async ({ page }) => {
        const text = await loadedScriptText(page, `/tool/${toolId}`);
        expect(witnessIn(text)).toEqual([toolId]);
        await expect(page.locator("[data-tool-ui] input, [data-tool-ui] textarea, [data-tool-ui] select, [data-tool-ui] button").first()).toBeVisible();
    });
}

test("client navigation from a catalog page loads the selected tool and no other", async ({ page }) => {
    await page.goto("/", { waitUntil: "networkidle" });
    const pending: Promise<string>[] = [];
    page.on("response", response => {
        if (new URL(response.url()).pathname.endsWith(".js")) pending.push(response.text().catch(() => ""));
    });
    await page.locator('a[href="/tool/age-calculator"]').first().click();
    await page.waitForURL("**/tool/age-calculator");
    await expect(page.locator("[data-tool-ui] input, [data-tool-ui] button").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    const added = witnessIn((await Promise.all(pending)).join("\n"));
    expect(added.filter(id => id !== "age-calculator")).toEqual([]);
});

// B5: the converter family shares one arithmetic chunk and one presentation chunk. Each has a witness literal that exists
// in exactly one source file. They may load on the converter routes listed below, and nowhere else. The Angle Converter
// supplies its own disclaimer, but the shared presentation chunk still carries the default text for the other nine.
const FAMILY_WITNESS: Record<string, string> = {
    "converter arithmetic": "Rational exceeds the supported size",
    "converter presentation": "Exact mathematical conversion of the entered value does not establish measurement accuracy.",
};

function familyWitnessIn(text: string): string[] {
    return Object.entries(FAMILY_WITNESS).filter(([, value]) => text.includes(value)).map(([name]) => name);
}

for (const route of ["/", "/discover", "/guide", "/about", "/category/math", "/category/document", "/category/converter", "/no-such-page",
    "/tool/length-converter", "/tool/weight-converter", "/tool/percentage-calculator", "/tool/qr-code-generator", "/tool/age-calculator", "/tool/merge-pdf"]) {
    test(`${route} receives neither the converter arithmetic nor the converter presentation`, async ({ page }) => {
        const text = await loadedScriptText(page, route);
        expect(text.length).toBeGreaterThan(0);
        expect(familyWitnessIn(text)).toEqual([]);
    });
}

for (const toolId of ["temperature-converter", "volume-converter", "area-converter", "speed-converter", "data-storage-converter", "pressure-converter", "energy-converter", "power-converter", "fuel-economy-converter", "angle-converter"]) {
    test(`/tool/${toolId} receives the shared converter arithmetic and presentation`, async ({ page }) => {
        const text = await loadedScriptText(page, `/tool/${toolId}`);
        expect(familyWitnessIn(text)).toEqual(["converter arithmetic", "converter presentation"]);
    });
}
