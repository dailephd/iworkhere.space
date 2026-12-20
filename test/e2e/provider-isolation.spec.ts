import http from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, test as rawTest, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { ADSENSE_SCRIPT, TINYADZ_SCRIPT } from "../../src/module/ad/config";
import { expect, test } from "./support/fixture";
import { waitForHydration } from "./support/hydration";
import { BOUNDARY_HEADER, CANARY_HOST, boundaryLaunchProxy, readBoundaryAttempts, requireNetworkBoundary, startDenyProxy, type DenyProxy } from "./support/networkBoundary";
import { classifyProviderUrl, controlledProviderRequests, createProviderIsolation, installProviderIsolation, laneDoubles, unexpectedProviderRequests } from "./support/providerIsolation";
import { expectedServedIdentity, readServedIdentity, resolveProviderLane, servedIdentityMismatch, type ProviderLane, type ProviderLaneId, type VariableMap } from "./support/providerLane";
import { TURNSTILE_WIDGET_SCRIPT } from "./support/turnstileWidget";
import { AD_INELIGIBLE_TOOL_SLUG, EXPECTED_COUNT, PUBLIC_PATH, TOOL_SLUG } from "../acceptance/inventory";

/*
 * v0.6.1 M2-R2 (DEF-28): executable negative and positive controls for the E2E provider isolation
 * boundary (test/e2e/support/{networkBoundary,providerIsolation,providerLane,fixture}.ts).
 *
 * Every destination here is synthetic and local. Controls that exercise the network layer run in a
 * dedicated Chromium that uses the same launch construction as playwright.config.ts but its own
 * deny proxy, and that additionally resolves every host name except the loopback sentinel to
 * NOTFOUND. The sentinel host name resolves to a loopback server, so the only thing that stops a
 * request to it in the boundary browser is the boundary itself; a browser without the boundary but
 * with the same resolver rules proves the sentinel would otherwise be reached.
 */

const SENTINEL_HOST = "m2r2-sentinel.test";
// Exclusions are checked before mappings, so loopback literals (proxy, sentinel origin) still resolve.
const RESOLVER_RULES = `--host-resolver-rules=MAP ${SENTINEL_HOST} 127.0.0.1,MAP * ~NOTFOUND,EXCLUDE 127.0.0.1,EXCLUDE localhost`;
const UNSUPPORTED = {
    adsenseClient: "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-0000000000000000",
    adsenseFrame: "https://googleads.g.doubleclick.net/pagead/ads?client=synthetic",
    adsenseQuality: "https://ep1.adtrafficquality.google/getconfig/sodar?sv=synthetic",
    tinyAdzApi: "https://cdn.apitiny.net/api/gsc?siteId=synthetic",
    turnstileOther: "https://challenges.cloudflare.com/turnstile/v0/other.js",
    unlisted: "https://unlisted-provider.invalid/loader.js",
};
const LANE: Record<ProviderLaneId, ProviderLane> = {
    "default-off": { id: "default-off", adsense: false, tinyAdz: false, turnstile: false },
    "support-only": { id: "support-only", adsense: false, tinyAdz: false, turnstile: true },
    adsense: { id: "adsense", adsense: true, tinyAdz: false, turnstile: false },
    "tinyadz-demo": { id: "tinyadz-demo", adsense: false, tinyAdz: true, turnstile: false },
    coexist: { id: "coexist", adsense: true, tinyAdz: true, turnstile: false },
    support: { id: "support", adsense: false, tinyAdz: false, turnstile: true },
    preview: { id: "preview", adsense: false, tinyAdz: false, turnstile: false },
};

interface Sentinel {
    origin: string;
    port: number;
    /** Paths of every request the sentinel server received. */
    received: string[];
    page(path: string, html: string): void;
    close(): Promise<void>;
}

async function startSentinel(): Promise<Sentinel> {
    const received: string[] = [];
    const pages = new Map<string, string>();
    const server = http.createServer((request, response) => {
        const path = new URL(request.url ?? "/", "http://sentinel").pathname;
        if (path === "/favicon.ico") { response.writeHead(204); response.end(); return; }
        received.push(path);
        const html = pages.get(path);
        response.writeHead(200, { "content-type": html ? "text/html" : "text/plain", "cache-control": "no-store" });
        response.end(html ?? "sentinel");
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
    const { port } = server.address() as AddressInfo;
    return {
        origin: `http://127.0.0.1:${port}`,
        port,
        received,
        page: (path, html) => { pages.set(path, html); },
        close: () => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()); }),
    };
}

