import { expect, it, vi } from "vitest";
import { micromark } from "micromark";
import { convertMarkdownToHtml } from "./markdownHtml";

vi.mock("micromark", { spy: true });

it.each([
    ["", ""],
    ["One\n\nTwo", "<p>One</p>\n<p>Two</p>"],
    ["# Heading", "<h1>Heading</h1>"],
    ["*weak* **strong**", "<p><em>weak</em> <strong>strong</strong></p>"],
    ["1. one\n2. two", "<ol>\n<li>one</li>\n<li>two</li>\n</ol>"],
    ["- one\n- two", "<ul>\n<li>one</li>\n<li>two</li>\n</ul>"],
    ["> quote", "<blockquote>\n<p>quote</p>\n</blockquote>"],
    ["\x60a<&\x60", "<p><code>a&lt;&amp;</code></p>"],
    ["\x60\x60\x60js\nx<&\n\x60\x60\x60", "<pre><code class=\"language-js\">x&lt;&amp;\n</code></pre>"],
    ["[a](https://example.test/)", '<p><a href="https://example.test/">a</a></p>'],
    ["![a](https://example.test/a.png)", '<p><img src="https://example.test/a.png" alt="a" /></p>'],
    ["[one][x]\n\n[x]: https://example.test/", '<p><a href="https://example.test/">one</a></p>\n'],
    ["# Café 😀", "<h1>Café 😀</h1>"],
    ["a\r\n\r\nb\rc", "<p>a</p>\r\n<p>b\rc</p>"],
    ["[unclosed", "<p>[unclosed</p>"],
    ["| a |\n| - |\n| b |", "<p>| a |\n| - |\n| b |</p>"],
    ["- [x] task", "<ul>\n<li>[x] task</li>\n</ul>"],
])("compiles CommonMark fixture %j", (source, html) => {
    expect(convertMarkdownToHtml(source)).toEqual({ ok: true, value: html });
});

it.each([
    ["<script>x</script>", "&lt;script&gt;x&lt;/script&gt;"],
    ["<img src=x onerror=x>", "&lt;img src=x onerror=x&gt;"],
    ["<svg><circle /></svg>", "<p>&lt;svg&gt;&lt;circle /&gt;&lt;/svg&gt;</p>"],
    ["text <b>bold</b>", "<p>text &lt;b&gt;bold&lt;/b&gt;</p>"],
])("encodes raw HTML %j", (source, html) => {
    expect(convertMarkdownToHtml(source)).toEqual({ ok: true, value: html });
});

it.each(["javascript:abc", "JaVaScRiPt:abc", "javascript&#58;abc", "java&#x09;script:abc", "data:x", "vbscript:x"])(
    "disables unsafe destinations %s for links and images", destination => {
        expect(convertMarkdownToHtml("[x](" + destination + ") ![x](" + destination + ")")).toEqual({
            ok: true, value: '<p><a href="">x</a> <img src="" alt="x" /></p>',
        });
    },
);

it.each(["a".repeat(131_072), "😀".repeat(32_768)])("enforces the inclusive UTF-8 limit", source => {
    expect(new TextEncoder().encode(source)).toHaveLength(131_072);
    expect(convertMarkdownToHtml(source)).toEqual({ ok: true, value: "<p>" + source + "</p>" });
    vi.mocked(micromark).mockClear();
    expect(convertMarkdownToHtml(source + "a")).toEqual({ ok: false, code: "input-too-large" });
    expect(micromark).not.toHaveBeenCalled();
});

it("compiles bounded nested blockquotes deterministically", () => {
    const source = "> ".repeat(32) + "nested";
    const expected = "<blockquote>\n".repeat(32) + "<p>nested</p>\n" + "</blockquote>\n".repeat(32).trimEnd();
    expect(convertMarkdownToHtml(source)).toEqual({ ok: true, value: expected });
    expect(convertMarkdownToHtml(source)).toEqual({ ok: true, value: expected });
});

it("rejects genuine reference expansion above the output budget without partial HTML", () => {
    const source = "[x] ".repeat(2_000) + "\n\n[x]: https://example.test/" + "a".repeat(600);
    expect(new TextEncoder().encode(source).length).toBeLessThan(131_072);
    const expanded = micromark(source, { allowDangerousHtml: false, allowDangerousProtocol: false, defaultLineEnding: "\n" });
    expect(expanded.length).toBeGreaterThan(1_048_576);
    expect(convertMarkdownToHtml(source)).toEqual({ ok: false, code: "output-too-large" });
});

it("maps parser exceptions to fixed content-free failures", () => {
    vi.mocked(micromark).mockImplementationOnce(() => { throw new Error("PRIVATE-MARKDOWN-PARSER"); });
    expect(convertMarkdownToHtml("PRIVATE-MARKDOWN-SOURCE")).toEqual({ ok: false, code: "processing-failed" });
});
