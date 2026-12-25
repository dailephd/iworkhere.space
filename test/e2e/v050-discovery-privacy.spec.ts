import type { BrowserContext, Page, ViewportSize } from "@playwright/test";
import { expect, isolatedTest as test, type CreateIsolatedContext } from "./support/fixture";
import { waitForHydration } from "./support/hydration";
import { expectPopupDestination, holdNewTabNavigation, openToolPopup, waitForProtectedTool } from "./support/providerNewTab";

const DOCUMENT_MARKER = "data-test-document";
const DOCUMENT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

async function installDocumentMarker(context: BrowserContext): Promise<void> {
    await context.addInitScript(() => {
        document.addEventListener("DOMContentLoaded", () => {
            document.documentElement.dataset.testDocument = crypto.randomUUID();
        }, { once: true });
    });
}

// A matching URL can be observed before DOMContentLoaded stamps the new document.
async function readyDocumentId(page: Page): Promise<string> {
    const html = page.locator("html");
    await expect(html).toHaveAttribute(DOCUMENT_MARKER, DOCUMENT_UUID);
    const id = await html.getAttribute(DOCUMENT_MARKER);
    if (!id || !DOCUMENT_UUID.test(id)) throw new Error("Document identity marker is missing or invalid");
    return id;
}

async function expectDocumentIdentity(page: Page, previous: string, expected: "same" | "fresh"): Promise<string> {
    const current = await readyDocumentId(page);
    if (expected === "fresh") expect(current, "Expected a fresh document").not.toBe(previous);
    else expect(current, "Expected the same document").toBe(previous);
    return current;
}

const newTool = [
    ["password-generator", "developer"],
    ["uuid-generator", "developer"],
    ["base64-encoder-decoder", "developer"],
    ["url-encoder-decoder", "developer"],
    ["jwt-decoder", "developer"],
    ["regex-tester", "developer"],
    ["hash-generator", "developer"],
    ["text-diff", "text"],
    ["markdown-to-html", "text"],
] as const;

test("all new canonical routes appear on Home, Discover, their categories and the sitemap", async ({ page, request }) => {
    for (const path of ["/", "/discover", "/category/developer", "/category/text"]) {
        await page.goto(path);
        const main = page.getByRole("main");
        for (const [slug, category] of newTool) {
            if (path.startsWith("/category/") && !path.endsWith("/" + category)) continue;
            await expect(main.locator('a[href="/tool/' + slug + '"]')).toHaveCount(1);
        }
    }
    const xml = await (await request.get("/sitemap.xml")).text();
    const location = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
    expect(location).toHaveLength(64);
    expect(new Set(location).size).toBe(64);
    for (const [slug] of newTool) expect(location).toContain("https://iworkhere.space/tool/" + slug);
});

test("routed text comparison keeps synthetic content local across run and reset", async ({ page, baseURL }) => {
    const sent: string[] = [];
    const diagnostic: string[] = [];
    const secret = "BATCH7-PRIVATE-TEXT-DIFF-SENTINEL";
    await page.route("**/*", route => route.request().url().startsWith(baseURL + "/") ? route.continue() : route.fallback());
    page.on("request", request => sent.push(request.url() + (request.postData() ?? "")));
    page.on("console", message => diagnostic.push(message.text()));
    await page.goto("/tool/text-diff");
    await page.getByLabel("Original text").fill(secret);
    await page.getByLabel("Revised text").fill("synthetic revised");
    await page.getByRole("button", { name: "Compare lines" }).click();
    await expect(page.locator('[data-diff-kind="delete"]')).toContainText(secret);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    const stored = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
    for (const observed of [page.url(), ...sent, ...diagnostic, stored]) expect(observed).not.toContain(secret);
});

const discovery = [
    ["password-generator", "generate password", "Developer", "Generate a password"],
    ["uuid-generator", "uuid", "Developer", "Generate UUID identifiers"],
    ["base64-encoder-decoder", "base64 encode", "Developer", "Encode or decode Base64"],
    ["url-encoder-decoder", "url decode", "Developer", "Encode or decode URL text"],
    ["jwt-decoder", "decode jwt", "Developer", "Inspect a JWT"],
    ["regex-tester", "regex test", "Developer", "Test a regular expression"],
    ["hash-generator", "hash sha256", "Developer", "Compute a text hash"],
    ["text-diff", "text diff", "Text", "Compare two texts"],
    ["markdown-to-html", "markdown html", "Text", "Convert between Markdown and HTML"],
] as const;