function scriptPage(source: string[]): string {
    return `<!doctype html><html><head><title>synthetic provider page</title>${source.map(url => `<script src="${url}"></script>`).join("")}</head><body><p>synthetic</p></body></html>`;
}

async function launchBoundaryBrowser(proxy: DenyProxy): Promise<Browser> {
    return chromium.launch({ headless: true, proxy: boundaryLaunchProxy(proxy.origin, undefined), args: [RESOLVER_RULES] });
}

async function loadSettled(page: Page, url: string): Promise<void> {
    await page.goto(url, { waitUntil: "load" });
    await page.waitForLoadState("networkidle");
}

function hosts(attempts: { host: string }[]): string[] {
    return attempts.map(attempt => attempt.host).sort();
}

rawTest.describe("network boundary controls", () => {
    let sentinel: Sentinel;
    let proxy: DenyProxy;
    let boundaryBrowser: Browser;

    rawTest.beforeAll(async () => {
        sentinel = await startSentinel();
        proxy = await startDenyProxy();
        boundaryBrowser = await launchBoundaryBrowser(proxy);
    });
    rawTest.afterAll(async () => {
        await boundaryBrowser?.close();
        await proxy?.close();
        await sentinel?.close();
    });
    rawTest.beforeEach(() => {
        sentinel.received.length = 0;
        proxy.attempts.length = 0;
    });

    rawTest("the configured worker browser is routed through the run's deny proxy while loopback stays direct", async ({ page, baseURL }) => {
        const origin = requireNetworkBoundary();
        const before = (await readBoundaryAttempts(origin)).length;
        const refused = await page.goto(`http://${CANARY_HOST}/provider-isolation-spec`);
        expect(refused?.status()).toBe(403);
        expect(await refused?.headerValue(BOUNDARY_HEADER)).toBe("denied");
        const recorded = (await readBoundaryAttempts(origin)).slice(before);
        expect(recorded).toEqual([expect.objectContaining({ method: "GET", host: CANARY_HOST, path: "/provider-isolation-spec" })]);
        // Positive control: the application on loopback is reached directly.
        const application = await page.goto(`${baseURL}/api/health`);
        expect(application?.status()).toBe(200);
        expect((await readBoundaryAttempts(origin)).slice(before)).toHaveLength(1);
        // An ad-hoc launch inside a test inherits the configured launch proxy as well.
        const adHoc = await chromium.launch({ headless: true });
        try {
            const adHocResponse = await (await adHoc.newPage()).goto(`http://${CANARY_HOST}/ad-hoc-launch`);
            expect(await adHocResponse?.headerValue(BOUNDARY_HEADER)).toBe("denied");
        } finally { await adHoc.close(); }
        expect((await readBoundaryAttempts(origin)).slice(before).map(attempt => attempt.path)).toEqual(["/provider-isolation-spec", "/ad-hoc-launch"]);
    });

    rawTest("an otherwise unhandled request never reaches the sentinel through the boundary, but does without it", async () => {
        const leak = `http://${SENTINEL_HOST}:${sentinel.port}/leak`;
        // Positive control: same resolver rules, no boundary: the sentinel host is reachable. Playwright Test
        // applies the configured launch proxy to every launch, so the control must clear it explicitly.
        const unguarded = await chromium.launch({ headless: true, proxy: undefined, args: [RESOLVER_RULES] });
        try {
            const page = await unguarded.newPage();
            expect((await page.goto(leak))?.status()).toBe(200);
        } finally { await unguarded.close(); }
        expect(sentinel.received).toEqual(["/leak"]);
        sentinel.received.length = 0;

        const context = await boundaryBrowser.newContext();
        try {
            const page = await context.newPage();
            const refused = await page.goto(leak);
            expect(refused?.status()).toBe(403);
            expect(await refused?.headerValue(BOUNDARY_HEADER)).toBe("denied");
            // A subresource and a script fetch from a loopback page take the same path.
            sentinel.page("/origin", `<!doctype html><img src="${leak}?image"><script>fetch(${JSON.stringify(leak + "?fetch")}).catch(() => {});</script>`);
            await loadSettled(page, `${sentinel.origin}/origin`);
            const tunnel = await page.goto(`https://${SENTINEL_HOST}:${sentinel.port}/tls`).then(() => "loaded", error => String(error));
            expect(tunnel).toMatch(/ERR_TUNNEL_CONNECTION_FAILED|ERR_PROXY/);
        } finally { await context.close(); }
        // The loopback origin page loaded directly; nothing addressed to the sentinel host arrived.
        expect(sentinel.received).toEqual(["/origin"]);
        expect(proxy.attempts.filter(attempt => attempt.path !== "/favicon.ico").map(attempt => `${attempt.method} ${attempt.host}:${attempt.port}${attempt.path ?? ""}`).sort()).toEqual([
            `CONNECT ${SENTINEL_HOST}:${sentinel.port}`,
            `GET ${SENTINEL_HOST}:${sentinel.port}/leak`,
            `GET ${SENTINEL_HOST}:${sentinel.port}/leak`,
            `GET ${SENTINEL_HOST}:${sentinel.port}/leak`,
        ]);
    });

    rawTest("a provider request from a manually created context without isolation is refused at the network boundary", async () => {
        sentinel.page("/provider", scriptPage([ADSENSE_SCRIPT, TINYADZ_SCRIPT]));
        const context = await boundaryBrowser.newContext();
        try {
            const page = await context.newPage();
            await loadSettled(page, `${sentinel.origin}/provider`);
            expect(await page.evaluate(() => (window as { __e2eProviderDouble?: unknown }).__e2eProviderDouble)).toBeUndefined();
        } finally { await context.close(); }
        // Recorded by the boundary as escaped attempts; the shared fixture fails a test on any of them.
        expect(hosts(proxy.attempts)).toEqual(["cdn.apitiny.net", "pagead2.googlesyndication.com"]);
        expect(proxy.attempts.every(attempt => attempt.method === "CONNECT")).toBe(true);
        expect(sentinel.received).toEqual(["/provider"]);
    });

    rawTest("an isolated context records and blocks provider requests from every page, popup and navigation", async () => {
        sentinel.page("/provider", scriptPage([ADSENSE_SCRIPT, TINYADZ_SCRIPT]));
        sentinel.page("/second", scriptPage([ADSENSE_SCRIPT]));
        const isolation = createProviderIsolation(LANE["default-off"]);
        const context = await boundaryBrowser.newContext();
        await installProviderIsolation(context, isolation, sentinel.origin);
        try {
            const first = await context.newPage();
            await loadSettled(first, `${sentinel.origin}/provider`);
            const additional = await context.newPage();
            await loadSettled(additional, `${sentinel.origin}/provider`);
            const [popup] = await Promise.all([
                context.waitForEvent("page"),
                first.evaluate(url => { window.open(url); }, `${sentinel.origin}/provider`),
            ]);
            await popup.waitForLoadState("networkidle");
            await loadSettled(first, `${sentinel.origin}/second`);
            for (const page of [first, additional, popup]) {
                expect(await page.evaluate(() => (window as { __e2eProviderDouble?: unknown }).__e2eProviderDouble)).toBeUndefined();
            }
        } finally { await context.close(); }
        const blocked = unexpectedProviderRequests(isolation);
        expect(blocked.filter(entry => entry.provider === "adsense")).toHaveLength(4);
        expect(blocked.filter(entry => entry.provider === "tinyadz")).toHaveLength(3);
        expect(controlledProviderRequests(isolation)).toEqual([]);
        expect(blocked.every(entry => !entry.path.includes("?"))).toBe(true);
        expect(proxy.attempts).toEqual([]);
    });

    rawTest("a conflicting broad route cannot silently bypass the boundary", async () => {
        sentinel.page("/provider", scriptPage([ADSENSE_SCRIPT, `http://${SENTINEL_HOST}:${sentinel.port}/bypass.js`]));
        // A later catch-all that continues takes precedence and sends provider traffic to the network.
        const continued = createProviderIsolation(LANE.adsense);
        const bypassing = await boundaryBrowser.newContext();
        await installProviderIsolation(bypassing, continued, sentinel.origin);
        await bypassing.route("**/*", route => route.continue());
        try {
            await loadSettled(await bypassing.newPage(), `${sentinel.origin}/provider`);
        } finally { await bypassing.close(); }
        expect(continued.record).toEqual([]);
        // ...where the boundary refuses it: the escape is recorded, nothing reaches the sentinel.
        expect(hosts(proxy.attempts)).toEqual(["m2r2-sentinel.test", "pagead2.googlesyndication.com"]);
        expect(sentinel.received).toEqual(["/provider"]);

        // A catch-all that falls back hands the decision to the boundary, which applies the lane.
        proxy.attempts.length = 0;
        const fallback = createProviderIsolation(LANE.adsense);
        const composing = await boundaryBrowser.newContext();
        await installProviderIsolation(composing, fallback, sentinel.origin);
        await composing.route("**/*", route => route.fallback());
        try {
            const page = await composing.newPage();
            await loadSettled(page, `${sentinel.origin}/provider`);
            expect(await page.evaluate(() => (window as { __e2eProviderDouble?: { adsense?: number } }).__e2eProviderDouble?.adsense)).toBe(1);
        } finally { await composing.close(); }
        expect(controlledProviderRequests(fallback).map(entry => entry.host)).toEqual(["pagead2.googlesyndication.com"]);
        expect(unexpectedProviderRequests(fallback).map(entry => entry.host)).toEqual([SENTINEL_HOST]);
        expect(proxy.attempts).toEqual([]);
    });

    const unsupportedCase: { lane: ProviderLaneId; controlled: string[]; executed: Record<string, number> }[] = [
        { lane: "default-off", controlled: [], executed: {} },
        { lane: "adsense", controlled: [ADSENSE_SCRIPT], executed: { adsense: 1 } },
        { lane: "tinyadz-demo", controlled: [TINYADZ_SCRIPT], executed: { tinyadz: 1 } },
        { lane: "coexist", controlled: [ADSENSE_SCRIPT, TINYADZ_SCRIPT], executed: { adsense: 1, tinyadz: 1 } },
        { lane: "support", controlled: [TURNSTILE_WIDGET_SCRIPT], executed: {} },
        { lane: "preview", controlled: [], executed: {} },
    ];
    for (const { lane, controlled, executed } of unsupportedCase) {
        rawTest(`lane ${lane}: only the lane's exact loaders are fulfilled; unsupported provider URLs are blocked`, async () => {
            const source = [ADSENSE_SCRIPT, TINYADZ_SCRIPT, TURNSTILE_WIDGET_SCRIPT, ...Object.values(UNSUPPORTED)];
            sentinel.page("/provider", scriptPage(source));
            const isolation = createProviderIsolation(LANE[lane]);
            const context = await boundaryBrowser.newContext();
            await installProviderIsolation(context, isolation, sentinel.origin);
            let observed: { double?: Record<string, number>; turnstile: boolean };
            try {
                const page = await context.newPage();
                await loadSettled(page, `${sentinel.origin}/provider`);
                observed = await page.evaluate(() => ({
                    double: (window as { __e2eProviderDouble?: Record<string, number> }).__e2eProviderDouble,
                    turnstile: typeof (window as { turnstile?: unknown }).turnstile === "object",
                }));
            } finally { await context.close(); }
            expect(isolation.record).toHaveLength(source.length);
            expect(controlledProviderRequests(isolation).map(entry => `https://${entry.host}${entry.path}`).sort()).toEqual(controlled.map(url => url.split("?")[0]).sort());
            expect(unexpectedProviderRequests(isolation)).toHaveLength(source.length - controlled.length);
            expect(observed.double ?? {}).toEqual(executed);
            expect(observed.turnstile).toBe(LANE[lane].turnstile);
            expect(laneDoubles(LANE[lane]).map(double => double.url)).toEqual(controlled);
            expect(proxy.attempts).toEqual([]);
            expect(sentinel.received).toEqual(["/provider"]);
        });
    }
});

