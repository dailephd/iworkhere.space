import { readFile } from "node:fs/promises";
import { expect, isolatedTest as test } from "./support/fixture";

const route = [
    ["password-generator", "Password Generator"],
    ["uuid-generator", "UUID Generator"],
    ["base64-encoder-decoder", "Base64 Encoder / Decoder"],
    ["url-encoder-decoder", "URL Encoder / Decoder"],
    ["jwt-decoder", "JWT Decoder"],
    ["regex-tester", "Regex Tester"],
    ["hash-generator", "Hash Generator"],
    ["text-diff", "Text Diff"],
    ["markdown-to-html", "Markdown / HTML Converter"],
] as const;

for (const [slug, name] of route) {
    test(slug + " renders the canonical workspace, guide and contained layout", async ({ page }) => {
        const errors: string[] = [];
        page.on("pageerror", error => errors.push(error.message));
        const response = await page.goto("/tool/" + slug);
        expect(response?.status()).toBe(200);
        await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
        await expect(page.getByRole("region", { name: "Tool guide" })).toBeVisible();
        const workspace = page.locator("[data-tool-ui]");
        const reset = workspace.getByRole("button", { name: "Reset", exact: true });
        await expect(reset).toBeEnabled();
        await reset.focus();
        await expect(reset).toBeFocused();
        await reset.press("Enter");
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
        expect(errors).toEqual([]);
    });
}

test("Text Diff renders a populated comparison with accessible change labels", async ({ page }) => {
    await page.goto("/tool/text-diff");
    await page.getByLabel("Original text").fill("line\n<script>literal</script>");
    await page.getByLabel("Revised text").fill("line\n" + "x".repeat(1000));
    await page.getByRole("button", { name: "Compare lines" }).click();
    const rows = page.locator("[data-diff-kind]");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("Unchanged");
    await expect(rows.nth(1)).toContainText("Removed");
    await expect(rows.nth(1)).toContainText("<script>literal</script>");
    await expect(rows.nth(2)).toContainText("Added");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(page.getByLabel("Original text")).toBeFocused();
});

test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => {
        const copied: string[] = [];
        Object.defineProperty(navigator, "clipboard", {
            configurable: true,
            value: { writeText: async (value: string) => { copied.push(value); }, readText: async () => copied.at(-1) ?? "" },
        });
    });
});

