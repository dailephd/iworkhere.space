import type { Page } from "@playwright/test";
import { test, expect } from "../e2e/support/fixture";
import type { MetricRequest } from "../../src/module/observability/metric";

interface ToolCase { slug: string; name: string }

const toolCase: ToolCase[] = [
    { slug: "length-converter", name: "Length Converter" },
    { slug: "weight-converter", name: "Weight Converter" },
    { slug: "time-arithmetic", name: "Time Arithmetic" },
    { slug: "json-formatter", name: "JSON Formatter / Validator" },
    { slug: "timestamp-date-converter", name: "Timestamp / Date Converter" },
    { slug: "age-calculator", name: "Age Calculator" },
    { slug: "percentage-calculator", name: "Percentage Calculator" },
    { slug: "temperature-converter", name: "Temperature Converter" },
    { slug: "volume-converter", name: "Volume Converter" },
    { slug: "area-converter", name: "Area Converter" },
    { slug: "speed-converter", name: "Speed Converter" },
    { slug: "data-storage-converter", name: "Data Storage Converter" },
    { slug: "pressure-converter", name: "Pressure Converter" },
    { slug: "energy-converter", name: "Energy Converter" },
    { slug: "power-converter", name: "Power Converter" },
    { slug: "fuel-economy-converter", name: "Fuel Economy Converter" },
    { slug: "angle-converter", name: "Angle Converter" },
];

async function settle(page: Page) {
    await page.waitForLoadState("networkidle");
    // Keep collecting after the first event and after effects/network settle.
    // An immediate first-request assertion would miss the original duplicate.
    await page.waitForTimeout(500);
}

