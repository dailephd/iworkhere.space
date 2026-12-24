import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { waitForHydration } from "./support/hydration";

/**
 * v0.8.0: a warmed, service-worker-controlled Pressure, Energy, Power, Fuel Economy or Angle Converter keeps working offline without navigation.
 * Nothing here claims that a tool this browser has never loaded works offline, and the worker must not precache a tool.
 */

const PATH = "/tool/pressure-converter";
const ENERGY_PATH = "/tool/energy-converter";
const POWER_PATH = "/tool/power-converter";
const FUEL_ECONOMY_PATH = "/tool/fuel-economy-converter";
const ANGLE_PATH = "/tool/angle-converter";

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

test("warmed controlled Pressure Converter converts, validates, copies, resets and recovers offline without navigation", async ({ createIsolatedContext }, testInfo) => {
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
        await page.evaluate(() => { Object.assign(window, { pressureDocument: "preserved" }); });
        const start = requestList.length;
        await context.setOffline(true);

        await page.locator("#pressure-value").fill("1");
        await page.locator("#pressure-convert").click();
        await expect(page.locator("#pressure-result-value")).toHaveText("6.89475729316836134 kPa");
        await expect(page.locator("#pressure-rounded-notice")).toHaveText("Rounded to 18 significant digits");
        await page.locator("#pressure-copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("6.89475729316836134 kPa");
        await page.locator("#pressure-swap").click();
        await page.locator("#pressure-value").fill("101.325");
        await page.locator("#pressure-value").press("Enter");
        await expect(page.locator("#pressure-result-value")).toHaveText("14.6959487755134487 psi");
        await page.locator("#pressure-to").selectOption("torr");
        await page.locator("#pressure-convert").click();
        await expect(page.locator("#pressure-result-value")).toHaveText("760 Torr");
        await expect(page.locator("#pressure-rounded-notice")).toHaveCount(0);
        await page.locator("#pressure-value").fill("-1");
        await page.locator("#pressure-convert").click();
        await expect(page.locator("#pressure-value-error")).toHaveText("Absolute pressure cannot be negative. Enter zero or a positive amount.");
        await expect(page.locator("#pressure-result-value")).toHaveCount(0);
        await page.locator("#pressure-reset").click();
        await expect(page.locator("#pressure-value")).toBeFocused();
        await expect(page.locator("#pressure-value")).toHaveValue("");
        await expect(page.locator("#pressure-from")).toHaveValue("psi");
        await expect(page.locator("#pressure-to")).toHaveValue("kpa");

        await context.setOffline(false);
        await settle(page);
        await page.locator("#pressure-from").selectOption("bar");
        await page.locator("#pressure-value").fill("1");
        await page.locator("#pressure-convert").click();
        await expect(page.locator("#pressure-result-value")).toHaveText("100 kPa");
        await settle(page);
        expect(await page.evaluate(() => Reflect.get(window, "pressureDocument"))).toBe("preserved");
        expect(requestList.slice(start).filter(url => new URL(url).pathname === PATH)).toEqual([]);
        expect(new URL(page.url()).search).toBe("");
        for (const url of await cacheKeyList(page)) {
            expect(new URL(url).search).toBe("");
            expect(new URL(url).pathname).not.toMatch(/^\/(?:api\/|_next\/data\/)/);
            for (const value of ["6.894757", "14.69594", "101.325"]) expect(url).not.toContain(value);
        }
        expect(failureList).toEqual([]);
    } finally {
        await testInfo.attach("pressure-offline-evidence", { body: JSON.stringify({ url: page.url(), requestList, failureList }, null, 2), contentType: "application/json" });
        await context.setOffline(false);
        await context.close();
    }
});

