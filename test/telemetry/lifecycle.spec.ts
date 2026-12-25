import type { Page } from "@playwright/test";
import { test, expect } from "../e2e/support/fixture";
import { waitForHydration } from "../e2e/support/hydration";
import { getAllTool } from "../../src/module/tool/metadata";
import { getAllOperationalWorkflow } from "../../src/module/workflow/registry";
import { isMetricRequest, type MetricRequest } from "../../src/module/observability/metric";

async function measurement(page: Page) {
    const metric: MetricRequest[] = [];
    await page.route("**/api/metric", async route => {
        metric.push(route.request().postDataJSON() as MetricRequest);
        await route.fulfill({ status: 204 });
    });
    await page.route("**/api/log", route => route.fulfill({ status: 204 }));
    const analytics = () => metric.filter(item => item.type === "analytic-event");
    return { metric, analytics, names: () => analytics().map(item => item.event) };
}

for (const tool of getAllTool()) {
    test(`${tool.slug} emits one version 2 opening without counting defaults`, async ({ page }) => {
        const seen = await measurement(page);
        const pathname = `/tool/${tool.slug}`;
        await page.goto(pathname);
        await waitForHydration(page);
        await expect.poll(seen.names).toEqual(["tool_opened"]);
        await page.evaluate(() => history.replaceState(history.state, "", "?synthetic=private#fragment"));
        await page.waitForLoadState("networkidle");
        expect(seen.names()).toEqual(["tool_opened"]);
        const [opening] = seen.analytics();
        expect(opening).toMatchObject({ schemaVersion: 2, pathname });
        expect(opening.prop).toEqual({ toolId: tool.id, slug: tool.slug });
        expect(seen.metric.every(isMetricRequest)).toBe(true);
        expect(JSON.stringify(seen.metric)).not.toContain("synthetic=private");
    });
}

async function addPage(page: Page, number: string) {
    await page.getByLabel("Pages to add", { exact: true }).fill(number);
    await page.getByRole("button", { name: "Add page", exact: true }).click();
}

for (const workflow of getAllOperationalWorkflow()) {
    test(`${workflow.slug} measures actual processing and download only at workflow level`, async ({ page }) => {
        test.setTimeout(75_000);
        const seen = await measurement(page);
        const pathname = `/workflows/${workflow.slug}`;
        await page.goto(pathname);
        await waitForHydration(page);
        await expect.poll(seen.names).toEqual(["workflow_opened"]);
        let action: string;
        switch (workflow.slug) {
            case "prepare-image-for-upload":
                await page.getByLabel("Source image (JPEG, PNG or WebP)").setInputFiles("test/fixtures/images/resizer-source.jpg");
                action = "Process image";
                break;
            case "heic-photos-to-pdf":
                await page.getByLabel("HEIC or HEIF photos (up to 20)").setInputFiles("test/fixtures/images/heic-source.heic");
                action = "Create PDF";
                break;
            case "assemble-pdf-packet":
                await page.getByLabel("PDFs and images (JPEG or PNG)").setInputFiles("test/fixtures/pdf/ordering.pdf");
                await page.getByLabel("Add pages from").selectOption("source-1");
                await addPage(page, "1");
                action = "Assemble packet";
                break;
            case "pdf-pages-for-slides":
                await page.getByLabel("PDF file").setInputFiles("test/fixtures/pdf/ordering.pdf");
                await addPage(page, "1");
                action = "Export slide images";
                break;
        }
        await page.getByRole("button", { name: action, exact: true }).click();
        const download = page.locator("[data-workflow-download]").first();
        await expect(download).toBeVisible({ timeout: 45_000 });
        const started = page.waitForEvent("download");
        await download.click();
        await started;
        await expect.poll(seen.names).toEqual([
            "workflow_opened", "workflow_interacted", "workflow_execution_attempted",
            "workflow_execution_succeeded", "workflow_result_download_requested",
        ]);
        await page.waitForLoadState("networkidle");
        expect(seen.analytics()).toHaveLength(5);
        for (const event of seen.analytics()) {
            expect(event).toMatchObject({ schemaVersion: 2, pathname, activityContext: "ordinary" });
            expect(event.prop).toEqual({ workflowId: workflow.slug });
        }
        expect(seen.metric.every(isMetricRequest)).toBe(true);
    });
}

test("owner activity changes in the same document and reaches a subsequent calculation", async ({ page }) => {
    const seen = await measurement(page);
    await page.goto("/privacy");
    await page.evaluate(() => { Object.assign(window, { measurementDocument: "original" }); });
    await page.evaluate(() => localStorage.setItem("iworkhere:analytics:owner-activity", JSON.stringify(true)));
    const menu = page.getByRole("button", { name: "Menu", exact: true });
    if (await menu.isVisible()) await menu.click();
    await page.locator('a[href="/discover"]').first().click();
    await page.locator('a[href="/tool/length-converter"]').first().click();
    await waitForHydration(page);
    const value = page.getByLabel("Value", { exact: true });
    await value.fill("37.8245");
    await expect.poll(seen.names).toEqual(["tool_opened", "tool_interacted", "tool_calculation_ready"]);
    await value.fill("81.7219");
    await page.waitForLoadState("networkidle");
    expect(seen.names()).toEqual(["tool_opened", "tool_interacted", "tool_calculation_ready"]);
    for (const event of seen.analytics()) expect(event).toMatchObject({ schemaVersion: 2, activityContext: "owner" });
    expect(await page.evaluate(() => Reflect.get(window, "measurementDocument"))).toBe("original");
    const serialized = JSON.stringify(seen.metric);
    expect(serialized).not.toContain("37.8245");
    expect(serialized).not.toContain("81.7219");
});
