import { readdirSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { test as rawTest, type APIRequestContext, type APIResponse, type Page } from "@playwright/test";
import { expect, test } from "./support/fixture";

/*
 * v0.6.1 M2 (DEF-02): response security headers on real production-build responses, and browser
 * proof that the enforced policy blocks what it claims to block. Expected values are written here
 * independently of next.config.ts. The provider composition follows the existing lane variables:
 * E2E_ADS_ENABLED (AdSense build) and E2E_TINYADZ_MODE (demo, coexist and support builds).
 */

const tinyAdzMode = process.env.E2E_TINYADZ_MODE ?? "off";
const provider = {
    adsense: process.env.E2E_ADS_ENABLED === "true" || tinyAdzMode === "coexist" || tinyAdzMode === "support",
    tinyAdz: tinyAdzMode === "demo" || tinyAdzMode === "coexist" || tinyAdzMode === "support",
    turnstile: tinyAdzMode === "support",
};

function expectedPolicy(): Record<string, string[]> {
    const script = ["'self'", "'unsafe-inline'"];
    const connect = ["'self'", "blob:"];
    const image = ["'self'", "blob:", "data:"];
    const frame: string[] = [];
    if (provider.adsense) {
        script.push("https:");
        connect.push("https:");
        image.push("https:");
        frame.push("https:");
    }
    if (provider.tinyAdz) script.push("https://cdn.apitiny.net");
    if (provider.turnstile) {
        script.push("https://challenges.cloudflare.com");
        frame.push("https://challenges.cloudflare.com");
    }
    return {
        "default-src": ["'self'"],
        "script-src": script,
        "style-src": ["'self'", "'unsafe-inline'"],
        "img-src": image,
        "font-src": ["'self'"],
        "connect-src": connect,
        "worker-src": ["'self'"],
        "frame-src": frame.length ? frame : ["'none'"],
        "object-src": ["'none'"],
        "base-uri": ["'self'"],
        "form-action": ["'self'"],
        "frame-ancestors": ["'none'"],
        "manifest-src": ["'self'"],
    };
}

const DISABLED_FEATURE = ["camera", "microphone", "geolocation", "payment", "usb", "serial", "hid", "bluetooth", "midi", "display-capture", "xr-spatial-tracking"];

/** Parses one serialized policy into directive -> sorted source list; a repeated directive is an error. */
function parsePolicy(value: string): Record<string, string[]> {
    const policy: Record<string, string[]> = {};
    for (const part of value.split(";").map(item => item.trim()).filter(Boolean)) {
        const [name, ...source] = part.split(/\s+/);
        const key = name.toLowerCase();
        if (key in policy) throw new Error(`duplicate directive ${key}`);
        policy[key] = [...source].sort();
    }
    return policy;
}

const sortedPolicy = (policy: Record<string, string[]>) =>
    Object.fromEntries(Object.entries(policy).map(([name, source]) => [name, [...source].sort()]));

function headerValues(response: APIResponse, name: string): string[] {
    return response.headersArray().filter(header => header.name.toLowerCase() === name).map(header => header.value);
}

/** Hashed /_next/static/ output carries every header except the policy (see next.config.ts). */
function expectSecurityHeaders(response: APIResponse, label: string, policyExpected = true) {
    const policy = headerValues(response, "content-security-policy");
    if (policyExpected) {
        expect(policy, `${label}: exactly one enforced policy`).toHaveLength(1);
        expect(parsePolicy(policy[0]), `${label}: enforced policy`).toEqual(sortedPolicy(expectedPolicy()));
    } else {
        expect(policy, `${label}: no policy on hashed build output`).toEqual([]);
    }
    expect(headerValues(response, "content-security-policy-report-only"), `${label}: no report-only policy`).toEqual([]);
    expect(headerValues(response, "x-content-type-options"), label).toEqual(["nosniff"]);
    expect(headerValues(response, "x-frame-options"), label).toEqual(["DENY"]);
    expect(headerValues(response, "referrer-policy"), label).toEqual(["strict-origin-when-cross-origin"]);
    const permission = headerValues(response, "permissions-policy");
    expect(permission, label).toHaveLength(1);
    const feature = permission[0].split(",").map(item => item.trim());
    expect(feature.map(item => item.split("=")[0]).sort(), label).toEqual([...DISABLED_FEATURE].sort());
    for (const item of feature) expect(item, `${label}: ${item} is disabled`).toMatch(/^[a-z-]+=\(\)$/);
    // HSTS belongs to the HTTPS edge (Vercel), never to the loopback application server.
    expect(headerValues(response, "strict-transport-security"), label).toEqual([]);
}

async function get(request: APIRequestContext, url: string): Promise<APIResponse> {
    return request.get(url, { maxRedirects: 0 });
}

const vendorFile = (directory: string, pattern: RegExp): string => {
    const root = path.resolve("public", "vendor", directory);
    const version = readdirSync(root).sort().at(-1)!;
    const file = readdirSync(path.join(root, version)).find(name => pattern.test(name))!;
    return `/vendor/${directory}/${version}/${file}`;
};

test.describe("response security headers", () => {
    test("documents, missing routes, redirects, API and text resources carry one complete policy", async ({ request }) => {
        const surface: [string, number, RegExp][] = [
            ["/", 200, /^text\/html/],
            ["/discover", 200, /^text\/html/],
            ["/tool/calculator", 200, /^text\/html/],
            ["/tool/merge-pdf", 200, /^text\/html/],
            ["/tool/heic-converter", 200, /^text\/html/],
            ["/category/math", 200, /^text\/html/],
            ["/guide", 200, /^text\/html/],
            ["/workflows/assemble-pdf-packet", 200, /^text\/html/],
            ["/privacy", 200, /^text\/html/],
            ["/contact", 200, /^text\/html/],
            ["/no-such-page", 404, /^text\/html/],
            ["/tool/xyz", 404, /^text\/html/],
            ["/category/everyday", 308, /./],
            ["/api/health", 200, /^application\/json/],
            ["/robots.txt", 200, /^text\/plain/],
            ["/sitemap.xml", 200, /^application\/xml/],
            ["/manifest.webmanifest", 200, /^application\/manifest\+json/],
            ["/ads.txt", 200, /^text\/plain/],
            ["/sw.js", 200, /^application\/javascript/],
        ];
        for (const [url, status, type] of surface) {
            const response = await get(request, url);
            expect(response.status(), url).toBe(status);
            expect(response.headers()["content-type"] ?? "", url).toMatch(type);
            expectSecurityHeaders(response, url);
        }
        const redirect = await get(request, "/category/everyday");
        expect(redirect.headers().location).toBe("/category/converter");
    });

    test("static scripts, styles, worker scripts and WebAssembly keep their types, caching and headers", async ({ request }) => {
        const page = await (await get(request, "/tool/merge-pdf")).text();
        const script = page.match(/\/_next\/static\/[^"']+\.js/)?.[0];
        const style = page.match(/\/_next\/static\/[^"']+\.css/)?.[0];
        expect(script && style, "page references hashed script and style").toBeTruthy();
        const surface: [string, RegExp, boolean][] = [
            [script!, /^application\/javascript/, false],
            [style!, /^text\/css/, false],
            [vendorFile("pdfjs", /^pdf\.worker\.mjs$/), /^application\/javascript/, true],
            [vendorFile("qpdf", /\.wasm$/), /^application\/wasm$/, true],
        ];
        for (const [url, type, policyExpected] of surface) {
            const response = await get(request, url);
            expect(response.status(), url).toBe(200);
            expect(response.headers()["content-type"] ?? "", url).toMatch(type);
            expectSecurityHeaders(response, url, policyExpected);
        }
        // Hashed build output stays immutable; the policy must not change its caching.
        for (const url of [script!, style!]) {
            expect((await get(request, url)).headers()["cache-control"], url).toContain("immutable");
        }
        expect((await get(request, "/sw.js")).headers()["cache-control"] ?? "").not.toContain("immutable");
    });
});

/* Browser negative controls: a cross-origin loopback server ("localhost" vs "127.0.0.1") supplies
 * synthetic resources. Each control also shows the resource is reachable without the policy. */

interface ControlServer {
    origin: string;
    hit: string[];
    close(): Promise<void>;
}

async function startControlServer(): Promise<ControlServer> {
    const hit: string[] = [];
    const server = http.createServer((request, response) => {
        const url = request.url ?? "/";
        hit.push(url);
        const cors = { "access-control-allow-origin": "*" };
        if (url === "/probe.js") {
            response.writeHead(200, { "content-type": "application/javascript", ...cors });
            response.end("window.__crossOriginScript = true;");
        } else if (url === "/data") {
            response.writeHead(200, { "content-type": "application/json", ...cors });
            response.end('{"synthetic":true}');
        } else if (url === "/self-check.html") {
            response.writeHead(200, { "content-type": "text/html" });
            response.end('<!doctype html><script src="/probe.js"></script><script>fetch("/data").then(r => r.json()).then(v => { window.__selfData = v.synthetic; });</script>');
        } else if (url.startsWith("/frame.html")) {
            const target = new URL(url, "http://control").searchParams.get("target") ?? "";
            response.writeHead(200, { "content-type": "text/html" });
            response.end(`<!doctype html><iframe id="own" src="/blank.html"></iframe><iframe id="target" src="${target}"></iframe>`);
        } else if (url === "/blank.html") {
            response.writeHead(200, { "content-type": "text/html" });
            response.end("<!doctype html><p id=\"own\">synthetic</p>");
        } else if (url.startsWith("/form")) {
            response.writeHead(200, { "content-type": "text/html" });
            response.end("<!doctype html><p>synthetic form target</p>");
        } else {
            response.writeHead(404);
            response.end();
        }
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    return { origin: `http://localhost:${port}`, hit, close: () => new Promise(resolve => server.close(() => resolve())) };
}

interface Violation { directive: string; blocked: string }

async function recordViolations(page: Page) {
    await page.addInitScript(() => {
        const store: { directive: string; blocked: string }[] = [];
        (window as unknown as { __cspViolation: typeof store }).__cspViolation = store;
        document.addEventListener("securitypolicyviolation", event => {
            store.push({ directive: event.effectiveDirective, blocked: event.blockedURI });
        });
    });
}

const violations = (page: Page): Promise<Violation[]> =>
    page.evaluate(() => (window as unknown as { __cspViolation: Violation[] }).__cspViolation);

async function openHydrated(page: Page, url = "/") {
    await page.goto(url);
    await expect(page.getByRole("button", { name: "Themes" })).toBeEnabled();
}

rawTest.describe("enforced policy negative controls", () => {
    let control: ControlServer;
    rawTest.beforeAll(async () => { control = await startControlServer(); });
    rawTest.afterAll(async () => { await control.close(); });

    rawTest("the control origin is reachable and executes without the application policy", async ({ page }) => {
        await page.goto(`${control.origin}/self-check.html`);
        await expect.poll(() => page.evaluate(() => (window as unknown as { __selfData?: boolean }).__selfData)).toBe(true);
        expect(await page.evaluate(() => (window as unknown as { __crossOriginScript?: boolean }).__crossOriginScript)).toBe(true);
    });

    rawTest("an unauthorized cross-origin script is never requested or executed", async ({ page }) => {
        rawTest.skip(provider.adsense, "AdSense builds allow https: scripts (documented DEF-02 limitation)");
        await recordViolations(page);
        await openHydrated(page);
        control.hit.length = 0;
        await page.evaluate(source => {
            const element = document.createElement("script");
            element.src = source;
            document.head.append(element);
        }, `${control.origin}/probe.js`);
        await expect.poll(() => violations(page)).toContainEqual({ directive: "script-src-elem", blocked: `${control.origin}/probe.js` });
        expect(await page.evaluate(() => (window as unknown as { __crossOriginScript?: boolean }).__crossOriginScript)).toBeUndefined();
        expect(control.hit).toEqual([]);
    });

    rawTest("an unauthorized cross-origin connection is refused while same-origin requests work", async ({ page }) => {
        rawTest.skip(provider.adsense, "AdSense builds allow https: connections; the loopback control is http and stays blocked, but the lane is not representative");
        await recordViolations(page);
        await openHydrated(page);
        control.hit.length = 0;
        const outcome = await page.evaluate(async source => {
            const same = await fetch("/api/health").then(response => response.status, () => -1);
            const cross = await fetch(source).then(() => "loaded", error => (error as Error).name);
            return { same, cross };
        }, `${control.origin}/data`);
        expect(outcome).toEqual({ same: 200, cross: "TypeError" });
        await expect.poll(() => violations(page)).toContainEqual({ directive: "connect-src", blocked: `${control.origin}/data` });
        expect(control.hit).toEqual([]);
    });

    rawTest("a cross-origin page cannot frame the application", async ({ page, baseURL }) => {
        const appRequests: string[] = [];
        page.on("response", response => { if (response.url().startsWith(baseURL!)) appRequests.push(String(response.status())); });
        await page.goto(`${control.origin}/frame.html?target=${encodeURIComponent(`${baseURL}/tool/calculator`)}`);
        // The control's own frame renders; the application frame is refused by the browser.
        await expect(page.frameLocator("#own").locator("#own")).toHaveText("synthetic");
        await expect.poll(() => appRequests).toContain("200");
        const target = page.frames().find(frame => frame !== page.mainFrame() && !frame.url().startsWith(control.origin));
        expect(target, "application frame exists").toBeTruthy();
        await expect.poll(() => target!.url()).toBe("chrome-error://chromewebdata/");
        await expect(page.frameLocator("#target").getByRole("heading", { name: "Calculator" })).toHaveCount(0);
    });

    rawTest("page script cannot evaluate strings as code", async ({ page }) => {
        await recordViolations(page);
        await openHydrated(page);
        // The script is inserted from a timer so it runs from the page's own event loop. Code that runs
        // synchronously inside page.evaluate is exempt from eval checks (DevTools Runtime.evaluate).
        await page.evaluate(() => {
            setTimeout(() => {
                const element = document.createElement("script");
                element.textContent = [
                    "window.__inlineRan = true;",
                    "try { eval('window.__evalRan = true'); } catch (error) { window.__evalError = error.name; }",
                    "try { new Function('window.__functionRan = true')(); } catch (error) { window.__functionError = error.name; }",
                ].join("\n");
                document.body.append(element);
            }, 0);
        });
        await expect.poll(() => page.evaluate(() => (window as unknown as { __inlineRan?: boolean }).__inlineRan)).toBe(true);
        const state = await page.evaluate(() => {
            const scope = window as unknown as Record<string, unknown>;
            return { inline: scope.__inlineRan, evalRan: scope.__evalRan, evalError: scope.__evalError, functionRan: scope.__functionRan, functionError: scope.__functionError };
        });
        // Inline page script still runs: that is the documented 'unsafe-inline' limitation of DEF-02.
        expect(state).toEqual({ inline: true, evalRan: undefined, evalError: "EvalError", functionRan: undefined, functionError: "EvalError" });
        await expect.poll(() => violations(page)).toContainEqual({ directive: "script-src", blocked: "eval" });
    });

    rawTest("an injected base element cannot move the document base URI", async ({ page, baseURL }) => {
        await recordViolations(page);
        await openHydrated(page);
        const resolved = await page.evaluate(source => {
            const base = document.createElement("base");
            base.href = source;
            document.head.prepend(base);
            const link = document.createElement("a");
            link.href = "relative";
            return { base: document.baseURI, link: link.href };
        }, `${control.origin}/`);
        expect(resolved.base.startsWith(baseURL!)).toBe(true);
        expect(resolved.link.startsWith(`${baseURL}/`)).toBe(true);
        await expect.poll(() => violations(page)).toContainEqual({ directive: "base-uri", blocked: `${control.origin}/` });
    });

    rawTest("forms cannot submit to another origin and plugins cannot load", async ({ page }) => {
        await recordViolations(page);
        await openHydrated(page);
        control.hit.length = 0;
        await page.evaluate(source => {
            const embedded = document.createElement("object");
            embedded.data = `${source}/blank.html`;
            embedded.width = "10";
            embedded.height = "10";
            document.body.append(embedded);
        }, control.origin);
        await expect.poll(async () => (await violations(page)).map(item => item.directive)).toContain("object-src");
        expect(control.hit, "the plugin resource is never requested").toEqual([]);
        await page.evaluate(source => {
            const form = document.createElement("form");
            form.method = "get";
            form.action = `${source}/form`;
            document.body.append(form);
            form.submit();
        }, control.origin);
        await expect.poll(async () => (await violations(page)).some(item => item.directive === "form-action" && item.blocked.startsWith(`${control.origin}/form`))).toBe(true);
        // The blocked submission leaves the app document in place (read from the document itself,
        // because Playwright reports an empty page URL while the refused navigation is pending).
        expect(await page.evaluate(() => location.host)).toMatch(/^127\.0\.0\.1:/);
        expect(control.hit, "the form target is never requested").toEqual([]);
    });
});
