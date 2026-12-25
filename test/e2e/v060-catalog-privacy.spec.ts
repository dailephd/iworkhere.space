import type { Page } from "@playwright/test";
import { test, expect } from "./support/fixture";
import { resolveProviderLane } from "./support/providerLane";

/**
 * v0.6.0 B1 catalog, discovery, privacy and advertising-isolation acceptance for Timestamp / Date Converter.
 * The advertising scenario needs the controlled enabled build (E2E_ADS_ENABLED=true and NEXT_PUBLIC_ADSENSE_ENABLED=true
 * for build and runtime); the AdSense script is always fulfilled by a local stub and no live advertising is requested.
 */

const SLUG = "timestamp-date-converter";
const PATH = `/tool/${SLUG}`;
const NAME = "Timestamp / Date Converter";
const DESCRIPTION = "Convert Unix seconds or milliseconds to dates and convert dates with explicit UTC offsets back to timestamps.";
// The complete lane decides each scenario (DEF-28): the stub scenarios need the AdSense-only build; the
// no-advertising checks apply wherever AdSense does not render.
const lane = resolveProviderLane();

/**
 * Waits for the document reached by the latest navigation to be identifiable and usable, then returns its identity.
 * A committed URL precedes DOMContentLoaded (which stamps data-test-document) and hydration; controls filled before
 * hydration are reset by React. Themes enables only after mount, the hydration signal used by the PDF and HEIC specs.
 */
async function readyDocumentId(page: Page): Promise<string | null> {
    await expect(page.locator("html")).toHaveAttribute("data-test-document", /.+/);
    await expect(page.getByRole("button", { name: "Themes", exact: true })).toBeEnabled();
    return page.locator("html").getAttribute("data-test-document");
}
const AGE_SLUG = "age-calculator";
const AGE_PATH = `/tool/${AGE_SLUG}`;
const AGE_NAME = "Age Calculator";
const AGE_DESCRIPTION = "Calculate calendar age, elapsed days and the next birthday from a birth date and reference date.";

