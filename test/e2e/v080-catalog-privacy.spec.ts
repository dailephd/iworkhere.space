import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { waitForHydration } from "./support/hydration";
import { resolveProviderLane } from "./support/providerLane";

/**
 * v0.8.0 catalog, privacy and advertising-isolation acceptance for the Pressure, Energy, Power, Fuel Economy and Angle Converters. The advertising
 * scenarios need the controlled AdSense build; its script is always fulfilled by a local stub and no live advertising is requested.
 */

const SLUG = "pressure-converter";
const PATH = `/tool/${SLUG}`;
const NAME = "Pressure Converter";
const DESCRIPTION = "Convert between metric and customary pressure units.";
const lane = resolveProviderLane();

// Current catalog expectations for the live pages exercised by the v0.8.0 converter scenarios.
const TOOL_COUNT = 45;
const SITEMAP_COUNT = 64;
const CONVERTER_PATH = ["/tool/length-converter", "/tool/weight-converter", "/tool/temperature-converter", "/tool/volume-converter", "/tool/area-converter", "/tool/speed-converter", "/tool/data-storage-converter", "/tool/pressure-converter", "/tool/energy-converter", "/tool/power-converter", "/tool/fuel-economy-converter", "/tool/angle-converter", "/tool/currency-converter"];
const CURRENCY_PATH = "/tool/currency-converter";

// A value that appears nowhere else on the site, and every output derived from it by an independent fraction calculation.
const SENTINEL = "1234.5678";
const SENTINEL_OUTPUT = ["8512.04534296081889", "63845.5905319538352"];
const REJECTED_SENTINEL = "-98765.4321";

// Energy accepts signed values, so its sentinel is negative and its rejected sentinel is malformed instead.
const ENERGY_SLUG = "energy-converter";
const ENERGY_PATH = `/tool/${ENERGY_SLUG}`;
const ENERGY_NAME = "Energy Converter";
const ENERGY_DESCRIPTION = "Convert between joules, watt-hours, calories and British thermal units.";
const ENERGY_SENTINEL = "-2468.1357";
// -2468.1357 kWh is exactly -8885.28852 MJ and about -8421628.57817937612 BTU (IT).
const ENERGY_SENTINEL_OUTPUT = ["-8885.28852", "-8421628.57817937612"];
const ENERGY_REJECTED_SENTINEL = "1357.2468e1";

// Power also accepts signed values. -2468.1357 mechanical horsepower is exactly -1840.488474537616617028854 kW and
// exactly -2502.3679163800300368 metric horsepower (550 ft·lbf/s and 75 kgf·m/s with the international foot and pound
// under standard gravity).
const POWER_SLUG = "power-converter";
const POWER_PATH = `/tool/${POWER_SLUG}`;
const POWER_NAME = "Power Converter";
const POWER_DESCRIPTION = "Convert between watts, kilowatts, megawatts and distinct horsepower units.";
const POWER_SENTINEL = "-2468.1357";
const POWER_SENTINEL_OUTPUT = ["-1840.488474537616617028854", "-2502.3679163800300368"];
const POWER_REJECTED_SENTINEL = "1357.2468e1";

// Fuel Economy accepts only positive values. 2468.1357 Imperial mpg is 4.54609 L per (2468.1357 × 1.609344 km), about
// 0.114451136674463304 L/100 km and 873.735315398683264 km/L; the negative sentinel is rejected before any reciprocal.
const FUEL_ECONOMY_SLUG = "fuel-economy-converter";
const FUEL_ECONOMY_PATH = `/tool/${FUEL_ECONOMY_SLUG}`;
const FUEL_ECONOMY_NAME = "Fuel Economy Converter";
const FUEL_ECONOMY_DESCRIPTION = "Convert vehicle fuel efficiency and consumption between US, Imperial and metric units.";
const FUEL_ECONOMY_SENTINEL = "2468.1357";
const FUEL_ECONOMY_SENTINEL_OUTPUT = ["0.114451136674463304", "873.735315398683264"];
const FUEL_ECONOMY_REJECTED_SENTINEL = "-1357.2468";

// Angle accepts signed values and never wraps them. -2718.2818 degrees is about -47.4429674070379979 rad (a certified
// interval around pi, both ends agreeing after rounding) and exactly -9785814.48 arcsec; the exponent form is rejected.
const ANGLE_SLUG = "angle-converter";
const ANGLE_PATH = `/tool/${ANGLE_SLUG}`;
const ANGLE_NAME = "Angle Converter";
const ANGLE_DESCRIPTION = "Convert between degrees, radians, gradians, turns and angular subdivisions.";
const ANGLE_SENTINEL = "-2718.2818";
const ANGLE_SENTINEL_OUTPUT = ["-47.4429674070379979", "-9785814.48"];
const ANGLE_REJECTED_SENTINEL = "2718.2818e1";

async function readyDocumentId(page: Page): Promise<string | null> {
    await expect(page.locator("html")).toHaveAttribute("data-test-document", /.+/);
    await waitForHydration(page);
    return page.locator("html").getAttribute("data-test-document");
}

