import { describe, test, expect } from "vitest";
import { extractHtmlText } from "./extractHtmlText";
import { DEFAULT_HTML_TO_TEXT_OPTIONS as defaults } from "./textHtml.workerType";

function extract(html: string) {
    const result = extractHtmlText(html);
    if (!result.ok) throw new Error(result.code);
    return result.value;
}

describe("extractHtmlText", () => {
    test("extracts plain text from a simple paragraph", () => {
        expect(extract("<p>Hello world</p>")).toBe("Hello world");
    });

    test("extracts text from nested elements", () => {
        const html = "<div><p>First</p><p>Second</p></div>";
        expect(extract(html)).toBe("First\nSecond");
    });

    test("extracts text from deeply nested elements", () => {
        const html = "<div><section><article><p>Deep</p></article></section></div>";
        expect(extract(html)).toBe("Deep");
    });

    test("skips script elements", () => {
        const html = '<p>Before</p><script>alert("xss")</script><p>After</p>';
        expect(extract(html)).toBe("Before\nAfter");
    });

    test("skips style elements", () => {
        const html = "<p>Before</p><style>body { color: red; }</style><p>After</p>";
        expect(extract(html)).toBe("Before\nAfter");
    });

    test("inserts line breaks for block-level elements", () => {
        const html = "<div>One</div><div>Two</div><div>Three</div>";
        expect(extract(html)).toBe("One\nTwo\nThree");
    });

    test("inserts line break for br elements", () => {
        const html = "<p>Line one<br>Line two<br>Line three</p>";
        expect(extract(html)).toBe("Line one\nLine two\nLine three");
    });

    test("handles h1-h6 as block elements", () => {
        const html = "<h1>Title</h1><h2>Subtitle</h2><p>Body</p>";
        expect(extract(html)).toBe("Title\nSubtitle\nBody");
    });

    test("handles list elements", () => {
        const html = "<ul><li>Apple</li><li>Banana</li><li>Cherry</li></ul>";
        expect(extract(html)).toBe("Apple\nBanana\nCherry");
    });

    test("handles table elements", () => {
        const html = "<table><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></table>";
        // tr and td are both block elements, so row boundaries produce a blank line
        expect(extract(html)).toBe("A\nB\n\nC\nD");
    });

    test("collapses runs of spaces and tabs to a single space", () => {
        const html = "<p>Hello    world\t\ttab</p>";
        expect(extract(html)).toBe("Hello world tab");
    });

    test("trims trailing spaces on each line", () => {
        const html = "<div>Hello   </div><div>World   </div>";
        const result = extract(html);
        const lines = result.split("\n");
        for (const line of lines) {
            expect(line).toBe(line.replace(/\s+$/, ""));
        }
    });

    test("collapses 3+ consecutive newlines to at most 2", () => {
        const html = "<div>A</div><div></div><div></div><div></div><div>B</div>";
        const result = extract(html);
        expect(result).not.toContain("\n\n\n");
    });

    test("returns empty string for empty input", () => {
        expect(extract("")).toBe("");
    });

    test("returns empty string for whitespace-only input", () => {
        expect(extract("   ")).toBe("");
    });

    test("resolves HTML entities", () => {
        const html = "<p>&amp; &lt; &gt; &quot;</p>";
        expect(extract(html)).toBe('& < > "');
    });

    test("handles inline elements without adding line breaks", () => {
        const html = "<p>Hello <strong>bold</strong> and <em>italic</em> text</p>";
        expect(extract(html)).toBe("Hello bold and italic text");
    });

    test("handles hr element", () => {
        const html = "<p>Above</p><hr><p>Below</p>";
        expect(extract(html)).toBe("Above\n\nBelow");
    });

    test("handles blockquote element", () => {
        const html = "<blockquote>Quoted text</blockquote><p>Normal text</p>";
        expect(extract(html)).toBe("Quoted text\nNormal text");
    });

    test("handles pre element", () => {
        const html = "<pre>Preformatted</pre><p>Normal</p>";
        expect(extract(html)).toBe("Preformatted\nNormal");
    });

    test("handles mixed nested script and content", () => {
        const html = '<div>Visible<script>var x = 1;</script> text</div>';
        expect(extract(html)).toBe("Visible text");
    });
});

