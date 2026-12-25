import { test, expect } from "./support/fixture";
import type { Page } from "@playwright/test";

const guides = [
    {
        slug: "calculator",
        name: "Calculator",
        section: ["Basic arithmetic", "Operator precedence and parentheses", "Negative numbers", "Invalid expressions and numeric limits", "Sharing expressions and privacy"],
        related: ["time-arithmetic", "length-converter", "weight-converter"],
    },
    {
        slug: "time-arithmetic",
        name: "Time Arithmetic",
        section: ["Adding durations", "Subtracting durations", "Input format and validation", "Durations versus clock times", "Local input and limitations"],
        related: ["calculator", "length-converter"],
    },
];

async function expectNoHorizontalOverflow(page: Page) {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
}

for (const guide of guides) {
    test(`${guide.slug}: guide is server-rendered, related links resolve and the page fits the viewport`, async ({ page, request }) => {
        const response = await request.get(`/tool/${guide.slug}`);
        expect(response.status()).toBe(200);
        const html = await response.text();
        for (const heading of ["How to use", ...guide.section]) expect(html).toContain(heading);

        await page.goto(`/tool/${guide.slug}`);
        await expect(page.getByRole("heading", { level: 1, name: guide.name, exact: true })).toBeVisible();
        const region = page.getByRole("region", { name: "Tool guide" });
        await expect(region.getByRole("heading", { name: "How to use", exact: true })).toBeVisible();
        for (const heading of guide.section) await expect(region.getByRole("heading", { name: heading, exact: true })).toBeVisible();
        for (const slug of guide.related) {
            const link = region.locator(`a[href="/tool/${slug}"]`);
            await expect(link).toHaveCount(1);
            const target = await request.get(`/tool/${slug}`);
            expect(target.status()).toBe(200);
        }
        await expectNoHorizontalOverflow(page);
    });
}

test("calculator: documented examples and errors match the running tool", async ({ page }) => {
    await page.goto("/tool/calculator");
    const expression = page.getByLabel("Expression", { exact: true });
    const result = page.locator("output");
    const examples: Array<[string, string]> = [
        ["2 + 3 * 4", "14"],
        ["(2 + 3) * 4", "20"],
        ["7 / 2", "3.5"],
        ["2 * (-3)", "-6"],
        ["2 * -3", "-6"],
        ["2 / -2", "-1"],
        ["1--2", "3"],
        ["-(2 + 3)", "-5"],
    ];
    for (const [input, output] of examples) {
        await expression.fill(input);
        await expression.press("Enter");
        await expect(result).toHaveText(output);
    }

    await expression.fill("1 / 0");
    await expression.press("Enter");
    await expect(page.getByText("Result is not finite.", { exact: true })).toBeVisible();

    await expression.fill("");
    await expression.press("Enter");
    await expect(page.locator("div[role=alert]:not([id])")).toHaveText("Enter an expression to calculate.");

    await expression.fill("");
    await page.getByRole("button", { name: "7", exact: true }).click();
    await page.getByRole("button", { name: "÷", exact: true }).click();
    await page.getByRole("button", { name: "2", exact: true }).click();
    await page.getByRole("button", { name: "=", exact: true }).click();
    await expect(result).toHaveText("3.5");
    await page.getByRole("button", { name: "⌫", exact: true }).click();
    await expect(expression).toHaveValue("7/");
    await page.getByRole("button", { name: "C", exact: true }).click();
    await expect(expression).toHaveValue("");
    await expectNoHorizontalOverflow(page);
});

test("time-arithmetic: documented examples and validation match the running tool", async ({ page }) => {
    await page.goto("/tool/time-arithmetic");
    const timeA = page.getByLabel("Time A", { exact: true });
    const timeB = page.getByLabel("Time B", { exact: true });
    const operation = page.getByLabel("Operation", { exact: true });
    const examples: Array<[string, string, string, string]> = [
        ["01:50", "add", "00:20", "02:10"],
        ["50:00", "add", "50:00", "100:00"],
        ["02:00", "subtract", "00:45", "01:15"],
        ["01:30", "subtract", "01:30", "00:00"],
    ];
    for (const [left, op, right, output] of examples) {
        await operation.selectOption(op);
        await timeA.fill(left);
        await timeB.fill(right);
        await expect(page.getByText(output, { exact: true })).toBeVisible();
    }

    await operation.selectOption("subtract");
    await timeA.fill("00:45");
    await timeB.fill("02:00");
    await expect(page.getByText("Subtraction cannot produce a negative time value.", { exact: true })).toBeVisible();
    await expect(page.locator("div[role=alert]:not([id])")).toHaveText("Subtraction cannot produce a negative time value.");

    await operation.selectOption("add");
    await timeA.fill("01:5");
    await timeB.fill("00:20");
    await expect(page.getByText("Use HH:MM with two-digit minutes, such as 01:50.", { exact: true })).toBeVisible();
    await expect(page.getByText("--:--", { exact: true })).toBeVisible();

    await timeA.fill("01:50");
    expect(new URL(page.url()).search).toBe("");
    await expectNoHorizontalOverflow(page);
});

