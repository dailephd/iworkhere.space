import { expect, test } from "@playwright/test";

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