test("the canonical tool appears once on Home, Discover, the Time category and the sitemap, with its own metadata", async ({ page, request }) => {
    await page.goto("/");
    const main = page.getByRole("main");
    await expect(main.locator('a.catalog-card[href^="/tool/"]')).toHaveCount(45);
    const card = main.locator(`a.catalog-card[href="${PATH}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.locator("h3")).toHaveText(NAME);
    await expect(card.locator("p")).toHaveText(DESCRIPTION);
    await expect(card).toHaveAttribute("data-category", "time");

    await page.goto("/discover");
    await expect(page.getByRole("main").locator(`a[href="${PATH}"]`)).toHaveCount(1);

    await page.goto("/category/time");
    await expect(page.locator(`svg[data-tool-icon="${SLUG}"]`)).toHaveCount(1);
    const timeLink = page.getByRole("main").locator('a[href^="/tool/"]');
    // B2 appends Age Calculator after the converter; the converter keeps its place.
    expect(await timeLink.evaluateAll(list => [...new Set(list.map(a => a.getAttribute("href")))])).toEqual(["/tool/time-arithmetic", PATH, AGE_PATH]);
    await expect(page.getByRole("main")).toContainText("Add or subtract durations, convert Unix timestamps and dates, and calculate calendar age.");
    await expect(page.getByRole("main")).toContainText("Named time zones and leap seconds are unsupported");
    await expect(page.getByRole("main")).not.toContainText(/Percentage Calculator/);

    const xml = await (await request.get("/sitemap.xml")).text();
    const location = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(location).toHaveLength(64);
    expect(new Set(location).size).toBe(64);
    expect(location.filter(url => url === `https://iworkhere.space${PATH}`)).toHaveLength(1);
    // B3 adds the Percentage Calculator URL exactly once; it is a Math tool, never a Time tool.
    expect(location.filter(url => /percentage-calculator/.test(url))).toEqual(["https://iworkhere.space/tool/percentage-calculator"]);

    const response = await page.goto(PATH);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle("Unix Timestamp and Date Converter - iworkhere");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", DESCRIPTION);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://iworkhere.space${PATH}`);
    await expect(page.locator("header[data-category] [data-category-cue]")).toHaveText("Time Tools");
    // B2 adds the one planned reciprocal link after the unchanged Time Arithmetic link.
    expect(await page.locator("[data-tool-related] a").evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual(["/tool/time-arithmetic", AGE_PATH]);
    for (const heading of ["Convert a Unix timestamp to a date", "Convert a date and offset to a timestamp", "Negative values and millisecond precision", "UTC and browser-local results", "Use now, Copy and the supported range", "Input format and privacy"]) {
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
});

for (const query of ["unix timestamp", "timestamp", "epoch", "milliseconds", "date converter"]) {
    test(`search "${query}" ranks the converter first and opens it`, async ({ page }) => {
        await page.goto("/discover");
        await page.getByLabel("Search", { exact: true }).fill(query);
        const first = page.locator("main .ds-results li a").first();
        await expect(first).toHaveAttribute("href", PATH);
        await first.click();
        await expect(page).toHaveURL(new RegExp(`${PATH}$`));
        await expect(page.getByRole("heading", { level: 1, name: NAME })).toBeVisible();
    });
}

test("the Guide finder asks one Time question and recommends each Time tool", async ({ page }) => {
    for (const [option, target] of [["Add or subtract durations", "/tool/time-arithmetic"], ["Convert Unix timestamps and dates", PATH], ["Calculate an age or birthday", AGE_PATH]] as const) {
        await page.goto("/guide");
        const finder = page.locator("[data-guide-finder]");
        await finder.getByRole("button", { name: "Time", exact: true }).click();
        await expect(finder).toContainText("What time or date task do you need?");
        await expect(finder.locator("[data-guide-choice]")).toHaveCount(3);
        await finder.getByRole("button", { name: option, exact: true }).click();
        if (target === PATH) await expect(finder).toContainText("Converts Unix timestamps and explicitly offset dates, with UTC and browser-local output.");
        if (target === AGE_PATH) await expect(finder).toContainText("Calculates Gregorian calendar age, completed periods and the next birthday from two dates.");
        await finder.locator(`a[href="${target}"]`).click();
        await expect(page).toHaveURL(new RegExp(`${target}$`));
    }
    await page.goto("/guide");
    const finder = page.locator("[data-guide-finder]");
    await finder.getByRole("button", { name: "Math", exact: true }).click();
    // B3: Math now asks one question before recommending a calculator.
    await expect(finder).toContainText("Which calculation do you need?");
    await finder.getByRole("button", { name: "Evaluate an arithmetic expression", exact: true }).click();
    await expect(finder.locator('a[href="/tool/calculator"]')).toBeVisible();
});

const SENTINEL = {
    timestamp: "1234567890.123",
    date: "2031-07-19",
    time: "13:47:29.613",
    offset: "+03:17",
};
// Every conversion output for the sentinels; none of it may leave the page or be stored.
const SENTINEL_OUTPUT = ["2009-02-13T23:31:30.123Z", "1234567890123", "2031-07-19T10:30:29.613Z", "1942223429.613", "1942223429613"];

async function exerciseSentinel(page: Page): Promise<void> {
    await page.locator("#timestamp-input").fill(SENTINEL.timestamp);
    await page.locator("#timestamp-convert").click();
    await expect(page.locator("#timestamp-result-utc")).toHaveText(SENTINEL_OUTPUT[0]);
    await page.getByRole("button", { name: "Copy UTC / ISO 8601", exact: true }).click();
    await page.locator("#timestamp-mode").selectOption("date-to-timestamp");
    await page.locator("#timestamp-date").fill(SENTINEL.date);
    await page.locator("#timestamp-time").fill(SENTINEL.time);
    await page.locator("#timestamp-offset").fill(SENTINEL.offset);
    await page.locator("#timestamp-offset").press("Enter");
    await expect(page.locator("#timestamp-result-seconds")).toHaveText("1942223429.613");
    await page.locator("#timestamp-offset").fill("+99:00");
    await page.locator("#timestamp-convert").click();
    await expect(page.locator("[data-tool-ui] [role=alert]").filter({ hasText: /\S/ })).toHaveCount(1);
}

test("entries, results and errors stay local: no address, request, storage or console disclosure", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const sent: string[] = [];
    const diagnostic: string[] = [];
    await page.route("**/*", route => route.request().url().startsWith(baseURL + "/") ? route.continue() : route.fallback());
    page.on("request", request => sent.push(request.url() + " " + (request.postData() ?? "")));
    page.on("console", message => diagnostic.push(message.text()));
    await page.goto(PATH);
    const urls: string[] = [];
    page.on("framenavigated", frame => urls.push(frame.url()));
    await exerciseSentinel(page);
    await page.locator("#timestamp-reset").click();
    await page.waitForLoadState("networkidle");
    const stored = await page.evaluate(async () => JSON.stringify([
        Object.entries(localStorage), Object.entries(sessionStorage), document.cookie,
        "caches" in window ? await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url))) : [],
    ]));
    const leaked = [...Object.values(SENTINEL), ...SENTINEL_OUTPUT];
    for (const observed of [page.url(), ...urls, ...sent, ...diagnostic, stored]) {
        for (const value of leaked) expect(observed, value).not.toContain(value);
    }
    expect(new URL(page.url()).search).toBe("");
    expect(new URL(page.url()).hash).toBe("");
    await page.reload();
    await expect(page.locator("#timestamp-input")).toHaveValue("");
    await expect(page.locator("#timestamp-result-utc")).toHaveCount(0);
});