for (const [slug, query, family, option] of discovery) {
    test(`Search and Guide Finder navigate to ${slug}`, async ({ page }) => {
        const path = "/tool/" + slug;
        await page.goto("/");
        await waitForHydration(page);
        await page.locator("#tool-search").fill(query);
        await page.getByRole("main").locator('a[href="' + path + '"]').click();
        await expect(page).toHaveURL(new RegExp(path + "$"));
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.goto("/guide");
        await waitForHydration(page);
        const finder = page.locator("[data-guide-finder]");
        await finder.getByRole("button", { name: family, exact: true }).click();
        await finder.getByRole("button", { name: option, exact: true }).click();
        await finder.locator('a[href="' + path + '"]').click();
        await expect(page).toHaveURL(new RegExp(path + "$"));
        await expect(page.locator("[data-tool-related] a")).toHaveCount(2);
    });
}

async function prepareAdSenseContext(createIsolatedContext: CreateIsolatedContext, origin: string, viewport?: ViewportSize | null) {
    const context = await createIsolatedContext({ viewport, serviceWorkers: "block" });
    const scriptUrl = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js";
    const adRequests: string[] = [];
    const sent: string[] = [];
    await installDocumentMarker(context);
    await context.route("**/*", route => {
        const request = route.request();
        const url = request.url();
        sent.push(url + (request.postData() ?? ""));
        if (url.startsWith(scriptUrl + "?")) {
            adRequests.push(url);
            return route.fulfill({
                contentType: "application/javascript",
                body: `document.documentElement.dataset.testAdExecuted = "yes";
                    document.addEventListener("input", event => {
                        document.documentElement.dataset.testAdObserved = event.target.value;
                    });`,
            });
        }
        if (url.startsWith(origin + "/")) return route.continue();
        return route.fallback();
    });

    return { context, adRequests, sent };
}

const adMarkup = "#google-adsense, ins.adsbygoogle, [aria-label='Right advertising area']";

test("an executed AdSense document cannot observe input on any excluded utility", async ({ createIsolatedContext }, testInfo) => {
    const origin = process.env.V050_ADS_BASE_URL;
    test.skip(!origin, "The ads-enabled lane is run against its dedicated, intercepted production server.");
    test.setTimeout(120_000);
    const { context, adRequests, sent } = await prepareAdSenseContext(createIsolatedContext, origin!, testInfo.project.use.viewport);
    const observations: object[] = [];
    const excluded = [...newTool, ["html-text-extractor", "text"]] as const;
    try {
        const page = await context.newPage();
        for (const [slug, category] of excluded) {
            if (slug === "uuid-generator") continue;
            await test.step(slug, async () => {
                const target = origin + "/tool/" + slug;
                const previous = adRequests.length;
                await page.goto(target);
                await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
                await expect(page.locator(adMarkup)).toHaveCount(0);
                expect(adRequests).toHaveLength(previous);

                const related = slug === "password-generator" || slug === "hash-generator" || slug === "html-text-extractor";
                const eligibleSlug = slug === "html-text-extractor" ? "json-formatter" : "uuid-generator";
                await page.goto(origin + "/tool/" + eligibleSlug);
                await expect(page.locator("ins.adsbygoogle")).toHaveCount(2);
                await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
                const eligibleId = await readyDocumentId(page);

                if (!related) {
                    await page.getByRole("button", { name: "Search tools", exact: true }).click();
                    await expect(page).toHaveURL(origin + "/discover#tool-search");
                    await expect(page.locator("#tool-search")).toBeFocused();
                    await expectDocumentIdentity(page, eligibleId, "fresh");
                    await expect(page.locator(adMarkup)).toHaveCount(0);
                    expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
                    if (category === "text") await page.goto(origin + "/category/text");
                }
                const link = page.locator((related ? '[data-tool-related]' : 'main') + ' a[href="/tool/' + slug + '"]');
                const linkDocument = await readyDocumentId(page);
                await link.press("Enter");
                await expect(page).toHaveURL(target);
                const protectedId = await expectDocumentIdentity(page, linkDocument, "fresh");
                expect(protectedId).not.toBe(eligibleId);
                await expect(page.locator(adMarkup)).toHaveCount(0);

                const sentinel = slug === "password-generator" ? "37" : "STEP9R1-PRIVATE-" + slug;
                const field = slug === "password-generator"
                    ? page.locator("#password-length")
                    : page.locator("main textarea:not([readonly]), main input[type=text]:not([readonly])").first();
                const start = sent.length;
                await field.fill(sentinel);
                await expect(field).toHaveValue(sentinel);
                const observed = await page.locator("html").getAttribute("data-test-ad-observed");
                expect(observed).toBeNull();
                const storage = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
                for (const value of [page.url(), storage, ...sent.slice(start)]) {
                    if (slug !== "password-generator") expect(value).not.toContain(sentinel);
                }
                expect(adRequests).toHaveLength(previous + 1);
                observations.push({ slug, eligibleId, protectedId, observed, freshAdRequests: 0 });

                await page.goBack();
                if (related) {
                    await expect(page).toHaveURL(origin + "/tool/" + eligibleSlug);
                    await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
                } else {
                    await expect(page.locator(adMarkup)).toHaveCount(0);
                }
                await page.goForward();
                await expect(page).toHaveURL(target);
                await expect(page.locator(adMarkup)).toHaveCount(0);
                expect(await page.locator("html").getAttribute("data-test-ad-executed")).toBeNull();
            });
        }

    } finally {
        await testInfo.attach("advertising-document-identities", { body: JSON.stringify(observations), contentType: "application/json" });
        await context.close();
    }
});

