import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { waitForHydration } from "./support/hydration";
import { resolveProviderLane } from "./support/providerLane";

/**
 * v0.7.0 catalog, privacy and advertising-isolation acceptance. Later v0.7.0 converters extend this file.
 * The advertising scenario needs the controlled AdSense build; its script is always fulfilled by a local stub and
 * no live advertising is requested.
 */

const SLUG = "temperature-converter";
const PATH = `/tool/${SLUG}`;
const NAME = "Temperature Converter";
const DESCRIPTION = "Convert temperatures between Celsius, Fahrenheit and Kelvin.";
const lane = resolveProviderLane();

// The shipped converter catalog, in registry order: the seven v0.7.0 converters followed by the v0.8.0 Pressure,
// Energy, Power, Fuel Economy and Angle Converters. Currency must not be advertised as available.
const CONVERTER_PATH = ["/tool/length-converter", "/tool/weight-converter", "/tool/temperature-converter", "/tool/volume-converter", "/tool/area-converter", "/tool/speed-converter", "/tool/data-storage-converter", "/tool/pressure-converter", "/tool/energy-converter", "/tool/power-converter", "/tool/fuel-economy-converter", "/tool/angle-converter", "/tool/currency-converter"];
const CONVERTER_DESCRIPTION = "Convert units of measure and estimate currency conversions using ECB reference rates.";
const TOOL_COUNT = 45;
const SITEMAP_COUNT = 64;

// A value that appears nowhere else on the site, and every output derived from it.
const SENTINEL = "1234.5678";
const SENTINEL_OUTPUT = ["2254.22204", "1507.7178"];
const REJECTED_SENTINEL = "-98765.4321";

async function readyDocumentId(page: Page): Promise<string | null> {
    await expect(page.locator("html")).toHaveAttribute("data-test-document", /.+/);
    await waitForHydration(page);
    return page.locator("html").getAttribute("data-test-document");
}

async function exerciseSentinel(page: Page): Promise<void> {
    await page.locator("#temperature-value").fill(SENTINEL);
    await page.locator("#temperature-convert").click();
    await expect(page.locator("#temperature-result-value")).toHaveText(`${SENTINEL_OUTPUT[0]} °F`);
    await page.locator("#temperature-copy").click();
    await page.locator("#temperature-to").selectOption("k");
    await page.locator("#temperature-value").press("Enter");
    await expect(page.locator("#temperature-result-value")).toHaveText(`${SENTINEL_OUTPUT[1]} K`);
    await page.locator("#temperature-swap").click();
    await page.locator("#temperature-value").fill(REJECTED_SENTINEL);
    await page.locator("#temperature-convert").click();
    await expect(page.locator("#temperature-value-error")).toBeVisible();
}

test("the Temperature Converter appears once on Home, Discover, the Converters category and the sitemap", async ({ page, request }) => {
    await page.goto("/");
    const main = page.getByRole("main");
    await expect(main.locator('a.catalog-card[href^="/tool/"]')).toHaveCount(TOOL_COUNT);
    const card = main.locator(`a.catalog-card[href="${PATH}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.locator("h3")).toHaveText(NAME);
    await expect(card.locator("p")).toHaveText(DESCRIPTION);
    await expect(card).toHaveAttribute("data-category", "converter");

    await page.goto("/discover");
    await expect(page.getByRole("main").locator(`a[href="${PATH}"]`)).toHaveCount(1);

    await page.goto("/category/converter");
    // Category pages carry the dedicated thermometer icon, not the generic fallback.
    await expect(page.getByRole("main").locator(`svg[data-tool-icon="${SLUG}"]`)).toHaveCount(1);
    const link = page.getByRole("main").locator('a[href^="/tool/"]');
    expect(await link.evaluateAll(list => [...new Set(list.map(a => a.getAttribute("href")))])).toEqual(CONVERTER_PATH);
    await expect(page.getByRole("main")).toContainText(CONVERTER_DESCRIPTION);
    await expect(page.getByRole("main").locator('a[href="/tool/currency-converter"]')).toHaveCount(1);

    const xml = await (await request.get("/sitemap.xml")).text();
    const location = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(location).toHaveLength(SITEMAP_COUNT);
    expect(new Set(location).size).toBe(SITEMAP_COUNT);
    expect(location.filter(url => url === `https://iworkhere.space${PATH}`)).toHaveLength(1);

    await page.goto(PATH);
    await expect(page.locator("header[data-category] [data-category-cue]")).toHaveText("Converters");
    expect(await page.locator("[data-tool-related] a").evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual(["/tool/length-converter", "/tool/weight-converter"]);
    for (const heading of ["Convert a temperature", "Absolute zero", "Temperatures are not temperature differences", "Defining relationships and source", "Exact arithmetic and rounding", "Input format and privacy"]) {
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
});

test("temperature entries, results and errors stay local: no address, request, storage or console disclosure", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const sent: string[] = [];
    const diagnostic: string[] = [];
    await page.route("**/*", route => route.request().url().startsWith(baseURL + "/") ? route.continue() : route.fallback());
    page.on("request", request => sent.push(request.url() + " " + (request.postData() ?? "")));
    page.on("console", message => diagnostic.push(message.text()));
    await page.goto(PATH);
    await waitForHydration(page);
    const urls: string[] = [];
    page.on("framenavigated", frame => urls.push(frame.url()));
    await exerciseSentinel(page);
    await page.locator("#temperature-reset").click();
    await page.waitForLoadState("networkidle");
    const stored = await page.evaluate(async () => JSON.stringify([
        Object.entries(localStorage), Object.entries(sessionStorage), document.cookie,
        "caches" in window ? await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url))) : [],
    ]));
    for (const observed of [page.url(), ...urls, ...sent, ...diagnostic, stored]) {
        for (const value of [SENTINEL, ...SENTINEL_OUTPUT, REJECTED_SENTINEL]) expect(observed, value).not.toContain(value);
    }
    expect(new URL(page.url()).search).toBe("");
    expect(new URL(page.url()).hash).toBe("");
    await page.reload();
    await expect(page.locator("#temperature-value")).toHaveValue("");
    await expect(page.locator("#temperature-result-value")).toHaveCount(0);
});