async function exerciseSentinel(page: Page): Promise<void> {
    await page.locator("#pressure-value").fill(SENTINEL);
    await page.locator("#pressure-convert").click();
    await expect(page.locator("#pressure-result-value")).toHaveText(`${SENTINEL_OUTPUT[0]} kPa`);
    await page.locator("#pressure-copy").click();
    await page.locator("#pressure-to").selectOption("torr");
    await page.locator("#pressure-value").press("Enter");
    await expect(page.locator("#pressure-result-value")).toHaveText(`${SENTINEL_OUTPUT[1]} Torr`);
    await page.locator("#pressure-swap").click();
    await page.locator("#pressure-value").fill(REJECTED_SENTINEL);
    await page.locator("#pressure-convert").click();
    await expect(page.locator("#pressure-value-error")).toBeVisible();
}

async function exerciseEnergySentinel(page: Page): Promise<void> {
    await page.locator("#energy-value").fill(ENERGY_SENTINEL);
    await page.locator("#energy-convert").click();
    await expect(page.locator("#energy-result-value")).toHaveText(`${ENERGY_SENTINEL_OUTPUT[0]} MJ`);
    await page.locator("#energy-copy").click();
    await page.locator("#energy-to").selectOption("btu-it");
    await page.locator("#energy-value").press("Enter");
    await expect(page.locator("#energy-result-value")).toHaveText(`${ENERGY_SENTINEL_OUTPUT[1]} BTU (IT)`);
    await page.locator("#energy-swap").click();
    await page.locator("#energy-value").fill(ENERGY_REJECTED_SENTINEL);
    await page.locator("#energy-convert").click();
    await expect(page.locator("#energy-value-error")).toBeVisible();
}

async function exercisePowerSentinel(page: Page): Promise<void> {
    await page.locator("#power-value").fill(POWER_SENTINEL);
    await page.locator("#power-convert").click();
    await expect(page.locator("#power-result-value")).toHaveText(`${POWER_SENTINEL_OUTPUT[0]} kW`);
    await page.locator("#power-copy").click();
    await page.locator("#power-to").selectOption("hp-metric");
    await page.locator("#power-value").press("Enter");
    await expect(page.locator("#power-result-value")).toHaveText(`${POWER_SENTINEL_OUTPUT[1]} hp (metric)`);
    await page.locator("#power-swap").click();
    await page.locator("#power-value").fill(POWER_REJECTED_SENTINEL);
    await page.locator("#power-convert").click();
    await expect(page.locator("#power-value-error")).toBeVisible();
}

async function exerciseFuelEconomySentinel(page: Page): Promise<void> {
    await page.locator("#fuel-economy-from").selectOption("mpg-imp");
    await page.locator("#fuel-economy-value").fill(FUEL_ECONOMY_SENTINEL);
    await page.locator("#fuel-economy-convert").click();
    await expect(page.locator("#fuel-economy-result-value")).toHaveText(`${FUEL_ECONOMY_SENTINEL_OUTPUT[0]} L/100 km`);
    await page.locator("#fuel-economy-copy").click();
    await page.locator("#fuel-economy-to").selectOption("km-l");
    await page.locator("#fuel-economy-value").press("Enter");
    await expect(page.locator("#fuel-economy-result-value")).toHaveText(`${FUEL_ECONOMY_SENTINEL_OUTPUT[1]} km/L`);
    await page.locator("#fuel-economy-swap").click();
    await page.locator("#fuel-economy-value").fill(FUEL_ECONOMY_REJECTED_SENTINEL);
    await page.locator("#fuel-economy-convert").click();
    await expect(page.locator("#fuel-economy-value-error")).toHaveText("Enter a fuel economy value greater than zero.");
}

async function exerciseAngleSentinel(page: Page): Promise<void> {
    await page.locator("#angle-value").fill(ANGLE_SENTINEL);
    await page.locator("#angle-convert").click();
    await expect(page.locator("#angle-result-value")).toHaveText(`${ANGLE_SENTINEL_OUTPUT[0]} rad`);
    await expect(page.locator("#angle-rounded-notice")).toHaveText("Approximate result, rounded to 18 significant digits.");
    await page.locator("#angle-copy").click();
    await page.locator("#angle-to").selectOption("arcsec");
    await page.locator("#angle-value").press("Enter");
    await expect(page.locator("#angle-result-value")).toHaveText(`${ANGLE_SENTINEL_OUTPUT[1]} arcsec`);
    await expect(page.locator("#angle-rounded-notice")).toHaveCount(0);
    await page.locator("#angle-swap").click();
    await page.locator("#angle-value").fill(ANGLE_REJECTED_SENTINEL);
    await page.locator("#angle-convert").click();
    await expect(page.locator("#angle-value-error")).toHaveText("Enter a plain decimal number, such as -90, 0.5 or 360.");
}