rawTest.describe("isolation configuration contract", () => {
    rawTest("provider URLs are classified by host, never by query text", () => {
        const kind = (url: string) => classifyProviderUrl(new URL(url));
        expect(kind(ADSENSE_SCRIPT)).toBe("adsense");
        expect(kind("https://tpc.googlesyndication.com/x")).toBe("adsense");
        expect(kind("https://securepubads.g.doubleclick.net/x")).toBe("adsense");
        expect(kind("https://www.google.com/pagead/1p-user-list")).toBe("adsense");
        expect(kind("https://www.google.com/search?q=pagead")).toBeNull();
        expect(kind(TINYADZ_SCRIPT)).toBe("tinyadz");
        expect(kind(TURNSTILE_WIDGET_SCRIPT)).toBe("turnstile");
        expect(kind("https://googlesyndication.com.attacker.invalid/x")).toBeNull();
        expect(kind("https://example.invalid/?u=pagead2.googlesyndication.com")).toBeNull();
    });

    rawTest("a run without its isolation configuration is rejected", async () => {
        expect(() => requireNetworkBoundary({})).toThrow(/requires the network boundary/);
        expect(() => requireNetworkBoundary({ E2E_NETWORK_BOUNDARY: "http://proxy.example.invalid:8080" })).toThrow(/requires the network boundary/);
        expect(() => requireNetworkBoundary({ E2E_NETWORK_BOUNDARY: "" })).toThrow(/requires the network boundary/);
        await expect(readBoundaryAttempts("http://127.0.0.1:9")).rejects.toThrow();
        expect(requireNetworkBoundary({ E2E_NETWORK_BOUNDARY: "http://127.0.0.1:4567" })).toBe("http://127.0.0.1:4567");
    });

    rawTest("the lane is resolved from the complete configuration and inconsistent combinations are refused", () => {
        const id = (environment: VariableMap) => resolveProviderLane(environment).id;
        expect(id({})).toBe("default-off");
        expect(id({ E2E_ADS_ENABLED: "true" })).toBe("adsense");
        expect(id({ E2E_ADS_ENABLED: "true", VERCEL_ENV: "production", NEXT_PUBLIC_ADSENSE_ENABLED: "true" })).toBe("adsense");
        expect(id({ E2E_TINYADZ_MODE: "demo" })).toBe("tinyadz-demo");
        expect(id({ E2E_TINYADZ_MODE: "coexist" })).toBe("coexist");
        expect(id({ E2E_TINYADZ_MODE: "coexist", E2E_ADS_ENABLED: "true" })).toBe("coexist");
        expect(id({ E2E_TINYADZ_MODE: "support" })).toBe("support");
        expect(id({ E2E_TINYADZ_MODE: "support", E2E_SUPPORT_RUN: "true" })).toBe("support");
        expect(id({ E2E_SUPPORT_RUN: "true" })).toBe("support-only");
        expect(id({ NEXT_PUBLIC_ADSENSE_ENABLED: "true", VERCEL_ENV: "preview" })).toBe("preview");
        expect(id({ NEXT_PUBLIC_ADSENSE_ENABLED: "true" })).toBe("default-off");
        expect(() => id({ E2E_TINYADZ_MODE: "live" })).toThrow(/E2E_TINYADZ_MODE/);
        expect(() => id({ E2E_ADS_ENABLED: "true", E2E_TINYADZ_MODE: "demo" })).toThrow(/coexist/);
        expect(() => id({ E2E_ADS_ENABLED: "true", NEXT_PUBLIC_ADSENSE_ENABLED: "true", VERCEL_ENV: "preview" })).toThrow(/denies advertising/);
        expect(() => id({ E2E_SUPPORT_RUN: "true", E2E_ADS_ENABLED: "true" })).toThrow(/suppresses advertising/);
    });

    rawTest("a served build that disagrees with the test lane is refused", () => {
        const policy = (script: string) => `default-src 'self'; script-src ${script}; connect-src 'self'`;
        expect(readServedIdentity(policy("'self' 'nonce-a' 'strict-dynamic' https://cdn.apitiny.net"), '<script id="google-adsense"'))
            .toEqual({ adsensePolicy: true, adsenseRendered: true, tinyAdzPolicy: true, supportPolicy: false });
        for (const lane of Object.values(LANE)) expect(servedIdentityMismatch(lane, expectedServedIdentity(lane))).toEqual([]);
        // The DEF-28 shape: an AdSense build exercised by a default-off test lane.
        expect(servedIdentityMismatch(LANE["default-off"], expectedServedIdentity(LANE.adsense))).toEqual([
            "adsensePolicy: lane default-off expects false, server reports true",
            "adsenseRendered: lane default-off expects false, server reports true",
        ]);
        expect(servedIdentityMismatch(LANE["tinyadz-demo"], expectedServedIdentity(LANE.coexist))).toHaveLength(2);
        expect(servedIdentityMismatch(LANE.support, expectedServedIdentity(LANE.coexist))).toEqual([
            "adsenseRendered: lane support expects false, server reports true",
            "supportPolicy: lane support expects true, server reports false",
        ]);
        expect(servedIdentityMismatch(LANE.preview, expectedServedIdentity(LANE.adsense))).toHaveLength(1);
    });

    rawTest("the running server matches this run's lane", async ({ request }) => {
        const home = await request.get("/");
        const eligible = await request.get("/tool/calculator");
        const served = readServedIdentity(home.headers()["content-security-policy"] ?? "", await eligible.text());
        expect(servedIdentityMismatch(resolveProviderLane(), served)).toEqual([]);
    });
});