test("a query string neither fills nor is rewritten by the Temperature Converter", async ({ page }) => {
    await page.goto(`${PATH}?value=100&from=k&to=c`);
    await waitForHydration(page);
    await expect(page.locator("#temperature-value")).toHaveValue("");
    await expect(page.locator("#temperature-from")).toHaveValue("c");
    await expect(page.locator("#temperature-result-value")).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("?value=100&from=k&to=c");
});

test("default-off build renders no advertising on the Temperature Converter", async ({ page, request }) => {
    test.skip(lane.adsense, "This scenario runs in a lane where AdSense does not render.");
    const html = await (await request.get(PATH)).text();
    expect(html).not.toContain("adsbygoogle");
    expect(html).not.toContain('id="google-adsense"');
    expect(html).not.toContain("Advertisement");
    await page.goto(PATH);
    await expect(page.locator("ins.adsbygoogle, #google-adsense, aside[aria-label*='advertising area']")).toHaveCount(0);
    expect(await page.evaluate(() => window.adsbygoogle)).toBeUndefined();
});

test("an executed stub AdSense document cannot reach or observe the ad-ineligible Temperature Converter", async ({ createIsolatedContext, baseURL }, testInfo) => {
    test.skip(lane.id !== "adsense", "This scenario runs with the controlled AdSense-only production build.");
    test.setTimeout(90_000);
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL, serviceWorkers: "block" });
    const sent: string[] = [];
    const adScript: string[] = [];
    await context.addInitScript(() => {
        document.addEventListener("DOMContentLoaded", () => { document.documentElement.dataset.testDocument = crypto.randomUUID(); }, { once: true });
    });
    await context.route("**/*", route => {
        const url = route.request().url();
        sent.push(url + " " + (route.request().postData() ?? ""));
        if (url.startsWith("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?")) {
            adScript.push(url);
            return route.fulfill({
                contentType: "application/javascript",
                body: `document.documentElement.dataset.testAdExecuted = "yes";
                    document.addEventListener("input", event => { document.documentElement.dataset.testAdObserved = event.target.value; }, true);`,
            });
        }
        return url.startsWith(baseURL + "/") ? route.continue() : route.fallback();
    });
    const adMarkup = "#google-adsense, ins.adsbygoogle, [aria-label='Right advertising area']";
    const page = await context.newPage();

    // Direct load: no ad markup, no ad script.
    await page.goto(PATH);
    await expect(page.getByRole("heading", { level: 1, name: NAME })).toBeVisible();
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(adScript).toHaveLength(0);

    // From an eligible tool whose stub executed, reach the converter only through fresh documents.
    await page.goto("/tool/length-converter");
    await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
    const eligibleId = await readyDocumentId(page);
    const scriptCount = adScript.length;
    await page.locator('nav[aria-label="Breadcrumb"] a[href="/category/converter"]').press("Enter");
    await expect(page).toHaveURL(/\/category\/converter$/);
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await page.getByRole("main").locator(`a[href="${PATH}"]`).first().press("Enter");
    await expect(page).toHaveURL(new RegExp(`${PATH}$`));
    await expect(page.getByRole("heading", { level: 1, name: NAME })).toBeVisible();
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(adScript).toHaveLength(scriptCount);

    const start = sent.length;
    await page.locator("#temperature-value").fill(SENTINEL);
    await page.locator("#temperature-convert").click();
    await expect(page.locator("#temperature-result-value")).toHaveText(`${SENTINEL_OUTPUT[0]} °F`);
    await page.waitForLoadState("networkidle");
    // Re-checked once the network settles: an early absence does not prove the stub cannot act later.
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(await page.locator("html").getAttribute("data-test-ad-observed")).toBeNull();
    for (const observed of sent.slice(start)) for (const value of [SENTINEL, ...SENTINEL_OUTPUT]) expect(observed).not.toContain(value);
    expect(adScript).toHaveLength(scriptCount);
});

/* Volume Converter (B2). */

const VOLUME_SLUG = "volume-converter";
const VOLUME_PATH = `/tool/${VOLUME_SLUG}`;
const VOLUME_NAME = "Volume Converter";
// The same sentinel litres, and every output derived from it by hand from the reference values.
const VOLUME_SENTINEL_OUTPUT = ["326.138309501284101", "271.566950940258552"];

async function exerciseVolumeSentinel(page: Page): Promise<void> {
    await page.locator("#volume-value").fill(SENTINEL);
    await page.locator("#volume-convert").click();
    await expect(page.locator("#volume-result-value")).toHaveText(`${VOLUME_SENTINEL_OUTPUT[0]} US liquid gal`);
    await page.locator("#volume-copy").click();
    await page.locator("#volume-to").selectOption("imp-gal");
    await page.locator("#volume-value").press("Enter");
    await expect(page.locator("#volume-result-value")).toHaveText(`${VOLUME_SENTINEL_OUTPUT[1]} imp gal`);
    await page.locator("#volume-swap").click();
    await page.locator("#volume-value").fill(REJECTED_SENTINEL);
    await page.locator("#volume-convert").click();
    await expect(page.locator("#volume-value-error")).toBeVisible();
}