for (const tool of toolCase) {
    test(`${tool.name}: one open per direct, reload, client and history opening`, async ({ page }) => {
        const metric: MetricRequest[] = [];
        await page.route("**/api/metric", async route => {
            metric.push(route.request().postDataJSON() as MetricRequest);
            await route.fulfill({ status: 204 });
        });
        await page.route("**/api/log", route => route.fulfill({ status: 204 }));
        const pathname = `/tool/${tool.slug}`;
        const opens = () => metric.filter(item => item.type === "analytic-event" && item.event === "tool_opened");
        async function expectOpening(count: number) {
            await expect(page.getByRole("heading", { name: tool.name, exact: true, level: 1 })).toBeVisible();
            await settle(page);
            expect(opens()).toHaveLength(count);
            for (const item of opens()) {
                expect(item).toMatchObject({ type: "analytic-event", event: "tool_opened", pathname,
                    prop: { toolId: tool.slug, slug: tool.slug } });
                if (item.type === "analytic-event") expect(Object.keys(item.prop).sort()).toEqual(["slug", "toolId"]);
            }
        }

        await page.goto(pathname);
        await expectOpening(1);
        await page.reload();
        await expectOpening(2);

        // Use a real application Link, and prove that the document survived the
        // transition (a full document navigation would also emit an initial open).
        await page.goto("/discover");
        await settle(page);
        await page.evaluate(() => { Object.assign(window, { telemetryDocument: "same-document" }); });
        await page.locator(`a[href="${pathname}"]`).first().click();
        await expectOpening(3);
        expect(await page.evaluate(() => Reflect.get(window, "telemetryDocument"))).toBe("same-document");
        await page.goBack();
        await expect(page).toHaveURL(/\/discover$/);
        await settle(page);
        expect(opens()).toHaveLength(3);
        await page.goForward();
        await expectOpening(4);

        const start = metric.length;
        if (tool.slug === "length-converter" || tool.slug === "weight-converter") {
            await page.getByLabel("Value", { exact: true }).fill("123456");
        } else if (tool.slug === "time-arithmetic") {
            await page.getByLabel("Time A", { exact: true }).fill("01:50");
            await page.getByLabel("Time B", { exact: true }).fill("00:20");
        } else if (tool.slug === "timestamp-date-converter") {
            // The sentinel contains "123456"; neither it nor its result may reach telemetry.
            await page.getByLabel("Unix timestamp", { exact: true }).fill("1234567890.123");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#timestamp-result-utc")).toHaveText("2009-02-13T23:31:30.123Z");
        } else if (tool.slug === "age-calculator") {
            // Use today only sets the reference field and emits nothing; Calculate age emits one identity-only execution.
            await page.locator("#age-use-today").click();
            await page.locator("#age-birth-date").fill("1234-05-06");
            await page.locator("#age-reference-date").fill("2009-02-13");
            await page.getByRole("button", { name: "Calculate age", exact: true }).click();
            await expect(page.locator("#age-result-years")).toHaveText("774");
        } else if (tool.slug === "percentage-calculator") {
            // Changing the calculation type emits nothing (there is no tool_mode_changed); Calculate emits one identity-only execution.
            await page.locator("#percentage-mode").selectOption("part-of-whole");
            await page.locator("#percentage-a").fill("617.28");
            await page.locator("#percentage-b").fill("123456");
            await page.getByRole("button", { name: "Calculate", exact: true }).click();
            await expect(page.locator("#percentage-result-value")).toHaveText("0.5%");
        } else if (tool.slug === "temperature-converter") {
            // Editing, changing units and Swap emit nothing; Convert emits one identity-only execution.
            await page.locator("#temperature-to").selectOption("k");
            await page.locator("#temperature-swap").click();
            await page.locator("#temperature-swap").click();
            await page.locator("#temperature-value").fill("123456");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#temperature-result-value")).toHaveText("123729.15 K");
        } else if (tool.slug === "volume-converter") {
            // Editing, changing units and Swap emit nothing; Convert emits one identity-only execution.
            await page.locator("#volume-to").selectOption("imp-fl-oz");
            await page.locator("#volume-swap").click();
            await page.locator("#volume-swap").click();
            await page.locator("#volume-value").fill("123456");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#volume-result-value")).toHaveText("4345043.7628819491 imp fl oz");
        } else if (tool.slug === "area-converter") {
            // Editing, changing units and Swap emit nothing; Convert emits one identity-only execution.
            await page.locator("#area-to").selectOption("acre");
            await page.locator("#area-swap").click();
            await page.locator("#area-swap").click();
            await page.locator("#area-value").fill("123456");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#area-result-value")).toHaveText("30.5066419744103645 ac");
        } else if (tool.slug === "speed-converter") {
            // Editing, changing units and Swap emit nothing; Convert emits one identity-only execution.
            await page.locator("#speed-to").selectOption("knot");
            await page.locator("#speed-swap").click();
            await page.locator("#speed-swap").click();
            await page.locator("#speed-value").fill("123456");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#speed-result-value")).toHaveText("66660.9071274298056 kn");
        } else if (tool.slug === "data-storage-converter") {
            // Editing, changing units and Swap emit nothing; Convert emits one identity-only execution.
            await page.locator("#data-storage-to").selectOption("TiB");
            await page.locator("#data-storage-swap").click();
            await page.locator("#data-storage-swap").click();
            await page.locator("#data-storage-value").fill("123456");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#data-storage-result-value")).toHaveText("112.2825779020786285400390625 TiB");
        } else if (tool.slug === "pressure-converter") {
            // Editing, changing units and Swap emit nothing; Convert emits one identity-only execution.
            await page.locator("#pressure-to").selectOption("torr");
            await page.locator("#pressure-swap").click();
            await page.locator("#pressure-swap").click();
            await page.locator("#pressure-from").selectOption("kpa");
            await page.locator("#pressure-value").fill("123456");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#pressure-result-value")).toHaveText("925996.150999259808 Torr");
        } else if (tool.slug === "energy-converter") {
            // Editing, changing units and Swap emit nothing; Convert of a signed amount emits one identity-only execution.
            await page.locator("#energy-to").selectOption("btu-it");
            await page.locator("#energy-swap").click();
            await page.locator("#energy-swap").click();
            await page.locator("#energy-from").selectOption("kwh");
            await page.locator("#energy-value").fill("-123456");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#energy-result-value")).toHaveText("-421249357.459443198 BTU (IT)");
        } else if (tool.slug === "power-converter") {
            // Editing, changing units and Swap emit nothing; Convert of a signed power emits one identity-only execution.
            await page.locator("#power-to").selectOption("hp-metric");
            await page.locator("#power-swap").click();
            await page.locator("#power-swap").click();
            await page.locator("#power-from").selectOption("kw");
            await page.locator("#power-value").fill("-123456");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#power-result-value")).toHaveText("-167853.446385870812 hp (metric)");
        } else if (tool.slug === "fuel-economy-converter") {
            // Editing, changing units, Swap and a rejected nonpositive value emit nothing; one successful Convert emits one identity-only execution.
            await page.locator("#fuel-economy-to").selectOption("km-l");
            await page.locator("#fuel-economy-swap").click();
            await page.locator("#fuel-economy-swap").click();
            await page.locator("#fuel-economy-from").selectOption("mpg-imp");
            await page.locator("#fuel-economy-to").selectOption("mpg-us");
            await page.locator("#fuel-economy-value").fill("-8642.9753");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#fuel-economy-value-error")).toHaveText("Enter a fuel economy value greater than zero.");
            await page.locator("#fuel-economy-value").fill("8642.9753");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#fuel-economy-result-value")).toHaveText("7196.78241069599044 mpg (US)");
        } else if (tool.slug === "angle-converter") {
            // Editing, changing units, Swap and a rejected symbolic value emit nothing; one successful Convert emits one identity-only execution.
            await page.locator("#angle-to").selectOption("gon");
            await page.locator("#angle-swap").click();
            await page.locator("#angle-swap").click();
            await page.locator("#angle-from").selectOption("deg");
            await page.locator("#angle-to").selectOption("rad");
            await page.locator("#angle-value").fill("pi");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#angle-value-error")).toHaveText("Enter a plain decimal number, such as -90, 0.5 or 360.");
            await page.locator("#angle-value").fill("-5791.3579");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#angle-result-value")).toHaveText("-101.078263516384514 rad");
        } else {
            await page.locator("#json-input").fill('{"private":"synthetic-marker"}');
            await page.getByRole("button", { name: "Format JSON", exact: true }).click();
        }
        await settle(page);
        expect(opens()).toHaveLength(4);
        const computation = metric.slice(start).filter(item => item.type === "analytic-event");
        expect(computation).toHaveLength(1);
        for (const item of computation) {
            expect(item).toMatchObject({ event: "tool_executed", prop: { toolId: tool.slug, slug: tool.slug } });
            if (item.type === "analytic-event") expect(item.prop).toEqual({ toolId: tool.slug, slug: tool.slug });
        }
        if (tool.slug === "age-calculator") {
            await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
            const copyStart = metric.length;
            await page.locator("#age-copy-summary").click();
            await expect(page.getByText("Summary copied to the clipboard.")).toBeVisible();
            await settle(page);
            const copied = metric.slice(copyStart).filter(item => item.type === "analytic-event");
            expect(copied).toHaveLength(1);
            for (const item of copied) {
                expect(item).toMatchObject({ event: "tool_result_copied" });
                if (item.type === "analytic-event") expect(item.prop).toEqual({ toolId: tool.slug, slug: tool.slug });
            }
            expect(JSON.stringify(metric)).not.toContain("1234-05-06");
            expect(JSON.stringify(metric)).not.toContain("2008-05-06");
        }
        if (tool.slug === "percentage-calculator") {
            await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
            const copyStart = metric.length;
            await page.locator("#percentage-copy").click();
            await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
            await settle(page);
            const copied = metric.slice(copyStart).filter(item => item.type === "analytic-event");
            expect(copied).toHaveLength(1);
            for (const item of copied) {
                expect(item).toMatchObject({ event: "tool_result_copied" });
                if (item.type === "analytic-event") expect(item.prop).toEqual({ toolId: tool.slug, slug: tool.slug });
            }
            expect(metric.some(item => item.type === "analytic-event" && item.event === "tool_mode_changed")).toBe(false);
            expect(JSON.stringify(metric)).not.toContain("617.28");
            expect(JSON.stringify(metric)).not.toContain("part-of-whole");
            expect(JSON.stringify(metric)).not.toContain("0.5%");
        }
        if (tool.slug === "volume-converter") {
            await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
            const copyStart = metric.length;
            await page.locator("#volume-copy").click();
            await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
            await settle(page);
            const copied = metric.slice(copyStart).filter(item => item.type === "analytic-event");
            expect(copied).toHaveLength(1);
            for (const item of copied) {
                expect(item).toMatchObject({ event: "tool_result_copied" });
                if (item.type === "analytic-event") expect(item.prop).toEqual({ toolId: tool.slug, slug: tool.slug });
            }
            expect(metric.some(item => item.type === "analytic-event" && item.event === "tool_mode_changed")).toBe(false);
            expect(JSON.stringify(metric)).not.toContain("4345043");
            expect(JSON.stringify(metric)).not.toContain("imp-fl-oz");
        }
        if (tool.slug === "area-converter") {
            await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
            const copyStart = metric.length;
            await page.locator("#area-copy").click();
            await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
            await settle(page);
            const copied = metric.slice(copyStart).filter(item => item.type === "analytic-event");
            expect(copied).toHaveLength(1);
            for (const item of copied) {
                expect(item).toMatchObject({ event: "tool_result_copied" });
                if (item.type === "analytic-event") expect(item.prop).toEqual({ toolId: tool.slug, slug: tool.slug });
            }
            expect(metric.some(item => item.type === "analytic-event" && item.event === "tool_mode_changed")).toBe(false);
            expect(JSON.stringify(metric)).not.toContain("30.5066");
            expect(JSON.stringify(metric)).not.toContain("acre");
        }
        if (tool.slug === "speed-converter") {
            await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
            const copyStart = metric.length;
            await page.locator("#speed-copy").click();
            await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
            await settle(page);
            const copied = metric.slice(copyStart).filter(item => item.type === "analytic-event");
            expect(copied).toHaveLength(1);
            for (const item of copied) {
                expect(item).toMatchObject({ event: "tool_result_copied" });
                if (item.type === "analytic-event") expect(item.prop).toEqual({ toolId: tool.slug, slug: tool.slug });
            }
            expect(metric.some(item => item.type === "analytic-event" && item.event === "tool_mode_changed")).toBe(false);
            expect(JSON.stringify(metric)).not.toContain("66660");
            expect(JSON.stringify(metric)).not.toContain("knot");
        }
        if (tool.slug === "data-storage-converter") {
            await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
            const copyStart = metric.length;
            await page.locator("#data-storage-copy").click();
            await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
            await settle(page);
            const copied = metric.slice(copyStart).filter(item => item.type === "analytic-event");
            expect(copied).toHaveLength(1);
            for (const item of copied) {
                expect(item).toMatchObject({ event: "tool_result_copied" });
                if (item.type === "analytic-event") expect(item.prop).toEqual({ toolId: tool.slug, slug: tool.slug });
            }
            expect(metric.some(item => item.type === "analytic-event" && item.event === "tool_mode_changed")).toBe(false);
            expect(JSON.stringify(metric)).not.toContain("112.28");
            expect(JSON.stringify(metric)).not.toContain("TiB");
        }
        if (tool.slug === "pressure-converter") {
            await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
            const copyStart = metric.length;
            await page.locator("#pressure-copy").click();
            await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
            await settle(page);
            const copied = metric.slice(copyStart).filter(item => item.type === "analytic-event");
            expect(copied).toHaveLength(1);
            for (const item of copied) {
                expect(item).toMatchObject({ event: "tool_result_copied" });
                if (item.type === "analytic-event") expect(item.prop).toEqual({ toolId: tool.slug, slug: tool.slug });
            }
            expect(metric.some(item => item.type === "analytic-event" && item.event === "tool_mode_changed")).toBe(false);
            for (const value of ["925996.15", "Torr", "torr", "kPa", "kpa"]) expect(JSON.stringify(metric)).not.toContain(value);
        }
        if (tool.slug === "energy-converter") {
            await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
            const copyStart = metric.length;
            await page.locator("#energy-copy").click();
            await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
            await settle(page);
            const copied = metric.slice(copyStart).filter(item => item.type === "analytic-event");
            expect(copied).toHaveLength(1);
            for (const item of copied) {
                expect(item).toMatchObject({ event: "tool_result_copied" });
                if (item.type === "analytic-event") expect(item.prop).toEqual({ toolId: tool.slug, slug: tool.slug });
            }
            expect(metric.some(item => item.type === "analytic-event" && item.event === "tool_mode_changed")).toBe(false);
            for (const value of ["-123456", "421249357", "BTU", "btu", "kWh", "kwh"]) expect(JSON.stringify(metric)).not.toContain(value);
        }
        if (tool.slug === "power-converter") {
            await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
            const copyStart = metric.length;
            await page.locator("#power-copy").click();
            await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
            await settle(page);
            const copied = metric.slice(copyStart).filter(item => item.type === "analytic-event");
            expect(copied).toHaveLength(1);
            for (const item of copied) {
                expect(item).toMatchObject({ event: "tool_result_copied" });
                if (item.type === "analytic-event") expect(item.prop).toEqual({ toolId: tool.slug, slug: tool.slug });
            }
            expect(metric.some(item => item.type === "analytic-event" && item.event === "tool_mode_changed")).toBe(false);
            for (const value of ["-123456", "167853", "hp (metric)", "hp-metric", "mechanical", "kW", "\"kw\""]) expect(JSON.stringify(metric)).not.toContain(value);
        }
        if (tool.slug === "fuel-economy-converter") {
            await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
            const copyStart = metric.length;
            await page.locator("#fuel-economy-copy").click();
            await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
            await settle(page);
            const copied = metric.slice(copyStart).filter(item => item.type === "analytic-event");
            expect(copied).toHaveLength(1);
            for (const item of copied) {
                expect(item).toMatchObject({ event: "tool_result_copied" });
                if (item.type === "analytic-event") expect(item.prop).toEqual({ toolId: tool.slug, slug: tool.slug });
            }
            expect(metric.some(item => item.type === "analytic-event" && item.event === "tool_mode_changed")).toBe(false);
            for (const value of ["8642.9753", "7196.78241069599044", "mpg (US)", "mpg-us", "mpg-imp", "Imperial", "km-l", "non-positive"]) expect(JSON.stringify(metric)).not.toContain(value);
        }
        if (tool.slug === "angle-converter") {
            await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
            const copyStart = metric.length;
            await page.locator("#angle-copy").click();
            await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
            await settle(page);
            const copied = metric.slice(copyStart).filter(item => item.type === "analytic-event");
            expect(copied).toHaveLength(1);
            for (const item of copied) {
                expect(item).toMatchObject({ event: "tool_result_copied" });
                if (item.type === "analytic-event") expect(item.prop).toEqual({ toolId: tool.slug, slug: tool.slug });
            }
            expect(metric.some(item => item.type === "analytic-event" && item.event === "tool_mode_changed")).toBe(false);
            // Identity only: no value, result, unit, notice, approximation flag or pi bound reaches telemetry.
            for (const value of ["5791.3579", "101.078263516384514", "\"rad\"", "\"deg\"", "\"gon\"", "Approximate", "rounded", "3.14159265358979323846", "precision-unresolved", "invalid-value", "\"pi\""]) expect(JSON.stringify(metric), value).not.toContain(value);
        }
        if (tool.slug === "temperature-converter") {
            await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
            const copyStart = metric.length;
            await page.locator("#temperature-copy").click();
            await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
            await settle(page);
            const copied = metric.slice(copyStart).filter(item => item.type === "analytic-event");
            expect(copied).toHaveLength(1);
            for (const item of copied) {
                expect(item).toMatchObject({ event: "tool_result_copied" });
                if (item.type === "analytic-event") expect(item.prop).toEqual({ toolId: tool.slug, slug: tool.slug });
            }
            expect(metric.some(item => item.type === "analytic-event" && item.event === "tool_mode_changed")).toBe(false);
            expect(JSON.stringify(metric)).not.toContain("123729.15");
        }
        expect(JSON.stringify(metric)).not.toContain("synthetic-marker");
        expect(JSON.stringify(metric)).not.toContain("123456");
        expect(JSON.stringify(metric)).not.toContain("2009-02-13");
    });
}