async function expectAdFreeJwtDocument(page: Page, previous: string): Promise<string> {
    const id = await expectDocumentIdentity(page, previous, "fresh");
    await waitForProtectedTool(page, "JWT Decoder");
    await expect(page.locator(adMarkup)).toHaveCount(0);
    await expect(page.locator("html")).not.toHaveAttribute("data-test-ad-executed", "yes");
    return id;
}

test("an AdSense catalog modified click opens an independent ad-free JWT Decoder", async ({ createIsolatedContext }, testInfo) => {
    const origin = process.env.V050_ADS_BASE_URL;
    test.skip(!origin, "The ads-enabled lane is run against its dedicated, intercepted production server.");
    test.setTimeout(120_000);
    const { context, adRequests } = await prepareAdSenseContext(createIsolatedContext, origin!, testInfo.project.use.viewport);
    try {
        const page = await context.newPage();
        await page.goto(origin + "/tool/json-formatter");
        await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
        await waitForHydration(page);
        const eligibleId = await readyDocumentId(page);
        const initialRequests = adRequests.length;
        await page.getByRole("button", { name: "Search tools", exact: true }).click();
        const discoverUrl = origin + "/discover#tool-search";
        await expect(page).toHaveURL(discoverUrl);
        await waitForHydration(page);
        const discoverId = await expectDocumentIdentity(page, eligibleId, "fresh");
        const destination = origin + "/tool/jwt-decoder";
        const card = page.getByRole("main").locator('a[href="/tool/jwt-decoder"]');
        const started = performance.now();
        const tab = await openToolPopup(page, card, destination, testInfo);
        const popupId = await expectAdFreeJwtDocument(tab, discoverId);
        await expect(page).toHaveURL(discoverUrl);
        await expectDocumentIdentity(page, discoverId, "same");
        await tab.reload({ waitUntil: "domcontentloaded" });
        await expect(tab).toHaveURL(destination);
        const reloadedId = await expectAdFreeJwtDocument(tab, popupId);
        await expect(page).toHaveURL(discoverUrl);
        await expectDocumentIdentity(page, discoverId, "same");
        expect(adRequests).toHaveLength(initialRequests);
        await testInfo.attach("provider-destination-readiness", {
            body: JSON.stringify({ eligibleId, discoverId, popupId, reloadedId, destination, elapsedMs: performance.now() - started }),
            contentType: "application/json",
        });
    } finally {
        await context.close();
    }
});