// Time Arithmetic long-result containment (v0.6.0 B1-F1). The result panel, not only the
// document, must contain the complete rendered text in every detailed appearance and width.
interface TimeAppearance {
    id: string;
    palette: string;
    paletteExact: boolean;
    mode: "Light" | "Dark" | null;
    dataPalette: string;
    dataTheme: string;
}

const TIME_APPEARANCES: TimeAppearance[] = [
    { id: "original-light", palette: "Violet & Graphite", paletteExact: false, mode: "Light", dataPalette: "original", dataTheme: "light" },
    { id: "original-dark", palette: "Violet & Graphite", paletteExact: false, mode: "Dark", dataPalette: "original", dataTheme: "dark" },
    { id: "onedark", palette: "One Dark", paletteExact: true, mode: null, dataPalette: "onedark", dataTheme: "onedark" },
];

const TIME_VIEWPORTS = [
    { width: 320, height: 844 },
    { width: 390, height: 844 },
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
];

// 150119987579016:31 is the largest duration accepted under the safe-integer total-minute contract.
const LONG_TIME_RESULTS: Array<{ left: string; operation: "add" | "subtract"; right: string; output: string }> = [
    { left: "75000000000000:00", operation: "add", right: "75000000000000:00", output: "150000000000000:00" },
    { left: "150119987579016:31", operation: "subtract", right: "00:00", output: "150119987579016:31" },
];

async function selectTimeAppearance(page: Page, appearance: TimeAppearance) {
    await page.getByRole("button", { name: "Themes", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Appearance settings" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radio", { name: appearance.palette, exact: appearance.paletteExact }).check();
    if (appearance.mode) await dialog.getByRole("radio", { name: appearance.mode, exact: true }).check();
    await expect(dialog.getByRole("radio", { name: appearance.palette, exact: appearance.paletteExact })).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
}

async function expectTimeAppearance(page: Page, appearance: TimeAppearance) {
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-palette", appearance.dataPalette);
    await expect(html).toHaveAttribute("data-theme", appearance.dataTheme);
    const stored = await page.evaluate(() => [localStorage.getItem("palette"), localStorage.getItem("theme")]);
    expect(stored[0]).toBe(JSON.stringify(appearance.dataPalette));
    if (appearance.mode) expect(stored[1]).toBe(JSON.stringify(appearance.mode.toLowerCase()));
}

async function enterTimeCalculation(page: Page, left: string, operation: "add" | "subtract", right: string) {
    await page.getByLabel("Operation", { exact: true }).selectOption(operation);
    await page.getByLabel("Time A", { exact: true }).fill(left);
    await page.getByLabel("Time B", { exact: true }).fill(right);
}

async function expectTimeResultContained(page: Page, output: string, label: string) {
    const value = page.getByRole("region", { name: "Time result" }).getByText(output, { exact: true });
    await expect(value, `${label}: complete exact result`).toHaveText(output);
    await expect(value, `${label}: result visible`).toBeVisible();
    const geometry = await value.evaluate(element => {
        const panel = element.closest("section")!;
        const panelBox = panel.getBoundingClientRect();
        const panelStyle = getComputedStyle(panel);
        const contentLeft = panelBox.left + parseFloat(panelStyle.borderLeftWidth) + parseFloat(panelStyle.paddingLeft);
        const contentRight = panelBox.right - parseFloat(panelStyle.borderRightWidth) - parseFloat(panelStyle.paddingRight);
        const range = document.createRange();
        range.selectNodeContents(element);
        const lines = Array.from(range.getClientRects()).filter(rect => rect.width > 0);
        const style = getComputedStyle(element);
        return {
            text: element.textContent,
            contentLeft, contentRight,
            textLeft: Math.min(...lines.map(rect => rect.left)),
            textRight: Math.max(...lines.map(rect => rect.right)),
            lineCount: lines.length,
            panelScrollWidth: panel.scrollWidth, panelClientWidth: panel.clientWidth,
            valueScrollWidth: element.scrollWidth, valueClientWidth: element.clientWidth,
            textOverflow: style.textOverflow, overflowX: style.overflowX,
            documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
    });
    await test.info().attach(`time-result-geometry ${label}`, { body: JSON.stringify(geometry, null, 2), contentType: "application/json" });
    expect.soft(geometry.text, `${label}: text not replaced`).toBe(output);
    expect.soft(geometry.textLeft, `${label}: rendered text starts inside the result panel`).toBeGreaterThanOrEqual(geometry.contentLeft - 0.5);
    expect.soft(geometry.textRight, `${label}: rendered text ends inside the result panel`).toBeLessThanOrEqual(geometry.contentRight + 0.5);
    expect.soft(geometry.panelScrollWidth, `${label}: no result panel horizontal overflow`).toBeLessThanOrEqual(geometry.panelClientWidth);
    expect.soft(geometry.valueScrollWidth, `${label}: no result text horizontal overflow`).toBeLessThanOrEqual(geometry.valueClientWidth);
    expect.soft(geometry.textOverflow, `${label}: no ellipsis`).not.toBe("ellipsis");
    expect.soft(geometry.overflowX, `${label}: result text is not clipped or scrolled`).toBe("visible");
    expect.soft(geometry.documentOverflow, `${label}: no document horizontal overflow`).toBeLessThanOrEqual(0);
}

async function expectTimeControlsUsable(page: Page, label: string) {
    const viewportWidth = page.viewportSize()!.width;
    for (const name of ["Time A", "Operation", "Time B"]) {
        const control = page.getByLabel(name, { exact: true });
        await expect(control, `${label}: ${name} visible`).toBeVisible();
        await expect(control, `${label}: ${name} enabled`).toBeEnabled();
        const box = (await control.boundingBox())!;
        expect.soft(box.x, `${label}: ${name} inside the viewport`).toBeGreaterThanOrEqual(0);
        expect.soft(box.x + box.width, `${label}: ${name} inside the viewport`).toBeLessThanOrEqual(viewportWidth);
    }
}

async function expectHeaderAndFooterReachable(page: Page, label: string) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByRole("banner"), `${label}: header reachable`).toBeInViewport();
    await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
    await expect(page.getByRole("contentinfo"), `${label}: footer reachable`).toBeInViewport();
    await page.evaluate(() => window.scrollTo(0, 0));
}