test("the Volume Converter appears once on Home, Discover, the Converters category and the sitemap", async ({ page, request }) => {
    await page.goto("/");
    const main = page.getByRole("main");
    await expect(main.locator('a.catalog-card[href^="/tool/"]')).toHaveCount(TOOL_COUNT);
    const card = main.locator(`a.catalog-card[href="${VOLUME_PATH}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.locator("h3")).toHaveText(VOLUME_NAME);
    await expect(card.locator("p")).toHaveText("Convert metric, US liquid and Imperial volume units.");
    await expect(card).toHaveAttribute("data-category", "converter");

    await page.goto("/discover");
    await expect(page.getByRole("main").locator(`a[href="${VOLUME_PATH}"]`)).toHaveCount(1);

    await page.goto("/category/converter");
    // The dedicated measuring-jug icon, not the generic fallback.
    await expect(page.getByRole("main").locator(`svg[data-tool-icon="${VOLUME_SLUG}"]`)).toHaveCount(1);
    await expect(page.getByRole("main")).toContainText("You have a volume in mL, L, m³, cm³, or US liquid or Imperial fluid ounces, pints, quarts or gallons.");

    const xml = await (await request.get("/sitemap.xml")).text();
    const location = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(location.filter(url => url === `https://iworkhere.space${VOLUME_PATH}`)).toHaveLength(1);

    await page.goto(VOLUME_PATH);
    await expect(page.locator("header[data-category] [data-category-cue]")).toHaveText("Converters");
    expect(await page.locator("[data-tool-related] a").evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual(["/tool/area-converter", "/tool/length-converter"]);
    for (const heading of ["Convert a volume", "US liquid and Imperial units are different", "Defining factors and sources", "Supported volumes and limits", "Exact arithmetic and rounding", "Input format and privacy"]) {
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
});

test("volume entries, units, results and errors stay local: no address, request, storage or console disclosure", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const sent: string[] = [];
    const diagnostic: string[] = [];
    await page.route("**/*", route => route.request().url().startsWith(baseURL + "/") ? route.continue() : route.fallback());
    page.on("request", request => sent.push(request.url() + " " + (request.postData() ?? "")));
    page.on("console", message => diagnostic.push(message.text()));
    await page.goto(VOLUME_PATH);
    await waitForHydration(page);
    const urls: string[] = [];
    page.on("framenavigated", frame => urls.push(frame.url()));
    await exerciseVolumeSentinel(page);
    await page.locator("#volume-reset").click();
    await page.waitForLoadState("networkidle");
    const stored = await page.evaluate(async () => JSON.stringify([
        Object.entries(localStorage), Object.entries(sessionStorage), document.cookie,
        "caches" in window ? await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url))) : [],
    ]));
    for (const observed of [page.url(), ...urls, ...sent, ...diagnostic, stored]) {
        for (const value of [SENTINEL, ...VOLUME_SENTINEL_OUTPUT, REJECTED_SENTINEL, "imp-gal", "us-gal"]) expect(observed, value).not.toContain(value);
    }
    expect(new URL(page.url()).search).toBe("");
    expect(new URL(page.url()).hash).toBe("");
    await page.reload();
    await expect(page.locator("#volume-value")).toHaveValue("");
    await expect(page.locator("#volume-result-value")).toHaveCount(0);
});

test("a query string neither fills nor is rewritten by the Volume Converter", async ({ page }) => {
    await page.goto(`${VOLUME_PATH}?value=100&from=ml&to=imp-gal`);
    await waitForHydration(page);
    await expect(page.locator("#volume-value")).toHaveValue("");
    await expect(page.locator("#volume-from")).toHaveValue("l");
    await expect(page.locator("#volume-to")).toHaveValue("us-gal");
    await expect(page.locator("#volume-result-value")).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("?value=100&from=ml&to=imp-gal");
});

test("default-off build renders no advertising on the Volume Converter", async ({ page, request }) => {
    test.skip(lane.adsense, "This scenario runs in a lane where AdSense does not render.");
    const html = await (await request.get(VOLUME_PATH)).text();
    expect(html).not.toContain("adsbygoogle");
    expect(html).not.toContain('id="google-adsense"');
    expect(html).not.toContain("Advertisement");
    await page.goto(VOLUME_PATH);
    await expect(page.locator("ins.adsbygoogle, #google-adsense, aside[aria-label*='advertising area']")).toHaveCount(0);
    expect(await page.evaluate(() => window.adsbygoogle)).toBeUndefined();
});

test("an executed stub AdSense document cannot reach or observe the ad-ineligible Volume Converter", async ({ createIsolatedContext, baseURL }, testInfo) => {
    test.skip(lane.id !== "adsense", "This scenario runs with the controlled AdSense-only production build.");
    test.setTimeout(90_000);
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL, serviceWorkers: "block" });
    const sent: string[] = [];
    const adScript: string[] = [];
    await context.addInitScript(() => {
        document.addEventListener("DOMContentLoaded", () => { document.documentElement.dataset.testDocument = crypto.randomUUID(); }, { once: true });
    });
    await context.route("**/*", route => {
        const url = route.request().url();
        sent.push(url + " " + (route.request().postData() ?? ""));
        if (url.startsWith("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?")) {
            adScript.push(url);
            return route.fulfill({
                contentType: "application/javascript",
                body: `document.documentElement.dataset.testAdExecuted = "yes";
                    document.addEventListener("input", event => { document.documentElement.dataset.testAdObserved = event.target.value; }, true);`,
            });
        }
        return url.startsWith(baseURL + "/") ? route.continue() : route.fallback();
    });
    const adMarkup = "#google-adsense, ins.adsbygoogle, [aria-label='Right advertising area']";
    const page = await context.newPage();

    await page.goto(VOLUME_PATH);
    await expect(page.getByRole("heading", { level: 1, name: VOLUME_NAME })).toBeVisible();
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(adScript).toHaveLength(0);

    await page.goto("/tool/length-converter");
    await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
    const eligibleId = await readyDocumentId(page);
    const scriptCount = adScript.length;
    await page.locator('nav[aria-label="Breadcrumb"] a[href="/category/converter"]').press("Enter");
    await expect(page).toHaveURL(/\/category\/converter$/);
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await page.getByRole("main").locator(`a[href="${VOLUME_PATH}"]`).first().press("Enter");
    await expect(page).toHaveURL(new RegExp(`${VOLUME_PATH}$`));
    await expect(page.getByRole("heading", { level: 1, name: VOLUME_NAME })).toBeVisible();
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(adScript).toHaveLength(scriptCount);

    const start = sent.length;
    await page.locator("#volume-value").fill(SENTINEL);
    await page.locator("#volume-convert").click();
    await expect(page.locator("#volume-result-value")).toHaveText(`${VOLUME_SENTINEL_OUTPUT[0]} US liquid gal`);
    await page.waitForLoadState("networkidle");
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(await page.locator("html").getAttribute("data-test-ad-observed")).toBeNull();
    for (const observed of sent.slice(start)) for (const value of [SENTINEL, ...VOLUME_SENTINEL_OUTPUT]) expect(observed).not.toContain(value);
    expect(adScript).toHaveLength(scriptCount);
});

/* Area Converter (B2). */

const AREA_SLUG = "area-converter";
const AREA_PATH = `/tool/${AREA_SLUG}`;
const AREA_NAME = "Area Converter";
// The same sentinel square metres, and every output derived from it by hand from the reference values.
const AREA_SENTINEL_OUTPUT = ["13288.7772025544051", "0.305068347166079089"];