test("default-off build renders no advertising on the converter", async ({ page, request }) => {
    test.skip(lane.adsense, "This scenario runs in a lane where AdSense does not render.");
    const html = await (await request.get(PATH)).text();
    expect(html).not.toContain("adsbygoogle");
    expect(html).not.toContain('id="google-adsense"');
    expect(html).not.toContain("Advertisement");
    await page.goto(PATH);
    await expect(page.locator("ins.adsbygoogle, #google-adsense, aside[aria-label*='advertising area']")).toHaveCount(0);
    expect(await page.evaluate(() => window.adsbygoogle)).toBeUndefined();
});

test("an executed stub AdSense document cannot reach or observe the ad-ineligible converter", async ({ createIsolatedContext, baseURL }, testInfo) => {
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
    try {
        const page = await context.newPage();

        // Direct load: no ad markup, no ad script.
        await page.goto(PATH);
        await expect(page.getByRole("heading", { level: 1, name: NAME })).toBeVisible();
        await expect(page.locator(adMarkup)).toHaveCount(0);
        expect(adScript).toHaveLength(0);

        // From an eligible tool whose stub executed, reach the converter only through a fresh document.
        await page.goto("/tool/time-arithmetic");
        await expect(page.locator("ins.adsbygoogle")).toHaveCount(2);
        await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
        const eligibleId = await readyDocumentId(page);
        const scriptCount = adScript.length;
        // Leaving the advertising document for the ad-free Time category must start a fresh document.
        await page.locator('nav[aria-label="Breadcrumb"] a[href="/category/time"]').press("Enter");
        await expect(page).toHaveURL(/\/category\/time$/);
        const categoryId = await readyDocumentId(page);
        expect(categoryId).toBeTruthy();
        expect(categoryId).not.toBe(eligibleId);
        await expect(page.locator(adMarkup)).toHaveCount(0);
        expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
        await page.getByRole("main").locator(`a[href="${PATH}"]`).first().press("Enter");
        await expect(page).toHaveURL(new RegExp(`${PATH}$`));
        await expect(page.getByRole("heading", { level: 1, name: NAME })).toBeVisible();
        const protectedId = await readyDocumentId(page);
        expect(protectedId).toBeTruthy();
        expect(protectedId).not.toBe(eligibleId);
        await expect(page.locator(adMarkup)).toHaveCount(0);
        expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
        expect(adScript).toHaveLength(scriptCount);

        const start = sent.length;
        await page.locator("#timestamp-input").fill(SENTINEL.timestamp);
        await page.locator("#timestamp-convert").click();
        await expect(page.locator("#timestamp-result-utc")).toHaveText(SENTINEL_OUTPUT[0]);
        expect(await page.locator("html").getAttribute("data-test-ad-observed")).toBeNull();
        await page.waitForLoadState("networkidle");
        // Re-checked once the network settles: an early absence does not prove the stub cannot act later.
        expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
        expect(await page.locator("html").getAttribute("data-test-ad-observed")).toBeNull();
        for (const observed of sent.slice(start)) for (const value of [SENTINEL.timestamp, ...SENTINEL_OUTPUT]) expect(observed).not.toContain(value);
        expect(adScript).toHaveLength(scriptCount);
    } finally {
        await context.close();
    }
});