for (const appearance of TIME_APPEARANCES) {
    test(`time-arithmetic: long results stay inside the result panel in ${appearance.id} at every width`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
        await page.goto("/tool/time-arithmetic");
        await selectTimeAppearance(page, appearance);
        await expectTimeAppearance(page, appearance);
        for (const calculation of LONG_TIME_RESULTS) {
            await enterTimeCalculation(page, calculation.left, calculation.operation, calculation.right);
            for (const viewport of TIME_VIEWPORTS) {
                const label = `${appearance.id} ${viewport.width}x${viewport.height} ${calculation.output}`;
                await page.setViewportSize(viewport);
                await expectTimeAppearance(page, appearance);
                await expectTimeResultContained(page, calculation.output, label);
                await expectTimeControlsUsable(page, label);
                await expectHeaderAndFooterReachable(page, label);
            }
        }
    });
}

test("time-arithmetic: limits, errors and recovery around the largest accepted duration", async ({ page }) => {
    await page.goto("/tool/time-arithmetic");
    const result = page.getByRole("region", { name: "Time result" });
    const examples: Array<[string, "add" | "subtract", string, string]> = [
        ["01:50", "add", "00:20", "02:10"],
        ["02:00", "subtract", "00:45", "01:15"],
        ["03:25", "subtract", "03:25", "00:00"],
        ["150119987579016:00", "add", "00:31", "150119987579016:31"],
    ];
    for (const [left, operation, right, output] of examples) {
        await enterTimeCalculation(page, left, operation, right);
        await expect(result.getByText(output, { exact: true })).toBeVisible();
    }

    await enterTimeCalculation(page, "01:60", "add", "00:20");
    await expect(page.locator("#time-a-error")).toHaveText("Use HH:MM with two-digit minutes, such as 01:50.");
    await expect(page.getByLabel("Time A", { exact: true })).toHaveAttribute("aria-invalid", "true");
    await expect(result.getByText("--:--", { exact: true })).toBeVisible();

    await enterTimeCalculation(page, "00:45", "subtract", "02:00");
    await expect(page.locator("div[role=alert]:not([id])")).toHaveText("Subtraction cannot produce a negative time value.");
    await expect(result.getByText("--:--", { exact: true })).toBeVisible();

    await enterTimeCalculation(page, "150119987579016:31", "add", "00:01");
    await expect(page.locator("div[role=alert]:not([id])")).toHaveText("The result is too large to calculate exactly.");
    await expect(result.getByText("--:--", { exact: true })).toBeVisible();

    await enterTimeCalculation(page, "01:50", "add", "00:20");
    await expect(page.locator("#time-a-error, #time-b-error, div[role=alert]:not([id])")).toHaveCount(0);
    await expect(page.getByLabel("Time A", { exact: true })).toHaveAttribute("aria-invalid", "false");
    await expect(result.getByText("02:10", { exact: true })).toBeVisible();
});

test("time-arithmetic: theme changes keep the inputs and the contained long result", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto("/tool/time-arithmetic");
    const calculation = LONG_TIME_RESULTS[1];
    await enterTimeCalculation(page, calculation.left, calculation.operation, calculation.right);
    for (const appearance of [...TIME_APPEARANCES, TIME_APPEARANCES[0]]) {
        await selectTimeAppearance(page, appearance);
        await expectTimeAppearance(page, appearance);
        await expect(page.getByLabel("Time A", { exact: true })).toHaveValue(calculation.left);
        await expect(page.getByLabel("Operation", { exact: true })).toHaveValue(calculation.operation);
        await expect(page.getByLabel("Time B", { exact: true })).toHaveValue(calculation.right);
        await expectTimeResultContained(page, calculation.output, `transition ${appearance.id} 320x844`);
    }
});