test("the Pressure Converter appears once on Home, Discover, the Converters category and the sitemap", async ({ page, request }) => {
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
    // The dedicated pressure-gauge icon, not the generic fallback.
    await expect(page.getByRole("main").locator(`svg[data-tool-icon="${SLUG}"]`)).toHaveCount(1);
    const link = page.getByRole("main").locator('a[href^="/tool/"]');
    expect(await link.evaluateAll(list => [...new Set(list.map(a => a.getAttribute("href")))])).toEqual(CONVERTER_PATH);
    await expect(page.getByRole("main")).toContainText("Convert units of measure and estimate currency conversions using ECB reference rates.");
    await expect(page.getByRole("main")).toContainText("You have an absolute pressure in Pa, kPa, MPa, bar, mbar, standard atmospheres, psi or Torr.");

    const xml = await (await request.get("/sitemap.xml")).text();
    const location = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(location).toHaveLength(SITEMAP_COUNT);
    expect(new Set(location).size).toBe(SITEMAP_COUNT);
    expect(location.filter(url => url === `https://iworkhere.space${PATH}`)).toHaveLength(1);

    await page.goto(PATH);
    await expect(page.locator("header[data-category] [data-category-cue]")).toHaveText("Converters");
});

test("Currency Converter has one canonical identity in the current catalog", async ({ page, request }) => {
    for (const path of ["/", "/discover", "/category/converter"]) {
        await page.goto(path);
        await expect(page.getByRole("main").locator(`a[href="${CURRENCY_PATH}"]`), path).toHaveCount(1);
    }
    await page.goto("/discover");
    await waitForHydration(page);
    await page.getByLabel("Search", { exact: true }).fill("currency");
    await expect(page.locator(`main a[href="${CURRENCY_PATH}"]`)).toHaveCount(1);
    const xml = await (await request.get("/sitemap.xml")).text();
    expect(xml.split(`<loc>https://iworkhere.space${CURRENCY_PATH}</loc>`)).toHaveLength(2);
    expect((await request.get(CURRENCY_PATH)).status()).toBe(200);
});

test("pressure entries, units, results and errors stay local: no address, request, storage or console disclosure", async ({ page, context, baseURL }) => {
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
    await page.locator("#pressure-reset").click();
    await page.waitForLoadState("networkidle");
    const stored = await page.evaluate(async () => JSON.stringify([
        Object.entries(localStorage), Object.entries(sessionStorage), document.cookie,
        "caches" in window ? await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url))) : [],
    ]));
    for (const observed of [page.url(), ...urls, ...sent, ...diagnostic, stored]) {
        for (const value of [SENTINEL, ...SENTINEL_OUTPUT, REJECTED_SENTINEL, "Torr", "kPa"]) expect(observed, value).not.toContain(value);
    }
    expect(new URL(page.url()).search).toBe("");
    expect(new URL(page.url()).hash).toBe("");
    await page.reload();
    await expect(page.locator("#pressure-value")).toHaveValue("");
    await expect(page.locator("#pressure-result-value")).toHaveCount(0);
});

test("a query string neither fills nor is rewritten by the Pressure Converter", async ({ page }) => {
    await page.goto(`${PATH}?value=100&from=torr&to=atm`);
    await waitForHydration(page);
    await expect(page.locator("#pressure-value")).toHaveValue("");
    await expect(page.locator("#pressure-from")).toHaveValue("psi");
    await expect(page.locator("#pressure-to")).toHaveValue("kpa");
    await expect(page.locator("#pressure-result-value")).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("?value=100&from=torr&to=atm");
});

test("default-off build renders no advertising on the Pressure Converter", async ({ page, request }) => {
    test.skip(lane.adsense, "This scenario runs in a lane where AdSense does not render.");
    const html = await (await request.get(PATH)).text();
    expect(html).not.toContain("adsbygoogle");
    expect(html).not.toContain('id="google-adsense"');
    expect(html).not.toContain("Advertisement");
    await page.goto(PATH);
    await expect(page.locator("ins.adsbygoogle, #google-adsense, aside[aria-label*='advertising area']")).toHaveCount(0);
    expect(await page.evaluate(() => window.adsbygoogle)).toBeUndefined();
});

test("an executed stub AdSense document cannot reach or observe the ad-ineligible Pressure Converter", async ({ createIsolatedContext, baseURL }, testInfo) => {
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

    await page.goto(PATH);
    await expect(page.getByRole("heading", { level: 1, name: NAME })).toBeVisible();
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(adScript).toHaveLength(0);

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
    await page.locator("#pressure-value").fill(SENTINEL);
    await page.locator("#pressure-convert").click();
    await expect(page.locator("#pressure-result-value")).toHaveText(`${SENTINEL_OUTPUT[0]} kPa`);
    await page.waitForLoadState("networkidle");
    // Re-checked once the network settles: an early absence does not prove the stub cannot act later.
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(await page.locator("html").getAttribute("data-test-ad-observed")).toBeNull();
    for (const observed of sent.slice(start)) for (const value of [SENTINEL, ...SENTINEL_OUTPUT]) expect(observed).not.toContain(value);
    expect(adScript).toHaveLength(scriptCount);
});

