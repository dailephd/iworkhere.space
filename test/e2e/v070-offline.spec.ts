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

const VOLUME_PATH = "/tool/volume-converter";

test("warmed controlled Volume Converter converts, validates, copies, resets and recovers offline without navigation", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    const requestList: string[] = [];
    const failureList: string[] = [];
    page.on("request", request => requestList.push(request.url()));
    page.on("pageerror", error => failureList.push(error.message));
    page.on("console", message => { if (message.type() === "error") failureList.push(message.text()); });
    try {
        await page.goto(VOLUME_PATH);
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        // The worker never claims open pages; the next navigation is controlled.
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname === VOLUME_PATH)).toBe(true);
        await page.evaluate(() => { Object.assign(window, { volumeDocument: "preserved" }); });
        const start = requestList.length;
        await context.setOffline(true);

        await page.locator("#volume-value").fill("5");
        await page.locator("#volume-convert").click();
        await expect(page.locator("#volume-result-value")).toHaveText("1.32086026179074208 US liquid gal");
        await page.locator("#volume-copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        await page.locator("#volume-swap").click();
        await page.locator("#volume-value").press("Enter");
        await expect(page.locator("#volume-result-value")).toHaveText("18.92705892 L");
        await page.locator("#volume-value").fill("-5");
        await page.locator("#volume-convert").click();
        await expect(page.locator("#volume-value-error")).toHaveText("A volume cannot be negative. Enter zero or a positive amount.");
        await expect(page.locator("#volume-result-value")).toHaveCount(0);
        await page.locator("#volume-reset").click();
        await expect(page.locator("#volume-value")).toBeFocused();
        await expect(page.locator("#volume-value")).toHaveValue("");

        await context.setOffline(false);
        await settle(page);
        await page.locator("#volume-to").selectOption("imp-gal");
        await page.locator("#volume-value").fill("4.54609");
        await page.locator("#volume-convert").click();
        await expect(page.locator("#volume-result-value")).toHaveText("1 imp gal");
        await settle(page);
        expect(await page.evaluate(() => Reflect.get(window, "volumeDocument"))).toBe("preserved");
        expect(requestList.slice(start).filter(url => new URL(url).pathname === VOLUME_PATH)).toEqual([]);
        expect(new URL(page.url()).search).toBe("");
        for (const url of await cacheKeyList(page)) {
            expect(new URL(url).search).toBe("");
            expect(new URL(url).pathname).not.toMatch(/^\/(?:api\/|_next\/data\/)/);
        }
        expect(failureList).toEqual([]);
    } finally {
        await testInfo.attach("volume-offline-evidence", { body: JSON.stringify({ url: page.url(), requestList, failureList }, null, 2), contentType: "application/json" });
        await context.setOffline(false);
        await context.close();
    }
});

const AREA_PATH = "/tool/area-converter";
const SPEED_PATH = "/tool/speed-converter";
const DATA_STORAGE_PATH = "/tool/data-storage-converter";

test("warmed controlled Area Converter converts, validates, copies, resets and recovers offline without navigation", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    const requestList: string[] = [];
    const failureList: string[] = [];
    page.on("request", request => requestList.push(request.url()));
    page.on("pageerror", error => failureList.push(error.message));
    page.on("console", message => { if (message.type() === "error") failureList.push(message.text()); });
    try {
        await page.goto(AREA_PATH);
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        // The worker never claims open pages; the next navigation is controlled.
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname === AREA_PATH)).toBe(true);
        await page.evaluate(() => { Object.assign(window, { areaDocument: "preserved" }); });
        const start = requestList.length;
        await context.setOffline(true);

        await page.locator("#area-value").fill("5");
        await page.locator("#area-convert").click();
        await expect(page.locator("#area-result-value")).toHaveText("53.8195520835486115 ft²");
        await page.locator("#area-copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        await page.locator("#area-swap").click();
        await page.locator("#area-value").press("Enter");
        await expect(page.locator("#area-result-value")).toHaveText("0.4645152 m²");
        await page.locator("#area-value").fill("-5");
        await page.locator("#area-convert").click();
        await expect(page.locator("#area-value-error")).toHaveText("An area cannot be negative. Enter zero or a positive amount.");
        await expect(page.locator("#area-result-value")).toHaveCount(0);
        await page.locator("#area-reset").click();
        await expect(page.locator("#area-value")).toBeFocused();
        await expect(page.locator("#area-value")).toHaveValue("");

        await context.setOffline(false);
        await settle(page);
        await page.locator("#area-to").selectOption("acre");
        await page.locator("#area-value").fill("4046.8564224");
        await page.locator("#area-convert").click();
        await expect(page.locator("#area-result-value")).toHaveText("1 ac");
        await settle(page);
        expect(await page.evaluate(() => Reflect.get(window, "areaDocument"))).toBe("preserved");
        expect(requestList.slice(start).filter(url => new URL(url).pathname === AREA_PATH)).toEqual([]);
        expect(new URL(page.url()).search).toBe("");
        for (const url of await cacheKeyList(page)) {
            expect(new URL(url).search).toBe("");
            expect(new URL(url).pathname).not.toMatch(/^\/(?:api\/|_next\/data\/)/);
        }
        expect(failureList).toEqual([]);
    } finally {
        await testInfo.attach("area-offline-evidence", { body: JSON.stringify({ url: page.url(), requestList, failureList }, null, 2), contentType: "application/json" });
        await context.setOffline(false);
        await context.close();
    }
});

