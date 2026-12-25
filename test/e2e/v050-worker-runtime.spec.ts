import { once } from "node:events";
import { createServer, request } from "node:http";
import { expect, isolatedTest as test } from "./support/fixture";

test("the production Regex worker returns offsets and captures", async ({ page }) => {
    await page.goto("/tool/regex-tester");
    await page.getByLabel("Regular expression").fill("(a)(b)?()");
    await page.getByLabel("Test text").fill("za");
    await page.getByRole("button", { name: "Run test" }).click();
    await expect(page.getByRole("heading", { name: "Match 1 · UTF-16 offset 1" })).toBeVisible();
    const match = page.getByRole("list", { name: "Matches" });
    await expect(match.getByText("Unmatched", { exact: true })).toBeVisible();
    await expect(match.getByText("Empty", { exact: true })).toBeVisible();
});

test("the production Markdown worker decodes CommonMark character references without a document", async ({ page }) => {
    await page.goto("/tool/markdown-to-html");
    await page.getByLabel("Markdown input").fill("# Hello &copy;");
    await page.getByRole("button", { name: "Convert to HTML" }).click();
    await expect(page.getByLabel("HTML output")).toHaveValue("<h1>Hello ©</h1>", { timeout: 5_000 });
    await expect(page.getByRole("status").filter({ hasText: "Conversion complete." })).toBeVisible();
});

for (const kind of ["regex", "markdown"] as const) {
    test(kind + " watchdog terminates genuine production work and the page recovers", async ({ page }) => {
        const regex = kind === "regex";
        await page.goto(regex ? "/tool/regex-tester" : "/tool/markdown-to-html");
        await page.evaluate(() => {
            document.documentElement.dataset.heartbeats = "0";
            document.documentElement.dataset.workerTerminations = "0";
            window.setInterval(() => {
                const store = document.documentElement.dataset;
                store.heartbeats = String(Number(store.heartbeats) + 1);
            }, 20);
            const terminate = Worker.prototype.terminate;
            Worker.prototype.terminate = function () {
                const store = document.documentElement.dataset;
                store.workerTerminations = String(Number(store.workerTerminations) + 1);
                return terminate.call(this);
            };
        });
        const input = page.getByLabel(regex ? "Test text" : "Markdown input");
        const start = page.getByRole("button", { name: regex ? "Run test" : "Convert to HTML", exact: true });
        const cancel = page.getByRole("button", { name: "Cancel", exact: true });
        if (regex) await page.getByLabel("Regular expression").fill("(a+)+$");
        const stressful = regex ? "a".repeat(32_767) + "!" : "> ".repeat(65_533) + "nested";
        await input.fill(stressful);
        const cdp = await page.context().newCDPSession(page);
        const workerIds = async () => (await cdp.send("Target.getTargets")).targetInfos
            .filter(target => target.type === "worker" && target.url.includes("turbopack-worker")).map(target => target.targetId);
        async function begin() {
            const old = await workerIds();
            const spawned = page.waitForEvent("worker");
            await start.click();
            await spawned;
            const current = (await workerIds()).find(id => !old.includes(id));
            expect(current).toBeTruthy();
            await expect(cancel).toBeEnabled();
            return current;
        }
        const started = Date.now();
        const target = await begin();
        const root = page.locator("html");
        const tick = Number(await root.getAttribute("data-heartbeats"));
        await page.getByRole("heading", { level: 1 }).click();
        await cancel.focus();
        await expect(cancel).toBeFocused();
        await expect(cancel).toBeEnabled();
        await expect(page.getByRole("alert").filter({ hasText: regex ? "two-second time limit" : "three-second time limit" })).toBeVisible({ timeout: 5_000 });
        const timeoutObservedMs = Date.now() - started;
        const heartbeatDelta = Number(await root.getAttribute("data-heartbeats")) - tick;
        expect(heartbeatDelta).toBeGreaterThan(0);
        await expect(root).toHaveAttribute("data-worker-terminations", "1");
        await expect.poll(workerIds).not.toContain(target);

        const cancelled = await begin();
        await cancel.click();
        await expect(page.getByRole("status").filter({ hasText: regex ? "Test cancelled." : "Conversion cancelled." })).toBeVisible();
        await expect(root).toHaveAttribute("data-worker-terminations", "2");
        await expect.poll(workerIds).not.toContain(cancelled);
        await test.info().attach("production-worker-lifecycle", {
            body: JSON.stringify({ kind, timeoutObservedMs, heartbeatDelta, timeoutTarget: target, cancellationTarget: cancelled }),
            contentType: "application/json",
        });
        if (regex) {
            await expect(page.getByRole("list", { name: "Matches" })).toHaveCount(0);
            await page.getByLabel("Regular expression").fill("a");
            await input.fill("za");
            await start.click();
            await expect(page.getByRole("heading", { name: "Match 1 · UTF-16 offset 1" })).toBeVisible();
        } else {
            await expect(page.getByLabel("HTML output")).toHaveValue("");
            await input.fill("**Example** &copy; &NotEqualTilde;");
            await start.click();
            await expect(page.getByLabel("HTML output")).toHaveValue("<p><strong>Example</strong> © ≂̸</p>");
        }
    });
}