test("the Energy Converter appears once on Home, Discover, the Converters category and the sitemap, after Pressure", async ({ page, request }) => {
    await page.goto("/");
    const main = page.getByRole("main");
    await expect(main.locator('a.catalog-card[href^="/tool/"]')).toHaveCount(TOOL_COUNT);
    const card = main.locator(`a.catalog-card[href="${ENERGY_PATH}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.locator("h3")).toHaveText(ENERGY_NAME);
    await expect(card.locator("p")).toHaveText(ENERGY_DESCRIPTION);
    await expect(card).toHaveAttribute("data-category", "converter");

    await page.goto("/discover");
    await expect(page.getByRole("main").locator(`a[href="${ENERGY_PATH}"]`)).toHaveCount(1);

    await page.goto("/category/converter");
    // The dedicated lightning icon, not the generic fallback.
    await expect(page.getByRole("main").locator(`svg[data-tool-icon="${ENERGY_SLUG}"]`)).toHaveCount(1);
    const link = page.getByRole("main").locator('a[href^="/tool/"]');
    const order = await link.evaluateAll(list => [...new Set(list.map(a => a.getAttribute("href")))]);
    expect(order.indexOf(ENERGY_PATH)).toBe(order.indexOf(PATH) + 1);
    await expect(page.getByRole("main")).toContainText("You have a positive or negative amount of energy in J, kJ, MJ, Wh, kWh, thermochemical calories or kilocalories, or International Table BTU.");

    const xml = await (await request.get("/sitemap.xml")).text();
    const location = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(location.filter(url => url === `https://iworkhere.space${ENERGY_PATH}`)).toHaveLength(1);

    await page.goto(ENERGY_PATH);
    await expect(page.locator("header[data-category] [data-category-cue]")).toHaveText("Converters");
});

test("energy entries, units, results and errors stay local: no address, request, storage or console disclosure", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const sent: string[] = [];
    const diagnostic: string[] = [];
    await page.route("**/*", route => route.request().url().startsWith(baseURL + "/") ? route.continue() : route.fallback());
    page.on("request", request => sent.push(request.url() + " " + (request.postData() ?? "")));
    page.on("console", message => diagnostic.push(message.text()));
    await page.goto(ENERGY_PATH);
    await waitForHydration(page);
    const urls: string[] = [];
    page.on("framenavigated", frame => urls.push(frame.url()));
    await exerciseEnergySentinel(page);
    await page.locator("#energy-reset").click();
    await page.waitForLoadState("networkidle");
    const stored = await page.evaluate(async () => JSON.stringify([
        Object.entries(localStorage), Object.entries(sessionStorage), document.cookie,
        "caches" in window ? await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url))) : [],
    ]));
    for (const observed of [page.url(), ...urls, ...sent, ...diagnostic, stored]) {
        for (const value of [ENERGY_SENTINEL, ...ENERGY_SENTINEL_OUTPUT, ENERGY_REJECTED_SENTINEL, "BTU (IT)", "btu-it", "kWh"]) expect(observed, value).not.toContain(value);
    }
    expect(new URL(page.url()).search).toBe("");
    expect(new URL(page.url()).hash).toBe("");
    await page.reload();
    await expect(page.locator("#energy-value")).toHaveValue("");
    await expect(page.locator("#energy-result-value")).toHaveCount(0);
});

test("a query string neither fills nor is rewritten by the Energy Converter", async ({ page }) => {
    await page.goto(`${ENERGY_PATH}?value=-5&from=btu-it&to=cal-th`);
    await waitForHydration(page);
    await expect(page.locator("#energy-value")).toHaveValue("");
    await expect(page.locator("#energy-from")).toHaveValue("kwh");
    await expect(page.locator("#energy-to")).toHaveValue("mj");
    await expect(page.locator("#energy-result-value")).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("?value=-5&from=btu-it&to=cal-th");
});

test("default-off build renders no advertising on the Energy Converter", async ({ page, request }) => {
    test.skip(lane.adsense, "This scenario runs in a lane where AdSense does not render.");
    const html = await (await request.get(ENERGY_PATH)).text();
    expect(html).not.toContain("adsbygoogle");
    expect(html).not.toContain('id="google-adsense"');
    expect(html).not.toContain("Advertisement");
    await page.goto(ENERGY_PATH);
    await expect(page.locator("ins.adsbygoogle, #google-adsense, aside[aria-label*='advertising area']")).toHaveCount(0);
    expect(await page.evaluate(() => window.adsbygoogle)).toBeUndefined();
});

test("an executed stub AdSense document cannot reach or observe the ad-ineligible Energy Converter", async ({ createIsolatedContext, baseURL }, testInfo) => {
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

    await page.goto(ENERGY_PATH);
    await expect(page.getByRole("heading", { level: 1, name: ENERGY_NAME })).toBeVisible();
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(adScript).toHaveLength(0);

    await page.goto("/tool/length-converter");
    await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
    const eligibleId = await readyDocumentId(page);
    const scriptCount = adScript.length;
    await page.locator('nav[aria-label="Breadcrumb"] a[href="/category/converter"]').press("Enter");
    await expect(page).toHaveURL(/\/category\/converter$/);
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await page.getByRole("main").locator(`a[href="${ENERGY_PATH}"]`).first().press("Enter");
    await expect(page).toHaveURL(new RegExp(`${ENERGY_PATH}$`));
    await expect(page.getByRole("heading", { level: 1, name: ENERGY_NAME })).toBeVisible();
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(adScript).toHaveLength(scriptCount);

    const start = sent.length;
    await page.locator("#energy-value").fill(ENERGY_SENTINEL);
    await page.locator("#energy-convert").click();
    await expect(page.locator("#energy-result-value")).toHaveText(`${ENERGY_SENTINEL_OUTPUT[0]} MJ`);
    await page.waitForLoadState("networkidle");
    // Re-checked once the network settles: an early absence does not prove the stub cannot act later.
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(await page.locator("html").getAttribute("data-test-ad-observed")).toBeNull();
    for (const observed of sent.slice(start)) for (const value of [ENERGY_SENTINEL, ...ENERGY_SENTINEL_OUTPUT]) expect(observed).not.toContain(value);
    expect(adScript).toHaveLength(scriptCount);
});