test("warmed controlled Speed Converter converts, validates, copies, resets and recovers offline without navigation", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    const requestList: string[] = [];
    const failureList: string[] = [];
    page.on("request", request => requestList.push(request.url()));
    page.on("pageerror", error => failureList.push(error.message));
    page.on("console", message => { if (message.type() === "error") failureList.push(message.text()); });
    try {
        await page.goto(SPEED_PATH);
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        // The worker never claims open pages; the next navigation is controlled.
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname === SPEED_PATH)).toBe(true);
        await page.evaluate(() => { Object.assign(window, { speedDocument: "preserved" }); });
        const start = requestList.length;
        await context.setOffline(true);

        await page.locator("#speed-value").fill("5");
        await page.locator("#speed-convert").click();
        await expect(page.locator("#speed-result-value")).toHaveText("3.10685596118666985 mph");
        await page.locator("#speed-copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        await page.locator("#speed-swap").click();
        await page.locator("#speed-value").press("Enter");
        await expect(page.locator("#speed-result-value")).toHaveText("8.04672 km/h");
        await page.locator("#speed-value").fill("-5");
        await page.locator("#speed-convert").click();
        await expect(page.locator("#speed-value-error")).toHaveText("A speed cannot be negative. Enter zero or a positive amount.");
        await expect(page.locator("#speed-result-value")).toHaveCount(0);
        await page.locator("#speed-reset").click();
        await expect(page.locator("#speed-value")).toBeFocused();
        await expect(page.locator("#speed-value")).toHaveValue("");

        await context.setOffline(false);
        await settle(page);
        await page.locator("#speed-to").selectOption("knot");
        await page.locator("#speed-value").fill("1.852");
        await page.locator("#speed-convert").click();
        await expect(page.locator("#speed-result-value")).toHaveText("1 kn");
        await settle(page);
        expect(await page.evaluate(() => Reflect.get(window, "speedDocument"))).toBe("preserved");
        expect(requestList.slice(start).filter(url => new URL(url).pathname === SPEED_PATH)).toEqual([]);
        expect(new URL(page.url()).search).toBe("");
        for (const url of await cacheKeyList(page)) {
            expect(new URL(url).search).toBe("");
            expect(new URL(url).pathname).not.toMatch(/^\/(?:api\/|_next\/data\/)/);
        }
        expect(failureList).toEqual([]);
    } finally {
        await testInfo.attach("speed-offline-evidence", { body: JSON.stringify({ url: page.url(), requestList, failureList }, null, 2), contentType: "application/json" });
        await context.setOffline(false);
        await context.close();
    }
});

test("warmed controlled Data Storage Converter converts, validates, copies, resets and recovers offline without navigation", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    const requestList: string[] = [];
    const failureList: string[] = [];
    page.on("request", request => requestList.push(request.url()));
    page.on("pageerror", error => failureList.push(error.message));
    page.on("console", message => { if (message.type() === "error") failureList.push(message.text()); });
    try {
        await page.goto(DATA_STORAGE_PATH);
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        // The worker never claims open pages; the next navigation is controlled.
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname === DATA_STORAGE_PATH)).toBe(true);
        await page.evaluate(() => { Object.assign(window, { dataStorageDocument: "preserved" }); });
        const start = requestList.length;
        await context.setOffline(true);

        await page.locator("#data-storage-value").fill("5");
        await page.locator("#data-storage-convert").click();
        await expect(page.locator("#data-storage-result-value")).toHaveText("4.656612873077392578125 GiB");
        await page.locator("#data-storage-copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        await page.locator("#data-storage-swap").click();
        await page.locator("#data-storage-value").press("Enter");
        await expect(page.locator("#data-storage-result-value")).toHaveText("5.36870912 GB");
        await page.locator("#data-storage-value").fill("-5");
        await page.locator("#data-storage-convert").click();
        await expect(page.locator("#data-storage-value-error")).toHaveText("A data storage amount cannot be negative. Enter zero or a positive amount.");
        await expect(page.locator("#data-storage-result-value")).toHaveCount(0);
        await page.locator("#data-storage-reset").click();
        await expect(page.locator("#data-storage-value")).toBeFocused();
        await expect(page.locator("#data-storage-value")).toHaveValue("");

        await context.setOffline(false);
        await settle(page);
        await page.locator("#data-storage-to").selectOption("MB");
        await page.locator("#data-storage-value").fill("0.001");
        await page.locator("#data-storage-convert").click();
        await expect(page.locator("#data-storage-result-value")).toHaveText("1 MB");
        await settle(page);
        expect(await page.evaluate(() => Reflect.get(window, "dataStorageDocument"))).toBe("preserved");
        expect(requestList.slice(start).filter(url => new URL(url).pathname === DATA_STORAGE_PATH)).toEqual([]);
        expect(new URL(page.url()).search).toBe("");
        for (const url of await cacheKeyList(page)) {
            expect(new URL(url).search).toBe("");
            expect(new URL(url).pathname).not.toMatch(/^\/(?:api\/|_next\/data\/)/);
        }
        expect(failureList).toEqual([]);
    } finally {
        await testInfo.attach("data-storage-offline-evidence", { body: JSON.stringify({ url: page.url(), requestList, failureList }, null, 2), contentType: "application/json" });
        await context.setOffline(false);
        await context.close();
    }
});