async function exerciseAreaSentinel(page: Page): Promise<void> {
    await page.locator("#area-value").fill(SENTINEL);
    await page.locator("#area-convert").click();
    await expect(page.locator("#area-result-value")).toHaveText(`${AREA_SENTINEL_OUTPUT[0]} ft²`);
    await page.locator("#area-copy").click();
    await page.locator("#area-to").selectOption("acre");
    await page.locator("#area-value").press("Enter");
    await expect(page.locator("#area-result-value")).toHaveText(`${AREA_SENTINEL_OUTPUT[1]} ac`);
    await page.locator("#area-swap").click();
    await page.locator("#area-value").fill(REJECTED_SENTINEL);
    await page.locator("#area-convert").click();
    await expect(page.locator("#area-value-error")).toBeVisible();
}

test("the Area Converter appears once on Home, Discover, the Converters category and the sitemap", async ({ page, request }) => {
    await page.goto("/");
    const main = page.getByRole("main");
    await expect(main.locator('a.catalog-card[href^="/tool/"]')).toHaveCount(TOOL_COUNT);
    const card = main.locator(`a.catalog-card[href="${AREA_PATH}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.locator("h3")).toHaveText(AREA_NAME);
    await expect(card.locator("p")).toHaveText("Convert metric and customary area measurements.");
    await expect(card).toHaveAttribute("data-category", "converter");

    await page.goto("/discover");
    await expect(page.getByRole("main").locator(`a[href="${AREA_PATH}"]`)).toHaveCount(1);

    await page.goto("/category/converter");
    // The dedicated area-square icon, not the generic fallback.
    await expect(page.getByRole("main").locator(`svg[data-tool-icon="${AREA_SLUG}"]`)).toHaveCount(1);
    await expect(page.getByRole("main")).toContainText("You have an area in mm², cm², m², km², hectares, in², ft², yd², international acres or mi².");

    const xml = await (await request.get("/sitemap.xml")).text();
    const location = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(location.filter(url => url === `https://iworkhere.space${AREA_PATH}`)).toHaveLength(1);

    await page.goto(AREA_PATH);
    await expect(page.locator("header[data-category] [data-category-cue]")).toHaveText("Converters");
    expect(await page.locator("[data-tool-related] a").evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual(["/tool/length-converter", "/tool/volume-converter"]);
    for (const heading of ["Convert an area", "Square units are squared lengths", "Defining factors and sources", "Supported areas and limits", "Exact arithmetic and rounding", "Input format and privacy"]) {
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
});

test("area entries, units, results and errors stay local: no address, request, storage or console disclosure", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const sent: string[] = [];
    const diagnostic: string[] = [];
    await page.route("**/*", route => route.request().url().startsWith(baseURL + "/") ? route.continue() : route.fallback());
    page.on("request", request => sent.push(request.url() + " " + (request.postData() ?? "")));
    page.on("console", message => diagnostic.push(message.text()));
    await page.goto(AREA_PATH);
    await waitForHydration(page);
    const urls: string[] = [];
    page.on("framenavigated", frame => urls.push(frame.url()));
    await exerciseAreaSentinel(page);
    await page.locator("#area-reset").click();
    await page.waitForLoadState("networkidle");
    const stored = await page.evaluate(async () => JSON.stringify([
        Object.entries(localStorage), Object.entries(sessionStorage), document.cookie,
        "caches" in window ? await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url))) : [],
    ]));
    for (const observed of [page.url(), ...urls, ...sent, ...diagnostic, stored]) {
        for (const value of [SENTINEL, ...AREA_SENTINEL_OUTPUT, REJECTED_SENTINEL, "acre", "ft2"]) expect(observed, value).not.toContain(value);
    }
    expect(new URL(page.url()).search).toBe("");
    expect(new URL(page.url()).hash).toBe("");
    await page.reload();
    await expect(page.locator("#area-value")).toHaveValue("");
    await expect(page.locator("#area-result-value")).toHaveCount(0);
});

test("a query string neither fills nor is rewritten by the Area Converter", async ({ page }) => {
    await page.goto(`${AREA_PATH}?value=100&from=mm2&to=acre`);
    await waitForHydration(page);
    await expect(page.locator("#area-value")).toHaveValue("");
    await expect(page.locator("#area-from")).toHaveValue("m2");
    await expect(page.locator("#area-to")).toHaveValue("ft2");
    await expect(page.locator("#area-result-value")).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("?value=100&from=mm2&to=acre");
});

test("default-off build renders no advertising on the Area Converter", async ({ page, request }) => {
    test.skip(lane.adsense, "This scenario runs in a lane where AdSense does not render.");
    const html = await (await request.get(AREA_PATH)).text();
    expect(html).not.toContain("adsbygoogle");
    expect(html).not.toContain('id="google-adsense"');
    expect(html).not.toContain("Advertisement");
    await page.goto(AREA_PATH);
    await expect(page.locator("ins.adsbygoogle, #google-adsense, aside[aria-label*='advertising area']")).toHaveCount(0);
    expect(await page.evaluate(() => window.adsbygoogle)).toBeUndefined();
});

