import { expect, test } from "vitest";
import { convertTextToHtml } from "./textToHtml";
import { DEFAULT_TEXT_TO_HTML_OPTIONS as defaults } from "./textHtml.workerType";

test.each([
    ["", ""],
    ["Hello <world> & \"friends\" 'here'", "<p>Hello &lt;world&gt; &amp; &quot;friends&quot; &#39;here&#39;</p>"],
    ["\n\nHello world\r\n\r\nFirst line\rSecond line\n\n", "<p>Hello world</p>\n<p>First line<br>\nSecond line</p>"],
    [" # Text *literal* 🙂 ", "<p> # Text *literal* 🙂 </p>"],
    ["https://example.test/", "<p>https://example.test/</p>"],
])("serializes a deterministic default result %#", (source, value) => {
    expect(convertTextToHtml(source)).toEqual({ ok: true, value });
    expect(convertTextToHtml(source)).toEqual({ ok: true, value });
});

test("line mode preserves spacing and every normalized break", () => {
    expect(convertTextToHtml("One\r\n\r Two", { ...defaults, paragraphs: false }))
        .toEqual({ ok: true, value: "One<br>\n<br>\n Two" });
});

test("commits the fixed wrapper even for an empty fragment", () => {
    const wrapper = '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Converted text</title>\n</head>\n<body>\n';
    for (const source of ["", "<text>"]) {
        expect(convertTextToHtml(source, { ...defaults, fullDocument: true }))
            .toEqual({ ok: true, value: wrapper + (source ? "<p>&lt;text&gt;</p>" : "") + "\n</body>\n</html>" });
    }
});

test("linkifies only explicit HTTP and HTTPS tokens, escaping display and href", () => {
    const source = 'HTTPS://example.test/?a=x&b=y! http://[::1] javascript:alert(1) xhttps://bad.test https://u:p@bad.test https:// https:\\bad.test https://bad.test/a\\b <script>';
    const expected = '<p><a href="HTTPS://example.test/?a=x&amp;b=y">HTTPS://example.test/?a=x&amp;b=y</a>! ' +
        '<a href="http://[::1]">http://[::1]</a> javascript:alert(1) xhttps://bad.test https://u:p@bad.test https:// https:\\bad.test https://bad.test/a\\b &lt;script&gt;</p>';
    expect(convertTextToHtml(source, { ...defaults, linkify: true })).toEqual({ ok: true, value: expected });
});

test("fails with typed limits before returning any output", () => {
    const boundary = "é".repeat(65_536);
    expect(convertTextToHtml(boundary)).toEqual({ ok: true, value: "<p>" + boundary + "</p>" });
    expect(convertTextToHtml(boundary + "a")).toEqual({ ok: false, code: "input-too-large" });
    expect(convertTextToHtml("\uDFFF")).toEqual({ ok: false, code: "invalid-unicode" });
    expect(convertTextToHtml("https://example.test/?q=" + "&".repeat(120_000), { ...defaults, linkify: true }))
        .toEqual({ ok: false, code: "output-too-large" });
});
