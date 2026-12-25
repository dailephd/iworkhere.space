import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";

/** v0.6.0 B1: a warmed, service-worker-controlled Timestamp / Date Converter keeps working offline without navigation. */

const PATH = "/tool/timestamp-date-converter";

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

test.use({ timezoneId: "UTC" });

test("warmed controlled converter converts, validates, uses now, resets and recovers offline without navigation", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL, timezoneId: "UTC" });
    const page = await context.newPage();
    const requestList: string[] = [];
    const failureList: string[] = [];
    page.on("request", request => requestList.push(request.url()));
    page.on("pageerror", error => failureList.push(error.message));
    page.on("console", message => { if (message.type() === "error") failureList.push(message.text()); });
    try {
        await page.clock.setFixedTime(new Date("2024-03-10T12:34:56.789Z"));
        await page.goto(PATH);
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        // v0.6.1 M4: the worker never claims open pages; the next navigation is controlled.
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname === PATH)).toBe(true);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname.startsWith("/_next/static/"))).toBe(true);
        await page.evaluate(() => { Object.assign(window, { converterDocument: "preserved" }); });
        const start = requestList.length;
        await context.setOffline(true);

        await page.locator("#timestamp-input").fill("1704067200");
        await page.locator("#timestamp-convert").click();
        await expect(page.locator("#timestamp-result-utc")).toHaveText("2024-01-01T00:00:00.000Z");
        await expect(page.locator("#timestamp-result-milliseconds")).toHaveText("1704067200000");
        await page.locator("#timestamp-unit").selectOption("milliseconds");
        await page.locator("#timestamp-input").fill("-1");
        await page.locator("#timestamp-input").press("Enter");
        await expect(page.locator("#timestamp-result-utc")).toHaveText("1969-12-31T23:59:59.999Z");
        await expect(page.locator("#timestamp-result-seconds")).toHaveText("-0.001");
        await page.locator("#timestamp-input").fill("abc");
        await page.locator("#timestamp-convert").click();
        await expect(page.locator("[data-tool-ui] [role=alert]").filter({ hasText: /\S/ })).toHaveCount(1);
        await expect(page.locator("#timestamp-result-utc")).toHaveCount(0);
        await page.locator("#timestamp-use-now").click();
        await expect(page.locator("#timestamp-input")).toHaveValue("1710074096789");
        await expect(page.locator("#timestamp-result-utc")).toHaveText("2024-03-10T12:34:56.789Z");
        await page.locator("#timestamp-mode").selectOption("date-to-timestamp");
        await page.locator("#timestamp-date").fill("2024-01-01");
        await page.locator("#timestamp-time").fill("08:00");
        await page.locator("#timestamp-offset").fill("+08:00");
        await page.locator("#timestamp-offset").press("Enter");
        await expect(page.locator("#timestamp-result-seconds")).toHaveText("1704067200");
        await page.locator("#timestamp-reset").click();
        await expect(page.locator("#timestamp-mode")).toHaveValue("timestamp-to-date");
        await expect(page.locator("#timestamp-input")).toBeFocused();
        await expect(page.locator("#timestamp-result-utc")).toHaveCount(0);

        await context.setOffline(false);
        await settle(page);
        await page.locator("#timestamp-input").fill("-0.001");
        await page.locator("#timestamp-convert").click();
        await expect(page.locator("#timestamp-result-utc")).toHaveText("1969-12-31T23:59:59.999Z");
        await settle(page);
        expect(await page.evaluate(() => Reflect.get(window, "converterDocument"))).toBe("preserved");
        expect(requestList.slice(start).filter(url => new URL(url).pathname === PATH)).toEqual([]);
        expect(new URL(page.url()).search).toBe("");
        for (const url of await cacheKeyList(page)) {
            expect(new URL(url).search).toBe("");
            expect(new URL(url).pathname).not.toMatch(/^\/(?:api\/|_next\/data\/)/);
        }
        expect(failureList).toEqual([]);
    } finally {
        await testInfo.attach("timestamp-offline-evidence", { body: JSON.stringify({ url: page.url(), requestList, failureList }, null, 2), contentType: "application/json" });
        await context.setOffline(false);
        await context.close();
    }
});

