import { test, expect, type CreateIsolatedContext } from "./support/fixture";

// The sitemap is the existing list of public routes: 5 site pages, 30 tools, 7 categories, the Workflows hub, its 4 workflows, and the guide hub (the 4 former manual guides now redirect and are not listed).
async function publicPath(request: import("@playwright/test").APIRequestContext): Promise<string[]> {
    const response = await request.get("/sitemap.xml");
    expect(response.ok()).toBe(true);
    const body = await response.text();
    return [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]).pathname);
}

// Independent expectation for all 48 sitemap identities; production code keeps no second title table.
const expectedTitle: Record<string, string> = {
    "/": "Browser Tools for PDFs, Images and Text - iworkhere",
    "/discover": "All Tools - iworkhere",
    "/about": "About - iworkhere",
    "/contact": "Contact Us - iworkhere",
    "/privacy": "Privacy Policy - iworkhere",
    "/category/document": "PDF Tools - iworkhere",
    "/category/image": "Image Tools - iworkhere",
    "/category/text": "Text Tools - iworkhere",
    "/category/math": "Math Tools - iworkhere",
    "/category/converter": "Converters - iworkhere",
    "/category/time": "Time Tools - iworkhere",
    "/category/developer": "Developer Tools - iworkhere",
    "/tool/merge-pdf": "Merge PDF Files Online - iworkhere",
    "/tool/split-pdf": "Split PDF Pages Online - iworkhere",
    "/tool/images-to-pdf": "Images to PDF Converter - iworkhere",
    "/tool/pdf-to-image": "PDF to JPG and PNG Converter - iworkhere",
    "/tool/compress-pdf": "Compress PDF Files Online - iworkhere",
    "/tool/slugify": "Slug Generator - iworkhere",
    "/tool/calculator": "Online Calculator - iworkhere",
    "/tool/length-converter": "Length Converter - iworkhere",
    "/tool/html-text-extractor": "Text and HTML Converter - iworkhere",
    "/tool/weight-converter": "Weight Converter - iworkhere",
    "/tool/time-arithmetic": "Add and Subtract Time - iworkhere",
    "/tool/image-resizer": "Image Resizer - iworkhere",
    "/tool/image-compressor": "Image Compressor - iworkhere",
    "/tool/image-converter": "JPG, PNG and WebP Converter - iworkhere",
    "/tool/heic-converter": "HEIC to JPG and PNG Converter - iworkhere",
    "/tool/json-formatter": "JSON Formatter and Validator - iworkhere",
    "/tool/word-character-counter": "Word and Character Counter - iworkhere",
    "/tool/qr-code-generator": "QR Code Generator - iworkhere",
    "/tool/password-generator": "Password Generator - iworkhere",
    "/tool/uuid-generator": "UUID Generator - iworkhere",
    "/tool/base64-encoder-decoder": "Base64 Encoder and Decoder - iworkhere",
    "/tool/url-encoder-decoder": "URL Encoder and Decoder - iworkhere",
    "/tool/jwt-decoder": "JWT Decoder - iworkhere",
    "/tool/regex-tester": "Regex Tester - iworkhere",
    "/tool/hash-generator": "Hash Generator - iworkhere",
    "/tool/text-diff": "Text Diff Checker - iworkhere",
    "/tool/markdown-to-html": "Markdown and HTML Converter - iworkhere",
    "/tool/timestamp-date-converter": "Unix Timestamp and Date Converter - iworkhere",
    "/tool/age-calculator": "Age Calculator by Birth Date - iworkhere",
    "/tool/percentage-calculator": "Percentage Calculator - iworkhere",
    "/workflows": "Workflows - iworkhere",
    "/workflows/prepare-image-for-upload": "Prepare an Image for Upload - iworkhere",
    "/workflows/heic-photos-to-pdf": "HEIC Photos to PDF - iworkhere",
    "/workflows/assemble-pdf-packet": "Assemble a PDF Packet - iworkhere",
    "/workflows/pdf-pages-for-slides": "PDF Pages for Slides - iworkhere",
    "/guide": "Find the Right Tool or Workflow - iworkhere",
};
const notFoundTitle = "Page Not Found - iworkhere";