test("the installed worker does not precache the Pressure Converter, and an unvisited Pressure Converter is not claimed offline", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    const page = await context.newPage();
    try {
        await page.goto("/");
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        const keyList = await cacheKeyList(page);
        expect(keyList.length).toBeGreaterThan(0);
        expect(keyList.filter(url => new URL(url).pathname === PATH)).toEqual([]);
        expect(keyList.filter(url => /pressure/i.test(url))).toEqual([]);

        // Offline, the never-visited route is not served from a precache: the worker answers with its fixed message.
        await context.setOffline(true);
        const response = await page.goto(PATH);
        expect(response?.status()).toBe(503);
        await expect(page.locator("body")).toContainText("This page is not available offline. Reconnect and try again.");
        await expect(page.getByRole("heading", { level: 1, name: "Pressure Converter" })).toHaveCount(0);
        await context.setOffline(false);
        expect((await cacheKeyList(page)).filter(url => new URL(url).pathname === PATH)).toEqual([]);
    } finally {
        await context.setOffline(false);
        await context.close();
    }
});

test("warmed controlled Energy Converter converts signed values, copies, swaps and resets offline without navigation", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    const requestList: string[] = [];
    const failureList: string[] = [];
    page.on("request", request => requestList.push(request.url()));
    page.on("pageerror", error => failureList.push(error.message));
    page.on("console", message => { if (message.type() === "error") failureList.push(message.text()); });
    try {
        await page.goto(ENERGY_PATH);
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        // The worker never claims open pages; the next navigation is controlled.
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname === ENERGY_PATH)).toBe(true);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname.startsWith("/_next/static/"))).toBe(true);
        await page.evaluate(() => { Object.assign(window, { energyDocument: "preserved" }); });
        const start = requestList.length;
        await context.setOffline(true);

        await page.locator("#energy-value").fill("-2");
        await page.locator("#energy-convert").click();
        await expect(page.locator("#energy-result-value")).toHaveText("-7.2 MJ");
        await expect(page.locator("#energy-rounded-notice")).toHaveCount(0);
        await page.locator("#energy-copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("-7.2 MJ");
        await page.locator("#energy-swap").click();
        await expect(page.locator("#energy-from")).toHaveValue("mj");
        await expect(page.locator("#energy-to")).toHaveValue("kwh");
        await expect(page.locator("#energy-value")).toHaveValue("-2");
        await expect(page.locator("#energy-result-value")).toHaveCount(0);
        await page.locator("#energy-from").selectOption("j");
        await page.locator("#energy-to").selectOption("wh");
        await page.locator("#energy-value").fill("1");
        await page.locator("#energy-value").press("Enter");
        await expect(page.locator("#energy-result-value")).toHaveText("0.000277777777777777778 Wh");
        await expect(page.locator("#energy-rounded-notice")).toHaveText("Rounded to 18 significant digits");
        await page.locator("#energy-value").fill("1e3");
        await page.locator("#energy-convert").click();
        await expect(page.locator("#energy-value-error")).toHaveText("Enter a plain decimal number, such as -2, 0.5 or 1250.");
        await expect(page.locator("#energy-result-value")).toHaveCount(0);
        await page.locator("#energy-reset").click();
        await expect(page.locator("#energy-value")).toBeFocused();
        await expect(page.locator("#energy-value")).toHaveValue("");
        await expect(page.locator("#energy-from")).toHaveValue("kwh");
        await expect(page.locator("#energy-to")).toHaveValue("mj");

        await context.setOffline(false);
        await settle(page);
        await page.locator("#energy-value").fill("1");
        await page.locator("#energy-convert").click();
        await expect(page.locator("#energy-result-value")).toHaveText("3.6 MJ");
        await settle(page);
        expect(await page.evaluate(() => Reflect.get(window, "energyDocument"))).toBe("preserved");
        expect(requestList.slice(start).filter(url => new URL(url).pathname === ENERGY_PATH)).toEqual([]);
        expect(new URL(page.url()).search).toBe("");
        for (const url of await cacheKeyList(page)) {
            expect(new URL(url).search).toBe("");
            expect(new URL(url).pathname).not.toMatch(/^\/(?:api\/|_next\/data\/)/);
            for (const value of ["-7.2", "0.000277"]) expect(url).not.toContain(value);
        }
        expect(failureList).toEqual([]);
    } finally {
        await testInfo.attach("energy-offline-evidence", { body: JSON.stringify({ url: page.url(), requestList, failureList }, null, 2), contentType: "application/json" });
        await context.setOffline(false);
        await context.close();
    }
});