// Synthetic controls use an opener-preserving link so the browser can establish a stable
// popup before the destination is exercised. Application cards still use native Ctrl/Meta.
async function openSyntheticPopup(source: Page, sourceUrl: string, destination: string) {
    const context = source.context();
    await context.route(sourceUrl, route => route.fulfill({
        contentType: "text/html",
        body: '<a href="/__r8-popup/destination" target="_blank" rel="opener">Protected tool</a>',
    }));
    await context.route(destination, route => route.fulfill({
        contentType: "text/html",
        body: "<h1>Synthetic destination</h1>",
    }));
    await source.goto(sourceUrl);
    const [popup, request] = await Promise.all([
        source.waitForEvent("popup", { timeout: 5_000 }),
        context.waitForEvent("request", {
            predicate: request => request.isNavigationRequest() && request.url() === destination,
            timeout: 5_000,
        }),
        source.getByRole("link", { name: "Protected tool" }).click(),
    ]);
    await expect(popup.getByRole("heading", { name: "Synthetic destination" })).toBeVisible();
    await expect(popup).toHaveURL(destination);
    expect(await popup.opener()).toBe(source);
    expect(popup.context()).toBe(context);
    expect(request.headers()["referer"]).toBe(sourceUrl);
    return { popup, request };
}

test("provider popup control rejects a cancelled click with no popup", async ({ page, context, baseURL }, info) => {
    const source = new URL("/__r8-popup/source", baseURL).href;
    const destination = new URL("/__r8-popup/destination", baseURL).href;
    await context.route(source, route => route.fulfill({
        contentType: "text/html",
        body: '<a href="/__r8-popup/destination">Protected tool</a>',
    }));
    await page.goto(source);
    await page.evaluate(() => document.addEventListener("click", event => {
        event.preventDefault();
        document.documentElement.dataset.clickCancelled = String(event.defaultPrevented);
    }, { once: true }));
    // This isolated context intentionally expires its bounded page-event wait.
    context.setDefaultTimeout(750);
    const card = page.getByRole("link", { name: "Protected tool" });
    await expect(openToolPopup(page, card, destination, info)).rejects.toThrow(/waiting for event "page"/);
    await expect(page.locator("html")).toHaveAttribute("data-click-cancelled", "true");
    expect(context.pages()).toEqual([page]);
    await expect(page).toHaveURL(source);
});

test("provider popup control rejects a popup from another source", async ({ page, context, baseURL }) => {
    const source = new URL("/__r8-popup/source", baseURL).href;
    const otherSource = new URL("/__r8-popup/source-other", baseURL).href;
    const destination = new URL("/__r8-popup/destination", baseURL).href;
    await context.route(source, route => route.fulfill({ contentType: "text/html", body: "<h1>Expected opener</h1>" }));
    await page.goto(source);
    const other = await context.newPage();
    try {
        const { popup, request } = await openSyntheticPopup(other, otherSource, destination);
        try {
            await expect(expectPopupDestination(page, popup, destination, [request]))
                .rejects.toThrow("Popup belongs to the source page");
        } finally {
            await popup.close();
        }
    } finally {
        await other.close();
    }
});

test("provider popup control rejects the wrong destination for an actual popup", async ({ page, context, baseURL }) => {
    const source = new URL("/__r8-popup/source", baseURL).href;
    const destination = new URL("/__r8-popup/destination", baseURL).href;
    const wrong = new URL("/__r8-popup/wrong", baseURL).href;
    await context.route(wrong, route => route.fulfill({ contentType: "text/html", body: "<h1>Wrong destination</h1>" }));
    const { popup, request } = await openSyntheticPopup(page, source, destination);
    try {
        const [redirect] = await Promise.all([
            popup.waitForRequest(request => request.isNavigationRequest() && request.url() === wrong, { timeout: 5_000 }),
            popup.evaluate(url => { window.location.replace(url); }, wrong),
        ]);
        expect(redirect.frame()).toBe(popup.mainFrame());
        await expect(popup.getByRole("heading", { name: "Wrong destination" })).toBeVisible();
        await expect(popup).toHaveURL(wrong);
        expect(await popup.opener()).toBe(page);
        expect(context.pages()).toEqual([page, popup]);
        await expect(page).toHaveURL(source);
        await expect(expectPopupDestination(page, popup, destination, [request, redirect]))
            .rejects.toThrow("Popup reaches the exact protected destination");
    } finally {
        await popup.close();
    }
});

