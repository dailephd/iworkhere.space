import { test, expect } from "../e2e/support/fixture";
import type { MetricRequest } from "../../src/module/observability/metric";

test("Calculator local query edits preserve identity-only telemetry and canonical paths", async ({ page }) => {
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
    await page.goto("/tool/calculator?expr=123456%2B7#private-fragment");
    await expect(page.getByLabel("Expression", { exact: true })).toHaveValue("123456+7");
    await page.getByLabel("Expression", { exact: true }).press("Enter");
    await expect(page.locator("output")).toHaveText("123463");
    await page.getByLabel("Expression", { exact: true }).fill("654321/3");
    await page.getByLabel("Expression", { exact: true }).press("Enter");
    await expect(page.locator("output")).toHaveText("218107");
    await expect.poll(() => new URL(page.url()).searchParams.get("expr")).toBe("654321/3");
    await page.getByRole("button", { name: "C", exact: true }).click();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    const analytic = metric.filter(item => item.type === "analytic-event");
    const navigation = metric.filter(item => item.type === "navigation");
    expect(navigation).toHaveLength(1);
    expect(navigation[0]).toMatchObject({ schemaVersion: 2, navigationType: "initial" });
    expect(analytic.map(item => item.event)).toEqual([
        "tool_opened", "tool_interacted", "tool_execution_attempted", "tool_execution_succeeded",
        "tool_execution_attempted", "tool_execution_succeeded",
    ]);
    for (const item of analytic) expect(item).toMatchObject({ schemaVersion: 2, prop: { toolId: "calculator", slug: "calculator" } });
    for (const item of metric) expect(item.pathname).toBe("/tool/calculator");
    for (const privateValue of ["123456", "123463", "654321", "218107", "private-fragment", "expr="]) {
        expect(JSON.stringify({ metric, log })).not.toContain(privateValue);
    }
});

test("the privacy preference is applied before the next document's initial metric", async ({ page }) => {
    const initial: MetricRequest[] = [];
    await page.route("**/api/metric", async route => {
        const body = route.request().postDataJSON() as MetricRequest;
        if (body.type === "navigation" && body.navigationType === "initial") initial.push(body);
        await route.fulfill({ status: 204 });
    });
    await page.goto("/privacy");
    const owner = page.getByRole("checkbox", { name: "Owner activity" });
    await expect(owner).toHaveCount(0);
    await expect.poll(() => initial.at(-1)).toMatchObject({ schemaVersion: 2, activityContext: "ordinary" });
    await page.evaluate(() => localStorage.setItem("iworkhere:analytics:owner-activity", JSON.stringify(true)));
    await page.reload();
    await expect.poll(() => initial.at(-1)).toMatchObject({ schemaVersion: 2, activityContext: "owner" });
    await page.evaluate(() => localStorage.setItem("iworkhere:analytics:owner-activity", JSON.stringify(false)));
    await page.reload();
    await expect.poll(() => initial.at(-1)).toMatchObject({ schemaVersion: 2, activityContext: "ordinary" });
    expect(initial).toHaveLength(3);
});
