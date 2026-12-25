import { expect, it, vi } from "vitest";
import { fromHtml } from "hast-util-from-html";
import { convertHtmlToMarkdown } from "./htmlMarkdown";
import { isMarkdownOutputTooLarge, MARKDOWN_MAX_OUTPUT_UNITS } from "./markdown.workerType";

vi.mock("hast-util-from-html", { spy: true });

it.each([
    ["", ""],
    ["<h1>Hello World</h1><p>This is <strong>bold</strong> and <em>italic</em>.</p>",
        "# Hello World\n\nThis is **bold** and *italic*.\n"],
    ["<!doctype html><html><head><title>Omit me</title><meta name=description content=no></head><body><h6>End</h6><p>Text</p></body></html>",
        "###### End\n\nText\n"],
    ["<p><b>Bold</b> and <i>italic</i> with <code>x()</code>.<br>Next</p>",
        "**Bold** and *italic* with `x()`.\\\nNext\n"],
    ["<ol start=3><li>Outer<ul><li>Inner</li></ul></li><li>Next</li></ol>",
        "3. Outer\n   - Inner\n4. Next\n"],
    ["<blockquote><p>Quote</p></blockquote><pre><code>xyz</code></pre><hr>",
        "> Quote\n\n```\nxyz\n```\n\n---\n"],
    ['<p><a href="https://example.test/a">web</a> <a href="../p">relative</a> <a href="#here">jump</a> <a href="mailto:hi@example.test">mail</a> <img src="/i.png" alt="picture"></p>',
        "[web](https://example.test/a) [relative](../p) [jump](#here) [mail](mailto:hi@example.test) ![picture](/i.png)\n"],
    ["<p>&copy; &#x1F642; &#233; 日本語<p>Second", "© 🙂 é 日本語\n\nSecond\n"],
    ["<p><font color=red>read</font> <custom-widget>it</custom-widget> <del>both</del> <s>ways</s>.</p>",
        "read it both ways.\n"],
    ["<table><tr><th>Name</th><th>Value</th></tr><tr><td><b>Left</b></td><td>Right</td></tr></table>",
        "Name | Value\n\nLeft | Right\n"],
    ['<base href="https://example.test/"><p><a href="p" onclick="leak()">Link</a> <img alt="photo" src="pic.png" srcset="https://bad.example/x 2x"></p>',
        "[Link](p) ![photo](pic.png)\n"],
])("converts supported HTML to exact CommonMark source %#", (source, value) => {
    expect(convertHtmlToMarkdown(source)).toEqual({ ok: true, value });
    expect(convertHtmlToMarkdown(source)).toEqual({ ok: true, value });
});

it("omits non-readable subtrees, comments, explicit hidden content and interactive controls", () => {
    const source = '<script>secret</script><style>secret</style><!--secret--><template>secret</template>' +
        '<noscript>secret</noscript><iframe>secret</iframe><object>secret</object><embed src="https://bad.example">' +
        '<svg><text>secret</text></svg><math><mi>secret</mi></math><video src="https://bad.example">secret</video>' +
        '<input value="secret"><select><option>secret</option></select><textarea>secret</textarea>' +
        '<p hidden="false">secret</p><p aria-hidden="true" style="display:none" onmouseover="secret()">Readable</p>';
    expect(convertHtmlToMarkdown(source)).toEqual({ ok: true, value: "Readable\n" });
});

it.each([
    "javascript:alert(1)", "JaVaScRiPt:alert(1)", "vbscript:alert(1)", "data:image/png;base64,a",
    "file:///tmp/x", "//example.test/x", "java&#x09;script:alert(1)", "&#106;avascript:alert(1)",
    "https://example.test/a&#10;b", "https://example.test/a b", "https:\\example.test",
])("keeps readable text and alt for rejected destinations %#", destination => {
    const source = `<p><a href="${destination}">Link</a> <img src="${destination}" alt="Image"></p>`;
    expect(convertHtmlToMarkdown(source)).toEqual({ ok: true, value: "Link Image\n" });
});

it("allows mailto links only and does not emit raw HTML", () => {
    expect(convertHtmlToMarkdown('<img src="mailto:hi@example.test" alt="Email">')).toEqual({ ok: true, value: "Email\n" });
    const result = convertHtmlToMarkdown("<p>&lt;script&gt;literal&lt;/script&gt;</p>");
    expect(result).toEqual({ ok: true, value: "\\<script>literal\\</script>\n" });
});

it("enforces the exact input byte boundary and fails without partial output", () => {
    const source = "é".repeat(65_536);
    expect(convertHtmlToMarkdown(source)).toEqual({ ok: true, value: source + "\n" });
    expect(convertHtmlToMarkdown(source + "a")).toEqual({ ok: false, code: "input-too-large" });
});

it("enforces the count of inspected tree nodes and the depth of parsed markup", () => {
    const markup = (count: number) => "<div>".repeat(count) + "PRIVATE-NESTED-TEXT" + "</div>".repeat(count);
    expect(convertHtmlToMarkdown(markup(253))).toEqual({ ok: true, value: "PRIVATE-NESTED-TEXT\n" });
    expect(convertHtmlToMarkdown(markup(254))).toEqual({ ok: false, code: "processing-failed" });
    const nodes = (count: number) => "<br>".repeat(count);
    expect(convertHtmlToMarkdown(nodes(32_764)).ok).toBe(true);
    expect(convertHtmlToMarkdown(nodes(32_765))).toEqual({ ok: false, code: "processing-failed" });
});

it("enforces the shared serialized-output guard independently of the input cap", () => {
    const largest = "a".repeat(MARKDOWN_MAX_OUTPUT_UNITS);
    expect(isMarkdownOutputTooLarge(largest)).toBe(false);
    expect(isMarkdownOutputTooLarge(largest + "a")).toBe(true);
});

it("rejects oversized serialization after cumulative blockquote indentation expands short input", () => {
    const source = "<blockquote>".repeat(200) + "<p>" + "x<br>".repeat(5_500) + "</p>" + "</blockquote>".repeat(200);
    expect(convertHtmlToMarkdown(source)).toEqual({ ok: false, code: "output-too-large" });
});

it("fails closed when malformed head noscript is reparented by document parsing", () => {
    const source = "<!doctype html><html><head><noscript>PRIVATE-HEAD</noscript></head><body><p>body</p></body></html>";
    expect(convertHtmlToMarkdown(source)).toEqual({ ok: false, code: "processing-failed" });
    expect(convertHtmlToMarkdown("<div>".repeat(1_100) + "PRIVATE-DEEP")).toEqual({ ok: false, code: "processing-failed" });
});

it("returns a bounded failure when parsing throws before tree validation", () => {
    vi.mocked(fromHtml).mockImplementationOnce(() => { throw new RangeError("PRIVATE-PARSER-EXCEPTION"); });
    expect(convertHtmlToMarkdown("PRIVATE-HTML")).toEqual({ ok: false, code: "processing-failed" });
});

it("recovers invalid HTML character references and preserves supplementary Unicode", () => {
    expect(convertHtmlToMarkdown("<p>&#xD800; &#x1F642;</p>"))
        .toEqual({ ok: true, value: "\uFFFD \u{1F642}\n" });
});
