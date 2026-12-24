import { readdirSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import type { APIRequestContext, APIResponse, Page, TestInfo } from "@playwright/test";
import { expect, isolatedTest as rawTest, test } from "./support/fixture";
import { waitForHydration } from "./support/hydration";
import { expectedServedIdentity, resolveProviderLane } from "./support/providerLane";

/*
 * v0.6.1 M2 / M2-R1 (DEF-02): response security headers on real production-build responses, and
 * browser proof that the enforced policies block what they claim to block. Documents carry a
 * request-specific nonce policy (src/proxy.ts); worker-capable resources carry the worker policy
 * (next.config.ts). Expected values are written here independently of both owners. The provider
 * composition follows the lane's policy facts (test/e2e/support/providerLane.ts): policy sources
 * follow the build flags, so a preview build with NEXT_PUBLIC_ADSENSE_ENABLED=true carries the
 * AdSense sources although it never renders the loader (M2-R2, DEF-28).
 */

/** Stands for the request-specific nonce source when comparing policies. */
const NONCE = "'nonce-*'";
const NONCE_SOURCE = /^'nonce-([A-Za-z0-9+/]{22}==)'$/;

const policyFact = expectedServedIdentity(resolveProviderLane());
const provider = {
    adsense: policyFact.adsensePolicy,
    turnstile: policyFact.supportPolicy,
};

function expectedDocumentPolicy(): Record<string, string[]> {
    const script = ["'self'", NONCE];
    const connect = ["'self'", "blob:"];
    const image = ["'self'", "blob:", "data:"];
    const frame: string[] = [];
    if (provider.adsense) {
        // Trust propagates only from nonced loaders; Google documents no AdSense host list.
        script.push("'strict-dynamic'");
        connect.push("https:");
        image.push("https:");
        frame.push("https:");
    }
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

/** Worker-capable resources: application workers, the PDF.js worker, QPDF and the service worker. */
const WORKER_POLICY: Record<string, string[]> = {
    "default-src": ["'none'"],
    "script-src": ["'self'", "'wasm-unsafe-eval'"],
    "connect-src": ["'self'", "blob:"],
    "worker-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'none'"],
    "form-action": ["'none'"],
    "frame-ancestors": ["'none'"],
};

const DISABLED_FEATURE = ["camera", "microphone", "geolocation", "payment", "usb", "serial", "hid", "bluetooth", "midi", "display-capture", "xr-spatial-tracking"];

/** Parses one serialized policy into directive -> sorted source list; a repeated directive is an error.
 *  A nonce source is replaced by NONCE after its format is checked. */
function parsePolicy(value: string): Record<string, string[]> {
    const policy: Record<string, string[]> = {};
    for (const part of value.split(";").map(item => item.trim()).filter(Boolean)) {
        const [name, ...source] = part.split(/\s+/);
        const key = name.toLowerCase();
        if (key in policy) throw new Error(`duplicate directive ${key}`);
        policy[key] = source.map(item => item.startsWith("'nonce-") ? (NONCE_SOURCE.test(item) ? NONCE : `malformed ${item}`) : item).sort();
    }
    return policy;
}

/** The nonce of one document policy header. */
function policyNonce(value: string): string {
    const source = value.split(/[;\s]+/).find(item => item.startsWith("'nonce-")) ?? "";
    return NONCE_SOURCE.exec(source)?.[1] ?? "";
}

const sortedPolicy = (policy: Record<string, string[]>) =>
    Object.fromEntries(Object.entries(policy).map(([name, source]) => [name, [...source].sort()]));

function headerValues(response: APIResponse, name: string): string[] {
    return response.headersArray().filter(header => header.name.toLowerCase() === name).map(header => header.value);
}

type PolicyKind = "document" | "worker";

function expectSecurityHeaders(response: APIResponse, label: string, kind: PolicyKind = "document") {
    const policy = headerValues(response, "content-security-policy");
    expect(policy, `${label}: exactly one enforced policy`).toHaveLength(1);
    const expected = kind === "document" ? expectedDocumentPolicy() : WORKER_POLICY;
    expect(parsePolicy(policy[0]), `${label}: ${kind} policy`).toEqual(sortedPolicy(expected));
    if ((response.headers()["content-type"] ?? "").startsWith("text/html")) {
        // A nonce-bearing document must never be stored by a shared cache and replayed to another request.
        expect(response.headers()["cache-control"] ?? "", `${label}: document is not publicly cacheable`).not.toMatch(/\bpublic\b|s-maxage/);
        expect(response.headers()["cache-control"] ?? "", `${label}: document is not stored`).toMatch(/no-store/);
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

const JAVASCRIPT_MIME = /^application\/javascript/;

function workerBootstrapUrl(workerUrl: string | undefined, applicationOrigin: string): URL {
    if (!workerUrl) throw new Error("The Regex Tester did not create an application worker.");
    const url = new URL(workerUrl);
    if (url.origin !== applicationOrigin || url.username || url.password) {
        throw new Error("The worker was created outside the application origin.");
    }
    if (url.search || !/^\/_next\/static\/chunks\/turbopack-worker-[\w-]+\.js$/.test(url.pathname)) {
        throw new Error("The application worker URL did not identify a Turbopack bootstrap.");
    }
    return url;
}

async function discoverWorkerBootstrap(page: Page, baseURL: string | undefined, info: TestInfo): Promise<string> {
    if (!baseURL) throw new Error("Worker discovery requires the configured application base URL.");
    await page.goto("/tool/regex-tester");
    await waitForHydration(page);
    await page.getByLabel("Regular expression").fill("(a)(b)?()");
    await page.getByLabel("Test text").fill("za");

    const [worker] = await Promise.all([
        page.waitForEvent("worker"),
        page.getByRole("button", { name: "Run test" }).click(),
    ]);
    const bootstrap = workerBootstrapUrl(worker.url(), new URL(baseURL).origin);
    await info.attach("runtime-worker-identity", {
        body: JSON.stringify({ workerUrl: bootstrap.href, servedResource: new URL(bootstrap.pathname, bootstrap.origin).href }),
        contentType: "application/json",
    });
    await expect(page.getByRole("heading", { name: "Match 1 · UTF-16 offset 1" })).toBeVisible();
    return bootstrap.pathname;
}

function expectStaticResource(response: APIResponse, url: string, type: RegExp) {
    expect(response.status(), url).toBe(200);
    expect(response.headers()["content-type"] ?? "", url).toMatch(type);
    expectSecurityHeaders(response, url, "worker");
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
        ];
        for (const [url, status, type] of surface) {
            const response = await get(request, url);
            expect(response.status(), url).toBe(status);
            expect(response.headers()["content-type"] ?? "", url).toMatch(type);
            expectSecurityHeaders(response, url);
        }
        // The service worker is a worker: it carries the worker policy, not a document nonce.
        const serviceWorker = await get(request, "/sw.js");
        expect(serviceWorker.headers()["content-type"] ?? "").toMatch(/^application\/javascript/);
        expectSecurityHeaders(serviceWorker, "/sw.js", "worker");
        const redirect = await get(request, "/category/everyday");
        expect(redirect.headers().location).toBe("/category/converter");
    });

    test("static scripts, styles, worker scripts and WebAssembly keep their types, caching and headers", async ({ page, request, baseURL }, info) => {
        const bootstrap = await discoverWorkerBootstrap(page, baseURL, info);
        const markup = await (await get(request, "/tool/merge-pdf")).text();
        const script = markup.match(/\/_next\/static\/[^"']+\.js/)?.[0];
        const style = markup.match(/\/_next\/static\/[^"']+\.css/)?.[0];
        expect(script && style, "page references hashed script and style").toBeTruthy();
        const surface: [string, RegExp][] = [
            [script!, /^application\/javascript/],
            [style!, /^text\/css/],
            [bootstrap, JAVASCRIPT_MIME],
            [vendorFile("pdfjs", /^pdf\.worker\.mjs$/), /^application\/javascript/],
            [vendorFile("qpdf", /^qpdf\.js$/), /^application\/javascript/],
            [vendorFile("qpdf", /\.wasm$/), /^application\/wasm$/],
        ];
        // A response policy only governs a document or a worker global; on these resources it
        // applies exactly when one becomes a worker, so all of them carry the worker policy.
        for (const [url, type] of surface) {
            expectStaticResource(await get(request, url), url, type);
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
        } else if (url === "/redirect-worker.js") {
            response.writeHead(302, { location: "/probe-worker.js" });
            response.end();
        } else if (url === "/weak-worker-policy.js") {
            response.writeHead(200, { "content-type": "application/javascript", "content-security-policy": "default-src 'self'" });
            response.end();
        } else if (url === "/probe-worker.js") {
            response.writeHead(200, { "content-type": "application/javascript", ...cors });
            response.end("self.__crossOriginImport = true;");
        } else if (url === "/data") {
            response.writeHead(200, { "content-type": "application/json", ...cors });
            response.end('{"synthetic":true}');
        } else if (url === "/self-check.html") {
            response.writeHead(200, { "content-type": "text/html" });
            response.end('<!doctype html><script src="/probe.js"></script><script>fetch("/data").then(r => r.json()).then(v => { window.__selfData = v.synthetic; });</script>');
        } else if (url === "/frame.html") {
            response.writeHead(200, { "content-type": "text/html" });
            response.end('<!doctype html><iframe id="own" src="/blank.html"></iframe><iframe id="target"></iframe>');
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

// AdSense builds add 'strict-dynamic': scripts created through DOM APIs by already-running script
// inherit trust (CSP Level 3), so DOM-API injection is not a negative control there. Injected markup
// (parser-inserted scripts and handlers) stays blocked under every policy; see the markup test.
const STRICT_DYNAMIC_REASON = "'strict-dynamic' (AdSense builds) trusts scripts created by running script; covered by the injected-markup control and the recorded residual";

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
        rawTest.skip(provider.adsense, STRICT_DYNAMIC_REASON);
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

    rawTest("the framing control does not accept a target from the request URL", async ({ request }) => {
        const response = await request.get(`${control.origin}/frame.html?target=unexpected-target-marker`);
        expect(response.status()).toBe(404);
        expect(await response.text()).not.toContain("unexpected-target-marker");
    });

    rawTest("a cross-origin page cannot frame the application", async ({ page, baseURL }) => {
        const applicationUrl = new URL("/tool/calculator", baseURL).href;
        await page.goto(`${control.origin}/frame.html`);
        // The control's own frame renders; the application frame is refused by the browser.
        await expect(page.frameLocator("#own").locator("#own")).toHaveText("synthetic");
        const iframe = page.locator("#target");
        const target = await (await iframe.elementHandle())?.contentFrame();
        expect(target, "application frame exists").toBeTruthy();
        const [response] = await Promise.all([
            page.waitForResponse(response => response.url() === applicationUrl),
            iframe.evaluate((element: HTMLIFrameElement, url) => { element.src = url; }, applicationUrl),
        ]);
        expect(response.status()).toBe(200);
        await expect.poll(() => target!.url()).toBe("chrome-error://chromewebdata/");
        await expect(page.frameLocator("#target").getByRole("heading", { name: "Calculator" })).toHaveCount(0);
    });

    rawTest("page script cannot evaluate strings as code", async ({ page }) => {
        await recordViolations(page);
        await openHydrated(page);
        // The probe runs as a trusted script (it carries the page's own nonce, the positive control)
        // from a timer, so it executes in the page's event loop: code run synchronously by
        // page.evaluate is exempt from eval checks (DevTools Runtime.evaluate).
        await insertScript(page, [
            "window.__trustedRan = true;",
            "try { eval('window.__evalRan = true'); } catch (error) { window.__evalError = error.name; }",
            "try { new Function('window.__functionRan = true')(); } catch (error) { window.__functionError = error.name; }",
        ].join("\n"), "page");
        await expect.poll(() => windowValue(page, "__trustedRan")).toBe(true);
        const state = await page.evaluate(() => {
            const scope = window as unknown as Record<string, unknown>;
            return { evalRan: scope.__evalRan, evalError: scope.__evalError, functionRan: scope.__functionRan, functionError: scope.__functionError };
        });
        expect(state).toEqual({ evalRan: undefined, evalError: "EvalError", functionRan: undefined, functionError: "EvalError" });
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

/** Reads one window property set by a probe. */
const windowValue = (page: Page, name: string): Promise<unknown> =>
    page.evaluate(key => (window as unknown as Record<string, unknown>)[key], name);

/** Inserts an inline script from a page timer: "none" has no nonce, "wrong" a well-formed foreign nonce,
 *  "page" the nonce of the page's own trusted scripts (read through the nonce property). */
async function insertScript(page: Page, source: string, nonce: "none" | "wrong" | "page") {
    await page.evaluate(([text, kind]) => {
        const trusted = (document.querySelector("script[nonce]") as HTMLScriptElement | null)?.nonce ?? "";
        setTimeout(() => {
            const element = document.createElement("script");
            if (kind === "wrong") element.nonce = "AAAAAAAAAAAAAAAAAAAAAA==";
            if (kind === "page") element.nonce = trusted;
            element.textContent = text;
            document.body.append(element);
        }, 0);
    }, [source, nonce] as const);
}

test.describe("request-specific document nonces", () => {
    test("independent document responses carry different nonces that match their own scripts", async ({ request }) => {
        for (const url of ["/", "/tool/calculator", "/no-such-page"]) {
            const first = await get(request, url);
            const second = await get(request, url);
            const nonce = [first, second].map(response => policyNonce(headerValues(response, "content-security-policy")[0] ?? ""));
            expect(nonce[0], `${url}: first nonce is 16 random bytes`).toMatch(/^[A-Za-z0-9+/]{22}==$/);
            expect(nonce[1], `${url}: second nonce is 16 random bytes`).toMatch(/^[A-Za-z0-9+/]{22}==$/);
            expect(nonce[0], `${url}: nonces differ per response`).not.toBe(nonce[1]);
            for (const [index, response] of [first, second].entries()) {
                const html = await response.text();
                const script = [...html.matchAll(/<script\b[^>]*>/g)].map(match => match[0]);
                expect(script.length, `${url}: document has scripts`).toBeGreaterThan(0);
                for (const tag of script) expect(tag, `${url}: every script carries the response nonce`).toContain(`nonce="${nonce[index]}"`);
            }
        }
    });

    test("a caller-supplied nonce never becomes the trusted nonce", async ({ request }) => {
        const spoofed = "QUFBQUFBQUFBQUFBQUFBQQ==";
        const response = await request.get("/tool/calculator", {
            headers: { "x-nonce": spoofed, "content-security-policy": `script-src 'nonce-${spoofed}'` },
        });
        const policy = headerValues(response, "content-security-policy");
        expect(policy).toHaveLength(1);
        expect(policyNonce(policy[0])).toMatch(/^[A-Za-z0-9+/]{22}==$/);
        expect(policy[0]).not.toContain(spoofed);
        expect(await response.text()).not.toContain(spoofed);
    });
});

rawTest.describe("document nonce negative controls", () => {
    rawTest("injected markup scripts, external scripts and handlers never run under any policy", async ({ page, baseURL }) => {
        // A reflected or stored markup injection: the payload arrives in the document HTML itself.
        const control = await startControlServer();
        try {
            await page.route(`${baseURL}/`, async route => {
                const response = await route.fetch();
                const payload = `<script>window.__markupInline = true;</script><script src="${control.origin}/probe.js"></script><img src="data:,x" onerror="window.__markupHandler = true">`;
                await route.fulfill({ response, body: (await response.text()).replace("</body>", `${payload}</body>`) });
            });
            await recordViolations(page);
            await openHydrated(page);
            await expect.poll(async () => (await violations(page)).filter(item => item.directive.startsWith("script-src")).length).toBeGreaterThanOrEqual(3);
            expect(await violations(page)).toContainEqual({ directive: "script-src-attr", blocked: "inline" });
            expect(await violations(page)).toContainEqual({ directive: "script-src-elem", blocked: "inline" });
            expect(await violations(page)).toContainEqual({ directive: "script-src-elem", blocked: `${control.origin}/probe.js` });
            expect(await windowValue(page, "__markupInline")).toBeUndefined();
            expect(await windowValue(page, "__markupHandler")).toBeUndefined();
            expect(await windowValue(page, "__crossOriginScript")).toBeUndefined();
            expect(control.hit).toEqual([]);
        } finally {
            await control.close();
        }
    });

    rawTest("under 'strict-dynamic' a script created by running script inherits trust (recorded provider residual)", async ({ page }) => {
        rawTest.skip(!provider.adsense, "Only AdSense builds carry 'strict-dynamic'");
        await openHydrated(page);
        await insertScript(page, "window.__domCreated = true;", "none");
        await expect.poll(() => windowValue(page, "__domCreated")).toBe(true);
    });

    rawTest("injected inline scripts and handlers without the page nonce never run; trusted ones do", async ({ page }) => {
        rawTest.skip(provider.adsense, STRICT_DYNAMIC_REASON);
        await recordViolations(page);
        await openHydrated(page);
        await insertScript(page, "window.__noNonce = true;", "none");
        await insertScript(page, "window.__wrongNonce = true;", "wrong");
        await page.evaluate(() => {
            setTimeout(() => {
                const image = document.createElement("img");
                image.setAttribute("onerror", "window.__handler = true");
                image.src = "data:,not-an-image";
                document.body.append(image);
            }, 0);
        });
        await insertScript(page, "window.__trusted = true;", "page");
        await expect.poll(() => windowValue(page, "__trusted"), "positive control: a script with the page nonce runs").toBe(true);
        await expect.poll(async () => (await violations(page)).filter(item => item.directive === "script-src-attr").length).toBeGreaterThan(0);
        await expect.poll(async () => (await violations(page)).filter(item => item.directive === "script-src-elem" && item.blocked === "inline").length).toBe(2);
        expect(await windowValue(page, "__noNonce")).toBeUndefined();
        expect(await windowValue(page, "__wrongNonce")).toBeUndefined();
        expect(await windowValue(page, "__handler")).toBeUndefined();
    });
});

rawTest.describe("worker policy negative controls", () => {
    // The application service worker would answer /_next/static/ requests before page routing.
    rawTest.use({ serviceWorkers: "block" });
    let control: ControlServer;
    rawTest.beforeAll(async () => { control = await startControlServer(); });
    rawTest.afterAll(async () => { await control.close(); });

    rawTest("worker bootstrap discovery rejects absent or unexpected runtime identity", () => {
        const origin = "http://127.0.0.1:3100";
        expect(() => workerBootstrapUrl(undefined, origin)).toThrow("did not create an application worker");
        expect(() => workerBootstrapUrl("malformed", origin)).toThrow();
        expect(() => workerBootstrapUrl(origin + "/unrelated.js", origin)).toThrow("did not identify a Turbopack bootstrap");
        expect(() => workerBootstrapUrl("http://localhost:3100/_next/static/chunks/turbopack-worker-control.js", origin))
            .toThrow("outside the application origin");
    });

    rawTest("worker bootstrap response checks reject errors, redirects, wrong MIME and missing or weakened policy", async ({ request }) => {
        const controls = [
            ["/missing-worker.js", 404, "404"],
            ["/redirect-worker.js", 302, "302"],
            ["/blank.html", 200, "text/html"],
            ["/probe-worker.js", 200, "exactly one enforced policy"],
            ["/weak-worker-policy.js", 200, "worker policy"],
        ] as const;
        for (const [resource, status, rejection] of controls) {
            const response = await get(request, control.origin + resource);
            expect(response.status(), resource).toBe(status);
            expect(() => expectStaticResource(response, resource, JAVASCRIPT_MIME)).toThrow(rejection);
        }
    });

    rawTest("a worker served with the worker policy cannot evaluate strings, import or connect cross-origin, but compiles WebAssembly", async ({ page, request, baseURL }, info) => {
        // Validate the actual bootstrap response before giving its policy to the synthetic probe.
        const bootstrap = await discoverWorkerBootstrap(page, baseURL, info);
        const real = await get(request, bootstrap);
        expectStaticResource(real, bootstrap, JAVASCRIPT_MIME);
        const probeHeaders = real.headers();
        const probePath = "/_next/static/chunks/m2r1-worker-probe.js";
        await page.route(`${baseURL}${probePath}`, async route => {
            // Transport headers describe the real body only; every other header is served unchanged.
            const served = Object.fromEntries(Object.entries(probeHeaders).filter(([name]) => !["content-encoding", "content-length", "transfer-encoding"].includes(name)));
            await route.fulfill({
                status: 200,
                headers: served,
                body: `
                    const out = {};
                    try { eval("1"); out.eval = "ran"; } catch (error) { out.eval = error.name; }
                    try { new Function("return 1")(); out.fn = "ran"; } catch (error) { out.fn = error.name; }
                    try { importScripts(${JSON.stringify(`${control.origin}/probe-worker.js`)}); out.importScripts = "ran"; } catch (error) { out.importScripts = error.name; }
                    (async () => {
                        out.fetch = await fetch(${JSON.stringify(`${control.origin}/data`)}).then(() => "loaded", error => error.name);
                        out.sameOrigin = await fetch("/api/health").then(response => response.status, () => -1);
                        try { await WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])); out.wasm = "compiled"; } catch (error) { out.wasm = error.name; }
                        postMessage(out);
                    })();`,
            });
        });
        await openHydrated(page);
        control.hit.length = 0;
        const result = await page.evaluate(url => new Promise(resolve => {
            setTimeout(() => {
                const worker = new Worker(url);
                worker.onmessage = event => { resolve(event.data); worker.terminate(); };
                worker.onerror = event => resolve({ error: event.message });
            }, 0);
        }), probePath);
        expect.soft(result, "worker behavior under the served policy").toEqual({ eval: "EvalError", fn: "EvalError", importScripts: "NetworkError", fetch: "TypeError", sameOrigin: 200, wasm: "compiled" });
        expect.soft(control.hit, "the worker reached no cross-origin resource").toEqual([]);
        expect(parsePolicy(probeHeaders["content-security-policy"] ?? ""), "served worker policy").toEqual(sortedPolicy(WORKER_POLICY));
    });

    rawTest("a document cannot start a worker from a blob or data URL", async ({ page }) => {
        await recordViolations(page);
        await openHydrated(page);
        // A refused worker is reported asynchronously: it never posts its message and fires "error".
        const start = (url: string) => page.evaluate(source => new Promise<string>(resolve => {
            setTimeout(() => {
                try {
                    const worker = new Worker(source === "blob" ? URL.createObjectURL(new Blob(["postMessage('ran')"], { type: "text/javascript" })) : source);
                    worker.onmessage = () => { resolve("ran"); worker.terminate(); };
                    worker.onerror = () => resolve("refused");
                } catch (error) { resolve((error as Error).name); }
            }, 0);
        }), url);
        expect(await start("blob")).not.toBe("ran");
        expect(await start("data:text/javascript,postMessage('ran')")).not.toBe("ran");
        await expect.poll(async () => (await violations(page)).filter(item => item.directive === "worker-src").length).toBeGreaterThan(0);
    });
});