test("an executed stub AdSense document cannot reach or observe the ad-ineligible Area Converter", async ({ createIsolatedContext, baseURL }, testInfo) => {
    test.skip(lane.id !== "adsense", "This scenario runs with the controlled AdSense-only production build.");
    test.setTimeout(90_000);
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL, serviceWorkers: "block" });
    const sent: string[] = [];
    const adScript: string[] = [];
    await context.addInitScript(() => {
        document.addEventListener("DOMContentLoaded", () => { document.documentElement.dataset.testDocument = crypto.randomUUID(); }, { once: true });
    });
    await context.route("**/*", route => {
        const url = route.request().url();
        sent.push(url + " " + (route.request().postData() ?? ""));
        if (url.startsWith("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?")) {
            adScript.push(url);
            return route.fulfill({
                contentType: "application/javascript",
                body: `document.documentElement.dataset.testAdExecuted = "yes";
                    document.addEventListener("input", event => { document.documentElement.dataset.testAdObserved = event.target.value; }, true);`,
            });
        }
        return url.startsWith(baseURL + "/") ? route.continue() : route.fallback();
    });
    const adMarkup = "#google-adsense, ins.adsbygoogle, [aria-label='Right advertising area']";
    const page = await context.newPage();

    await page.goto(AREA_PATH);
    await expect(page.getByRole("heading", { level: 1, name: AREA_NAME })).toBeVisible();
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(adScript).toHaveLength(0);

    await page.goto("/tool/length-converter");
    await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
    const eligibleId = await readyDocumentId(page);
    const scriptCount = adScript.length;
    await page.locator('nav[aria-label="Breadcrumb"] a[href="/category/converter"]').press("Enter");
    await expect(page).toHaveURL(/\/category\/converter$/);
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await page.getByRole("main").locator(`a[href="${AREA_PATH}"]`).first().press("Enter");
    await expect(page).toHaveURL(new RegExp(`${AREA_PATH}$`));
    await expect(page.getByRole("heading", { level: 1, name: AREA_NAME })).toBeVisible();
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(adScript).toHaveLength(scriptCount);

    const start = sent.length;
    await page.locator("#area-value").fill(SENTINEL);
    await page.locator("#area-convert").click();
    await expect(page.locator("#area-result-value")).toHaveText(`${AREA_SENTINEL_OUTPUT[0]} ft²`);
    await page.waitForLoadState("networkidle");
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(await page.locator("html").getAttribute("data-test-ad-observed")).toBeNull();
    for (const observed of sent.slice(start)) for (const value of [SENTINEL, ...AREA_SENTINEL_OUTPUT]) expect(observed).not.toContain(value);
    expect(adScript).toHaveLength(scriptCount);
});

/* Speed Converter (B3). */

const SPEED_SLUG = "speed-converter";
const SPEED_PATH = `/tool/${SPEED_SLUG}`;
const SPEED_NAME = "Speed Converter";
// The same sentinel kilometres per hour, and every output derived from it by hand from the reference values.
const SPEED_SENTINEL_OUTPUT = ["767.124865783822477", "666.613282937365011"];

async function exerciseSpeedSentinel(page: Page): Promise<void> {
    await page.locator("#speed-value").fill(SENTINEL);
    await page.locator("#speed-convert").click();
    await expect(page.locator("#speed-result-value")).toHaveText(`${SPEED_SENTINEL_OUTPUT[0]} mph`);
    await page.locator("#speed-copy").click();
    await page.locator("#speed-to").selectOption("knot");
    await page.locator("#speed-value").press("Enter");
    await expect(page.locator("#speed-result-value")).toHaveText(`${SPEED_SENTINEL_OUTPUT[1]} kn`);
    await page.locator("#speed-swap").click();
    await page.locator("#speed-value").fill(REJECTED_SENTINEL);
    await page.locator("#speed-convert").click();
    await expect(page.locator("#speed-value-error")).toBeVisible();
}

test("the Speed Converter appears once on Home, Discover, the Converters category and the sitemap", async ({ page, request }) => {
    await page.goto("/");
    const main = page.getByRole("main");
    await expect(main.locator('a.catalog-card[href^="/tool/"]')).toHaveCount(TOOL_COUNT);
    const card = main.locator(`a.catalog-card[href="${SPEED_PATH}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.locator("h3")).toHaveText(SPEED_NAME);
    await expect(card.locator("p")).toHaveText("Convert speed between metric, customary and nautical units.");
    await expect(card).toHaveAttribute("data-category", "converter");

    await page.goto("/discover");
    await expect(page.getByRole("main").locator(`a[href="${SPEED_PATH}"]`)).toHaveCount(1);

    await page.goto("/category/converter");
    // The dedicated speed-gauge icon, not the generic fallback.
    await expect(page.getByRole("main").locator(`svg[data-tool-icon="${SPEED_SLUG}"]`)).toHaveCount(1);
    await expect(page.getByRole("main")).toContainText("You have a speed in m/s, km/h, mph, ft/s or knots.");

    const xml = await (await request.get("/sitemap.xml")).text();
    const location = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(location.filter(url => url === `https://iworkhere.space${SPEED_PATH}`)).toHaveLength(1);

    await page.goto(SPEED_PATH);
    await expect(page.locator("header[data-category] [data-category-cue]")).toHaveText("Converters");
    expect(await page.locator("[data-tool-related] a").evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual(["/tool/length-converter", "/tool/time-arithmetic", "/tool/fuel-economy-converter"]);
    for (const heading of ["Convert a speed", "Defining factors and sources", "Supported speeds and limits", "Exact arithmetic and rounding", "Input format and privacy"]) {
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
});

test("speed entries, units, results and errors stay local: no address, request, storage or console disclosure", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const sent: string[] = [];
    const diagnostic: string[] = [];
    await page.route("**/*", route => route.request().url().startsWith(baseURL + "/") ? route.continue() : route.fallback());
    page.on("request", request => sent.push(request.url() + " " + (request.postData() ?? "")));
    page.on("console", message => diagnostic.push(message.text()));
    await page.goto(SPEED_PATH);
    await waitForHydration(page);
    const urls: string[] = [];
    page.on("framenavigated", frame => urls.push(frame.url()));
    await exerciseSpeedSentinel(page);
    await page.locator("#speed-reset").click();
    await page.waitForLoadState("networkidle");
    const stored = await page.evaluate(async () => JSON.stringify([
        Object.entries(localStorage), Object.entries(sessionStorage), document.cookie,
        "caches" in window ? await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url))) : [],
    ]));
    for (const observed of [page.url(), ...urls, ...sent, ...diagnostic, stored]) {
        for (const value of [SENTINEL, ...SPEED_SENTINEL_OUTPUT, REJECTED_SENTINEL, "knot", "km-h"]) expect(observed, value).not.toContain(value);
    }
    expect(new URL(page.url()).search).toBe("");
    expect(new URL(page.url()).hash).toBe("");
    await page.reload();
    await expect(page.locator("#speed-value")).toHaveValue("");
    await expect(page.locator("#speed-result-value")).toHaveCount(0);
});

test("a query string neither fills nor is rewritten by the Speed Converter", async ({ page }) => {
    await page.goto(`${SPEED_PATH}?value=100&from=knot&to=ft-s`);
    await waitForHydration(page);
    await expect(page.locator("#speed-value")).toHaveValue("");
    await expect(page.locator("#speed-from")).toHaveValue("km-h");
    await expect(page.locator("#speed-to")).toHaveValue("mph");
    await expect(page.locator("#speed-result-value")).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("?value=100&from=knot&to=ft-s");
});