test("new-tab gate control releases a navigation only after a new tab reports ready", async ({ page, context, baseURL }) => {
    const source = new URL("/__r1-new-tab/source", baseURL).href;
    const destination = new URL("/__r1-new-tab/destination", baseURL).href;
    let served = 0;
    await context.route(source, route => route.fulfill({ contentType: "text/html", body: "<h1>Source</h1>" }));
    await context.route(destination, route => {
        served++;
        return route.fulfill({ contentType: "text/html", body: "<h1>Synthetic destination</h1>" });
    });
    await page.goto(source);

    await test.step("refuse a navigation when no new tab reports ready", async () => {
        const gate = await holdNewTabNavigation(context, destination, 750);
        try {
            await expect(page.goto(destination)).rejects.toThrow("net::ERR_FAILED");
            await expect(gate.failure).rejects.toThrow("its navigation was not released");
            expect(gate.isTabReady()).toBe(false);
            expect(served).toBe(0);
        } finally {
            await gate.release();
        }
    });
    await test.step("release the navigation of a tab that reports ready", async () => {
        const gate = await holdNewTabNavigation(context, destination);
        try {
            const tab = await context.newPage();
            await tab.goto(destination);
            await expect(tab.getByRole("heading", { name: "Synthetic destination" })).toBeVisible();
            expect(gate.isTabReady()).toBe(true);
            expect(served).toBe(1);
        } finally {
            await gate.release();
        }
    });
});

test("protected destination controls reject incomplete readiness and provider execution", async ({ page, context }) => {
    await installDocumentMarker(context);
    await page.route("**/__r8-destination/**", route => {
        const ready = route.request().url().endsWith("/provider");
        return route.fulfill({
            contentType: "text/html",
            body: '<h1>JWT Decoder</h1><button ' + (ready ? "" : "disabled") + '>Themes</button>'
                + (ready ? '<script>document.documentElement.dataset.testAdExecuted = "yes"</script>' : ""),
        });
    });
    await page.goto("/__r8-destination/incomplete");
    const before = await readyDocumentId(page);
    await test.step("reject a destination before application readiness", async () => {
        page.setDefaultTimeout(750);
        await expect(waitForProtectedTool(page, "JWT Decoder")).rejects.toThrow(/Timeout/);
        page.setDefaultTimeout(0);
    });
    await page.goto("/__r8-destination/provider");
    await test.step("reject a ready destination that executed the provider double", async () => {
        await expect(page.locator("html")).toHaveAttribute("data-test-ad-executed", "yes");
        await expect(expectAdFreeJwtDocument(page, before)).rejects.toThrow("data-test-ad-executed");
    });
});

