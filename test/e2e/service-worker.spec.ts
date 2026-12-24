import { test, expect, type CreateIsolatedContext } from "./support/fixture";
import type { APIRequestContext, Page, TestInfo } from "@playwright/test";
import path from "node:path";

const STATIC_PREFIX_LIST = ["/_next/static/", "/vendor/pdfjs/6.4.299/", "/vendor/qpdf/12.4.2/", "/examples/v0.4.3/", "/examples/v0.4.4/"];
const INSTALL_RECORD = "/__offline/install-record";

// v0.6.1 M4 (DEF-04): each build serves a worker naming its own offline generation, which scopes its cache.
async function generationOf(request: APIRequestContext): Promise<string> {
    const source = await (await request.get("/sw.js")).text();
    const generation = /^var GENERATION = "([0-9a-f]{32})";/.exec(source)?.[1];
    expect(generation, "served worker names its generation").toBeDefined();
    return generation!;
}

async function cacheNameOf(request: APIRequestContext): Promise<string> {
    return `iworkhere-shell-g1-${await generationOf(request)}`;
}

// The worker never claims open pages: the page that installs it stays uncontrolled until it navigates.
async function waitForControl(page: Page) {
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

async function cachedKeyList(page: Page, name: string): Promise<string[]> {
    return page.evaluate(async cacheName => {
        if (!(await caches.has(cacheName))) return [];
        const cache = await caches.open(cacheName);
        return (await cache.keys()).map(request => {
            const url = new URL(request.url);
            return url.pathname + url.search;
        });
    }, name);
}

// A separate context keeps deliberate 404 and offline resource failures out of
// the default fixture's zero-error contract; each test asserts explicitly.
async function openPlainContext(createIsolatedContext: CreateIsolatedContext, testInfo: TestInfo) {
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
    return { context, page: await context.newPage() };
}

test("production registers the served generation-specific worker without taking over the open page", async ({ page, request }) => {
    const response = await request.get("/sw.js");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/^application\/javascript/);
    expect(response.headers()["cache-control"]).toBe("no-cache");
    const generation = await generationOf(request);
    expect(await (await request.get("/sw.js")).text()).toBe(await response.text());

    const document = await page.goto("/");
    expect(document!.headers()["x-offline-generation"]).toBe(generation);
    const registration = await page.evaluate(async () => {
        const ready = await navigator.serviceWorker.ready;
        return { scope: ready.scope, script: ready.active?.scriptURL, controlled: Boolean(navigator.serviceWorker.controller) };
    });
    const pageOrigin = new URL(page.url()).origin;
    expect(registration.scope).toBe(`${pageOrigin}/`);
    expect(registration.script).toBe(`${pageOrigin}/sw.js`);
    expect(registration.controlled, "the installing page is never claimed").toBe(false);
    // Installation stores only the verified shell and its install record.
    expect((await cachedKeyList(page, `iworkhere-shell-g1-${generation}`)).sort()).toEqual(["/", INSTALL_RECORD, "/discover"]);
    expect(await page.evaluate(() => caches.keys())).toEqual([`iworkhere-shell-g1-${generation}`]);
});

test("caches only clean HTML pages and allowlisted assets in the generation cache", async ({ createIsolatedContext, request }, testInfo) => {
    const cacheName = await cacheNameOf(request);
    const { page } = await openPlainContext(createIsolatedContext, testInfo);
    await page.goto("/");
    await waitForControl(page);

    // Excluded classes issued through the controlling worker.
    await page.evaluate(async () => {
        const excludedList: Array<[string, RequestInit?]> = [
            ["/api/health"],
            ["/robots.txt"],
            ["/sitemap.xml"],
            ["/ads.txt"],
            ["/manifest.webmanifest"],
            ["/sw.js"],
            ["/tool/json-formatter", { headers: { RSC: "1" } }],
            ["/tool/json-formatter", { headers: { "Next-Router-Prefetch": "1" } }],
            ["/tool/json-formatter", { headers: { "Next-Router-Segment-Prefetch": "/_tree" } }],
            ["/tool/json-formatter?_rsc=abc123"],
            ["/_next/data/build/tool/json-formatter.json"],
            ["/licenses/heic-to-LICENSE.txt"],
        ];
        for (const [url, init] of excludedList) await fetch(url, init).catch(() => undefined);
    });

    await page.goto("/tool/json-formatter");
    await page.goto("/tool/calculator?expr=2%2B2");
    await page.goto("/__sw-missing-route");
    // A trailing slash redirects; only the final clean page may be stored.
    await page.goto("/privacy/");
    await expect(page).toHaveURL(/\/privacy$/);
    await expect.poll(() => cachedKeyList(page, cacheName)).toContain("/privacy");

    const keyList = await cachedKeyList(page, cacheName);
    const htmlPathList = ["/", "/discover", "/tool/json-formatter", "/privacy", INSTALL_RECORD];
    for (const key of keyList) {
        const allowed = htmlPathList.includes(key) || STATIC_PREFIX_LIST.some(prefix => key.startsWith(prefix));
        expect(allowed, `unexpected cache entry ${key}`).toBe(true);
        expect(key, "query-bearing entries are never cached").not.toContain("?");
    }
    for (const key of ["/tool/json-formatter", "/privacy"]) expect(keyList).toContain(key);
    expect(keyList.some(key => key.startsWith("/_next/static/"))).toBe(true);
    for (const excluded of ["/api/health", "/robots.txt", "/sitemap.xml", "/ads.txt", "/manifest.webmanifest", "/sw.js", "/_next/data", "/licenses/", "/tool/calculator", "/__sw-missing-route", "/privacy/"]) {
        expect(keyList.some(key => key.startsWith(excluded)), `${excluded} must not be cached`).toBe(false);
    }
    expect(keyList.some(key => key.includes("adsbygoogle") || key.includes("googlesyndication"))).toBe(false);
});