test("default-off build renders no advertising on the Speed Converter", async ({ page, request }) => {
    test.skip(lane.adsense, "This scenario runs in a lane where AdSense does not render.");
    const html = await (await request.get(SPEED_PATH)).text();
    expect(html).not.toContain("adsbygoogle");
    expect(html).not.toContain('id="google-adsense"');
    expect(html).not.toContain("Advertisement");
    await page.goto(SPEED_PATH);
    await expect(page.locator("ins.adsbygoogle, #google-adsense, aside[aria-label*='advertising area']")).toHaveCount(0);
    expect(await page.evaluate(() => window.adsbygoogle)).toBeUndefined();
});

test("an executed stub AdSense document cannot reach or observe the ad-ineligible Speed Converter", async ({ createIsolatedContext, baseURL }, testInfo) => {
    test.skip(lane.id !== "adsense", "This scenario runs with the controlled AdSense-only production build.");
    test.setTimeout(90_000);
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL, serviceWorkers: "block" });
    const sent: string[] = [];
    const adScript: string[] = [];
    await context.addInitScript(() => {
        document.addEventListener("DOMContentLoaded", () => { document.documentElement.dataset.testDocument = crypto.randomUUID(); }, { once: true });
    });
    await context.route("**/*", route => {
        const url = route.request().url();
        sent.push(url + " " + (route.request().postData() ?? ""));
        if (url.startsWith("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?")) {
            adScript.push(url);
            return route.fulfill({
                contentType: "application/javascript",
                body: `document.documentElement.dataset.testAdExecuted = "yes";
                    document.addEventListener("input", event => { document.documentElement.dataset.testAdObserved = event.target.value; }, true);`,
            });
        }
        return url.startsWith(baseURL + "/") ? route.continue() : route.fallback();
    });
    const adMarkup = "#google-adsense, ins.adsbygoogle, [aria-label='Right advertising area']";
    const page = await context.newPage();

    await page.goto(SPEED_PATH);
    await expect(page.getByRole("heading", { level: 1, name: SPEED_NAME })).toBeVisible();
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(adScript).toHaveLength(0);

    await page.goto("/tool/length-converter");
    await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
    const eligibleId = await readyDocumentId(page);
    const scriptCount = adScript.length;
    await page.locator('nav[aria-label="Breadcrumb"] a[href="/category/converter"]').press("Enter");
    await expect(page).toHaveURL(/\/category\/converter$/);
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await page.getByRole("main").locator(`a[href="${SPEED_PATH}"]`).first().press("Enter");
    await expect(page).toHaveURL(new RegExp(`${SPEED_PATH}$`));
    await expect(page.getByRole("heading", { level: 1, name: SPEED_NAME })).toBeVisible();
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(adScript).toHaveLength(scriptCount);

    const start = sent.length;
    await page.locator("#speed-value").fill(SENTINEL);
    await page.locator("#speed-convert").click();
    await expect(page.locator("#speed-result-value")).toHaveText(`${SPEED_SENTINEL_OUTPUT[0]} mph`);
    await page.waitForLoadState("networkidle");
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(await page.locator("html").getAttribute("data-test-ad-observed")).toBeNull();
    for (const observed of sent.slice(start)) for (const value of [SENTINEL, ...SPEED_SENTINEL_OUTPUT]) expect(observed).not.toContain(value);
    expect(adScript).toHaveLength(scriptCount);
});

/* Data Storage Converter (B4). */

const DATA_STORAGE_SLUG = "data-storage-converter";
const DATA_STORAGE_PATH = `/tool/${DATA_STORAGE_SLUG}`;
const DATA_STORAGE_NAME = "Data Storage Converter";
// The same sentinel in gigabytes, and every output derived from it by hand with exact integer arithmetic.
const DATA_STORAGE_SENTINEL_OUTPUT = ["1149.780862033367156982421875", "1.1228328730794601142406463623046875"];

async function exerciseDataStorageSentinel(page: Page): Promise<void> {
    await page.locator("#data-storage-value").fill(SENTINEL);
    await page.locator("#data-storage-convert").click();
    await expect(page.locator("#data-storage-result-value")).toHaveText(`${DATA_STORAGE_SENTINEL_OUTPUT[0]} GiB`);
    await page.locator("#data-storage-copy").click();
    await page.locator("#data-storage-to").selectOption("TiB");
    await page.locator("#data-storage-value").press("Enter");
    await expect(page.locator("#data-storage-result-value")).toHaveText(`${DATA_STORAGE_SENTINEL_OUTPUT[1]} TiB`);
    await page.locator("#data-storage-swap").click();
    await page.locator("#data-storage-value").fill(REJECTED_SENTINEL);
    await page.locator("#data-storage-convert").click();
    await expect(page.locator("#data-storage-value-error")).toBeVisible();
}

