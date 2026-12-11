import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";

/**
 * v0.7.0: a warmed, service-worker-controlled converter keeps working offline without navigation. Nothing here claims
 * that a tool this browser has never loaded works offline. Later v0.7.0 converters extend this file.
 */

const PATH = "/tool/temperature-converter";

async function settle(page: Page) {
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
}

async function cacheKeyList(page: Page): Promise<string[]> {
    return page.evaluate(async () => {
        const keyList: string[] = [];
        for (const name of await caches.keys()) {
            const cache = await caches.open(name);
            for (const request of await cache.keys()) keyList.push(request.url);
        }
        return keyList;
    });
}

test("warmed controlled Temperature Converter converts, validates, copies, resets and recovers offline without navigation", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    const requestList: string[] = [];
    const failureList: string[] = [];
    page.on("request", request => requestList.push(request.url()));
    page.on("pageerror", error => failureList.push(error.message));
    page.on("console", message => { if (message.type() === "error") failureList.push(message.text()); });
    try {
        await page.goto(PATH);
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        // The worker never claims open pages; the next navigation is controlled.
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname === PATH)).toBe(true);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname.startsWith("/_next/static/"))).toBe(true);
        await page.evaluate(() => { Object.assign(window, { temperatureDocument: "preserved" }); });
        const start = requestList.length;
        await context.setOffline(true);

        await page.locator("#temperature-value").fill("0");
        await page.locator("#temperature-convert").click();
        await expect(page.locator("#temperature-result-value")).toHaveText("32 °F");
        await page.locator("#temperature-copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        await page.locator("#temperature-swap").click();
        await page.locator("#temperature-value").press("Enter");
        await expect(page.locator("#temperature-result-value")).toHaveText("-17.7777777777777778 °C");
        await page.locator("#temperature-value").fill("-500");
        await page.locator("#temperature-convert").click();
        await expect(page.locator("#temperature-value-error")).toHaveText("That is below absolute zero. Enter a higher temperature.");
        await expect(page.locator("#temperature-result-value")).toHaveCount(0);
        await page.locator("#temperature-reset").click();
        await expect(page.locator("#temperature-value")).toBeFocused();
        await expect(page.locator("#temperature-value")).toHaveValue("");

        await context.setOffline(false);
        await settle(page);
        await page.locator("#temperature-value").fill("100");
        await page.locator("#temperature-convert").click();
        await expect(page.locator("#temperature-result-value")).toHaveText("212 °F");
        await settle(page);
        expect(await page.evaluate(() => Reflect.get(window, "temperatureDocument"))).toBe("preserved");
        expect(requestList.slice(start).filter(url => new URL(url).pathname === PATH)).toEqual([]);
        expect(new URL(page.url()).search).toBe("");
        for (const url of await cacheKeyList(page)) {
            expect(new URL(url).search).toBe("");
            expect(new URL(url).pathname).not.toMatch(/^\/(?:api\/|_next\/data\/)/);
        }
        expect(failureList).toEqual([]);
    } finally {
        await testInfo.attach("temperature-offline-evidence", { body: JSON.stringify({ url: page.url(), requestList, failureList }, null, 2), contentType: "application/json" });
        await context.setOffline(false);
        await context.close();
    }
});