test("collects supported metadata, link destinations and image alt only with the selected options", () => {
    const source = '<!doctype html><head><title>One &amp; Two</title><meta name="DESCRIPTION" content=" An  &copy; example ">' +
        '<meta name="description" content="ignored"><base href="https://ignored.test/"></head>' +
        '<body><p>See <a href="../site">link</a> and <img src="https://ignored.test/img" alt="A &amp; B"></p></body>';
    expect(extract(source)).toBe("See link and");
    expect(extractHtmlText(source, { ...defaults, includeMetadata: true, includeLinkDestinations: true, includeImageAltText: true }))
        .toEqual({ ok: true, value: "Title: One & Two\nDescription: An © example\n\nSee link (../site) and A & B" });
    expect(extractHtmlText("<title>Only head</title>", { ...defaults, includeMetadata: true }))
        .toEqual({ ok: true, value: "Title: Only head" });
});

test("applies each whitespace switch independently", () => {
    const source = "<pre>  one\t\ttwo\n  three</pre><p>four<br>five</p>";
    expect(extractHtmlText(source, { ...defaults, collapseWhitespace: false }))
        .toEqual({ ok: true, value: "  one\t\ttwo\n  three\nfour\nfive" });
    expect(extractHtmlText(source, { ...defaults, preserveLineBreaks: false }))
        .toEqual({ ok: true, value: "one two three four five" });
    expect(extractHtmlText(source, { ...defaults, collapseWhitespace: false, preserveLineBreaks: false }))
        .toEqual({ ok: true, value: "  one\t\ttwo   three four five" });
});

test("omits hidden and embedded content while handling malformed fragments", () => {
    const source = '<noscript>private</noscript><iframe>private</iframe><p hidden>private</p><svg><text>private</text></svg>' +
        '<template><p>private</p></template><textarea>private</textarea><p>Shown &copy;<p>Next';
    expect(extract(source)).toBe("Shown ©\nNext");
});

test.each(["javascript:alert(1)", "&#x6a;avascript:alert(1)", "data:text/plain,x", "file:///a", "//example.test/a",
    "https://example.test/a b", "http:\\evil.test", "java&#9;script:x", "vbscript:x"])("drops a rejected URL %#", href => {
    expect(extractHtmlText(`<a href="${href}">Read</a>`, { ...defaults, includeLinkDestinations: true }))
        .toEqual({ ok: true, value: "Read" });
});

test("enforces bytes, Unicode and actual tree limits, including omitted template descendants", () => {
    const source = "é".repeat(65_536);
    expect(extractHtmlText(source)).toEqual({ ok: true, value: source });
    expect(extractHtmlText(source + "a")).toEqual({ ok: false, code: "input-too-large" });
    expect(extractHtmlText("\uD800")).toEqual({ ok: false, code: "invalid-unicode" });
    expect(extractHtmlText("<br>".repeat(32_765))).toEqual({ ok: false, code: "tree-limit" });
    expect(extractHtmlText("<template>" + "<div>".repeat(260) + "</template><p>no partial</p>"))
        .toEqual({ ok: false, code: "tree-limit" });
});

test("single-line extraction replaces line separators decoded from entities", () => {
    const source = "<title>Meta &NewLine; title</title><p>A&#13;B&#8232;C&#8233;D</p>";
    expect(extractHtmlText(source, { ...defaults, preserveLineBreaks: false, includeMetadata: true }))
        .toEqual({ ok: true, value: "Title: Meta title A B C D" });
    expect(extractHtmlText(source, { ...defaults, preserveLineBreaks: false, collapseWhitespace: false }))
        .toEqual({ ok: true, value: "A B C D" });
});

test("honors hidden document and body containers and metadata elements", () => {
    expect(extractHtmlText("<html hidden><head><title>Hidden</title></head><body>Hidden</body></html>",
        { ...defaults, includeMetadata: true })).toEqual({ ok: true, value: "" });
    expect(extractHtmlText("<head><title>Visible</title></head><body hidden><p>Hidden</p></body>",
        { ...defaults, includeMetadata: true })).toEqual({ ok: true, value: "Title: Visible" });
    expect(extractHtmlText('<head><title hidden>Private</title><meta hidden name="description" content="Private"></head><p>Visible</p>',
        { ...defaults, includeMetadata: true })).toEqual({ ok: true, value: "Visible" });
});

test("handles malformed Unicode at the HTML parser boundary", () => {
    expect(extractHtmlText("<p>\uD800</p>")).toEqual({ ok: false, code: "invalid-unicode" });
    expect(extractHtmlText("<p>&#xD800; &#x1F642;</p>")).toEqual({ ok: true, value: "\uFFFD \u{1F642}" });
});