test("the installed worker does not precache the Energy Converter, and an unvisited Energy Converter is not claimed offline", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    const page = await context.newPage();
    try {
        await page.goto("/");
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        const keyList = await cacheKeyList(page);
        expect(keyList.length).toBeGreaterThan(0);
        expect(keyList.filter(url => new URL(url).pathname === ENERGY_PATH)).toEqual([]);
        expect(keyList.filter(url => /energy/i.test(url))).toEqual([]);

        // Offline, the never-visited route is not served from a precache: the worker answers with its fixed message.
        await context.setOffline(true);
        const response = await page.goto(ENERGY_PATH);
        expect(response?.status()).toBe(503);
        await expect(page.locator("body")).toContainText("This page is not available offline. Reconnect and try again.");
        await expect(page.getByRole("heading", { level: 1, name: "Energy Converter" })).toHaveCount(0);
        await context.setOffline(false);
        expect((await cacheKeyList(page)).filter(url => new URL(url).pathname === ENERGY_PATH)).toEqual([]);
    } finally {
        await context.setOffline(false);
        await context.close();
    }
});

test("warmed controlled Power Converter converts signed values, copies, swaps and resets offline without navigation", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    const requestList: string[] = [];
    const failureList: string[] = [];
    page.on("request", request => requestList.push(request.url()));
    page.on("pageerror", error => failureList.push(error.message));
    page.on("console", message => { if (message.type() === "error") failureList.push(message.text()); });
    try {
        await page.goto(POWER_PATH);
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        // The worker never claims open pages; the next navigation is controlled.
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname === POWER_PATH)).toBe(true);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname.startsWith("/_next/static/"))).toBe(true);
        await page.evaluate(() => { Object.assign(window, { powerDocument: "preserved" }); });
        const start = requestList.length;
        await context.setOffline(true);

        // 1 mechanical horsepower is exactly 745.69987158227022 W (550 ft·lbf/s).
        await page.locator("#power-value").fill("-1");
        await page.locator("#power-convert").click();
        await expect(page.locator("#power-result-value")).toHaveText("-0.74569987158227022 kW");
        await expect(page.locator("#power-rounded-notice")).toHaveCount(0);
        await page.locator("#power-copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("-0.74569987158227022 kW");
        await page.locator("#power-swap").click();
        await expect(page.locator("#power-from")).toHaveValue("kw");
        await expect(page.locator("#power-to")).toHaveValue("hp-mech");
        await expect(page.locator("#power-value")).toHaveValue("-1");
        await expect(page.locator("#power-result-value")).toHaveCount(0);
        await page.locator("#power-from").selectOption("hp-metric");
        await page.locator("#power-value").fill("1");
        await page.locator("#power-value").press("Enter");
        await expect(page.locator("#power-result-value")).toHaveText("0.986320070619531052 hp (mechanical)");
        await expect(page.locator("#power-rounded-notice")).toHaveText("Rounded to 18 significant digits");
        await page.locator("#power-copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("0.986320070619531052 hp (mechanical)");
        await page.locator("#power-value").fill("1e3");
        await page.locator("#power-convert").click();
        await expect(page.locator("#power-value-error")).toHaveText("Enter a plain decimal number, such as -2, 0.5 or 1250.");
        await expect(page.locator("#power-result-value")).toHaveCount(0);
        await page.locator("#power-reset").click();
        await expect(page.locator("#power-value")).toBeFocused();
        await expect(page.locator("#power-value")).toHaveValue("");
        await expect(page.locator("#power-from")).toHaveValue("hp-mech");
        await expect(page.locator("#power-to")).toHaveValue("kw");

        await context.setOffline(false);
        await settle(page);
        await page.locator("#power-value").fill("1");
        await page.locator("#power-convert").click();
        await expect(page.locator("#power-result-value")).toHaveText("0.74569987158227022 kW");
        await settle(page);
        expect(await page.evaluate(() => Reflect.get(window, "powerDocument"))).toBe("preserved");
        expect(requestList.slice(start).filter(url => new URL(url).pathname === POWER_PATH)).toEqual([]);
        expect(new URL(page.url()).search).toBe("");
        for (const url of await cacheKeyList(page)) {
            expect(new URL(url).search).toBe("");
            expect(new URL(url).pathname).not.toMatch(/^\/(?:api\/|_next\/data\/)/);
            for (const value of ["0.745699", "0.986320", "hp-mech", "hp-metric"]) expect(url).not.toContain(value);
        }
        expect(failureList).toEqual([]);
    } finally {
        await testInfo.attach("power-offline-evidence", { body: JSON.stringify({ url: page.url(), requestList, failureList }, null, 2), contentType: "application/json" });
        await context.setOffline(false);
        await context.close();
    }
});