/* ---------- v0.6.0 B2: Age Calculator catalog, discovery, privacy and advertising isolation ---------- */

test("Age Calculator appears once on Home, Discover, the Time category and the sitemap, with its own metadata and guide", async ({ page, request }) => {
    await page.goto("/");
    const card = page.getByRole("main").locator(`a.catalog-card[href="${AGE_PATH}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.locator("h3")).toHaveText(AGE_NAME);
    await expect(card.locator("p")).toHaveText(AGE_DESCRIPTION);
    await expect(card).toHaveAttribute("data-category", "time");

    await page.goto("/discover");
    await expect(page.getByRole("main").locator(`a[href="${AGE_PATH}"]`)).toHaveCount(1);

    await page.goto("/category/time");
    await expect(page.getByRole("main").locator(`a[href="${AGE_PATH}"]`)).toHaveCount(1);
    // The category card carries the dedicated icon, not the generic fallback.
    await expect(page.locator(`a[href="${AGE_PATH}"] svg[data-tool-icon="${AGE_SLUG}"]`)).toHaveCount(1);
    await expect(page.getByRole("main")).toContainText("Calculate calendar age and the next birthday on a chosen reference date.");
    await expect(page.getByRole("main")).toContainText("Age uses Gregorian calendar dates and the stated leap-day convention.");

    const xml = await (await request.get("/sitemap.xml")).text();
    const location = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(location.filter(url => url === `https://iworkhere.space${AGE_PATH}`)).toHaveLength(1);

    const response = await page.goto(AGE_PATH);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle("Age Calculator by Birth Date - iworkhere");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", AGE_DESCRIPTION);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://iworkhere.space${AGE_PATH}`);
    await expect(page.locator("header[data-category] [data-category-cue]")).toHaveText("Time Tools");
    expect(await page.locator("[data-tool-related] a").evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual([PATH, "/tool/time-arithmetic"]);
    for (const heading of ["Date of birth and the Age on date", "Years, months and days", "Month ends and February 29", "Completed weeks and elapsed days", "Next birthday and countdown", "Supported dates and validation", "Copy summary, privacy and limits"]) {
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }
});

test("the converter's related link opens Age Calculator", async ({ page }) => {
    await page.goto(PATH);
    await page.locator(`[data-tool-related] a[href="${AGE_PATH}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${AGE_PATH}$`));
    await expect(page.getByRole("heading", { level: 1, name: AGE_NAME })).toBeVisible();
});

for (const query of ["age calculator", "birth date", "birthday", "calendar age"]) {
    test(`search "${query}" ranks Age Calculator first and opens it`, async ({ page }) => {
        await page.goto("/discover");
        await page.getByLabel("Search", { exact: true }).fill(query);
        const first = page.locator("main .ds-results li a").first();
        await expect(first).toHaveAttribute("href", AGE_PATH);
        await first.click();
        await expect(page).toHaveURL(new RegExp(`${AGE_PATH}$`));
        await expect(page.getByRole("heading", { level: 1, name: AGE_NAME })).toBeVisible();
    });
}

const AGE_SENTINEL = { birth: "1937-08-23", reference: "2031-05-17" };
// The sentinel's derived next birthday; neither the entries nor this result may leave the page or be stored.
const AGE_SENTINEL_OUTPUT = ["2031-08-23"];

test("age entries, results and errors stay local: no address, request, storage or console disclosure", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const sent: string[] = [];
    const diagnostic: string[] = [];
    await page.route("**/*", route => route.request().url().startsWith(baseURL + "/") ? route.continue() : route.fallback());
    page.on("request", request => sent.push(request.url() + " " + (request.postData() ?? "")));
    page.on("console", message => diagnostic.push(message.text()));
    await page.goto(AGE_PATH);
    const urls: string[] = [];
    page.on("framenavigated", frame => urls.push(frame.url()));
    await page.locator("#age-birth-date").fill(AGE_SENTINEL.birth);
    await page.locator("#age-reference-date").fill(AGE_SENTINEL.reference);
    await page.locator("#age-calculate").click();
    await expect(page.locator("#age-result-years")).toHaveText("93");
    await expect(page.locator("#age-result-months")).toHaveText("8");
    await expect(page.locator("#age-result-days")).toHaveText("24");
    await expect(page.locator("#age-result-next-birthday")).toContainText(AGE_SENTINEL_OUTPUT[0]);
    await expect(page.locator("#age-result-days-until-birthday")).toContainText("98");
    await page.locator("#age-copy-summary").click();
    await expect(page.getByText("Summary copied to the clipboard.")).toBeVisible();
    await page.locator("#age-reference-date").fill("1937-08-22");
    await page.locator("#age-calculate").click();
    await expect(page.locator("#age-reference-date-error")).toHaveText("The Age on date must be the same as or later than the date of birth.");
    await page.locator("#age-reset").click();
    await expect(page.locator("#age-birth-date")).toBeFocused();
    await page.waitForLoadState("networkidle");
    const stored = await page.evaluate(async () => JSON.stringify([
        Object.entries(localStorage), Object.entries(sessionStorage), document.cookie,
        "caches" in window ? await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url))) : [],
        "indexedDB" in window && "databases" in indexedDB ? (await indexedDB.databases()).map(database => database.name) : [],
    ]));
    const leaked = [...Object.values(AGE_SENTINEL), ...AGE_SENTINEL_OUTPUT, "1937-08-22"];
    for (const observed of [page.url(), ...urls, ...sent, ...diagnostic, stored]) {
        for (const value of leaked) expect(observed, value).not.toContain(value);
    }
    expect(new URL(page.url()).search).toBe("");
    expect(new URL(page.url()).hash).toBe("");
    await page.reload();
    await expect(page.locator("#age-birth-date")).toHaveValue("");
    await expect(page.locator("#age-result-years")).toHaveCount(0);
});