test("every public URL has its descriptive browser title in initial HTML and the live DOM, with its own canonical path and description", async ({ page, request }) => {
    const pathList = await publicPath(request);
    expect(pathList).toHaveLength(48);
    expect(new Set(pathList).size).toBe(48);
    expect([...pathList].sort()).toEqual(Object.keys(expectedTitle).sort());
    expect(new Set(Object.values(expectedTitle)).size).toBe(48);
    const descriptionList = new Set<string>();
    for (const path of pathList) {
        const html = await (await request.get(path)).text();
        expect(html.match(/<title>([^<]*)<\/title>/g), path).toEqual([`<title>${expectedTitle[path]}</title>`]);
        await page.goto(path);
        expect(await page.title(), path).toBe(expectedTitle[path]);
        expect(await page.evaluate(() => document.title)).toBe(expectedTitle[path]);
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", path === "/" ? "https://iworkhere.space" : `https://iworkhere.space${path}`);
        const description = await page.locator('meta[name="description"]').getAttribute("content");
        expect(description, path).toBeTruthy();
        descriptionList.add(description!);
        await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", expect.stringMatching(/ — iworkhere\.space$/));
        expect((await page.evaluate(readDocumentMetadata)).robots.flatMap(robotsToken), path).toEqual(validRobotsToken);
    }
    expect(descriptionList.size, "page-specific descriptions").toBeGreaterThanOrEqual(25);
});

test("the browser title stays correct after client-side navigation, reload, history and query state", async ({ page }) => {
    await page.goto("/");
    await expect.poll(() => page.title()).toBe(expectedTitle["/"]);
    const navigation = page.getByRole("navigation", { name: "Primary navigation" });
    await revealNavigation(page);
    await navigation.getByRole("link", { name: "All tools", exact: true }).click();
    await expect(page).toHaveURL(/\/discover$/);
    await expect.poll(() => page.title()).toBe(expectedTitle["/discover"]);
    await page.getByRole("contentinfo").getByRole("link", { name: "About", exact: true }).click();
    await expect(page).toHaveURL(/\/about$/);
    await expect.poll(() => page.title()).toBe(expectedTitle["/about"]);
    await page.getByRole("contentinfo").getByRole("link", { name: "Privacy Policy", exact: true }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect.poll(() => page.title()).toBe(expectedTitle["/privacy"]);
    await page.reload();
    await expect.poll(() => page.title()).toBe(expectedTitle["/privacy"]);
    await page.goBack();
    await expect(page).toHaveURL(/\/about$/);
    await expect.poll(() => page.title()).toBe(expectedTitle["/about"]);
    await page.goForward();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect.poll(() => page.title()).toBe(expectedTitle["/privacy"]);
});

test("a query-bearing tool URL keeps its title and a query-free canonical", async ({ page }) => {
    await page.goto("/tool/calculator?a=10&b=2");
    await expect.poll(() => page.title()).toBe(expectedTitle["/tool/calculator"]);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://iworkhere.space/tool/calculator");
});

// Below 1024px every destination sits inside the Menu, so open it before reading the links.
async function revealNavigation(page: import("@playwright/test").Page) {
    if ((page.viewportSize()?.width ?? 1280) < 1024) await page.getByRole("button", { name: "Menu", exact: true }).click();
}

test("primary navigation is Home, All tools, Workflows, Guides, with the populated categories in a separate list in registry order", async ({ page, request }) => {
    const categoryPath = (await publicPath(request)).filter(path => path.startsWith("/category/"));
    expect(categoryPath).toHaveLength(7);
    await page.goto("/");
    await revealNavigation(page);
    const primary = await page.locator('nav[aria-label="Primary navigation"] [data-primary-nav-list] > li > a').evaluateAll(list => list.map(link => link.getAttribute("href")));
    expect(primary).toEqual(["/", "/discover", "/workflows", "/guide"]);
    const category = await page.locator('nav[aria-label="Primary navigation"] [data-category-nav-list] a').evaluateAll(list => list.map(link => link.getAttribute("href")));
    expect(category).toHaveLength(7);
    expect([...category].sort()).toEqual([...categoryPath].sort());
    // Hidden desktop dropdown links are not in the role tree, so count the DOM anchors: four primary plus seven categories.
    await expect(page.locator('nav[aria-label="Primary navigation"] a')).toHaveCount(11);
});

test("Guides is the last primary link in keyboard order, the category disclosure follows it, and About is only in the footer", async ({ page }) => {
    await page.goto("/about");
    await revealNavigation(page);
    const navigation = page.getByRole("navigation", { name: "Primary navigation" });
    await expect(navigation.locator('a[href="/about"]')).toHaveCount(0);
    const guides = navigation.getByRole("link", { name: "Guides", exact: true });
    await guides.focus();
    await page.keyboard.press("Tab");
    // After Guides the next stop is still inside navigation: the Categories disclosure on desktop, the first category link in the Menu.
    expect(await page.evaluate(() => !!document.activeElement?.closest('nav[aria-label="Primary navigation"]'))).toBe(true);
    if ((page.viewportSize()?.width ?? 1280) >= 1024) await expect(page.getByRole("button", { name: "Categories", exact: true })).toBeFocused();
    else await expect(navigation.locator('[data-category-nav-list] a').first()).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(guides).toBeFocused();
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "About", exact: true })).toHaveCount(1);
});