test("the installed worker does not precache the Power Converter, and an unvisited Power Converter is not claimed offline", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    const page = await context.newPage();
    try {
        await page.goto("/");
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        const keyList = await cacheKeyList(page);
        expect(keyList.length).toBeGreaterThan(0);
        expect(keyList.filter(url => new URL(url).pathname === POWER_PATH)).toEqual([]);
        expect(keyList.filter(url => /power/i.test(url))).toEqual([]);

        // Offline, the never-visited route is not served from a precache: the worker answers with its fixed message.
        await context.setOffline(true);
        const response = await page.goto(POWER_PATH);
        expect(response?.status()).toBe(503);
        await expect(page.locator("body")).toContainText("This page is not available offline. Reconnect and try again.");
        await expect(page.getByRole("heading", { level: 1, name: "Power Converter" })).toHaveCount(0);
        await context.setOffline(false);
        expect((await cacheKeyList(page)).filter(url => new URL(url).pathname === POWER_PATH)).toEqual([]);
    } finally {
        await context.setOffline(false);
        await context.close();
    }
});

test("warmed controlled Fuel Economy Converter converts reciprocally and exactly, rejects nonpositive input, copies, swaps and resets offline", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    const requestList: string[] = [];
    const failureList: string[] = [];
    page.on("request", request => requestList.push(request.url()));
    page.on("pageerror", error => failureList.push(error.message));
    page.on("console", message => { if (message.type() === "error") failureList.push(message.text()); });
    try {
        await page.goto(FUEL_ECONOMY_PATH);
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        // The worker never claims open pages; the next navigation is controlled.
        await page.reload();
        await waitForHydration(page);
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname === FUEL_ECONOMY_PATH)).toBe(true);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname.startsWith("/_next/static/"))).toBe(true);
        await page.evaluate(() => { Object.assign(window, { fuelEconomyDocument: "preserved" }); });
        const start = requestList.length;
        await context.setOffline(true);

        // Reciprocal: 30 US mpg = 112903/14400 L/100 km, which never terminates.
        await page.locator("#fuel-economy-value").fill("30");
        await page.locator("#fuel-economy-convert").click();
        await expect(page.locator("#fuel-economy-result-value")).toHaveText("7.84048611111111111 L/100 km");
        await expect(page.locator("#fuel-economy-rounded-notice")).toHaveText("Rounded to 18 significant digits");
        await page.locator("#fuel-economy-copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("7.84048611111111111 L/100 km");
        // Swap keeps the raw value and does not convert.
        await page.locator("#fuel-economy-swap").click();
        await expect(page.locator("#fuel-economy-from")).toHaveValue("l-100km");
        await expect(page.locator("#fuel-economy-to")).toHaveValue("mpg-us");
        await expect(page.locator("#fuel-economy-value")).toHaveValue("30");
        await expect(page.locator("#fuel-economy-result-value")).toHaveCount(0);
        // Exact: 5 L/100 km is 20 km/L.
        await page.locator("#fuel-economy-to").selectOption("km-l");
        await page.locator("#fuel-economy-value").fill("5");
        await page.locator("#fuel-economy-value").press("Enter");
        await expect(page.locator("#fuel-economy-result-value")).toHaveText("20 km/L");
        await expect(page.locator("#fuel-economy-rounded-notice")).toHaveCount(0);
        await page.locator("#fuel-economy-copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("20 km/L");
        // Nonpositive input is rejected before any reciprocal.
        await page.locator("#fuel-economy-value").fill("0");
        await page.locator("#fuel-economy-convert").click();
        await expect(page.locator("#fuel-economy-value-error")).toHaveText("Enter a fuel economy value greater than zero.");
        await expect(page.locator("#fuel-economy-value")).toBeFocused();
        await expect(page.locator("#fuel-economy-result-value")).toHaveCount(0);
        await page.locator("#fuel-economy-reset").click();
        await expect(page.locator("#fuel-economy-value")).toBeFocused();
        await expect(page.locator("#fuel-economy-value")).toHaveValue("");
        await expect(page.locator("#fuel-economy-from")).toHaveValue("mpg-us");
        await expect(page.locator("#fuel-economy-to")).toHaveValue("l-100km");

        await context.setOffline(false);
        await settle(page);
        await page.locator("#fuel-economy-value").fill("10");
        await page.locator("#fuel-economy-from").selectOption("km-l");
        await page.locator("#fuel-economy-convert").click();
        await expect(page.locator("#fuel-economy-result-value")).toHaveText("10 L/100 km");
        await settle(page);
        expect(await page.evaluate(() => Reflect.get(window, "fuelEconomyDocument"))).toBe("preserved");
        expect(requestList.slice(start).filter(url => new URL(url).pathname === FUEL_ECONOMY_PATH)).toEqual([]);
        expect(new URL(page.url()).search).toBe("");
        for (const url of await cacheKeyList(page)) {
            expect(new URL(url).search).toBe("");
            expect(new URL(url).pathname).not.toMatch(/^\/(?:api\/|_next\/data\/)/);
            for (const value of ["7.840486", "mpg-us", "l-100km", "km-l"]) expect(url).not.toContain(value);
        }
        expect(failureList).toEqual([]);
    } finally {
        await testInfo.attach("fuel-economy-offline-evidence", { body: JSON.stringify({ url: page.url(), requestList, failureList }, null, 2), contentType: "application/json" });
        await context.setOffline(false);
        await context.close();
    }
});