test("default-off build renders no advertising on Age Calculator", async ({ page, request }) => {
    test.skip(lane.adsense, "This scenario runs in a lane where AdSense does not render.");
    const html = await (await request.get(AGE_PATH)).text();
    expect(html).not.toContain("adsbygoogle");
    expect(html).not.toContain('id="google-adsense"');
    expect(html).not.toContain("Advertisement");
    await page.goto(AGE_PATH);
    await expect(page.locator("ins.adsbygoogle, #google-adsense, aside[aria-label*='advertising area']")).toHaveCount(0);
    expect(await page.evaluate(() => window.adsbygoogle)).toBeUndefined();
});

test("an executed stub AdSense document cannot reach or observe the ad-ineligible Age Calculator", async ({ createIsolatedContext, baseURL }, testInfo) => {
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
    try {
        const page = await context.newPage();

        // Direct load: no ad markup, no ad script.
        await page.goto(AGE_PATH);
        await expect(page.getByRole("heading", { level: 1, name: AGE_NAME })).toBeVisible();
        await expect(page.locator(adMarkup)).toHaveCount(0);
        expect(adScript).toHaveLength(0);

        // From an eligible tool whose stub executed, reach Age Calculator only through fresh documents.
        await page.goto("/tool/time-arithmetic");
        await expect(page.locator("ins.adsbygoogle")).toHaveCount(2);
        await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
        const eligibleId = await readyDocumentId(page);
        const scriptCount = adScript.length;
        await page.locator('nav[aria-label="Breadcrumb"] a[href="/category/time"]').press("Enter");
        await expect(page).toHaveURL(/\/category\/time$/);
        const categoryId = await readyDocumentId(page);
        expect(categoryId).toBeTruthy();
        expect(categoryId).not.toBe(eligibleId);
        await expect(page.locator(adMarkup)).toHaveCount(0);
        await page.getByRole("main").locator(`a[href="${AGE_PATH}"]`).first().press("Enter");
        await expect(page).toHaveURL(new RegExp(`${AGE_PATH}$`));
        await expect(page.getByRole("heading", { level: 1, name: AGE_NAME })).toBeVisible();
        const protectedId = await readyDocumentId(page);
        expect(protectedId).toBeTruthy();
        expect(protectedId).not.toBe(eligibleId);
        await expect(page.locator(adMarkup)).toHaveCount(0);
        expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
        expect(adScript).toHaveLength(scriptCount);

        const start = sent.length;
        await page.locator("#age-birth-date").fill(AGE_SENTINEL.birth);
        await page.locator("#age-reference-date").fill(AGE_SENTINEL.reference);
        await page.locator("#age-calculate").click();
        await expect(page.locator("#age-result-years")).toHaveText("93");
        expect(await page.locator("html").getAttribute("data-test-ad-observed")).toBeNull();
        await page.waitForLoadState("networkidle");
        // Re-checked once the network settles: an early absence does not prove the stub cannot act later.
        expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
        expect(await page.locator("html").getAttribute("data-test-ad-observed")).toBeNull();
        for (const observed of sent.slice(start)) for (const value of [...Object.values(AGE_SENTINEL), ...AGE_SENTINEL_OUTPUT]) expect(observed).not.toContain(value);
        expect(adScript).toHaveLength(scriptCount);
    } finally {
        await context.close();
    }
});