/* ---------- live lane controls through the shared fixture ---------- */

const TOOL_DENIED = AD_INELIGIBLE_TOOL_SLUG;
const SENSITIVE = "SYNTHETIC_PRIVATE_M2R2_ISOLATION";
const doubleCount = (page: Page, provider: "adsense" | "tinyadz") =>
    page.evaluate(name => (window as { __e2eProviderDouble?: Record<string, number> }).__e2eProviderDouble?.[name] ?? 0, provider);

async function toolPath(request: import("@playwright/test").APIRequestContext): Promise<string[]> {
    const xml = await (await request.get("/sitemap.xml")).text();
    return [...xml.matchAll(/<loc>https?:\/\/[^/]+(\/tool\/[^<]+)<\/loc>/g)].map(match => match[1]);
}

test("the lane's controlled loaders genuinely execute only where the lane renders them", async ({ page, providerIsolation }) => {
    const lane = providerIsolation.lane;
    await page.goto("/tool/calculator");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    if (lane.adsense) await expect.poll(() => doubleCount(page, "adsense")).toBe(1);
    else expect(await doubleCount(page, "adsense")).toBe(0);
    await expect(page.locator('script[src*="adsbygoogle.js"]')).toHaveCount(lane.adsense ? 1 : 0);

    await page.goto("/tool/timestamp-date-converter");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await doubleCount(page, "adsense")).toBe(0);
    await expect(page.locator('script[src*="adsbygoogle.js"], ins.adsbygoogle')).toHaveCount(0);

    await page.goto("/");
    await page.waitForLoadState("networkidle");
    if (lane.tinyAdz) await expect.poll(() => doubleCount(page, "tinyadz")).toBe(1);
    else expect(await doubleCount(page, "tinyadz")).toBe(0);
    expect(await doubleCount(page, "adsense")).toBe(0);

    const controlled = controlledProviderRequests(providerIsolation).map(entry => entry.provider);
    expect(controlled.filter(provider => provider === "adsense").length > 0).toBe(lane.adsense);
    expect(controlled.filter(provider => provider === "tinyadz").length > 0).toBe(lane.tinyAdz);
});