test("the installed worker does not precache the Fuel Economy Converter, and an unvisited Fuel Economy Converter is not claimed offline", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    const page = await context.newPage();
    try {
        await page.goto("/");
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        const keyList = await cacheKeyList(page);
        expect(keyList.length).toBeGreaterThan(0);
        expect(keyList.filter(url => new URL(url).pathname === FUEL_ECONOMY_PATH)).toEqual([]);
        expect(keyList.filter(url => /fuel/i.test(url))).toEqual([]);

        // Offline, the never-visited route is not served from a precache: the worker answers with its fixed message.
        await context.setOffline(true);
        const response = await page.goto(FUEL_ECONOMY_PATH);
        expect(response?.status()).toBe(503);
        await expect(page.locator("body")).toContainText("This page is not available offline. Reconnect and try again.");
        await expect(page.getByRole("heading", { level: 1, name: "Fuel Economy Converter" })).toHaveCount(0);
        await context.setOffline(false);
        expect((await cacheKeyList(page)).filter(url => new URL(url).pathname === FUEL_ECONOMY_PATH)).toEqual([]);
    } finally {
        await context.setOffline(false);
        await context.close();
    }
});

test("warmed controlled Angle Converter converts approximately and exactly, rejects pi, copies, swaps and resets offline", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    const requestList: string[] = [];
    const failureList: string[] = [];
    page.on("request", request => requestList.push(request.url()));
    page.on("pageerror", error => failureList.push(error.message));
    page.on("console", message => { if (message.type() === "error") failureList.push(message.text()); });
    try {
        await page.goto(ANGLE_PATH);
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        // The worker never claims open pages; the next navigation is controlled.
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname === ANGLE_PATH)).toBe(true);
        expect((await cacheKeyList(page)).some(url => new URL(url).pathname.startsWith("/_next/static/"))).toBe(true);
        await page.evaluate(() => { Object.assign(window, { angleDocument: "preserved" }); });
        const start = requestList.length;
        await context.setOffline(true);

        // Radians involve pi: both ends of the certified interval round to the same 18 digits, labelled approximate.
        await page.locator("#angle-value").fill("180");
        await page.locator("#angle-convert").click();
        await expect(page.locator("#angle-result-value")).toHaveText("3.14159265358979324 rad");
        await expect(page.locator("#angle-rounded-notice")).toHaveText("Approximate result, rounded to 18 significant digits.");
        await expect(page.locator('[aria-label="Angle result"] > p:last-child')).toHaveText("Conversions involving radians may be approximate. Mathematical precision does not establish measurement accuracy.");
        await page.locator("#angle-copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("3.14159265358979324 rad");
        // Swap keeps the raw value and does not convert.
        await page.locator("#angle-swap").click();
        await expect(page.locator("#angle-from")).toHaveValue("rad");
        await expect(page.locator("#angle-to")).toHaveValue("deg");
        await expect(page.locator("#angle-value")).toHaveValue("180");
        await expect(page.locator("#angle-result-value")).toHaveCount(0);
        // A multi-turn negative angle is exact and never wrapped.
        await page.locator("#angle-from").selectOption("deg");
        await page.locator("#angle-to").selectOption("turn");
        await page.locator("#angle-value").fill("-720");
        await page.locator("#angle-value").press("Enter");
        await expect(page.locator("#angle-result-value")).toHaveText("-2 turn");
        await expect(page.locator("#angle-rounded-notice")).toHaveCount(0);
        await page.locator("#angle-copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("-2 turn");
        // Symbolic pi is not accepted as input.
        await page.locator("#angle-value").fill("pi");
        await page.locator("#angle-convert").click();
        await expect(page.locator("#angle-value-error")).toHaveText("Enter a plain decimal number, such as -90, 0.5 or 360.");
        await expect(page.locator("#angle-value")).toBeFocused();
        await expect(page.locator("#angle-result-value")).toHaveCount(0);
        await page.locator("#angle-reset").click();
        await expect(page.locator("#angle-value")).toBeFocused();
        await expect(page.locator("#angle-value")).toHaveValue("");
        await expect(page.locator("#angle-from")).toHaveValue("deg");
        await expect(page.locator("#angle-to")).toHaveValue("rad");

        await context.setOffline(false);
        await settle(page);
        await page.locator("#angle-value").fill("1");
        await page.locator("#angle-from").selectOption("rad");
        await page.locator("#angle-to").selectOption("deg");
        await page.locator("#angle-convert").click();
        await expect(page.locator("#angle-result-value")).toHaveText("57.2957795130823209 °");
        await settle(page);
        expect(await page.evaluate(() => Reflect.get(window, "angleDocument"))).toBe("preserved");
        expect(requestList.slice(start).filter(url => new URL(url).pathname === ANGLE_PATH)).toEqual([]);
        expect(new URL(page.url()).search).toBe("");
        for (const url of await cacheKeyList(page)) {
            expect(new URL(url).search).toBe("");
            expect(new URL(url).pathname).not.toMatch(/^\/(?:api\/|_next\/data\/)/);
            for (const value of ["3.14159", "57.29577", "arcsec", "turn"]) expect(url).not.toContain(value);
        }
        expect(failureList).toEqual([]);
    } finally {
        await testInfo.attach("angle-offline-evidence", { body: JSON.stringify({ url: page.url(), requestList, failureList }, null, 2), contentType: "application/json" });
        await context.setOffline(false);
        await context.close();
    }
});

test("the installed worker does not precache the Angle Converter, and an unvisited Angle Converter is not claimed offline", async ({ createIsolatedContext }, testInfo) => {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    const page = await context.newPage();
    try {
        await page.goto("/");
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
        await page.reload();
        await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
        await settle(page);
        const keyList = await cacheKeyList(page);
        expect(keyList.length).toBeGreaterThan(0);
        expect(keyList.filter(url => new URL(url).pathname === ANGLE_PATH)).toEqual([]);
        expect(keyList.filter(url => /angle/i.test(url))).toEqual([]);

        // Offline, the never-visited route is not served from a precache: the worker answers with its fixed message.
        await context.setOffline(true);
        const response = await page.goto(ANGLE_PATH);
        expect(response?.status()).toBe(503);
        await expect(page.locator("body")).toContainText("This page is not available offline. Reconnect and try again.");
        await expect(page.getByRole("heading", { level: 1, name: "Angle Converter" })).toHaveCount(0);
        await context.setOffline(false);
        expect((await cacheKeyList(page)).filter(url => new URL(url).pathname === ANGLE_PATH)).toEqual([]);
    } finally {
        await context.setOffline(false);
        await context.close();
    }
});