const expected404 = "Failed to load resource: the server responded with a status of 404 (Not Found)";

// Valid public pages are indexable only in production; preview and development builds forbid indexing.
// This expectation is independent of the production isIndexable helper.
const productionIndexing = process.env.VERCEL_ENV === undefined || process.env.VERCEL_ENV === "production";
const validRobotsToken = productionIndexing ? ["index", "follow"] : ["noindex", "nofollow"];
const affirmativeRobotsToken = new Set(["index", "follow", "all"]);

// Normalized exact directive tokens: "NoIndex , nofollow" -> ["noindex", "nofollow"].
// Exact tokens keep "index" distinct from "noindex" and "follow" distinct from "nofollow".
function robotsToken(content: string): string[] {
    return content.split(",").map(token => token.trim().toLowerCase()).filter(token => token.length > 0);
}

// Every reason a missing resource's robots directives (all meta elements plus any X-Robots-Tag header)
// are not an unambiguous noindex and nofollow. "none" means both. An empty result is the only pass.
function missingResourceRobotsViolation(directiveList: string[]): string[] {
    const token = directiveList.flatMap(robotsToken);
    const violation: string[] = [];
    if (token.length === 0) violation.push("no robots directive");
    if (!token.includes("noindex") && !token.includes("none")) violation.push("noindex missing");
    if (!token.includes("nofollow") && !token.includes("none")) violation.push("nofollow missing");
    for (const value of token) {
        if (affirmativeRobotsToken.has(value)) violation.push(`affirmative directive "${value}"`);
    }
    return violation;
}

interface DocumentMetadata {
    title: string;
    robots: string[];
    canonical: string[];
    description: string[];
    social: string[];
}

// Runs inside the page: reads parsed document metadata, never the serialized React payload.
function readDocumentMetadata(): DocumentMetadata {
    const attribute = (selector: string, name: string) => Array.from(document.querySelectorAll(selector)).map(node => node.getAttribute(name) ?? "");
    return {
        title: document.title,
        robots: attribute('meta[name="robots"], meta[name="googlebot"]', "content"),
        canonical: attribute('link[rel="canonical"]', "href"),
        description: attribute('meta[name="description"]', "content"),
        social: Array.from(document.querySelectorAll('meta[property^="og:"], meta[name^="twitter:"]')).map(node => `${node.getAttribute("property") ?? node.getAttribute("name")}=${node.getAttribute("content")}`),
    };
}

// Installed before any document parses: records every robots directive ever inserted or rewritten in place,
// including streamed metadata.
function recordRobotsHistory() {
    const history: string[] = [];
    (window as unknown as { __robotsHistory: string[] }).__robotsHistory = history;
    const selector = 'meta[name="robots"], meta[name="googlebot"]';
    const record = (node: Node) => {
        if (!(node instanceof Element)) return;
        const candidate = node.matches(selector) ? [node] : Array.from(node.querySelectorAll(selector));
        for (const meta of candidate) history.push(meta.getAttribute("content") ?? "");
    };
    new MutationObserver(list => {
        for (const mutation of list) {
            if (mutation.type === "attributes") record(mutation.target);
            else mutation.addedNodes.forEach(record);
        }
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["content", "name"] });
}

// Counts React Suspense boundaries still waiting for streamed content.
function pendingStreamBoundaryCount(): number {
    const walker = document.createTreeWalker(document, NodeFilter.SHOW_COMMENT);
    let count = 0;
    while (walker.nextNode()) if ((walker.currentNode as Comment).data === "$?") count += 1;
    return count;
}

type Page = import("@playwright/test").Page;

// Metadata is complete when the app has hydrated (the Themes control enables after hydration),
// no streamed boundary is pending, and the document title has reached the expected value.
async function settleMetadata(page: Page, title: string) {
    await expect(page.getByRole("button", { name: "Themes", exact: true })).toBeEnabled();
    await expect.poll(() => page.evaluate(pendingStreamBoundaryCount)).toBe(0);
    await expect.poll(() => page.title()).toBe(title);
}