test("the Power Converter appears once on Home, Discover, the Converters category and the sitemap, after Energy", async ({ page, request }) => {
    await page.goto("/");
    const main = page.getByRole("main");
    await expect(main.locator('a.catalog-card[href^="/tool/"]')).toHaveCount(TOOL_COUNT);
    const card = main.locator(`a.catalog-card[href="${POWER_PATH}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.locator("h3")).toHaveText(POWER_NAME);
    await expect(card.locator("p")).toHaveText(POWER_DESCRIPTION);
    await expect(card).toHaveAttribute("data-category", "converter");

    await page.goto("/discover");
    await expect(page.getByRole("main").locator(`a[href="${POWER_PATH}"]`)).toHaveCount(1);

    await page.goto("/category/converter");
    // The dedicated electrical-plug icon, not the generic fallback.
    await expect(page.getByRole("main").locator(`svg[data-tool-icon="${POWER_SLUG}"]`)).toHaveCount(1);
    const link = page.getByRole("main").locator('a[href^="/tool/"]');
    const order = await link.evaluateAll(list => [...new Set(list.map(a => a.getAttribute("href")))]);
    expect(order).toEqual(CONVERTER_PATH);
    expect(order.indexOf(POWER_PATH)).toBe(order.indexOf(ENERGY_PATH) + 1);
    await expect(page.getByRole("main")).toContainText("You have a positive or negative power in W, kW, MW, mechanical horsepower or metric horsepower.");

    const xml = await (await request.get("/sitemap.xml")).text();
    const location = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(location.filter(url => url === `https://iworkhere.space${POWER_PATH}`)).toHaveLength(1);

    await page.goto(POWER_PATH);
    await expect(page.locator("header[data-category] [data-category-cue]")).toHaveText("Converters");
});

test("power entries, units, results and errors stay local: no address, request, storage or console disclosure", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const sent: string[] = [];
    const diagnostic: string[] = [];
    await page.route("**/*", route => route.request().url().startsWith(baseURL + "/") ? route.continue() : route.fallback());
    page.on("request", request => sent.push(request.url() + " " + (request.postData() ?? "")));
    page.on("console", message => diagnostic.push(message.text()));
    await page.goto(POWER_PATH);
    await waitForHydration(page);
    const urls: string[] = [];
    page.on("framenavigated", frame => urls.push(frame.url()));
    await exercisePowerSentinel(page);
    await page.locator("#power-reset").click();
    await page.waitForLoadState("networkidle");
    const stored = await page.evaluate(async () => JSON.stringify([
        Object.entries(localStorage), Object.entries(sessionStorage), document.cookie,
        "caches" in window ? await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url))) : [],
    ]));
    for (const observed of [page.url(), ...urls, ...sent, ...diagnostic, stored]) {
        for (const value of [POWER_SENTINEL, ...POWER_SENTINEL_OUTPUT, POWER_REJECTED_SENTINEL, "hp (metric)", "hp (mechanical)", "hp-metric", "hp-mech"]) expect(observed, value).not.toContain(value);
    }
    expect(new URL(page.url()).search).toBe("");
    expect(new URL(page.url()).hash).toBe("");
    await page.reload();
    await expect(page.locator("#power-value")).toHaveValue("");
    await expect(page.locator("#power-result-value")).toHaveCount(0);
});

test("a query string neither fills nor is rewritten by the Power Converter", async ({ page }) => {
    await page.goto(`${POWER_PATH}?value=-5&from=hp-metric&to=w`);
    await waitForHydration(page);
    await expect(page.locator("#power-value")).toHaveValue("");
    await expect(page.locator("#power-from")).toHaveValue("hp-mech");
    await expect(page.locator("#power-to")).toHaveValue("kw");
    await expect(page.locator("#power-result-value")).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("?value=-5&from=hp-metric&to=w");
});

test("default-off build renders no advertising on the Power Converter", async ({ page, request }) => {
    test.skip(lane.adsense, "This scenario runs in a lane where AdSense does not render.");
    const html = await (await request.get(POWER_PATH)).text();
    expect(html).not.toContain("adsbygoogle");
    expect(html).not.toContain('id="google-adsense"');
    expect(html).not.toContain("Advertisement");
    await page.goto(POWER_PATH);
    await expect(page.locator("ins.adsbygoogle, #google-adsense, aside[aria-label*='advertising area']")).toHaveCount(0);
    expect(await page.evaluate(() => window.adsbygoogle)).toBeUndefined();
});