test("the Markdown route keeps parsed markup inert and external references local", async ({ page, baseURL }) => {
    const external: string[] = [];
    await page.route("**/*", route => {
        const url = route.request().url();
        if (url.startsWith(baseURL + "/")) return route.continue();
        external.push(url);
        return route.abort();
    });
    await page.goto("/tool/markdown-to-html");
    const workspace = page.locator("[data-tool-ui]");
    const input = page.getByLabel("Markdown input");
    await input.fill("<script>window.synthetic=true</script>\n\n[x](javascript:alert)\n\n![synthetic](https://markdown-fixture.invalid/image)");
    await page.getByRole("button", { name: "Convert to HTML" }).click();
    await expect(page.getByLabel("HTML output")).toHaveValue(
        '&lt;script&gt;window.synthetic=true&lt;/script&gt;\n<p><a href="">x</a></p>\n<p><img src="https://markdown-fixture.invalid/image" alt="synthetic" /></p>',
    );
    await expect(workspace.locator("script, a, img, iframe")).toHaveCount(0);
    expect(external.filter(url => url.includes("markdown-fixture.invalid"))).toEqual([]);
    await input.fill("> ".repeat(24_576) + "nested");
    await page.getByRole("button", { name: "Convert to HTML" }).click();
    await expect(page.getByLabel("HTML output")).toHaveValue(/^<blockquote>\n<blockquote>[\s\S]+<\/blockquote>$/);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(input).toBeFocused();
    await expect(page.getByLabel("HTML output")).toHaveValue("");
});