test("online navigation stays fresh and replaces the cached page", async ({ page, request }) => {
    const cacheName = await cacheNameOf(request);
    await page.goto("/");
    await waitForControl(page);
    await page.goto("/privacy");
    await expect.poll(() => cachedKeyList(page, cacheName)).toContain("/privacy");
    await page.evaluate(async name => {
        const cache = await caches.open(name);
        await cache.put("/privacy", new Response("<!doctype html><title>Stale privacy copy</title>", { headers: { "content-type": "text/html; charset=utf-8" } }));
    }, cacheName);

    await page.goto("/privacy");
    await expect(page).toHaveTitle("Privacy Policy - iworkhere");
    await expect(page.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeVisible();
    await expect.poll(() => page.evaluate(async name => {
        const cache = await caches.open(name);
        return (await (await cache.match("/privacy"))!.text()).includes("Stale privacy copy");
    }, cacheName)).toBe(false);
});

test("offline serves only the previously cached same page and otherwise reports unavailability", async ({ createIsolatedContext, request }, testInfo) => {
    const cacheName = await cacheNameOf(request);
    const { context, page } = await openPlainContext(createIsolatedContext, testInfo);
    try {
        await page.goto("/");
        await waitForControl(page);
        await page.goto("/privacy");
        await expect.poll(() => cachedKeyList(page, cacheName)).toContain("/privacy");

        await context.setOffline(true);
        const replayed = await page.goto("/privacy");
        await expect(page).toHaveTitle("Privacy Policy - iworkhere");
        await expect(page.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeVisible();
        // The replayed body arrives with the policy whose nonce it carries.
        const policyNonce = /'nonce-([^']+)'/.exec(replayed!.headers()["content-security-policy"] ?? "")?.[1];
        expect(policyNonce).toBeDefined();
        expect(await replayed!.text()).toContain(` nonce="${policyNonce}"`);

        const unwarmed = await page.goto("/about");
        expect(unwarmed!.status()).toBe(503);
        expect(await unwarmed!.text()).toContain("not available offline");
        expect(page.url()).toMatch(/\/about$/);
        await expect(page).not.toHaveTitle(/Privacy Policy/);

        expect(await cachedKeyList(page, cacheName)).not.toContain("/about");

        // Query-bearing navigations are network only, so offline they fail.
        await expect(page.goto("/tool/calculator?expr=1%2B1")).rejects.toThrow();
    } finally {
        await context.setOffline(false);
        await context.close();
    }
});

test("activation retires legacy owned caches and keeps unrelated cache names", async ({ page, request }) => {
    const cacheName = await cacheNameOf(request);
    // A plain text route registers no worker, so the stale caches exist before
    // the first install and activation of the current worker.
    await page.goto("/robots.txt");
    await page.evaluate(async () => {
        for (const name of ["app-shell-v1", "iworkhere-shell-v0.4.3", "iworkhere-shell-v0.4.4", "unrelated-cache-v1", "other-app-shell-v1"]) {
            const cache = await caches.open(name);
            await cache.put("/synthetic", new Response("synthetic"));
        }
    });
    await page.goto("/");
    await waitForControl(page);
    await expect.poll(() => page.evaluate(() => caches.keys().then(list => list.sort()))).toEqual([cacheName, "other-app-shell-v1", "unrelated-cache-v1"].sort());
});

test("worker bootstrap exception preserves warmed HEIC operation offline", async ({ page, context }) => {
    await page.goto("/tool/heic-converter");
    // Operations begin under the controlling worker, which arrives with the next navigation.
    await waitForControl(page);
    const fixture = path.resolve("test/fixtures/images/heic-source.heic");
    await page.getByLabel("Choose HEIC image").setInputFiles(fixture);
    await expect(page.getByAltText("Selected HEIC source preview")).toBeVisible();
    await page.getByRole("button", { name: "Convert image", exact: true }).click();
    await expect(page.getByAltText("Converted image preview")).toBeVisible();
    await context.setOffline(true);
    try {
        await page.getByRole("button", { name: "Reset", exact: true }).click();
        await page.getByLabel("Choose HEIC image").setInputFiles(fixture);
        await expect(page.getByAltText("Selected HEIC source preview")).toBeVisible();
        await page.getByRole("button", { name: "Convert image", exact: true }).click();
        await expect(page.getByAltText("Converted image preview")).toBeVisible();
    } finally { await context.setOffline(false); }
});