test("an executed stub AdSense document cannot reach or observe the ad-ineligible Power Converter", async ({ createIsolatedContext, baseURL }, testInfo) => {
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

    await page.goto(POWER_PATH);
    await expect(page.getByRole("heading", { level: 1, name: POWER_NAME })).toBeVisible();
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(adScript).toHaveLength(0);

    await page.goto("/tool/length-converter");
    await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
    const eligibleId = await readyDocumentId(page);
    const scriptCount = adScript.length;
    await page.locator('nav[aria-label="Breadcrumb"] a[href="/category/converter"]').press("Enter");
    await expect(page).toHaveURL(/\/category\/converter$/);
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await page.getByRole("main").locator(`a[href="${POWER_PATH}"]`).first().press("Enter");
    await expect(page).toHaveURL(new RegExp(`${POWER_PATH}$`));
    await expect(page.getByRole("heading", { level: 1, name: POWER_NAME })).toBeVisible();
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(adScript).toHaveLength(scriptCount);

    const start = sent.length;
    await page.locator("#power-value").fill(POWER_SENTINEL);
    await page.locator("#power-convert").click();
    await expect(page.locator("#power-result-value")).toHaveText(`${POWER_SENTINEL_OUTPUT[0]} kW`);
    await page.waitForLoadState("networkidle");
    // Re-checked once the network settles: an early absence does not prove the stub cannot act later.
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(await page.locator("html").getAttribute("data-test-ad-observed")).toBeNull();
    for (const observed of sent.slice(start)) for (const value of [POWER_SENTINEL, ...POWER_SENTINEL_OUTPUT]) expect(observed).not.toContain(value);
    expect(adScript).toHaveLength(scriptCount);
});

test("the Fuel Economy Converter appears once on Home, Discover, the Converters category and the sitemap, after Power", async ({ page, request }) => {
    await page.goto("/");
    const main = page.getByRole("main");
    await expect(main.locator('a.catalog-card[href^="/tool/"]')).toHaveCount(TOOL_COUNT);
    const card = main.locator(`a.catalog-card[href="${FUEL_ECONOMY_PATH}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.locator("h3")).toHaveText(FUEL_ECONOMY_NAME);
    await expect(card.locator("p")).toHaveText(FUEL_ECONOMY_DESCRIPTION);
    await expect(card).toHaveAttribute("data-category", "converter");

    await page.goto("/discover");
    await expect(page.getByRole("main").locator(`a[href="${FUEL_ECONOMY_PATH}"]`)).toHaveCount(1);

    await page.goto("/category/converter");
    // The dedicated fuel-pump icon, not the generic fallback.
    await expect(page.getByRole("main").locator(`svg[data-tool-icon="${FUEL_ECONOMY_SLUG}"]`)).toHaveCount(1);
    const link = page.getByRole("main").locator('a[href^="/tool/"]');
    const order = await link.evaluateAll(list => [...new Set(list.map(a => a.getAttribute("href")))]);
    expect(order).toEqual(CONVERTER_PATH);
    expect(order.indexOf(FUEL_ECONOMY_PATH)).toBe(order.indexOf(POWER_PATH) + 1);
    await expect(page.getByRole("main")).toContainText("You have a positive fuel efficiency in US or Imperial miles per gallon or kilometres per litre, or a fuel consumption in litres per 100 kilometres.");
    // The category no longer claims that fuel economy is unsupported.
    await expect(page.getByRole("main")).not.toContainText("pace or fuel economy");

    const xml = await (await request.get("/sitemap.xml")).text();
    const location = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(location).toHaveLength(SITEMAP_COUNT);
    expect(location.filter(url => url === `https://iworkhere.space${FUEL_ECONOMY_PATH}`)).toHaveLength(1);

    await page.goto(FUEL_ECONOMY_PATH);
    await expect(page.locator("header[data-category] [data-category-cue]")).toHaveText("Converters");
});

test("fuel economy entries, units, results and errors stay local: no address, request, storage or console disclosure", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const sent: string[] = [];
    const diagnostic: string[] = [];
    await page.route("**/*", route => route.request().url().startsWith(baseURL + "/") ? route.continue() : route.fallback());
    page.on("request", request => sent.push(request.url() + " " + (request.postData() ?? "")));
    page.on("console", message => diagnostic.push(message.text()));
    await page.goto(FUEL_ECONOMY_PATH);
    await waitForHydration(page);
    const urls: string[] = [];
    page.on("framenavigated", frame => urls.push(frame.url()));
    await exerciseFuelEconomySentinel(page);
    await page.locator("#fuel-economy-reset").click();
    await page.waitForLoadState("networkidle");
    const stored = await page.evaluate(async () => JSON.stringify([
        Object.entries(localStorage), Object.entries(sessionStorage), document.cookie,
        "caches" in window ? await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url))) : [],
    ]));
    for (const observed of [page.url(), ...urls, ...sent, ...diagnostic, stored]) {
        for (const value of [FUEL_ECONOMY_SENTINEL, ...FUEL_ECONOMY_SENTINEL_OUTPUT, FUEL_ECONOMY_REJECTED_SENTINEL, "mpg (Imperial)", "mpg (US)", "mpg-imp", "mpg-us", "l-100km", "km-l", "non-positive"]) expect(observed, value).not.toContain(value);
    }
    expect(new URL(page.url()).search).toBe("");
    expect(new URL(page.url()).hash).toBe("");
    await page.reload();
    await expect(page.locator("#fuel-economy-value")).toHaveValue("");
    await expect(page.locator("#fuel-economy-result-value")).toHaveCount(0);
});

