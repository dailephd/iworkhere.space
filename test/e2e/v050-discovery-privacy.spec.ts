import { expect, test } from "@playwright/test";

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
    expect(location).toHaveLength(45);
    expect(new Set(location).size).toBe(45);
    for (const [slug] of newTool) expect(location).toContain("https://iworkhere.space/tool/" + slug);
});

test("routed text comparison keeps synthetic content local across run and reset", async ({ page, baseURL }) => {
    const sent: string[] = [];
    const diagnostic: string[] = [];
    const secret = "BATCH7-PRIVATE-TEXT-DIFF-SENTINEL";
    await page.route("**/*", route => route.request().url().startsWith(baseURL + "/") ? route.continue() : route.abort());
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

test("search and Guide finder navigate to each new canonical tool", async ({ page }) => {
    for (const [slug, query, family, option] of discovery) {
        const path = "/tool/" + slug;
        await page.goto("/");
        await page.locator("#tool-search").fill(query);
        await page.getByRole("main").locator('a[href="' + path + '"]').click();
        await expect(page).toHaveURL(new RegExp(path + "$"));
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.goto("/guide");
        const finder = page.locator("[data-guide-finder]");
        await finder.getByRole("button", { name: family, exact: true }).click();
        await finder.getByRole("button", { name: option, exact: true }).click();
        await finder.locator('a[href="' + path + '"]').click();
        await expect(page).toHaveURL(new RegExp(path + "$"));
        await expect(page.locator("[data-tool-related] a")).toHaveCount(2);
    }
});

test("ads-enabled fresh exclusion and eligible-to-excluded navigation keep the tool frame policy", async ({ browser }, testInfo) => {
    const origin = process.env.V050_ADS_BASE_URL;
    test.skip(!origin, "The ads-enabled lane is run against its dedicated, intercepted production server.");
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: testInfo.project.use.viewport });
    const adRequests: string[] = [];
    await context.route("**/*", route => {
        const url = route.request().url();
        if (url.startsWith(origin + "/")) return route.continue();
        if (url.includes("googlesyndication.com")) adRequests.push(url);
        return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    });
    try {
        for (const [slug] of [...newTool, ["html-text-extractor", "text"]] as const) {
            if (slug === "uuid-generator") continue;
            const previous = adRequests.length;
            const page = await context.newPage();
            await page.goto(origin + "/tool/" + slug, { waitUntil: "networkidle" });
            await expect(page.locator("#google-adsense, ins.adsbygoogle, [aria-label='Right advertising area']")).toHaveCount(0);
            expect(adRequests).toHaveLength(previous);
            await page.close();
        }
        const page = await context.newPage();
        await page.goto(origin + "/tool/json-formatter");
        await expect(page.locator("ins.adsbygoogle")).toHaveCount(2);
        await page.goto(origin + "/tool/uuid-generator");
        await expect(page.locator("ins.adsbygoogle")).toHaveCount(2);
        await expect.poll(() => adRequests.length).toBeGreaterThan(0);
        const timeOrigin = await page.evaluate(() => performance.timeOrigin);
        const before = adRequests.length;
        await page.locator('header a[href="/"]').first().click();
        await expect(page).toHaveURL(origin + "/");
        await page.locator("#tool-search").fill("generate password");
        await page.getByRole("main").locator('a[href="/tool/password-generator"]').click();
        await expect(page).toHaveURL(origin + "/tool/password-generator");
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
        await expect(page.locator("ins.adsbygoogle, [aria-label='Right advertising area']")).toHaveCount(0);
        await testInfo.attach("advertising-navigation", {
            body: JSON.stringify({ newlyRequested: adRequests.length - before, existingScriptElements: await page.locator("#google-adsense").count() }),
            contentType: "application/json",
        });
        expect(adRequests).toHaveLength(before);
    } finally {
        await context.close();
    }
});


test("enabled telemetry reports tool identity while the nine routed inputs and results stay local", async ({ browser }, testInfo) => {
    const origin = process.env.V050_ADS_BASE_URL;
    test.skip(!origin, "The controlled production telemetry lane uses the configured test endpoint.");
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: testInfo.project.use.viewport });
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
        return request.url().startsWith(origin + "/") ? route.continue() : route.abort();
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
            if (slug === "regex-tester") await page.getByLabel("Regular expression").fill("R1-PRIVATE");
            let source = sentinel;
            if (slug === "password-generator") source = "19";
            if (slug === "uuid-generator") source = "2";
            if (slug === "jwt-decoder") source = "eyJhbGciOiJub25lIn0." + Buffer.from(JSON.stringify({ test: sentinel })).toString("base64url") + ".";
            await page.locator(locator).first().fill(source);
            await page.getByRole("button", { name: action, exact: true }).click();
            const execution = () => posts.slice(offset).filter(entry => entry.url.endsWith("/api/metric"))
                .map(entry => JSON.parse(entry.body)).filter(value => value.event === "tool_executed");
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
                .map(entry => JSON.parse(entry.body)).filter(value => value.event === "tool_executed" || value.event === "tool_result_copied");
            await expect.poll(actions).toHaveLength(2);
            expect(actions().map(({ event, prop }) => ({ event, prop }))).toEqual([
                { event: "tool_executed", prop: { toolId: "html-text-extractor", slug: "html-text-extractor" } },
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