test("document marker controls reject invalid identity and wrong navigation", async ({ page, context }) => {
    const path = "/__r1-document-marker";
    await context.route("**/__r1-document-marker/**", route => {
        const invalid = new URL(route.request().url()).pathname.endsWith("/invalid");
        return route.fulfill({
            contentType: "text/html",
            body: '<html' + (invalid ? ' data-test-document="not-a-uuid"' : '') + '><body><a href="#same">Same document</a></body></html>',
        });
    });

    await test.step("reject a missing initial marker", async () => {
        await page.goto(path + "/missing");
        await expect(readyDocumentId(page)).rejects.toThrow("toHaveAttribute");
    });
    await test.step("reject an incorrectly installed marker", async () => {
        await page.goto(path + "/invalid");
        await expect(readyDocumentId(page)).rejects.toThrow("toHaveAttribute");
    });

    await installDocumentMarker(context);
    await page.goto(path + "/initial");
    const initial = await readyDocumentId(page);
    await test.step("reject document preservation when a fresh document is required", async () => {
        await page.getByRole("link", { name: "Same document" }).click();
        await expect(page).toHaveURL(/#same$/);
        await expectDocumentIdentity(page, initial, "same");
        await expect(expectDocumentIdentity(page, initial, "fresh")).rejects.toThrow("Expected a fresh document");
    });
    await test.step("reject unexpected document replacement", async () => {
        await page.goto(path + "/replacement");
        await expectDocumentIdentity(page, initial, "fresh");
        await expect(expectDocumentIdentity(page, initial, "same")).rejects.toThrow("Expected the same document");
    });
    await test.step("keep one identity per document across observations, tabs and reload", async () => {
        const current = await readyDocumentId(page);
        await expectDocumentIdentity(page, current, "same");
        const other = await context.newPage();
        try {
            await other.goto(page.url());
            await expectDocumentIdentity(other, current, "fresh");
        } finally {
            await other.close();
        }
        await expectDocumentIdentity(page, current, "same");
        await page.reload();
        await expectDocumentIdentity(page, current, "fresh");
    });
});

test("enabled telemetry reports tool identity while the nine routed inputs and results stay local", async ({ createIsolatedContext }, testInfo) => {
    const origin = process.env.V050_ADS_BASE_URL;
    test.skip(!origin, "The controlled production telemetry lane uses the configured test endpoint.");
    test.setTimeout(90_000);
    const context = await createIsolatedContext({ viewport: testInfo.project.use.viewport });
    const posts: { url: string; body: string }[] = [];
    const diagnostics: string[] = [];
    let sentinel = "";
    await context.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", {
            configurable: true,
            value: { writeText: async () => { document.documentElement.dataset.unexpectedCopy = "true"; } },
        });
    });
    await context.route("**/*", route => {
        const request = route.request();
        if (request.method() === "POST") {
            posts.push({ url: request.url(), body: request.postData() ?? "" });
            return route.fulfill({ status: 204 });
        }
        return request.url().startsWith(origin + "/") ? route.continue() : route.fallback();
    });
    try {
        const page = await context.newPage();
        page.on("console", entry => diagnostics.push(entry.text()));
        page.on("pageerror", error => diagnostics.push(error.message));
        const input = [
            ["password-generator", "#password-length", "Generate password", "#password-output"],
            ["uuid-generator", "#uuid-count", "Generate UUIDs", "#uuid-output"],
            ["base64-encoder-decoder", "#base64-input", "Encode", "#base64-output"],
            ["url-encoder-decoder", "#url-input", "Encode", "#url-output"],
            ["jwt-decoder", "#jwt-input", "Decode token", "#jwt-payload"],
            ["regex-tester", '[aria-label="Regex tester"] textarea', "Run test", ""],
            ["hash-generator", "#hash-input", "Generate hash", "#hash-output"],
            ["text-diff", '[aria-label="Text diff"] textarea', "Compare lines", ""],
            ["markdown-to-html", '[aria-label="Markdown / HTML Converter"] textarea', "Convert to HTML", ""],
        ] as const;
        for (const [slug, locator, action, output] of input) {
            sentinel = "R1-PRIVATE-" + slug + "-SENTINEL";
            const offset = posts.length;
            const start = diagnostics.length;
            await page.goto(origin + "/tool/" + slug);
            await waitForHydration(page);
            if (slug === "regex-tester") await page.getByLabel("Regular expression").fill("R1-PRIVATE");
            let source = sentinel;
            if (slug === "password-generator") source = "19";
            if (slug === "uuid-generator") source = "2";
            if (slug === "jwt-decoder") source = "eyJhbGciOiJub25lIn0." + Buffer.from(JSON.stringify({ test: sentinel })).toString("base64url") + ".";
            await page.locator(locator).first().fill(source);
            await page.getByRole("button", { name: action, exact: true }).click();
            const execution = () => posts.slice(offset).filter(entry => entry.url.endsWith("/api/metric"))
                .map(entry => JSON.parse(entry.body)).filter(value => value.event === "tool_execution_succeeded");
            await expect.poll(execution).toHaveLength(1);
            expect(execution()[0].prop).toEqual({ toolId: slug, slug });
            const result = output ? await page.locator(output).inputValue() : "";
            await page.getByRole("button", { name: "Reset", exact: true }).click();
            const storage = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
            const observations = [page.url(), storage, ...diagnostics.slice(start), ...posts.slice(offset).flatMap(item => [item.url, item.body])];
            for (const value of observations) {
                expect(value).not.toContain(sentinel);
                if (result) expect(value).not.toContain(result);
            }
            await expect(page.locator("html")).not.toHaveAttribute("data-unexpected-copy", "true");
        }

        for (const direction of ["html-to-text", "text-to-html"] as const) {
            const extracting = direction === "html-to-text";
            const privateText = "R3-PRIVATE-CONTENT";
            const filename = extracting ? "R3-PRIVATE-NAME.html" : "R3-PRIVATE-NAME.txt";
            const source = extracting ? "<p>" + privateText + "</p>" : privateText;
            await page.goto(origin + "/tool/html-text-extractor");
            const tool = page.locator("[data-tool-ui]");
            await tool.getByLabel("Conversion direction").selectOption(direction);
            const offset = posts.length;
            const start = diagnostics.length;
            await tool.locator('input[type="file"]').setInputFiles({
                name: filename, mimeType: "application/octet-stream", buffer: Buffer.from(source),
            });
            await expect(tool.getByLabel(extracting ? "HTML input" : "Plain text input")).toHaveValue(source);
            await tool.getByRole("button", { name: extracting ? "Extract text" : "Convert to HTML" }).click();
            await expect(tool.getByLabel(extracting ? "Plain text output" : "HTML output"))
                .toHaveValue(extracting ? privateText : "<p>" + privateText + "</p>");
            await expect(page.locator("html")).not.toHaveAttribute("data-unexpected-copy", "true");
            await tool.getByRole("button", { name: "Copy result" }).click();
            const actions = () => posts.slice(offset).filter(entry => entry.url.endsWith("/api/metric"))
                .map(entry => JSON.parse(entry.body)).filter(value => value.event === "tool_execution_succeeded" || value.event === "tool_result_copied");
            await expect.poll(actions).toHaveLength(2);
            expect(actions().map(({ event, prop }) => ({ event, prop }))).toEqual([
                { event: "tool_execution_succeeded", prop: { toolId: "html-text-extractor", slug: "html-text-extractor" } },
                { event: "tool_result_copied", prop: { toolId: "html-text-extractor", slug: "html-text-extractor" } },
            ]);
            const stored = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
            for (const value of [page.url(), stored, ...diagnostics.slice(start), ...posts.slice(offset).flatMap(item => [item.url, item.body])]) {
                expect(value).not.toContain(privateText);
                expect(value).not.toContain(filename);
                expect(value).not.toContain(direction);
            }
        }
    } finally {
        await context.close();
    }
});