test("a query string neither fills nor is rewritten by the Fuel Economy Converter", async ({ page }) => {
    await page.goto(`${FUEL_ECONOMY_PATH}?value=30&from=km-l&to=mpg-imp`);
    await waitForHydration(page);
    await expect(page.locator("#fuel-economy-value")).toHaveValue("");
    await expect(page.locator("#fuel-economy-from")).toHaveValue("mpg-us");
    await expect(page.locator("#fuel-economy-to")).toHaveValue("l-100km");
    await expect(page.locator("#fuel-economy-result-value")).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("?value=30&from=km-l&to=mpg-imp");
});

test("default-off build renders no advertising on the Fuel Economy Converter", async ({ page, request }) => {
    test.skip(lane.adsense, "This scenario runs in a lane where AdSense does not render.");
    const html = await (await request.get(FUEL_ECONOMY_PATH)).text();
    expect(html).not.toContain("adsbygoogle");
    expect(html).not.toContain('id="google-adsense"');
    expect(html).not.toContain("Advertisement");
    await page.goto(FUEL_ECONOMY_PATH);
    await expect(page.locator("ins.adsbygoogle, #google-adsense, aside[aria-label*='advertising area']")).toHaveCount(0);
    expect(await page.evaluate(() => window.adsbygoogle)).toBeUndefined();
});

test("an executed stub AdSense document cannot reach or observe the ad-ineligible Fuel Economy Converter", async ({ createIsolatedContext, baseURL }, testInfo) => {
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

    await page.goto(FUEL_ECONOMY_PATH);
    await expect(page.getByRole("heading", { level: 1, name: FUEL_ECONOMY_NAME })).toBeVisible();
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(adScript).toHaveLength(0);

    await page.goto("/tool/length-converter");
    await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
    const eligibleId = await readyDocumentId(page);
    const scriptCount = adScript.length;
    await page.locator('nav[aria-label="Breadcrumb"] a[href="/category/converter"]').press("Enter");
    await expect(page).toHaveURL(/\/category\/converter$/);
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await page.getByRole("main").locator(`a[href="${FUEL_ECONOMY_PATH}"]`).first().press("Enter");
    await expect(page).toHaveURL(new RegExp(`${FUEL_ECONOMY_PATH}$`));
    await expect(page.getByRole("heading", { level: 1, name: FUEL_ECONOMY_NAME })).toBeVisible();
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(adScript).toHaveLength(scriptCount);

    const start = sent.length;
    await page.locator("#fuel-economy-from").selectOption("mpg-imp");
    await page.locator("#fuel-economy-value").fill(FUEL_ECONOMY_SENTINEL);
    await page.locator("#fuel-economy-convert").click();
    await expect(page.locator("#fuel-economy-result-value")).toHaveText(`${FUEL_ECONOMY_SENTINEL_OUTPUT[0]} L/100 km`);
    await page.waitForLoadState("networkidle");
    // Re-checked once the network settles: an early absence does not prove the stub cannot act later.
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(await page.locator("html").getAttribute("data-test-ad-observed")).toBeNull();
    for (const observed of sent.slice(start)) for (const value of [FUEL_ECONOMY_SENTINEL, ...FUEL_ECONOMY_SENTINEL_OUTPUT]) expect(observed).not.toContain(value);
    expect(adScript).toHaveLength(scriptCount);
});