test("password controls invalidate output and copy only on request", async ({ page }) => {
    await page.goto("/tool/password-generator");
    const length = page.locator("#password-length");
    const result = page.locator("#password-output");
    await length.fill("20");
    await page.getByRole("checkbox", { name: /Symbols/ }).uncheck();
    await page.getByRole("button", { name: "Generate password" }).click();
    await expect(result).toHaveAttribute("type", "password");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("");
    await page.getByRole("button", { name: "Show", exact: true }).click();
    await expect(result).toHaveAttribute("type", "text");
    const password = await result.inputValue();
    expect(password).toMatch(/^[a-zA-Z0-9]{20}$/);
    for (const character of [/[a-z]/, /[A-Z]/, /\d/]) expect(password).toMatch(character);
    await page.getByRole("button", { name: "Hide", exact: true }).click();
    await page.getByRole("button", { name: "Copy password" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(password);
    await length.fill("21");
    await expect(result).toHaveValue("");
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(length).toBeFocused();
});

test("UUID generates canonical v4 identifiers in single and batch mode", async ({ page }) => {
    await page.goto("/tool/uuid-generator");
    const input = page.locator("#uuid-count");
    const result = page.locator("#uuid-output");
    const button = page.getByRole("button", { name: "Generate UUIDs" });
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    await input.fill("1");
    await button.click();
    await expect(result).toHaveValue(uuid);
    await input.fill("4");
    await button.click();
    const values = (await result.inputValue()).split("\n");
    expect(values).toHaveLength(4);
    for (const value of values) expect(value).toMatch(uuid);
    await page.getByRole("button", { name: "Copy all" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(values.join("\n"));
    await input.fill("101");
    await button.click();
    await expect(page.locator("[data-tool-ui]").getByRole("alert").filter({ hasText: /100/ })).toBeVisible();
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(result).toHaveValue("");
});

test("Base64 preserves UTF-8 and a leading BOM in both alphabets", async ({ page }) => {
    await page.goto("/tool/base64-encoder-decoder");
    const input = page.locator("#base64-input");
    const output = page.locator("#base64-output");
    const source = "\uFEFF😀";
    for (const [mode, encoding] of [["standard", "base64"], ["url", "base64url"]] as const) {
        await page.locator("#base64-alphabet").selectOption(mode);
        await expect(output).toHaveValue("");
        await input.fill(source);
        await page.getByRole("button", { name: "Encode", exact: true }).click();
        const encoded = Buffer.from(source).toString(encoding);
        await expect(output).toHaveValue(encoded);
        await input.fill(encoded);
        await page.getByRole("button", { name: "Decode", exact: true }).click();
        await expect(output).toHaveValue(source);
    }
    await page.getByRole("button", { name: "Copy result" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(source);
    await input.fill("?");
    await page.getByRole("button", { name: "Decode", exact: true }).click();
    await expect(page.locator("[data-tool-ui]").getByRole("alert")).not.toBeEmpty();
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(input).toBeFocused();
});

test("URL conversion keeps literal plus and never navigates to submitted URLs", async ({ page }) => {
    await page.goto("/tool/url-encoder-decoder");
    const input = page.locator("#url-input");
    const result = page.locator("#url-output");
    const href = page.url();
    await input.fill("a+b c");
    await page.getByRole("button", { name: "Encode", exact: true }).click();
    await expect(result).toHaveValue("a%2Bb%20c");
    await input.fill("a+b%20c");
    await page.getByRole("button", { name: "Decode", exact: true }).click();
    await expect(result).toHaveValue("a+b c");
    await page.locator("#url-mode").selectOption("uri");
    await input.fill("https://synthetic-fixture.invalid/a b?q=x");
    await page.getByRole("button", { name: "Encode", exact: true }).click();
    await expect(result).toHaveValue("https://synthetic-fixture.invalid/a%20b?q=x");
    await page.getByRole("button", { name: "Copy result" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await result.inputValue());
    await input.fill("%A");
    await page.getByRole("button", { name: "Decode", exact: true }).click();
    await expect(page.locator("[data-tool-ui]").getByRole("alert")).not.toBeEmpty();
    expect(page.url()).toBe(href);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(input).toBeFocused();
});

test("JWT inspects token-preserving JSON and rejects encrypted format and over-limit parts", async ({ page }) => {
    await page.goto("/tool/jwt-decoder");
    const input = page.locator("#jwt-input");
    const decode = page.getByRole("button", { name: "Decode token" });
    const header = Buffer.from('{"alg":"none"}').toString("base64url");
    const payload = (json: string) => header + "." + Buffer.from(json).toString("base64url") + ".";
    await input.fill(payload('{"n":9007199254740993,"k":1,"k":2}'));
    await decode.click();
    const output = page.locator("#jwt-payload");
    await expect(output).toHaveValue(/9007199254740993[\s\S]+"k": 1[\s\S]+"k": 2/);
    await page.getByRole("button", { name: "Copy payload" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await output.inputValue());
    await page.getByRole("button", { name: "Copy header" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await page.locator("#jwt-header").inputValue());
    await input.fill("a.b.c.d.e");
    await decode.click();
    await expect(page.locator("[data-tool-ui]").getByRole("alert")).not.toBeEmpty();
    await expect(page.getByText(/Signature, issuer, expiration and claims have NOT/).first()).toBeVisible();
    for (const size of [32_768, 32_769]) {
        await input.fill(payload('{"x":"' + "x".repeat(size - 8) + '"}'));
        await decode.click();
        if (size === 32_768) await expect(output).toHaveValue(/"x": "x+/);
        else await expect(page.locator("[data-tool-ui]").getByRole("alert")).not.toBeEmpty();
    }
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(input).toBeFocused();
});

test("hashing verifies all three SHA digests and invalidates on algorithm change", async ({ page }) => {
    await page.goto("/tool/hash-generator");
    const input = page.locator("#hash-input");
    const output = page.locator("#hash-output");
    await input.fill("abc");
    for (const [algorithm, digest] of [
        ["SHA-256", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
        ["SHA-384", "cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7"],
        ["SHA-512", "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f"],
    ]) {
        await page.locator("#hash-algorithm").selectOption(algorithm);
        await expect(output).toHaveValue("");
        await page.getByRole("button", { name: "Generate hash" }).click();
        await expect(output).toHaveValue(digest);
    }
    await page.getByRole("button", { name: "Copy result" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await output.inputValue());
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(input).toBeFocused();
});


test("Text Diff normalizes line endings, keeps the repeated-line tie break and enforces its line limit", async ({ page }) => {
    await page.goto("/tool/text-diff");
    const original = page.getByLabel("Original text");
    const revised = page.getByLabel("Revised text");
    const compare = page.getByRole("button", { name: "Compare lines" });
    await original.fill("x\r\ny\rx");
    await revised.fill("y\nx\ny");
    await compare.click();
    const cells = page.locator("[data-diff-kind]");
    await expect(cells).toHaveCount(4);
    const row = await cells.evaluateAll(rows => rows.map(item => Array.from(item.querySelectorAll("td"), cell => cell.textContent)));
    expect(row).toEqual([
        ["1", "—", "Removed", "x"],
        ["2", "1", "Unchanged", "y"],
        ["3", "2", "Unchanged", "x"],
        ["—", "3", "Added", "y"],
    ]);
    await original.fill("\n".repeat(600));
    await expect(cells).toHaveCount(0);
    await compare.click();
    await expect(page.getByRole("alert").filter({ hasText: "Each input is limited to 600 lines." })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});


test("Markdown and HTML conversion switches direction, copies source, and recovers from errors", async ({ page }) => {
    await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", { value: { writeText: async (value: string) => {
            document.documentElement.dataset.clipboardFixture = value;
        } } });
    });
    await page.goto("/tool/markdown-to-html");
    const direction = page.getByLabel("Conversion direction");
    const layout = async () => expect(await page.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    await expect(direction).toBeVisible();
    await layout();
    await page.getByLabel("Markdown input").fill("# Example");
    await page.getByRole("button", { name: "Convert to HTML" }).click();
    await expect(page.getByLabel("HTML output")).toHaveValue("<h1>Example</h1>");
    await layout();

    await direction.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(direction).toHaveValue("html-to-markdown");
    await expect(direction).toBeFocused();
    const input = page.getByLabel("HTML input");
    const output = page.getByLabel("Markdown output");
    const convert = page.getByRole("button", { name: "Convert to Markdown" });
    const copy = page.getByRole("button", { name: "Copy Markdown" });
    await expect(input).toHaveValue("# Example");
    await expect(output).toHaveAttribute("readonly", "");
    await expect(output).toHaveValue("");
    await expect(copy).toBeDisabled();
    await input.fill("x".repeat(131_073));
    await convert.click();
    await expect(page.locator("[data-tool-ui]").getByRole("alert")).toContainText("HTML input exceeds");
    await layout();
    await input.fill("<h1>&copy; Example</h1><p>" + "x".repeat(1_024) + "</p>");
    await convert.click();
    const expected = "# © Example\n\n" + "x".repeat(1_024) + "\n";
    await expect(output).toHaveValue(expected);
    await layout();
    await expect(page.locator("html")).not.toHaveAttribute("data-clipboard-fixture", /./);
    await copy.click();
    await expect(page.locator("html")).toHaveAttribute("data-clipboard-fixture", expected);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("");
    await expect(output).toHaveValue("");
    await expect(direction).toHaveValue("html-to-markdown");
    await layout();
});

test("Text and HTML imports and downloads exact local UTF-8 in both directions", async ({ page }, info) => {
    await page.goto("/tool/html-text-extractor");
    const tool = page.locator("[data-tool-ui]");
    const direction = tool.getByLabel("Conversion direction");
    const file = tool.locator('input[type="file"]');
    const alert = tool.getByRole("alert");
    async function importFixture(name: string, buffer: Buffer) {
        await file.setInputFiles({ name, buffer, mimeType: "application/octet-stream" });
    }
    async function geometry() {
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    }
    async function download(name: string, expected: string) {
        const pending = page.waitForEvent("download");
        await tool.getByRole("button", { name: "Download result" }).click();
        const result = await pending;
        expect(result.suggestedFilename()).toBe(name);
        const target = info.outputPath(name);
        await result.saveAs(target);
        expect(await readFile(target)).toEqual(Buffer.from(expected));
    }
    await expect(direction).toHaveValue("html-to-text");
    await geometry();
    await tool.getByLabel("HTML input").fill("keep");
    await importFixture("fixture.txt", Buffer.from("wrong extension"));
    await expect(alert).toContainText("Choose an .html or .htm file.");
    await importFixture("fixture.html", Buffer.of(0xc3, 0x28));
    await expect(alert).toContainText("not valid UTF-8");
    await importFixture("fixture.html", Buffer.alloc(131_073));
    await expect(alert).toContainText("128 KiB");
    await expect(tool.getByLabel("HTML input")).toHaveValue("keep");
    await geometry();
    const html = '<title>Local &amp; private</title><p>First<br>&copy; 🙂</p>';
    await importFixture("fixture.HTM", Buffer.from(html));
    await expect(tool.getByLabel("HTML input")).toHaveValue(html);
    await expect(tool.getByLabel("Plain text output")).toHaveValue("");
    await tool.getByLabel("Include page title and meta description").check();
    await tool.getByRole("button", { name: "Extract text" }).click();
    const plain = "Title: Local & private\n\nFirst\n© 🙂";
    await expect(tool.getByLabel("Plain text output")).toHaveValue(plain);
    await download("extracted-text.txt", plain);
    await geometry();

    await direction.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(direction).toHaveValue("text-to-html");
    await expect(direction).toBeFocused();
    await expect(tool.getByLabel("Plain text input")).toHaveValue(html);
    await expect(tool.getByLabel("HTML output")).toHaveValue("");
    await importFixture("fixture.html", Buffer.from("wrong direction"));
    await expect(alert).toContainText("Choose a .txt file.");
    await expect(tool.getByLabel("Plain text input")).toHaveValue(html);
    const text = "\uFEFF<s> & © 🙂";
    await importFixture("fixture.TXT", Buffer.from(text));
    await expect(tool.getByLabel("Plain text input")).toHaveValue(text);
    await expect(tool.getByLabel("HTML output")).toHaveValue("");
    await geometry();
    await tool.getByRole("button", { name: "Convert to HTML" }).click();
    const generated = "<p>\uFEFF&lt;s&gt; &amp; © 🙂</p>";
    await expect(tool.getByLabel("HTML output")).toHaveValue(generated);
    await download("converted.html", generated);
    await expect(tool.locator("s")).toHaveCount(0);
    const long = "x".repeat(4_096);
    await tool.getByLabel("Plain text input").fill(long);
    await tool.getByRole("button", { name: "Convert to HTML" }).click();
    await expect(tool.getByLabel("HTML output")).toHaveValue("<p>" + long + "</p>");
    await geometry();
    await tool.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(tool.getByLabel("Plain text input")).toBeFocused();
    await expect(direction).toHaveValue("text-to-html");
    await direction.selectOption("html-to-text");
    await expect(tool.getByLabel("Include page title and meta description")).not.toBeChecked();
});