test("both direction search queries and the authored guide resolve the one canonical converter", async ({ page }) => {
    const title = "Markdown / HTML Converter";
    for (const query of ["markdown html", "markdown to html", "html to markdown", "html markdown converter"]) {
        await page.goto("/");
        await page.locator("#tool-search").fill(query);
        await expect(page.getByRole("main").getByRole("link", { name: new RegExp(title) })).toHaveAttribute("href", "/tool/markdown-to-html");
    }
    await page.goto("/category/text");
    await expect(page.getByText("You need to convert CommonMark Markdown to HTML source or convert HTML into Markdown.")).toBeVisible();
    await page.goto("/tool/markdown-to-html");
    await expect(page).toHaveTitle("Markdown and HTML Converter - iworkhere");
    await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
    await expect(page.getByText("Choose Markdown to HTML or HTML to Markdown.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Local processing and limits" })).toBeVisible();
});

test("Text and HTML discovery resolves the existing converter for both directions", async ({ page }) => {
    for (const query of ["html text", "extract text from html", "html to text", "text to html", "plain text html", "html converter"]) {
        await page.goto("/");
        await page.locator("#tool-search").fill(query);
        await expect(page.getByRole("main").getByRole("link", { name: /Text \/ HTML Converter/ }))
            .toHaveAttribute("href", "/tool/html-text-extractor");
    }
    await page.goto("/category/text");
    await expect(page.getByText("You need to extract readable text from HTML or generate escaped HTML from plain text.")).toBeVisible();
    await page.goto("/tool/html-text-extractor");
    await expect(page).toHaveTitle("Text and HTML Converter - iworkhere");
    await expect(page.getByRole("heading", { name: "Text / HTML Converter", exact: true })).toBeVisible();
    await expect(page.locator("[data-tool-related] a")).toHaveCount(2);
    await expect(page.getByRole("heading", { name: "Local files and privacy" })).toBeVisible();
});