const AGE_PATH = "/tool/age-calculator";

test("warmed controlled Age Calculator calculates, validates, uses today, copies, resets and recovers offline without navigation", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL, timezoneId: "UTC" });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    const requestList: string[] = [];
    const failureList: string[] = [];
    page.on("request", request => requestList.push(request.url()));
    page.on("pageerror", error => failureList.push(error.message));
    page.on("console", message => { if (message.type() === "error") failureList.push(message.text()); });
    try {
        await page.clock.setFixedTime(new Date("2024-03-10T12:34:56.789Z"));
        await page.goto(AGE_PATH);
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        // v0.6.1 M4: the worker never claims open pages; the next navigation is controlled.
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname === AGE_PATH)).toBe(true);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname.startsWith("/_next/static/"))).toBe(true);
        await expect(page.locator("#age-reference-date")).toHaveValue("2024-03-10");
        await page.evaluate(() => { Object.assign(window, { ageDocument: "preserved" }); });
        const start = requestList.length;
        await context.setOffline(true);

        await page.locator("#age-birth-date").fill("2020-02-29");
        await page.locator("#age-reference-date").fill("2021-02-28");
        await page.locator("#age-calculate").click();
        await expect(page.locator("#age-result-years")).toHaveText("1");
        await expect(page.locator("#age-result-months")).toHaveText("0");
        await expect(page.locator("#age-result-days")).toHaveText("0");
        await expect(page.locator("#age-birthday-today")).toBeVisible();
        await page.locator("#age-copy-summary").click();
        await expect(page.getByText("Summary copied to the clipboard.")).toBeVisible();
        await page.locator("#age-birth-date").fill("2023-02-29");
        await page.locator("#age-birth-date").press("Enter");
        await expect(page.locator("#age-birth-date-error")).toHaveText("Enter a real calendar date as YYYY-MM-DD, from 0001-01-01 to 9999-12-31.");
        await expect(page.locator("#age-result-years")).toHaveCount(0);
        await page.locator("#age-birth-date").fill("2020-02-29");
        await page.locator("#age-use-today").click();
        await expect(page.locator("#age-reference-date")).toHaveValue("2024-03-10");
        await expect(page.locator("#age-result-years")).toHaveCount(0);
        await page.locator("#age-calculate").click();
        await expect(page.locator("#age-result-years")).toHaveText("4");
        await expect(page.locator("#age-result-days")).toHaveText("10");
        await expect(page.locator("#age-result-next-birthday")).toHaveText("2025-02-28");
        await page.locator("#age-reset").click();
        await expect(page.locator("#age-birth-date")).toBeFocused();
        await expect(page.locator("#age-birth-date")).toHaveValue("");
        await expect(page.locator("#age-reference-date")).toHaveValue("2024-03-10");
        await expect(page.locator("#age-result-years")).toHaveCount(0);

        await context.setOffline(false);
        await settle(page);
        await page.locator("#age-birth-date").fill("1990-06-15");
        await page.locator("#age-calculate").click();
        await expect(page.locator("#age-result-years")).toHaveText("33");
        await settle(page);
        expect(await page.evaluate(() => Reflect.get(window, "ageDocument"))).toBe("preserved");
        expect(requestList.slice(start).filter(url => new URL(url).pathname === AGE_PATH)).toEqual([]);
        expect(new URL(page.url()).search).toBe("");
        for (const url of await cacheKeyList(page)) {
            expect(new URL(url).search).toBe("");
            expect(new URL(url).pathname).not.toMatch(/^\/(?:api\/|_next\/data\/)/);
        }
        expect(failureList).toEqual([]);
    } finally {
        await testInfo.attach("age-offline-evidence", { body: JSON.stringify({ url: page.url(), requestList, failureList }, null, 2), contentType: "application/json" });
        await context.setOffline(false);
        await context.close();
    }
});