test("the Data Storage Converter appears once on Home, Discover, the Converters category and the sitemap", async ({ page, request }) => {
    await page.goto("/");
    const main = page.getByRole("main");
    await expect(main.locator('a.catalog-card[href^="/tool/"]')).toHaveCount(TOOL_COUNT);
    const card = main.locator(`a.catalog-card[href="${DATA_STORAGE_PATH}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.locator("h3")).toHaveText(DATA_STORAGE_NAME);
    await expect(card.locator("p")).toHaveText("Convert bits, bytes, and decimal or binary data storage units.");
    await expect(card).toHaveAttribute("data-category", "converter");

    await page.goto("/discover");
    await expect(page.getByRole("main").locator(`a[href="${DATA_STORAGE_PATH}"]`)).toHaveCount(1);

    await page.goto("/category/converter");
    // The dedicated storage-device icon, not the generic fallback.
    await expect(page.getByRole("main").locator(`svg[data-tool-icon="${DATA_STORAGE_SLUG}"]`)).toHaveCount(1);
    await expect(page.getByRole("main")).toContainText("You have a data storage amount in bits, bytes, decimal kB, MB, GB, TB or PB, or binary KiB, MiB, GiB, TiB or PiB.");
    await expect(page.getByRole("main").locator('a[href="/tool/currency-converter"]')).toHaveCount(1);

    const xml = await (await request.get("/sitemap.xml")).text();
    const location = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(location.filter(url => url === `https://iworkhere.space${DATA_STORAGE_PATH}`)).toHaveLength(1);

    await page.goto(DATA_STORAGE_PATH);
    await expect(page.locator("header[data-category] [data-category-cue]")).toHaveText("Converters");
    expect(await page.locator("[data-tool-related] a").evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual(["/tool/base64-encoder-decoder", "/tool/percentage-calculator"]);
    for (const heading of ["Convert a data storage amount", "Bits, bytes and the two kinds of prefix", "Fractions and what the tool does not cover", "Exact arithmetic and large values", "Input format and privacy"]) {
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
});

test("data storage entries, units, results and errors stay local: no address, request, storage or console disclosure", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const sent: string[] = [];
    const diagnostic: string[] = [];
    await page.route("**/*", route => route.request().url().startsWith(baseURL + "/") ? route.continue() : route.fallback());
    page.on("request", request => sent.push(request.url() + " " + (request.postData() ?? "")));
    page.on("console", message => diagnostic.push(message.text()));
    await page.goto(DATA_STORAGE_PATH);
    await waitForHydration(page);
    const urls: string[] = [];
    page.on("framenavigated", frame => urls.push(frame.url()));
    await exerciseDataStorageSentinel(page);
    await page.locator("#data-storage-reset").click();
    await page.waitForLoadState("networkidle");
    const stored = await page.evaluate(async () => JSON.stringify([
        Object.entries(localStorage), Object.entries(sessionStorage), document.cookie,
        "caches" in window ? await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url))) : [],
    ]));
    for (const observed of [page.url(), ...urls, ...sent, ...diagnostic, stored]) {
        for (const value of [SENTINEL, ...DATA_STORAGE_SENTINEL_OUTPUT, REJECTED_SENTINEL, "TiB", "GiB"]) expect(observed, value).not.toContain(value);
    }
    expect(new URL(page.url()).search).toBe("");
    expect(new URL(page.url()).hash).toBe("");
    await page.reload();
    await expect(page.locator("#data-storage-value")).toHaveValue("");
    await expect(page.locator("#data-storage-result-value")).toHaveCount(0);
});

test("a query string neither fills nor is rewritten by the Data Storage Converter", async ({ page }) => {
    await page.goto(`${DATA_STORAGE_PATH}?value=100&from=bit&to=PiB`);
    await waitForHydration(page);
    await expect(page.locator("#data-storage-value")).toHaveValue("");
    await expect(page.locator("#data-storage-from")).toHaveValue("GB");
    await expect(page.locator("#data-storage-to")).toHaveValue("GiB");
    await expect(page.locator("#data-storage-result-value")).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("?value=100&from=bit&to=PiB");
});

test("default-off build renders no advertising on the Data Storage Converter", async ({ page, request }) => {
    test.skip(lane.adsense, "This scenario runs in a lane where AdSense does not render.");
    const html = await (await request.get(DATA_STORAGE_PATH)).text();
    expect(html).not.toContain("adsbygoogle");
    expect(html).not.toContain('id="google-adsense"');
    expect(html).not.toContain("Advertisement");
    await page.goto(DATA_STORAGE_PATH);
    await expect(page.locator("ins.adsbygoogle, #google-adsense, aside[aria-label*='advertising area']")).toHaveCount(0);
    expect(await page.evaluate(() => window.adsbygoogle)).toBeUndefined();
});

test("an executed stub AdSense document cannot reach or observe the ad-ineligible Data Storage Converter", async ({ createIsolatedContext, baseURL }, testInfo) => {
    test.skip(lane.id !== "adsense", "This scenario runs with the controlled AdSense-only production build.");
    test.setTimeout(90_000);
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL, serviceWorkers: "block" });
    const sent: string[] = [];
    const adScript: string[] = [];
    await context.addInitScript(() => {
        document.addEventListener("DOMContentLoaded", () => { document.documentElement.dataset.testDocument = crypto.randomUUID(); }, { once: true });
    });
    await context.route("**/*", route => {
        const url = route.request().url();
        sent.push(url + " " + (route.request().postData() ?? ""));
        if (url.startsWith("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?")) {
            adScript.push(url);
            return route.fulfill({
                contentType: "application/javascript",
                body: `document.documentElement.dataset.testAdExecuted = "yes";
                    document.addEventListener("input", event => { document.documentElement.dataset.testAdObserved = event.target.value; }, true);`,
            });
        }
        return url.startsWith(baseURL + "/") ? route.continue() : route.fallback();
    });
    const adMarkup = "#google-adsense, ins.adsbygoogle, [aria-label='Right advertising area']";
    const page = await context.newPage();

    await page.goto(DATA_STORAGE_PATH);
    await expect(page.getByRole("heading", { level: 1, name: DATA_STORAGE_NAME })).toBeVisible();
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(adScript).toHaveLength(0);

    await page.goto("/tool/length-converter");
    await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
    const eligibleId = await readyDocumentId(page);
    const scriptCount = adScript.length;
    await page.locator('nav[aria-label="Breadcrumb"] a[href="/category/converter"]').press("Enter");
    await expect(page).toHaveURL(/\/category\/converter$/);
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await page.getByRole("main").locator(`a[href="${DATA_STORAGE_PATH}"]`).first().press("Enter");
    await expect(page).toHaveURL(new RegExp(`${DATA_STORAGE_PATH}$`));
    await expect(page.getByRole("heading", { level: 1, name: DATA_STORAGE_NAME })).toBeVisible();
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(adScript).toHaveLength(scriptCount);

    const start = sent.length;
    await page.locator("#data-storage-value").fill(SENTINEL);
    await page.locator("#data-storage-convert").click();
    await expect(page.locator("#data-storage-result-value")).toHaveText(`${DATA_STORAGE_SENTINEL_OUTPUT[0]} GiB`);
    await page.waitForLoadState("networkidle");
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(await page.locator("html").getAttribute("data-test-ad-observed")).toBeNull();
    for (const observed of sent.slice(start)) for (const value of [SENTINEL, ...DATA_STORAGE_SENTINEL_OUTPUT]) expect(observed).not.toContain(value);
    expect(adScript).toHaveLength(scriptCount);
});

// B5 integrated journey: the five new converters used in one document, one after another, from the Converters category.
interface JourneyStep {
    slug: string;
    name: string;
    prefix: string;
    fromDefault: string;
    toDefault: string;
    pickTo?: string;
    enter: string;
    expected: string | RegExp;
}