/* ---------- v0.6.0 B3: Percentage Calculator catalog, discovery, privacy and advertising isolation ---------- */

const PERCENT_SLUG = "percentage-calculator";
const PERCENT_PATH = `/tool/${PERCENT_SLUG}`;
const PERCENT_NAME = "Percentage Calculator";
const PERCENT_DESCRIPTION = "Calculate percentages, percentage change, increases, decreases and percentage differences.";

test("Percentage Calculator appears once on Home, Discover, the Math category and the sitemap, with its own metadata and guide", async ({ page, request }) => {
    await page.goto("/");
    const card = page.getByRole("main").locator(`a.catalog-card[href="${PERCENT_PATH}"]`);
    await expect(card).toHaveCount(1);
    await expect(card.locator("h3")).toHaveText(PERCENT_NAME);
    await expect(card.locator("p")).toHaveText(PERCENT_DESCRIPTION);
    await expect(card).toHaveAttribute("data-category", "math");

    await page.goto("/discover");
    await expect(page.getByRole("main").locator(`a[href="${PERCENT_PATH}"]`)).toHaveCount(1);

    await page.goto("/category/math");
    const mathLink = page.getByRole("main").locator('a[href^="/tool/"]');
    expect(await mathLink.evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual(["/tool/calculator", PERCENT_PATH]);
    // The category card carries the dedicated percent icon, not the generic fallback.
    await expect(page.locator(`a[href="${PERCENT_PATH}"] svg[data-tool-icon="${PERCENT_SLUG}"]`)).toHaveCount(1);
    await expect(page.getByRole("main")).toContainText("Evaluate arithmetic expressions and calculate percentages.");
    await expect(page.getByRole("main")).toContainText("Find a percentage, compare two values or apply an increase or decrease.");
    await expect(page.getByRole("main")).toContainText("Neither tool solves symbolic equations or handles unlimited precision");

    const xml = await (await request.get("/sitemap.xml")).text();
    const location = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(location.filter(url => url === `https://iworkhere.space${PERCENT_PATH}`)).toHaveLength(1);

    const response = await page.goto(PERCENT_PATH);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle("Percentage Calculator - iworkhere");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", PERCENT_DESCRIPTION);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://iworkhere.space${PERCENT_PATH}`);
    await expect(page.locator("header[data-category] [data-category-cue]")).toHaveText("Math Tools");
    expect(await page.locator("[data-tool-related] a").evaluateAll(list => list.map(a => a.getAttribute("href")))).toEqual(["/tool/calculator"]);
    for (const heading of ["Five calculation types", "Difference versus change", "Negative values, zero and decreases beyond 100%", "Exact arithmetic and rounding", "Input format and limits", "Copy, Reset and privacy"]) {
        await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    }

    // The general Calculator's related links are unchanged by B3.
    await page.goto("/tool/calculator");
    await expect(page.locator(`[data-tool-related] a[href="${PERCENT_PATH}"]`)).toHaveCount(0);
});

test("the Guide finder asks one Math question and recommends each Math tool", async ({ page }) => {
    for (const [option, target] of [["Evaluate an arithmetic expression", "/tool/calculator"], ["Calculate percentages", PERCENT_PATH]] as const) {
        await page.goto("/guide");
        const finder = page.locator("[data-guide-finder]");
        await finder.getByRole("button", { name: "Math", exact: true }).click();
        await expect(finder).toContainText("Which calculation do you need?");
        await expect(finder.locator("[data-guide-choice]")).toHaveCount(2);
        await finder.getByRole("button", { name: option, exact: true }).click();
        if (target === PERCENT_PATH) await expect(finder).toContainText(/percentage.*change/);
        await finder.locator(`a[href="${target}"]`).click();
        await expect(page).toHaveURL(new RegExp(`${target}$`));
    }
});

for (const query of ["percentage", "percent", "percentage difference", "percentage change", "discount"]) {
    test(`search "${query}" ranks Percentage Calculator first and opens it`, async ({ page }) => {
        await page.goto("/discover");
        await page.getByLabel("Search", { exact: true }).fill(query);
        const first = page.locator("main .ds-results li a").first();
        await expect(first).toHaveAttribute("href", PERCENT_PATH);
        await first.click();
        await expect(page).toHaveURL(new RegExp(`${PERCENT_PATH}$`));
        await expect(page.getByRole("heading", { level: 1, name: PERCENT_NAME })).toBeVisible();
    });
}

const PERCENT_SENTINEL = { a: "7319.4628", b: "8841.0373", invalid: "7319,4628" };
// The sentinel's exact result (validation/percentage-sentinel-values.txt); neither entries nor result may leave the page.
const PERCENT_SENTINEL_OUTPUT = ["20.788062479121"];

test("percentage entries, results and errors stay local: no address, request, storage or console disclosure", async ({ page, context, baseURL }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const sent: string[] = [];
    const diagnostic: string[] = [];
    await page.route("**/*", route => route.request().url().startsWith(baseURL + "/") ? route.continue() : route.fallback());
    page.on("request", request => sent.push(request.url() + " " + (request.postData() ?? "")));
    page.on("console", message => diagnostic.push(message.text()));
    await page.goto(PERCENT_PATH);
    const urls: string[] = [];
    page.on("framenavigated", frame => urls.push(frame.url()));
    await page.locator("#percentage-mode").selectOption("percent-change");
    await page.locator("#percentage-a").fill(PERCENT_SENTINEL.a);
    await page.locator("#percentage-b").fill(PERCENT_SENTINEL.b);
    await page.locator("#percentage-calculate").click();
    await expect(page.locator("#percentage-result-value")).toHaveText(`${PERCENT_SENTINEL_OUTPUT[0]}%`);
    await expect(page.locator("#percentage-result-comparison")).toHaveText("Increase");
    await expect(page.locator("#percentage-rounded-notice")).toHaveText("Rounded to 12 decimal places");
    await page.locator("#percentage-copy").click();
    await expect(page.getByText("Result copied to the clipboard.")).toBeVisible();
    await page.locator("#percentage-a").fill(PERCENT_SENTINEL.invalid);
    await page.locator("#percentage-calculate").click();
    await expect(page.locator("#percentage-a-error")).toHaveText("Enter a plain decimal number, such as 15, -2.5 or .75, without commas, spaces, exponents or a % sign.");
    await page.locator("#percentage-reset").click();
    await expect(page.locator("#percentage-a")).toBeFocused();
    await page.waitForLoadState("networkidle");
    const stored = await page.evaluate(async () => JSON.stringify([
        Object.entries(localStorage), Object.entries(sessionStorage), document.cookie,
        "caches" in window ? await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => request.url))) : [],
        "indexedDB" in window && "databases" in indexedDB ? (await indexedDB.databases()).map(database => database.name) : [],
    ]));
    const leaked = [...Object.values(PERCENT_SENTINEL), ...PERCENT_SENTINEL_OUTPUT, "percent-change"];
    for (const observed of [page.url(), ...urls, ...sent, ...diagnostic, stored]) {
        for (const value of leaked) expect(observed, value).not.toContain(value);
    }
    expect(new URL(page.url()).search).toBe("");
    expect(new URL(page.url()).hash).toBe("");
    await page.reload();
    await expect(page.locator("#percentage-mode")).toHaveValue("percent-of");
    await expect(page.locator("#percentage-a")).toHaveValue("");
    await expect(page.locator("#percentage-result-value")).toHaveCount(0);
});