test("a cold offline load of the converter is not claimed to work", async ({ createIsolatedContext }, testInfo) => {
    // Offline support is for a page this browser has already loaded; a never-visited, uncontrolled context has nothing cached.
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    try {
        const page = await context.newPage();
        await context.setOffline(true);
        const failed = await page.goto(PATH).then(() => false, () => true);
        expect(failed).toBe(true);
    } finally {
        await context.setOffline(false);
        await context.close();
    }
});

const PERCENT_PATH = "/tool/percentage-calculator";

test("warmed controlled Percentage Calculator calculates every kind, validates, copies, resets and recovers offline without navigation", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL, timezoneId: "UTC" });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    const requestList: string[] = [];
    const failureList: string[] = [];
    page.on("request", request => requestList.push(request.url()));
    page.on("pageerror", error => failureList.push(error.message));
    page.on("console", message => { if (message.type() === "error") failureList.push(message.text()); });
    try {
        await page.goto(PERCENT_PATH);
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        // v0.6.1 M4: the worker never claims open pages; the next navigation is controlled.
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname === PERCENT_PATH)).toBe(true);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname.startsWith("/_next/static/"))).toBe(true);
        await page.evaluate(() => { Object.assign(window, { percentageDocument: "preserved" }); });
        const start = requestList.length;
        await context.setOffline(true);

        // Exact arithmetic needs no network: every calculation kind works offline.
        const calculation: Array<[string, string, string, string | null, string]> = [
            ["percent-of", "15", "240", null, "36"],
            ["part-of-whole", "1", "3", null, "33.333333333333%"],
            ["percent-change", "100", "-50", null, "-150%"],
            ["adjust-by-percent", "250", "120", "decrease", "-50"],
            ["percent-difference", "80", "100", null, "22.222222222222%"],
        ];
        for (const [mode, a, b, direction, expected] of calculation) {
            await page.locator("#percentage-mode").selectOption(mode);
            if (direction) await page.locator("#percentage-direction").selectOption(direction);
            await page.locator("#percentage-a").fill(a);
            await page.locator("#percentage-b").fill(b);
            await page.locator("#percentage-b").press("Enter");
            await expect(page.locator("#percentage-result-value")).toHaveText(expected);
        }
        await page.locator("#percentage-copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();

        await page.locator("#percentage-mode").selectOption("part-of-whole");
        await page.locator("#percentage-a").fill("10");
        await page.locator("#percentage-b").fill("0");
        await page.locator("#percentage-calculate").click();
        await expect(page.locator("#percentage-b-error")).toHaveText("Whole cannot be zero, because the part is divided by it.");
        await expect(page.locator("#percentage-result-value")).toHaveCount(0);
        await page.locator("#percentage-reset").click();
        await expect(page.locator("#percentage-a")).toBeFocused();
        await expect(page.locator("#percentage-mode")).toHaveValue("percent-of");
        await expect(page.locator("#percentage-a")).toHaveValue("");

        await context.setOffline(false);
        await settle(page);
        await page.locator("#percentage-a").fill("0.1");
        await page.locator("#percentage-b").fill("0.3");
        await page.locator("#percentage-calculate").click();
        await expect(page.locator("#percentage-result-value")).toHaveText("0.0003");
        await settle(page);
        expect(await page.evaluate(() => Reflect.get(window, "percentageDocument"))).toBe("preserved");
        expect(requestList.slice(start).filter(url => new URL(url).pathname === PERCENT_PATH)).toEqual([]);
        expect(new URL(page.url()).search).toBe("");
        for (const url of await cacheKeyList(page)) {
            expect(new URL(url).search).toBe("");
            expect(new URL(url).pathname).not.toMatch(/^\/(?:api\/|_next\/data\/)/);
        }
        expect(failureList).toEqual([]);
    } finally {
        await testInfo.attach("percentage-offline-evidence", { body: JSON.stringify({ url: page.url(), requestList, failureList }, null, 2), contentType: "application/json" });
        await context.setOffline(false);
        await context.close();
    }
});