test("Markdown cancels on edit and reset, then copies only the current source", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/tool/markdown-to-html");
    const original = page.getByLabel("Markdown input");
    const output = page.getByLabel("HTML output");
    const run = page.getByRole("button", { name: "Convert to HTML" });
    const cancel = page.getByRole("button", { name: "Cancel", exact: true });
    const reset = page.getByRole("button", { name: "Reset", exact: true });
    const stress = "> ".repeat(65_533) + "nested";
    await original.fill(stress);
    await run.click();
    await expect(cancel).toBeEnabled();
    await original.fill("# Current");
    await expect(cancel).toBeDisabled();
    await expect(output).toHaveValue("");
    await run.click();
    await expect(output).toHaveValue("<h1>Current</h1>");
    await page.getByRole("button", { name: "Copy HTML" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("<h1>Current</h1>");
    await original.fill(stress);
    await run.click();
    await expect(cancel).toBeEnabled();
    await reset.click();
    await expect(original).toBeFocused();
    await expect(original).toHaveValue("");
    await expect(output).toHaveValue("");
    await expect(cancel).toBeDisabled();
});

test("production Regex rejects invalid syntax and starts a fresh valid operation", async ({ page }) => {
    await page.goto("/tool/regex-tester");
    const pattern = page.getByLabel("Regular expression");
    const action = page.getByRole("button", { name: "Run test" });
    await pattern.fill("[");
    await action.click();
    await expect(page.getByRole("alert").filter({ hasText: "Invalid JavaScript regular expression." })).toBeVisible();
    await pattern.fill("a");
    await page.getByLabel("Test text").fill("abc");
    await action.click();
    await expect(page.getByRole("heading", { name: "Match 1 · UTF-16 offset 0" })).toBeVisible();
});


test("the reverse production worker processes inert HTML and bounds malformed and deep trees", async ({ page }) => {
    const external: string[] = [];
    const diagnostic: string[] = [];
    const marker = "PRIVATE-REVERSE-FIXTURE";
    page.on("request", request => {
        if (request.url().includes("reverse-fixture.invalid")) external.push(request.url());
        expect(request.postData() ?? "").not.toContain(marker);
    });
    page.on("console", message => diagnostic.push(message.text()));
    await page.route("https://reverse-fixture.invalid/**", route => route.abort());
    await page.goto("/tool/markdown-to-html");
    await page.getByLabel("Conversion direction").selectOption("html-to-markdown");
    const input = page.getByLabel("HTML input");
    const output = page.getByLabel("Markdown output");
    const convert = page.getByRole("button", { name: "Convert to Markdown" });
    await input.fill('<script>window.reverseFixture=true</script><style>body{color:red}</style>' +
        '<iframe src="https://reverse-fixture.invalid/frame"></iframe><object data="https://reverse-fixture.invalid/object"></object>' +
        '<p onmouseover="window.reverseFixture=true">&copy; ' + marker +
        ' <a href="&#106;avascript:alert(1)">link</a> <img alt="photo" src="https://reverse-fixture.invalid/photo"><p>Implicit end');
    await convert.click();
    await expect(output).toHaveValue(`© ${marker} link ![photo](https://reverse-fixture.invalid/photo)\n\nImplicit end\n`);
    await expect(page.locator("[data-tool-ui]").locator("script, style, iframe, object, img, a, [onmouseover]")).toHaveCount(0);
    expect(await page.evaluate(() => Object.hasOwn(window, "reverseFixture"))).toBe(false);
    expect(external).toEqual([]);
    await input.fill("<section>".repeat(256) + marker + "</section>".repeat(256));
    await convert.click();
    await expect(page.locator("[data-tool-ui]").getByRole("alert")).toContainText("Unable to convert this HTML.");
    await expect(output).toHaveValue("");
    await input.fill("<p><b>Recovered");
    await convert.click();
    await expect(output).toHaveValue("**Recovered**\n");
    const stored = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
    for (const value of [page.url(), stored, ...diagnostic]) expect(value).not.toContain(marker);
});

test.describe("reverse worker startup delivery", () => {
    test.use({ serviceWorkers: "block" });

    test("the reverse watchdog covers delayed worker startup and a switch terminates the worker", async ({ page, baseURL }, info) => {
        const productionOrigin = new URL(baseURL!);
        let gate = Promise.withResolvers<void>();
        let intercepted = Promise.withResolvers<void>();
        let delay = true;
        // Chromium can load a worker's first script outside Playwright page interception.
        // The loopback proxy delays real HTTP delivery of only the production worker entry.
        const proxy = createServer(async (incoming, outgoing) => {
            const route = incoming.url ?? "/";
            if (delay && /^\/_next\/static\/chunks\/turbopack-worker-/.test(route)) {
                intercepted.resolve();
                await gate.promise;
            }
            if (outgoing.destroyed) return;
            const upstream = request({ hostname: productionOrigin.hostname, port: productionOrigin.port, path: route,
                method: incoming.method, headers: incoming.headers }, response => {
                outgoing.writeHead(response.statusCode ?? 502, response.headers);
                response.pipe(outgoing);
            });
            upstream.on("error", () => outgoing.destroy());
            outgoing.on("close", () => upstream.destroy());
            incoming.pipe(upstream);
        });
        proxy.listen(0, "127.0.0.1");
        await once(proxy, "listening");
        const address = proxy.address();
        if (!address || typeof address === "string") throw new Error("Missing loopback proxy address");

        try {
            await page.goto(`http://127.0.0.1:${address.port}/tool/markdown-to-html`);
            await page.evaluate(() => {
                const root = document.documentElement.dataset;
                root.startCount = "0";
                root.terminationCount = "0";
                root.heartbeats = "0";
                window.setInterval(() => { root.heartbeats = String(Number(root.heartbeats) + 1); }, 20);
                const OriginalWorker = window.Worker;
                window.Worker = class extends OriginalWorker {
                    constructor(url: string | URL, options?: WorkerOptions) {
                        const resource = new URL(url, location.href);
                        resource.searchParams.set("watchdog-fixture", String(Number(root.startCount) + 1));
                        super(resource, options);
                        root.startCount = String(Number(root.startCount) + 1);
                    }
                    terminate() {
                        root.terminationCount = String(Number(root.terminationCount) + 1);
                        super.terminate();
                    }
                };
            });
            const root = page.locator("html");
            const direction = page.getByLabel("Conversion direction");
            await direction.selectOption("html-to-markdown");
            await page.getByLabel("HTML input").fill("<p>Worker proof</p>");
            const reverse = page.getByRole("button", { name: "Convert to Markdown" });
            const cancel = page.getByRole("button", { name: "Cancel", exact: true });
            const start = Date.now();
            await reverse.click();
            await intercepted.promise;
            await expect(cancel).toBeEnabled();
            await cancel.focus();
            await expect(cancel).toBeFocused();
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
            const tick = Number(await root.getAttribute("data-heartbeats"));
            await expect(page.locator("[data-tool-ui]").getByRole("alert")).toContainText("three-second time limit", { timeout: 5_000 });
            const elapsedMs = Date.now() - start;
            const heartbeatDelta = Number(await root.getAttribute("data-heartbeats")) - tick;
            expect(elapsedMs).toBeGreaterThanOrEqual(2_950);
            expect(heartbeatDelta).toBeGreaterThan(0);
            await expect(root).toHaveAttribute("data-termination-count", "1");
            gate.resolve();

            gate = Promise.withResolvers<void>();
            intercepted = Promise.withResolvers<void>();
            await reverse.click();
            await intercepted.promise;
            await expect(cancel).toBeEnabled();
            await direction.selectOption("markdown-to-html");
            await expect(root).toHaveAttribute("data-termination-count", "2");
            await expect(page.getByLabel("Markdown input")).toHaveValue("<p>Worker proof</p>");
            await expect(page.getByLabel("HTML output")).toHaveValue("");
            delay = false;
            gate.resolve();
            await direction.selectOption("html-to-markdown");
            await reverse.click();
            await expect(page.getByLabel("Markdown output")).toHaveValue("Worker proof\n");
            await expect(root).toHaveAttribute("data-start-count", "3");
            await info.attach("reverse-worker-lifecycle", {
                body: JSON.stringify({ type: "controlled production worker-resource startup delay", elapsedMs, heartbeatDelta }),
                contentType: "application/json",
            });
        } finally {
            gate.resolve();
            proxy.close();
            proxy.closeAllConnections();
        }
    });
});

test("the dedicated Text and HTML worker processes inert sources and applies structural bounds", async ({ page }) => {
    const network: string[] = [];
    const diagnostic: string[] = [];
    const marker = "PRIVATE-TEXT-HTML-R3";
    page.on("request", request => network.push(request.url(), request.postData() ?? ""));
    page.on("console", message => diagnostic.push(message.text()));
    await page.route("https://r3-resource.invalid/**", route => route.abort());
    const script = await page.goto("/tool/html-text-extractor");
    expect(script?.ok()).toBe(true);
    const tool = page.locator("[data-tool-ui]");
    const input = tool.getByLabel("HTML input");
    await tool.getByLabel("Include hyperlink destinations").check();
    await tool.getByLabel("Include image alternative text").check();
    await input.fill('<script>window.r3=true</script><style>p{display:none}</style><iframe src="https://r3-resource.invalid/frame"></iframe>' +
        '<p hidden>ignored</p><p onclick="window.r3=true">&copy; ' + marker +
        ' <a href="&#106;avascript:alert(1)">link</a> <img src="https://r3-resource.invalid/image" alt="photo"></p>');
    const worker = page.waitForEvent("worker");
    await tool.getByRole("button", { name: "Extract text" }).click();
    expect((await worker).url()).toMatch(/turbopack-worker/);
    await expect(tool.getByLabel("Plain text output")).toHaveValue("© " + marker + " link photo");
    await tool.getByLabel("Preserve line breaks").uncheck();
    await input.fill("<p>A&#13;B&#8232;C&#8233;D</p>");
    await tool.getByRole("button", { name: "Extract text" }).click();
    await expect(tool.getByLabel("Plain text output")).toHaveValue("A B C D");
    await input.fill("<body hidden><p>Private hidden document content</p></body>");
    await tool.getByRole("button", { name: "Extract text" }).click();
    await expect(tool.getByRole("status")).toHaveText("No readable text was found in this HTML.");
    await expect(tool.getByLabel("Plain text output")).toHaveValue("");
    await input.fill("<br>".repeat(32_765));
    await tool.getByRole("button", { name: "Extract text" }).click();
    await expect(tool.getByRole("alert")).toContainText(/too many or deeply nested elements/i);
    await input.fill("<div>".repeat(257) + "private");
    await tool.getByRole("button", { name: "Extract text" }).click();
    await expect(tool.getByRole("alert")).toContainText(/too many or deeply nested elements/i);
    await tool.getByLabel("Conversion direction").selectOption("text-to-html");
    await tool.getByLabel("Convert HTTP/HTTPS URLs into hyperlinks").check();
    await tool.getByLabel("Generate a complete HTML document").check();
    await tool.getByLabel("Plain text input").fill("<script>window.r3=true</script> javascript:alert(1) https://r3-resource.invalid/ok.");
    await tool.getByRole("button", { name: "Convert to HTML" }).click();
    await expect(tool.getByLabel("HTML output")).toHaveValue(
        '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Converted text</title>\n</head>\n<body>\n' +
        '<p>&lt;script&gt;window.r3=true&lt;/script&gt; javascript:alert(1) <a href="https://r3-resource.invalid/ok">https://r3-resource.invalid/ok</a>.</p>\n</body>\n</html>',
    );
    await expect(tool.locator("script, style, a, img, iframe, [onclick]")).toHaveCount(0);
    expect(await page.evaluate(() => Object.hasOwn(window, "r3"))).toBe(false);
    const storage = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
    for (const observed of [...network, ...diagnostic, storage, page.url()]) {
        expect(observed).not.toContain(marker);
        expect(observed).not.toContain("r3-resource.invalid");
    }
});

test.describe("text and HTML worker startup delivery", () => {
    test.use({ serviceWorkers: "block" });

    test("Text and HTML watchdog terminates delayed startup and recovers after cancellation", async ({ page, baseURL }, info) => {
        const productionOrigin = new URL(baseURL!);
        let gate = Promise.withResolvers<void>();
        let intercepted = Promise.withResolvers<void>();
        let delay = true;
        // Chromium can load a worker's first script outside Playwright page interception.
        // The loopback proxy delays real HTTP delivery of only the production worker entry.
        const proxy = createServer(async (incoming, outgoing) => {
            const route = incoming.url ?? "/";
            if (delay && /^\/_next\/static\/chunks\/turbopack-worker-/.test(route)) {
                intercepted.resolve();
                await gate.promise;
            }
            if (outgoing.destroyed) return;
            const upstream = request({ hostname: productionOrigin.hostname, port: productionOrigin.port, path: route,
                method: incoming.method, headers: incoming.headers }, response => {
                outgoing.writeHead(response.statusCode ?? 502, response.headers);
                response.pipe(outgoing);
            });
            upstream.on("error", () => outgoing.destroy());
            outgoing.on("close", () => upstream.destroy());
            incoming.pipe(upstream);
        });
        proxy.listen(0, "127.0.0.1");
        await once(proxy, "listening");
        const address = proxy.address();
        if (!address || typeof address === "string") throw new Error("Missing loopback proxy address");

        try {
            await page.goto(`http://127.0.0.1:${address.port}/tool/html-text-extractor`);
            await page.evaluate(() => {
                const root = document.documentElement.dataset;
                root.startCount = "0";
                root.terminationCount = "0";
                root.heartbeats = "0";
                window.setInterval(() => { root.heartbeats = String(Number(root.heartbeats) + 1); }, 20);
                const OriginalWorker = window.Worker;
                window.Worker = class extends OriginalWorker {
                    constructor(url: string | URL, options?: WorkerOptions) {
                        const resource = new URL(url, location.href);
                        resource.searchParams.set("watchdog-fixture", String(Number(root.startCount) + 1));
                        super(resource, options);
                        root.startCount = String(Number(root.startCount) + 1);
                    }
                    terminate() {
                        root.terminationCount = String(Number(root.terminationCount) + 1);
                        super.terminate();
                    }
                };
            });
            const root = page.locator("html");
            const direction = page.getByLabel("Conversion direction");
            await direction.selectOption("html-to-text");
            await page.getByLabel("HTML input").fill("<p>Worker proof</p>");
            const reverse = page.getByRole("button", { name: "Extract text" });
            const cancel = page.getByRole("button", { name: "Cancel", exact: true });
            const start = Date.now();
            await reverse.click();
            await intercepted.promise;
            await expect(cancel).toBeEnabled();
            await cancel.focus();
            await expect(cancel).toBeFocused();
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
            const tick = Number(await root.getAttribute("data-heartbeats"));
            await expect(page.locator("[data-tool-ui]").getByRole("alert")).toContainText("three-second time limit", { timeout: 5_000 });
            const elapsedMs = Date.now() - start;
            const heartbeatDelta = Number(await root.getAttribute("data-heartbeats")) - tick;
            expect(elapsedMs).toBeGreaterThanOrEqual(2_950);
            expect(heartbeatDelta).toBeGreaterThan(0);
            await expect(root).toHaveAttribute("data-termination-count", "1");
            gate.resolve();

            const input = page.getByLabel("HTML input");
            const output = page.getByLabel("Plain text output");
            const begin = async () => {
                gate = Promise.withResolvers<void>();
                intercepted = Promise.withResolvers<void>();
                await reverse.click();
                await intercepted.promise;
                await expect(cancel).toBeEnabled();
            };

            await begin();
            await cancel.click();
            await expect(root).toHaveAttribute("data-termination-count", "2");
            await expect(page.locator("[data-tool-ui]").getByRole("status")).toContainText("Conversion cancelled.");
            await expect(output).toHaveValue("");
            gate.resolve();

            await begin();
            await input.fill("<p>Current input</p>");
            await expect(root).toHaveAttribute("data-termination-count", "3");
            await expect(output).toHaveValue("");
            gate.resolve();

            await begin();
            await page.getByLabel("Preserve line breaks").uncheck();
            await expect(root).toHaveAttribute("data-termination-count", "4");
            await expect(output).toHaveValue("");
            gate.resolve();

            await begin();
            await direction.selectOption("text-to-html");
            await expect(root).toHaveAttribute("data-termination-count", "5");
            await expect(page.getByLabel("Plain text input")).toHaveValue("<p>Current input</p>");
            await expect(page.getByLabel("HTML output")).toHaveValue("");
            delay = false;
            gate.resolve();
            await direction.selectOption("html-to-text");
            await reverse.click();
            await expect(output).toHaveValue("Current input");
            await expect(root).toHaveAttribute("data-start-count", "6");
            await info.attach("text-html-worker-lifecycle", {
                body: JSON.stringify({ type: "controlled production worker-resource startup delay", elapsedMs, heartbeatDelta }),
                contentType: "application/json",
            });
        } finally {
            gate.resolve();
            proxy.close();
            proxy.closeAllConnections();
        }
    });
});