function expectMissingResourceMetadata(metadata: DocumentMetadata, label: string) {
    expect(metadata.title, `${label} title`).toBe(notFoundTitle);
    expect(missingResourceRobotsViolation(metadata.robots), `${label} robots ${JSON.stringify(metadata.robots)}`).toEqual([]);
    expect(metadata.canonical, `${label} inherits no canonical`).toEqual([]);
    expect(metadata.description, `${label} inherits no description`).toEqual([]);
    expect(metadata.social, `${label} inherits no social metadata`).toEqual([]);
}

async function expectRobotsHistoryOnlyMissingResource(page: Page, label: string) {
    const history = await page.evaluate(() => (window as unknown as { __robotsHistory: string[] }).__robotsHistory);
    expect(missingResourceRobotsViolation(history), `${label} robots history ${JSON.stringify(history)}`).toEqual([]);
}

async function resetRobotsHistory(page: Page) {
    await page.evaluate(() => { (window as unknown as { __robotsHistory: string[] }).__robotsHistory.length = 0; });
}

// Actual App Router client-side navigation through the router Next exposes on window; not a document load.
async function routerPush(page: Page, href: string) {
    await page.evaluate(target => (window as unknown as { next: { router: { push(href: string): void } } }).next.router.push(target), href);
}

const validStartPath = "/tool/calculator";

async function expectValidMetadata(page: Page, path: string) {
    await settleMetadata(page, expectedTitle[path]);
    const metadata = await page.evaluate(readDocumentMetadata);
    expect(metadata.robots.flatMap(robotsToken), `${path} robots`).toEqual(validRobotsToken);
    expect(metadata.canonical, `${path} canonical`).toEqual([`https://iworkhere.space${path}`]);
}

// A 404 response logs one browser resource message; every other console error or page error still fails.
async function openInvalidPage(createIsolatedContext: CreateIsolatedContext, viewport: import("@playwright/test").ViewportSize | null) {
    const context = await createIsolatedContext({ viewport });
    await context.addInitScript(recordRobotsHistory);
    const page = await context.newPage();
    const unexpected: string[] = [];
    page.on("pageerror", error => unexpected.push(error.message));
    page.on("console", message => {
        if (message.type() === "error" && message.text() !== expected404) unexpected.push(message.text());
    });
    return { context, page, unexpected };
}

test("robots evaluation uses exact tokens and rejects contradictory or partial missing-resource directives", () => {
    expect(robotsToken(" NoIndex ,nofollow ")).toEqual(["noindex", "nofollow"]);
    expect(missingResourceRobotsViolation(["noindex", "noindex, nofollow"])).toEqual([]);
    expect(missingResourceRobotsViolation(["none"])).toEqual([]);
    // Negative controls: the inherited affirmative tag beside a negative one, and a partial negative.
    expect(missingResourceRobotsViolation(["index, follow", "noindex, nofollow"])).toEqual(['affirmative directive "index"', 'affirmative directive "follow"']);
    expect(missingResourceRobotsViolation(["noindex, follow"])).toEqual(["nofollow missing", 'affirmative directive "follow"']);
    expect(missingResourceRobotsViolation(["noindex"])).toEqual(["nofollow missing"]);
    expect(missingResourceRobotsViolation([])).toEqual(["no robots directive", "noindex missing", "nofollow missing"]);
    // Substring matching would wrongly accept "index" via "noindex"; exact tokens do not.
    expect(robotsToken("noindex, nofollow")).not.toContain("index");
    expect(robotsToken("noindex, nofollow")).not.toContain("follow");
});

const invalidRoute = [
    { family: "unmatched site path", path: "/no-such-page" },
    { family: "tool", path: "/tool/xyz" },
    { family: "category", path: "/category/xyz" },
    { family: "guide", path: "/guide/xyz" },
    { family: "workflow", path: "/workflows/xyz" },
];

