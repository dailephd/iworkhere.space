import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { test, expect } from "../e2e/support/fixture";
import { waitForHydration } from "../e2e/support/hydration";
import { isMetricRequest, type MetricRequest } from "../../src/module/observability/metric";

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
                expect(item).toMatchObject({ type: "analytic-event", event: "tool_opened", schemaVersion: 2, pathname,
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
        expect(metric.filter(item => item.type === "navigation").map(item => [item.schemaVersion, item.pathname, item.navigationType])).toEqual([
            [2, pathname, "initial"],
            [2, pathname, "initial"],
            [2, "/discover", "initial"],
            [2, pathname, "push"],
            [2, "/discover", "traverse"],
            [2, pathname, "traverse"],
        ]);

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
            // Edits and rejected submissions do not admit work.  Convert emits one identity-only execution.
            await page.locator("#temperature-to").selectOption("k");
            await page.locator("#temperature-swap").click();
            await page.locator("#temperature-swap").click();
            await page.locator("#temperature-value").fill("123456");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#temperature-result-value")).toHaveText("123729.15 K");
        } else if (tool.slug === "volume-converter") {
            // Edits and rejected submissions do not admit work.  Convert emits one identity-only execution.
            await page.locator("#volume-to").selectOption("imp-fl-oz");
            await page.locator("#volume-swap").click();
            await page.locator("#volume-swap").click();
            await page.locator("#volume-value").fill("123456");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#volume-result-value")).toHaveText("4345043.7628819491 imp fl oz");
        } else if (tool.slug === "area-converter") {
            // Edits and rejected submissions do not admit work.  Convert emits one identity-only execution.
            await page.locator("#area-to").selectOption("acre");
            await page.locator("#area-swap").click();
            await page.locator("#area-swap").click();
            await page.locator("#area-value").fill("123456");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#area-result-value")).toHaveText("30.5066419744103645 ac");
        } else if (tool.slug === "speed-converter") {
            // Edits and rejected submissions do not admit work.  Convert emits one identity-only execution.
            await page.locator("#speed-to").selectOption("knot");
            await page.locator("#speed-swap").click();
            await page.locator("#speed-swap").click();
            await page.locator("#speed-value").fill("123456");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#speed-result-value")).toHaveText("66660.9071274298056 kn");
        } else if (tool.slug === "data-storage-converter") {
            // Edits and rejected submissions do not admit work.  Convert emits one identity-only execution.
            await page.locator("#data-storage-to").selectOption("TiB");
            await page.locator("#data-storage-swap").click();
            await page.locator("#data-storage-swap").click();
            await page.locator("#data-storage-value").fill("123456");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#data-storage-result-value")).toHaveText("112.2825779020786285400390625 TiB");
        } else if (tool.slug === "pressure-converter") {
            // Edits and rejected submissions do not admit work.  Convert emits one identity-only execution.
            await page.locator("#pressure-to").selectOption("torr");
            await page.locator("#pressure-swap").click();
            await page.locator("#pressure-swap").click();
            await page.locator("#pressure-from").selectOption("kpa");
            await page.locator("#pressure-value").fill("123456");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#pressure-result-value")).toHaveText("925996.150999259808 Torr");
        } else if (tool.slug === "energy-converter") {
            // Edits and rejected submissions do not admit work.  Convert of a signed amount emits one identity-only execution.
            await page.locator("#energy-to").selectOption("btu-it");
            await page.locator("#energy-swap").click();
            await page.locator("#energy-swap").click();
            await page.locator("#energy-from").selectOption("kwh");
            await page.locator("#energy-value").fill("-123456");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#energy-result-value")).toHaveText("-421249357.459443198 BTU (IT)");
        } else if (tool.slug === "power-converter") {
            // Edits and rejected submissions do not admit work.  Convert of a signed power emits one identity-only execution.
            await page.locator("#power-to").selectOption("hp-metric");
            await page.locator("#power-swap").click();
            await page.locator("#power-swap").click();
            await page.locator("#power-from").selectOption("kw");
            await page.locator("#power-value").fill("-123456");
            await page.getByRole("button", { name: "Convert", exact: true }).click();
            await expect(page.locator("#power-result-value")).toHaveText("-167853.446385870812 hp (metric)");
        } else if (tool.slug === "fuel-economy-converter") {
            // Edits and rejected submissions do not admit work.  one successful Convert emits one identity-only execution.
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
            // Edits and rejected submissions do not admit work.  one successful Convert emits one identity-only execution.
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
        const automatic = ["length-converter", "weight-converter", "time-arithmetic"].includes(tool.slug);
        expect(computation.map(item => item.event)).toEqual(automatic
            ? ["tool_interacted", "tool_calculation_ready"]
            : ["tool_interacted", "tool_execution_attempted", "tool_execution_succeeded"]);
        for (const item of computation) {
            expect(item).toMatchObject({ schemaVersion: 2, prop: { toolId: tool.slug, slug: tool.slug } });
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
                expect(item).toMatchObject({ event: "tool_result_copied", schemaVersion: 2 });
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
                expect(item).toMatchObject({ event: "tool_result_copied", schemaVersion: 2 });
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
                expect(item).toMatchObject({ event: "tool_result_copied", schemaVersion: 2 });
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
                expect(item).toMatchObject({ event: "tool_result_copied", schemaVersion: 2 });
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
                expect(item).toMatchObject({ event: "tool_result_copied", schemaVersion: 2 });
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
                expect(item).toMatchObject({ event: "tool_result_copied", schemaVersion: 2 });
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
                expect(item).toMatchObject({ event: "tool_result_copied", schemaVersion: 2 });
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
                expect(item).toMatchObject({ event: "tool_result_copied", schemaVersion: 2 });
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
                expect(item).toMatchObject({ event: "tool_result_copied", schemaVersion: 2 });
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
                expect(item).toMatchObject({ event: "tool_result_copied", schemaVersion: 2 });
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
                expect(item).toMatchObject({ event: "tool_result_copied", schemaVersion: 2 });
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
                expect(item).toMatchObject({ event: "tool_result_copied", schemaVersion: 2 });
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
test("five converters emit one opening, deliberate interaction, admitted success and copy each in one document", async ({ page }) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    const metric: MetricRequest[] = [];
    await page.route("**/api/metric", async route => {
        metric.push(route.request().postDataJSON() as MetricRequest);
        await route.fulfill({ status: 204 });
    });
    await page.route("**/api/log", route => route.fulfill({ status: 204 }));
    const toolEvent = () => metric.flatMap(item => item.type === "analytic-event" && item.event.startsWith("tool_") ? [{ event: item.event, prop: item.prop, pathname: item.pathname, schemaVersion: item.schemaVersion }] : []);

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
        // An invalid submit emits no attempt or outcome.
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

    const expected = journey.flatMap(step => ["tool_opened", "tool_interacted", "tool_execution_attempted", "tool_execution_succeeded", "tool_result_copied"].map(event => ({
        event, schemaVersion: 2, prop: { toolId: step.slug, slug: step.slug }, pathname: `/tool/${step.slug}`,
    })));
    expect(toolEvent()).toEqual(expected);
    expect(await page.evaluate(() => Reflect.get(window, "telemetryDocument"))).toBe("same-document");
    const serialized = JSON.stringify(metric);
    for (const privateValue of ["123.456", "396.606", "3.785411784", "0.09290304", "1.852", "0.931322574615478515625", "not a number"]) {
        expect(serialized, privateValue).not.toContain(privateValue);
    }
});

async function observeUtilityMetrics(page: Page, slug: string) {
    const pathname = `/tool/${slug}`;
    const metric: MetricRequest[] = [];
    const log: unknown[] = [];
    await page.route("**/api/metric", async route => {
        metric.push(route.request().postDataJSON() as MetricRequest);
        await route.fulfill({ status: 204 });
    });
    await page.route("**/api/log", async route => {
        log.push(route.request().postDataJSON());
        await route.fulfill({ status: 204 });
    });
    function expected(event: string) {
        return { event, pathname, schemaVersion: 2, prop: { toolId: slug, slug } };
    }
    function actual() {
        return metric.flatMap(item => item.type === "analytic-event" ? [
            { event: item.event, pathname: item.pathname, prop: item.prop, schemaVersion: item.schemaVersion },
        ] : []);
    }
    await page.goto(pathname);
    await waitForHydration(page);
    await expect.poll(actual).toEqual([expected("tool_opened")]);
    return {
        async expectPreflight(ready = false) {
            await settle(page);
            const events = [expected("tool_opened"), expected("tool_interacted")];
            if (ready) events.push(expected("tool_calculation_ready"));
            expect(actual()).toEqual(events);
        },
        async expectExecution(privateValue: string[]) {
            const events = [expected("tool_opened"), expected("tool_interacted")];
            if (slug === "exif-viewer-remover") events.push(expected("tool_calculation_ready"));
            events.push(expected("tool_execution_attempted"), expected("tool_execution_succeeded"));
            await expect.poll(actual).toEqual(events);
            await settle(page);
            expect(actual()).toEqual(events);
            expect(metric.every(isMetricRequest), "Only fields in the admitted telemetry contract are sent").toBe(true);
            expect(log).toEqual([{
                level: "info",
                message: "Tool opened",
                meta: { toolId: slug },
                pathname,
                timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
            }]);
            const serialized = JSON.stringify({ metric, log });
            for (const value of privateValue) expect(serialized, value).not.toContain(value);
        },
    };
}

async function uploadFixture(page: Page, label: string, filename: string, mimeType: string, fixture: string) {
    const buffer = await readFile(`test/fixtures/${fixture}`);
    await page.getByLabel(label, { exact: true }).setInputFiles({ name: filename, mimeType, buffer });
    return buffer.subarray(0, 24).toString("base64");
}

test("enabled operation telemetry: EXIF removal sends only its identity", async ({ page }) => {
    test.setTimeout(75_000);
    const telemetry = await observeUtilityMetrics(page, "exif-viewer-remover");
    await uploadFixture(page, "Choose JPEG image", "private-invalid-exif.jpg", "image/jpeg", "exif-metadata/A10h-png-exif-chunk.png");
    await expect(page.getByRole("alert").filter({ hasText: "does not have a JPEG signature" })).toBeVisible();
    await telemetry.expectPreflight();

    const filename = "private-exif-geo-canary.jpg";
    const bytes = await uploadFixture(page, "Choose JPEG image", filename, "image/jpeg", "exif-metadata/A03-gps.jpg");
    const summary = page.getByRole("region", { name: "Original JPEG metadata" });
    await expect(summary.getByText("CANARY-MODEL-X1")).toBeVisible();
    await expect(summary.getByRole("region", { name: "GPS (EXIF)" })).toBeVisible();
    await telemetry.expectPreflight(true);

    await page.getByRole("button", { name: "Remove metadata" }).click();
    await expect(page.getByRole("link", { name: "Download JPEG" })).toBeVisible({ timeout: 32_000 });
    await telemetry.expectExecution([filename, bytes, "private-invalid-exif", "CANARY-MODEL-X1", "CANARY-MAKE", "12.582438", "-98.118472"]);
});

test("enabled operation telemetry: OCR sends only its identity", async ({ page }) => {
    test.setTimeout(155_000);
    const telemetry = await observeUtilityMetrics(page, "image-to-text");
    await uploadFixture(page, "Choose image", "private-invalid-ocr.svg", "image/svg+xml", "image-ocr/B07c.svg");
    await expect(page.getByRole("alert").filter({
        hasText: /Choose a (?:JPEG, PNG or WebP the browser can open|nonempty image up to 25 MiB)\./,
    })).toBeVisible();
    await expect(page.getByRole("button", { name: "Recognize text" })).toBeDisabled();
    await telemetry.expectPreflight();

    const filename = "private-ocr-invoice-canary.png";
    const bytes = await uploadFixture(page, "Choose image", filename, "image/png", "image-ocr/B01.png");
    await page.getByRole("button", { name: "Recognize text" }).click();
    const recognized = page.locator("[data-tool-ui] pre");
    await expect(recognized).toContainText("The quick brown fox", { timeout: 130_000 });
    await expect(page.getByRole("link", { name: "Download TXT" })).toBeVisible();
    await telemetry.expectExecution([filename, bytes, "private-invalid-ocr", "The quick brown fox", "Invoice 2026-12-15", "1,284.50 USD"]);
});

test("enabled operation telemetry: Background Remover sends only its identity", async ({ page }) => {
    test.setTimeout(155_000);
    const telemetry = await observeUtilityMetrics(page, "background-remover");
    await uploadFixture(page, "Choose image", "private-invalid-background.png", "image/png", "background-removal/c08-empty.png");
    await expect(page.getByRole("alert").filter({ hasText: "Choose a non-empty JPEG, PNG or WebP" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove background" })).toBeDisabled();
    await telemetry.expectPreflight();

    const filename = "private-foreground-canary.png";
    const bytes = await uploadFixture(page, "Choose image", filename, "image/png", "background-removal/c01-isolated.png");
    await expect(page.getByRole("img", { name: "Source image preview" })).toBeVisible();
    await page.getByRole("button", { name: "Remove background" }).click();
    const download = page.getByRole("link", { name: "Download PNG" });
    await expect(download).toBeVisible({ timeout: 125_000 });
    await expect(download).toHaveAttribute("download", "private-foreground-canary-background-removed.png");
    await telemetry.expectExecution([filename, bytes, "private-invalid-background", "private-foreground-canary-background-removed", "data:image/png;base64"]);
});

test("enabled operation telemetry: MP4 to MP3 sends only its identity", async ({ page }) => {
    test.setTimeout(155_000);
    const telemetry = await observeUtilityMetrics(page, "mp4-to-mp3");
    await uploadFixture(page, "Choose MP4 file", "private-silent-video-canary.mp4", "video/mp4", "mp4-to-mp3/D02-no-audio.mp4");
    const convert = page.getByRole("button", { name: "Convert", exact: true });
    await convert.click();
    await expect(page.getByRole("alert").filter({ hasText: /no audio stream/i })).toBeVisible();
    await telemetry.expectPreflight();

    const filename = "private-audio-video-canary.mp4";
    const bytes = await uploadFixture(page, "Choose MP4 file", filename, "video/mp4", "mp4-to-mp3/D01-aac-short.mp4");
    await convert.click();
    const download = page.getByRole("link", { name: "Download MP3" });
    await expect(download).toBeVisible({ timeout: 120_000 });
    await expect(download).toHaveAttribute("download", "converted.mp3");
    await telemetry.expectExecution([filename, bytes, "private-silent-video-canary", "converted.mp3", "ffmpeg version", "Lavf"]);
});

test("enabled operation telemetry: Currency Converter sends only its identity", async ({ page }) => {
    const telemetry = await observeUtilityMetrics(page, "currency-converter");
    await expect(page.getByText("Latest expected reference rates.", { exact: true })).toBeVisible();
    await page.locator("#currency-from").selectOption("EUR");
    await page.locator("#currency-to").selectOption("GBP");
    const amount = page.locator("#currency-value");
    const convert = page.locator("#currency-convert");
    await amount.fill("private-invalid-amount");
    await convert.click();
    await expect(page.locator("#currency-value-error")).toBeVisible();
    await telemetry.expectPreflight();

    await amount.fill("137.46925");
    await convert.click();
    await expect(page.locator("#currency-result-value")).toHaveText("109.9754 GBP");
    await telemetry.expectExecution(["private-invalid-amount", "137.46925", "109.9754", "\"EUR\"", "\"GBP\""]);
});