test("all registered tools render only their permitted controlled advertising", async ({ page, request, providerIsolation }, testInfo) => {
    test.setTimeout(150_000);
    const lane = providerIsolation.lane;
    const tools = await toolPath(request);
    expect([...tools].sort()).toEqual(TOOL_SLUG.map(slug => `/tool/${slug}`).sort());
    const denied = TOOL_DENIED.map(slug => `/tool/${slug}`);
    const evidence = [];
    expect(new Set(denied).size).toBe(EXPECTED_COUNT.adIneligibleTool);
    for (const path of denied) expect(tools).toContain(path);
    for (const path of tools) {
        const start = providerIsolation.record.length;
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 }).first(), path).toBeVisible();
        await waitForHydration(page);
        await page.waitForLoadState("networkidle");
        const renders = lane.adsense && !denied.includes(path);
        await expect(page.locator("ins.adsbygoogle"), path).toHaveCount(renders ? 2 : 0);
        await expect(page.locator('script[src*="adsbygoogle.js"]'), path).toHaveCount(renders ? 1 : 0);
        expect(await doubleCount(page, "tinyadz"), path).toBe(0);
        await expect(page.locator(".ta-ad-container"), path).toHaveCount(0);
        if (renders) await expect.poll(() => doubleCount(page, "adsense"), path).toBe(1);
        else expect(await doubleCount(page, "adsense"), path).toBe(0);
        const requested = providerIsolation.record.slice(start).filter(entry => entry.provider === "adsense");
        expect(requested.length > 0, path).toBe(renders);
        expect(requested.every(entry => entry.disposition === "controlled"), path).toBe(true);
        await expect(page.locator("[data-tool-ui]"), path).toHaveCount(1);
        const publisher = await page.locator("main").evaluate(main => ({
            heading: main.querySelector("h1")?.textContent?.trim(),
            description: document.querySelector('meta[name="description"]')?.getAttribute("content"),
            instructions: [...main.querySelectorAll("[data-tool-guide] li")].map(item => item.textContent?.trim()),
            topics: [...main.querySelectorAll("[data-tool-reference] h3")].map(item => item.textContent?.trim()),
            related: main.querySelectorAll("[data-tool-related] a").length,
        }));
        expect(publisher.description, path).toBeTruthy();
        evidence.push({ path, adSense: renders, tinyAdz: false, ...publisher });
    }
    await testInfo.attach("tool-advertising-and-publisher-inventory", { body: JSON.stringify(evidence, null, 2), contentType: "application/json" });
});