// B5 integrated journey: the shared converter presentation must not duplicate, drop or cross-attribute any event.
test("the five new converters emit exactly one open, one execution and one copy each, identity only, in one document", async ({ page }) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const metric: MetricRequest[] = [];
    await page.route("**/api/metric", async route => {
        metric.push(route.request().postDataJSON() as MetricRequest);
        await route.fulfill({ status: 204 });
    });
    await page.route("**/api/log", route => route.fulfill({ status: 204 }));
    const toolEvent = () => metric.flatMap(item => item.type === "analytic-event" && item.event.startsWith("tool_") ? [{ event: item.event, prop: item.prop, pathname: item.pathname }] : []);

    const journey = [
        { slug: "temperature-converter", prefix: "temperature", enter: "123.456" },
        { slug: "volume-converter", prefix: "volume", enter: "3.785411784" },
        { slug: "area-converter", prefix: "area", enter: "0.09290304" },
        { slug: "speed-converter", prefix: "speed", enter: "1.852" },
        { slug: "data-storage-converter", prefix: "data-storage", enter: "1" },
    ];
    await page.goto("/category/converter");
    await settle(page);
    expect(toolEvent()).toEqual([]);
    await page.evaluate(() => { Object.assign(window, { telemetryDocument: "same-document" }); });

    for (const step of journey) {
        await page.getByRole("main").locator(`a[href="/tool/${step.slug}"]`).first().click();
        await page.waitForURL(`**/tool/${step.slug}`);
        await settle(page);
        // An invalid explicit submit, edits and unit changes emit nothing.
        await page.locator(`#${step.prefix}-value`).fill("not a number");
        await page.locator(`#${step.prefix}-convert`).click();
        await expect(page.locator(`#${step.prefix}-value-error`)).toBeVisible();
        await page.locator(`#${step.prefix}-value`).fill(step.enter);
        await page.locator(`#${step.prefix}-swap`).click();
        await page.locator(`#${step.prefix}-swap`).click();
        await page.locator(`#${step.prefix}-convert`).click();
        await expect(page.locator(`#${step.prefix}-result-value`)).toBeVisible();
        await page.locator(`#${step.prefix}-copy`).click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        await settle(page);
        await page.goBack();
        await expect(page).toHaveURL(/\/category\/converter$/);
        await settle(page);
    }

    const expected = journey.flatMap(step => ["tool_opened", "tool_executed", "tool_result_copied"].map(event => ({
        event, prop: { toolId: step.slug, slug: step.slug }, pathname: `/tool/${step.slug}`,
    })));
    expect(toolEvent()).toEqual(expected);
    expect(await page.evaluate(() => Reflect.get(window, "telemetryDocument"))).toBe("same-document");
    const serialized = JSON.stringify(metric);
    for (const privateValue of ["123.456", "396.606", "3.785411784", "0.09290304", "1.852", "0.931322574615478515625", "not a number"]) {
        expect(serialized, privateValue).not.toContain(privateValue);
    }
});