for (const { family, path } of invalidRoute) {
    test.describe(`missing ${family} resource ${path}`, () => {
        test("direct HTTP response is 404 and its parsed HTML forbids indexing without inherited Home metadata", async ({ createIsolatedContext, request }) => {
            const response = await request.get(path, { maxRedirects: 0 });
            expect(response.status()).toBe(404);
            const header = response.headers()["x-robots-tag"];
            const html = await response.text();
            const context = await createIsolatedContext({ javaScriptEnabled: false });
            const parser = await context.newPage();
            await parser.setContent(html, { waitUntil: "domcontentloaded" });
            const metadata = await parser.evaluate(readDocumentMetadata);
            await context.close();
            if (header !== undefined) expect(missingResourceRobotsViolation([header]), "X-Robots-Tag").toEqual([]);
            expectMissingResourceMetadata(metadata, `${path} initial HTML`);
            const sitemap = await (await request.get("/sitemap.xml")).text();
            expect(sitemap).not.toContain(path);
        });

        test("direct navigation and reload keep only negative directives through hydration and streaming", async ({ createIsolatedContext }, testInfo) => {
            const { context, page, unexpected } = await openInvalidPage(createIsolatedContext, testInfo.project.use.viewport ?? null);
            expect((await page.goto(path))?.status()).toBe(404);
            await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
            await settleMetadata(page, notFoundTitle);
            expectMissingResourceMetadata(await page.evaluate(readDocumentMetadata), `${path} final DOM`);
            await expectRobotsHistoryOnlyMissingResource(page, path);
            expect((await page.reload())?.status()).toBe(404);
            await settleMetadata(page, notFoundTitle);
            expectMissingResourceMetadata(await page.evaluate(readDocumentMetadata), `${path} after reload`);
            await expectRobotsHistoryOnlyMissingResource(page, `${path} after reload`);
            expect(unexpected).toEqual([]);
            await context.close();
        });

        test("client-side App Router navigation from a valid page, then back and forward", async ({ createIsolatedContext }, testInfo) => {
            const { context, page, unexpected } = await openInvalidPage(createIsolatedContext, testInfo.project.use.viewport ?? null);
            expect((await page.goto(validStartPath))?.status()).toBe(200);
            await expectValidMetadata(page, validStartPath);
            await resetRobotsHistory(page);
            const documentRequest: string[] = [];
            page.on("request", request => { if (request.resourceType() === "document") documentRequest.push(new URL(request.url()).pathname); });
            await routerPush(page, path);
            await expect(page).toHaveURL(url => url.pathname === path);
            await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
            await settleMetadata(page, notFoundTitle);
            // Next may fall back to a document load for a route it cannot match on the client; record which happened.
            testInfo.annotations.push({ type: "router-transition", description: documentRequest.length === 0 ? "soft (no document request)" : `hard fallback: ${documentRequest.join(", ")}` });
            expectMissingResourceMetadata(await page.evaluate(readDocumentMetadata), `${path} after client navigation`);
            // After a soft transition the history holds only directives inserted since the reset; after a hard fallback it is the new document's own.
            await expectRobotsHistoryOnlyMissingResource(page, `${path} after client navigation`);
            await page.goBack();
            await expect(page).toHaveURL(url => url.pathname === validStartPath);
            await expectValidMetadata(page, validStartPath);
            await page.goForward();
            await expect(page).toHaveURL(url => url.pathname === path);
            await settleMetadata(page, notFoundTitle);
            expectMissingResourceMetadata(await page.evaluate(readDocumentMetadata), `${path} after forward`);
            expect(unexpected).toEqual([]);
            await context.close();
        });

        test("client-side App Router navigation from the missing resource to a valid page restores indexable metadata", async ({ createIsolatedContext }, testInfo) => {
            const { context, page, unexpected } = await openInvalidPage(createIsolatedContext, testInfo.project.use.viewport ?? null);
            expect((await page.goto(path))?.status()).toBe(404);
            await settleMetadata(page, notFoundTitle);
            await routerPush(page, validStartPath);
            await expect(page).toHaveURL(url => url.pathname === validStartPath);
            await expectValidMetadata(page, validStartPath);
            expect(unexpected).toEqual([]);
            await context.close();
        });
    });
}

test("deeper and malformed invalid paths return 404 and forbid indexing in HTML and the hydrated DOM", async ({ createIsolatedContext, request }, testInfo) => {
    const { context, page, unexpected } = await openInvalidPage(createIsolatedContext, testInfo.project.use.viewport ?? null);
    for (const path of ["/tool/xyz/deeper", "/category/xyz/deeper", "/guide/xyz/deeper", "/workflows/xyz/deeper", "/no-such/deeper/path", "/tool/XYZ%20bad", "/category/%00"]) {
        const response = await request.get(path, { maxRedirects: 0 });
        expect(response.status(), path).toBe(404);
        expect((await page.goto(path))?.status(), path).toBe(404);
        await settleMetadata(page, notFoundTitle);
        expectMissingResourceMetadata(await page.evaluate(readDocumentMetadata), `${path} final DOM`);
    }
    expect(unexpected).toEqual([]);
    await context.close();
});