test("non-tool publisher routes compose only their permitted catalog advertising", async ({ request, providerIsolation }, testInfo) => {
    const rows = [];
    for (const path of PUBLIC_PATH.filter(value => !value.startsWith("/tool/"))) {
        const response = await request.get(path), html = await response.text();
        expect(response.status(), path).toBe(200);
        expect(html, path).not.toContain("adsbygoogle.js");
        expect(html, path).not.toContain("data-ad-slot=");
        const tinyCandidate = path === "/" || path === "/discover" || path.startsWith("/category/");
        if (!tinyCandidate) expect(html, path).not.toContain("ta-ad-container");
        rows.push({ path, status: response.status(), adSense: false, tinyCandidate, lane: providerIsolation.lane.id,
            title: /<title>([^<]+)<\/title>/.exec(html)?.[1], description: /<meta name="description" content="([^"]+)"/.exec(html)?.[1] });
    }
    await testInfo.attach("non-tool-publisher-inventory", { body: JSON.stringify(rows, null, 2), contentType: "application/json" });
});

test("denied tools stay unobserved across history, reload and a fresh document after an eligible page", async ({ page, providerIsolation }) => {
    test.setTimeout(150_000);
    test.skip(!providerIsolation.lane.adsense, "Needs a lane that renders AdSense on eligible tools.");
    // Test-local customization: the eligible document's double also observes every input event.
    await page.route(url => url.href === ADSENSE_SCRIPT, route => route.fulfill({
        contentType: "application/javascript",
        body: `document.documentElement.dataset.testAdExecuted = "yes";
            document.addEventListener("input", event => { document.documentElement.dataset.testAdObserved = String(event.target.value); }, true);`,
    }));
    const sent: string[] = [];
    page.on("request", entry => sent.push(entry.url() + " " + (entry.postData() ?? "")));
    for (const slug of TOOL_DENIED) {
        const path = `/tool/${slug}`;
        await page.goto("/tool/calculator");
        await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
        const field = page.locator("main textarea, main input[type=text], main input:not([type])").first();
        if (await field.count()) await field.fill(SENSITIVE);
        for (const step of ["history", "reload"] as const) {
            if (step === "history") { await page.goBack(); await expect(page).toHaveURL(/\/tool\/calculator$/); await page.goForward(); }
            if (step === "reload") await page.reload();
            await expect(page).toHaveURL(new RegExp(`${path}$`));
            await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
            expect(await page.locator("html").getAttribute("data-test-ad-executed"), `${path} ${step}`).toBeNull();
            expect(await page.locator("html").getAttribute("data-test-ad-observed"), `${path} ${step}`).toBeNull();
            await expect(page.locator('script[src*="adsbygoogle.js"], ins.adsbygoogle'), `${path} ${step}`).toHaveCount(0);
        }
        const url = new URL(page.url());
        expect(url.search + url.hash).not.toContain(SENSITIVE);
    }
    const stored = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), document.cookie]));
    expect(stored).not.toContain(SENSITIVE);
    for (const entry of sent) expect(entry).not.toContain(SENSITIVE);
});

test("an isolated context created by a test obtains the boundary before its first navigation", async ({ createIsolatedContext, providerIsolation, baseURL }) => {
    const context: BrowserContext = await createIsolatedContext({ baseURL });
    const page = await context.newPage();
    const before = providerIsolation.record.length;
    await page.goto("/tool/calculator");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    const added = providerIsolation.record.slice(before);
    expect(added.every(entry => entry.disposition === "controlled")).toBe(true);
    expect(added.length > 0).toBe(providerIsolation.lane.adsense);
    expect(await doubleCount(page, "adsense")).toBe(providerIsolation.lane.adsense ? 1 : 0);
});
