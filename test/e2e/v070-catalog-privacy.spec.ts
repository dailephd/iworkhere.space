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
    await expect(main.locator('a.catalog-card[href^="/tool/"]')).toHaveCount(31);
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
    expect(await link.evaluateAll(list => [...new Set(list.map(a => a.getAttribute("href")))])).toEqual(["/tool/length-converter", "/tool/weight-converter", PATH]);
    await expect(page.getByRole("main")).toContainText("Convert length, weight and temperature between units.");
    await expect(page.getByRole("main")).not.toContainText(/Volume Converter|Area Converter|Speed Converter|Data Storage/);

    const xml = await (await request.get("/sitemap.xml")).text();
    const location = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(location).toHaveLength(49);
    expect(new Set(location).size).toBe(49);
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
    expect(html).not.toContain("tinyadz");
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