test("default-off build renders no advertising on Percentage Calculator", async ({ page, request }) => {
    test.skip(lane.adsense, "This scenario runs in a lane where AdSense does not render.");
    const html = await (await request.get(PERCENT_PATH)).text();
    expect(html).not.toContain("adsbygoogle");
    expect(html).not.toContain('id="google-adsense"');
    expect(html).not.toContain("Advertisement");
    await page.goto(PERCENT_PATH);
    await expect(page.locator("ins.adsbygoogle, #google-adsense, aside[aria-label*='advertising area']")).toHaveCount(0);
    expect(await page.evaluate(() => window.adsbygoogle)).toBeUndefined();
});

test("an executed stub AdSense document cannot reach or observe the ad-ineligible Percentage Calculator", async ({ createIsolatedContext, baseURL }, testInfo) => {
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
    try {
        const page = await context.newPage();

        // Direct load: no ad markup, no ad script.
        await page.goto(PERCENT_PATH);
        await expect(page.getByRole("heading", { level: 1, name: PERCENT_NAME })).toBeVisible();
        await expect(page.locator(adMarkup)).toHaveCount(0);
        expect(adScript).toHaveLength(0);

        // From the eligible general Calculator whose stub executed, reach Percentage Calculator only through fresh documents.
        await page.goto("/tool/calculator");
        await expect(page.locator("ins.adsbygoogle")).toHaveCount(2);
        await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
        const eligibleId = await readyDocumentId(page);
        const scriptCount = adScript.length;
        await page.locator('nav[aria-label="Breadcrumb"] a[href="/category/math"]').press("Enter");
        await expect(page).toHaveURL(/\/category\/math$/);
        const categoryId = await readyDocumentId(page);
        expect(categoryId).toBeTruthy();
        expect(categoryId).not.toBe(eligibleId);
        await expect(page.locator(adMarkup)).toHaveCount(0);
        await page.getByRole("main").locator(`a[href="${PERCENT_PATH}"]`).first().press("Enter");
        await expect(page).toHaveURL(new RegExp(`${PERCENT_PATH}$`));
        await expect(page.getByRole("heading", { level: 1, name: PERCENT_NAME })).toBeVisible();
        const protectedId = await readyDocumentId(page);
        expect(protectedId).toBeTruthy();
        expect(protectedId).not.toBe(eligibleId);
        await expect(page.locator(adMarkup)).toHaveCount(0);
        expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
        expect(adScript).toHaveLength(scriptCount);

        const start = sent.length;
        await page.locator("#percentage-mode").selectOption("percent-change");
        await page.locator("#percentage-a").fill(PERCENT_SENTINEL.a);
        await page.locator("#percentage-b").fill(PERCENT_SENTINEL.b);
        await page.locator("#percentage-calculate").click();
        await expect(page.locator("#percentage-result-value")).toHaveText(`${PERCENT_SENTINEL_OUTPUT[0]}%`);
        expect(await page.locator("html").getAttribute("data-test-ad-observed")).toBeNull();
        await page.waitForLoadState("networkidle");
        // Re-checked once the network settles: an early absence does not prove the stub cannot act later.
        expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
        expect(await page.locator("html").getAttribute("data-test-ad-observed")).toBeNull();
        for (const observed of sent.slice(start)) for (const value of [PERCENT_SENTINEL.a, PERCENT_SENTINEL.b, ...PERCENT_SENTINEL_OUTPUT]) expect(observed).not.toContain(value);
        expect(adScript).toHaveLength(scriptCount);
    } finally {
        await context.close();
    }
});