test("the Angle Converter appears once on Home, Discover, the Converters category and the sitemap, after Fuel Economy", async ({ page, request }) => {
    await page.goto("/");
    const main = page.getByRole("main");
    await expect(main.locator('a.catalog-card[href^="/tool/"]')).toHaveCount(TOOL_COUNT);
    const card = main.locator(`a.catalog-card[href="${ANGLE_PATH}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.locator("h3")).toHaveText(ANGLE_NAME);
    await expect(card.locator("p")).toHaveText(ANGLE_DESCRIPTION);
    await expect(card).toHaveAttribute("data-category", "converter");

    await page.goto("/discover");
    await expect(page.getByRole("main").locator(`a[href="${ANGLE_PATH}"]`)).toHaveCount(1);

    await page.goto("/category/converter");
    // The dedicated angle-and-arc icon, not the generic fallback.
    await expect(page.getByRole("main").locator(`svg[data-tool-icon="${ANGLE_SLUG}"]`)).toHaveCount(1);
    const link = page.getByRole("main").locator('a[href^="/tool/"]');
    const order = await link.evaluateAll(list => [...new Set(list.map(a => a.getAttribute("href")))]);
    expect(order).toEqual(CONVERTER_PATH);
    expect(order.indexOf(ANGLE_PATH)).toBe(order.indexOf(FUEL_ECONOMY_PATH) + 1);
    await expect(page.getByRole("main")).toContainText("You have a positive, negative or multi-turn angle in degrees, radians, gradians, turns, arcminutes or arcseconds.");
    // The category separates exact rational results from the radian approximation instead of calling every result exact.
    await expect(page.getByRole("main")).toContainText(/radians[^.]*approximate[^.]*except at zero/i);

    const xml = await (await request.get("/sitemap.xml")).text();
    const location = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(location).toHaveLength(SITEMAP_COUNT);
    expect(location.filter(url => url === `https://iworkhere.space${ANGLE_PATH}`)).toHaveLength(1);

    await page.goto(ANGLE_PATH);
    await expect(page.locator("header[data-category] [data-category-cue]")).toHaveText("Converters");
});

test("angle entries, units, results and errors stay local: no address, request, storage or console disclosure", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const sent: string[] = [];
    const diagnostic: string[] = [];
    await page.route("**/*", route => route.request().url().startsWith(baseURL + "/") ? route.continue() : route.fallback());
    page.on("request", request => sent.push(request.url() + " " + (request.postData() ?? "")));
    page.on("console", message => diagnostic.push(message.text()));
    await page.goto(ANGLE_PATH);
    await waitForHydration(page);
    const urls: string[] = [];
    page.on("framenavigated", frame => urls.push(frame.url()));
    await exerciseAngleSentinel(page);
    await page.locator("#angle-reset").click();
    await page.waitForLoadState("networkidle");
    const stored = await page.evaluate(async () => JSON.stringify([
        Object.entries(localStorage), Object.entries(sessionStorage), document.cookie,
        "caches" in window ? await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url))) : [],
    ]));
    for (const observed of [page.url(), ...urls, ...sent, ...diagnostic, stored]) {
        for (const value of [ANGLE_SENTINEL, ...ANGLE_SENTINEL_OUTPUT, ANGLE_REJECTED_SENTINEL, "arcsec", "Approximate result", "precision-unresolved"]) expect(observed, value).not.toContain(value);
    }
    expect(new URL(page.url()).search).toBe("");
    expect(new URL(page.url()).hash).toBe("");
    await page.reload();
    await expect(page.locator("#angle-value")).toHaveValue("");
    await expect(page.locator("#angle-result-value")).toHaveCount(0);
});

test("a query string neither fills nor is rewritten by the Angle Converter", async ({ page }) => {
    await page.goto(`${ANGLE_PATH}?value=-720&from=turn&to=arcsec`);
    await waitForHydration(page);
    await expect(page.locator("#angle-value")).toHaveValue("");
    await expect(page.locator("#angle-from")).toHaveValue("deg");
    await expect(page.locator("#angle-to")).toHaveValue("rad");
    await expect(page.locator("#angle-result-value")).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("?value=-720&from=turn&to=arcsec");
});

test("default-off build renders no advertising on the Angle Converter", async ({ page, request }) => {
    test.skip(lane.adsense, "This scenario runs in a lane where AdSense does not render.");
    const html = await (await request.get(ANGLE_PATH)).text();
    expect(html).not.toContain("adsbygoogle");
    expect(html).not.toContain('id="google-adsense"');
    expect(html).not.toContain("Advertisement");
    await page.goto(ANGLE_PATH);
    await expect(page.locator("ins.adsbygoogle, #google-adsense, aside[aria-label*='advertising area']")).toHaveCount(0);
    expect(await page.evaluate(() => window.adsbygoogle)).toBeUndefined();
});

test("an executed stub AdSense document cannot reach or observe the ad-ineligible Angle Converter", async ({ createIsolatedContext, baseURL }, testInfo) => {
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

    await page.goto(ANGLE_PATH);
    await expect(page.getByRole("heading", { level: 1, name: ANGLE_NAME })).toBeVisible();
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(adScript).toHaveLength(0);

    await page.goto("/tool/length-converter");
    await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
    const eligibleId = await readyDocumentId(page);
    const scriptCount = adScript.length;
    await page.locator('nav[aria-label="Breadcrumb"] a[href="/category/converter"]').press("Enter");
    await expect(page).toHaveURL(/\/category\/converter$/);
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await page.getByRole("main").locator(`a[href="${ANGLE_PATH}"]`).first().press("Enter");
    await expect(page).toHaveURL(new RegExp(`${ANGLE_PATH}$`));
    await expect(page.getByRole("heading", { level: 1, name: ANGLE_NAME })).toBeVisible();
    expect(await readyDocumentId(page)).not.toBe(eligibleId);
    await expect(page.locator(adMarkup)).toHaveCount(0);
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(adScript).toHaveLength(scriptCount);

    const start = sent.length;
    await page.locator("#angle-value").fill(ANGLE_SENTINEL);
    await page.locator("#angle-convert").click();
    await expect(page.locator("#angle-result-value")).toHaveText(`${ANGLE_SENTINEL_OUTPUT[0]} rad`);
    await page.waitForLoadState("networkidle");
    // Re-checked once the network settles: an early absence does not prove the stub cannot act later.
    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
    expect(await page.locator("html").getAttribute("data-test-ad-observed")).toBeNull();
    for (const observed of sent.slice(start)) for (const value of [ANGLE_SENTINEL, ...ANGLE_SENTINEL_OUTPUT]) expect(observed).not.toContain(value);
    expect(adScript).toHaveLength(scriptCount);
});