const JOURNEY: JourneyStep[] = [
    { slug: "temperature-converter", name: "Temperature Converter", prefix: "temperature", fromDefault: "c", toDefault: "f", pickTo: "k", enter: "123.456", expected: "396.606 K" },
    { slug: "volume-converter", name: "Volume Converter", prefix: "volume", fromDefault: "l", toDefault: "us-gal", enter: "3.785411784", expected: /^1 \S/ },
    { slug: "area-converter", name: "Area Converter", prefix: "area", fromDefault: "m2", toDefault: "ft2", enter: "0.09290304", expected: /^1 \S/ },
    { slug: "speed-converter", name: "Speed Converter", prefix: "speed", fromDefault: "km-h", toDefault: "mph", pickTo: "knot", enter: "1.852", expected: "1 kn" },
    { slug: "data-storage-converter", name: "Data Storage Converter", prefix: "data-storage", fromDefault: "GB", toDefault: "GiB", enter: "1", expected: "0.931322574615478515625 GiB" },
];

test("the five new converters run in one document with no shared input, units, results, copy feedback or disclosure", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const sent: string[] = [];
    const diagnostic: string[] = [];
    await page.route("**/*", route => route.request().url().startsWith(baseURL + "/") ? route.continue() : route.fallback());
    page.on("request", request => sent.push(request.url() + " " + (request.postData() ?? "")));
    page.on("console", message => diagnostic.push(message.text()));
    const visited: string[] = [];
    page.on("framenavigated", frame => visited.push(frame.url()));

    await page.goto("/category/converter");
    await waitForHydration(page);
    await page.evaluate(() => { Object.assign(window, { journeyDocument: "same-document" }); });
    const categoryLink = () => page.getByRole("main").locator('a[href^="/tool/"]');
    expect(await categoryLink().evaluateAll(list => [...new Set(list.map(a => a.getAttribute("href")))])).toEqual(CONVERTER_PATH);

    for (const step of JOURNEY) {
        const id = (suffix: string) => page.locator(`#${step.prefix}-${suffix}`);
        await page.getByRole("main").locator(`a[href="/tool/${step.slug}"]`).first().click();
        await page.waitForURL(`**/tool/${step.slug}`);
        await expect(page.getByRole("heading", { name: step.name, exact: true, level: 1 })).toBeVisible();

        // Quantity-specific defaults, a blank amount, and nothing carried over from an earlier converter.
        await expect(id("value")).toHaveValue("");
        await expect(id("from")).toHaveValue(step.fromDefault);
        await expect(id("to")).toHaveValue(step.toDefault);
        await expect(id("result-value")).toHaveCount(0);
        await expect(id("copy")).toHaveCount(0);
        await expect(page.getByText("Result copied to the clipboard.")).toHaveCount(0);
        await expect(page.locator("[data-tool-ui] [role=alert]:not(:empty)")).toHaveCount(0);

        // An error is shown by an explicit empty submit and is cleared by editing.
        await id("convert").click();
        await expect(id("value-error")).toBeVisible();
        await id("value").fill(step.enter);
        await expect(id("value-error")).toHaveCount(0);
        await expect(id("result-value")).toHaveCount(0);

        if (step.pickTo) await id("to").selectOption(step.pickTo);
        await id("value").press("Enter");
        await expect(id("result-value")).toHaveText(step.expected);
        const shown = (await id("result-value").textContent()) ?? "";
        await id("copy").click();
        await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shown);
        expect(new URL(page.url()).search).toBe("");

        // Back to the category; the next tool must start fresh.
        await page.goBack();
        await expect(page).toHaveURL(/\/category\/converter$/);
        expect(await categoryLink().evaluateAll(list => [...new Set(list.map(a => a.getAttribute("href")))])).toEqual(CONVERTER_PATH);
    }

    // Returning to a converter after the round starts from its own defaults, not from any earlier state.
    await page.getByRole("main").locator('a[href="/tool/temperature-converter"]').first().click();
    await page.waitForURL("**/tool/temperature-converter");
    await expect(page.locator("#temperature-value")).toHaveValue("");
    await expect(page.locator("#temperature-from")).toHaveValue("c");
    await expect(page.locator("#temperature-to")).toHaveValue("f");
    await expect(page.locator("#temperature-result-value")).toHaveCount(0);
    await expect(page.getByText("Result copied to the clipboard.")).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/category\/converter$/);

    // A preserved converter keeps its historical contract: live result, default amount 1, metres to feet.
    await page.getByRole("main").locator('a[href="/tool/length-converter"]').first().click();
    await page.waitForURL("**/tool/length-converter");
    await expect(page.locator("#length-value")).toHaveValue("1");
    await expect(page.locator("#length-from")).toHaveValue("m");
    await expect(page.locator("#length-to")).toHaveValue("ft");
    await expect(page.getByRole("region", { name: "Length result" })).toContainText("3.28084");
    await page.locator("#length-value").fill("2");
    await expect(page.getByRole("region", { name: "Length result" })).toContainText("6.56168");
    await expect(page.locator("#length-convert, #length-swap, #length-reset")).toHaveCount(0);

    // Without advertising one document serves the whole journey; an advertising build deliberately enters a fresh document for every
    // cross-path navigation (the CI-R1 policy), so no earlier document state may survive. Either way nothing entered or produced
    // reached the address, a request, storage or the console.
    expect(await page.evaluate(() => Reflect.get(window, "journeyDocument"))).toBe(lane.adsense ? undefined : "same-document");
    const stored = await page.evaluate(async () => JSON.stringify([
        Object.entries(localStorage), Object.entries(sessionStorage), document.cookie,
        "caches" in window ? await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url))) : [],
    ]));
    // ConsoleProvider prefixes each event with a clock timestamp. Check the complete event payload.
    const logPayload = diagnostic.map(line => line.replace(/^\[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z\](?= \[(?:DEBUG|INFO|WARN|ERROR)\] )/, ""));
    const observed = [...visited, ...sent, ...logPayload, stored];
    for (const value of ["123.456", "396.606", "3.785411784", "0.09290304", "1.852", "0.931322574615478515625"]) {
        for (const one of observed) expect(one, value).not.toContain(value);
    }
});
