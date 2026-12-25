import { describe, expect, it } from "vitest";
import {
    URL_MAX_INPUT_UNITS,
    URL_MAX_OUTPUT_UNITS,
    transformUrlText,
} from "./urlCodec";

describe("limits", () => {
    it("exposes the frozen limits", () => {
        expect(URL_MAX_INPUT_UNITS).toBe(1_048_576);
        expect(URL_MAX_OUTPUT_UNITS).toBe(3_145_728);
    });
});

describe("transformUrlText", () => {
    it("returns an empty success for empty input in every action and mode", () => {
        for (const action of ["encode", "decode"] as const) {
            for (const mode of ["component", "uri"] as const) {
                expect(transformUrlText("", action, mode)).toEqual({ ok: true, value: "" });
            }
        }
    });

    it("leaves ordinary ASCII unchanged", () => {
        expect(transformUrlText("abcXYZ019-_.~", "encode", "component")).toEqual({ ok: true, value: "abcXYZ019-_.~" });
        expect(transformUrlText("abcXYZ019-_.~", "decode", "component")).toEqual({ ok: true, value: "abcXYZ019-_.~" });
    });

    it("encodes spaces and punctuation in component mode", () => {
        expect(transformUrlText("a b&c=d/e?f#g", "encode", "component")).toEqual({
            ok: true,
            value: "a%20b%26c%3Dd%2Fe%3Ff%23g",
        });
    });

    it("encodes Unicode and emoji as UTF-8 escapes", () => {
        expect(transformUrlText("é", "encode", "component")).toEqual({ ok: true, value: "%C3%A9" });
        expect(transformUrlText("😀", "encode", "component")).toEqual({ ok: true, value: "%F0%9F%98%80" });
        expect(transformUrlText("é😀", "encode", "uri")).toEqual({ ok: true, value: "%C3%A9%F0%9F%98%80" });
    });

    it("preserves whole-URI separators when encoding in uri mode", () => {
        expect(transformUrlText("https://ex.com/a b?q=é&r=1#frag", "encode", "uri")).toEqual({
            ok: true,
            value: "https://ex.com/a%20b?q=%C3%A9&r=1#frag",
        });
    });

    it("differs between component and uri mode on delimiters", () => {
        expect(transformUrlText("a/b?c", "encode", "component")).toEqual({ ok: true, value: "a%2Fb%3Fc" });
        expect(transformUrlText("a/b?c", "encode", "uri")).toEqual({ ok: true, value: "a/b?c" });
        // decodeURI leaves reserved escapes alone, decodeURIComponent does not.
        expect(transformUrlText("a%2Fb%3Fc", "decode", "uri")).toEqual({ ok: true, value: "a%2Fb%3Fc" });
        expect(transformUrlText("a%2Fb%3Fc", "decode", "component")).toEqual({ ok: true, value: "a/b?c" });
    });

    it("decodes valid percent escapes", () => {
        expect(transformUrlText("a%20b%C3%A9%F0%9F%98%80", "decode", "component")).toEqual({
            ok: true,
            value: "a bé😀",
        });
        expect(transformUrlText("a%20b%c3%a9", "decode", "uri")).toEqual({ ok: true, value: "a bé" });
    });

    it("treats plus signs literally", () => {
        expect(transformUrlText("a+b", "decode", "component")).toEqual({ ok: true, value: "a+b" });
        expect(transformUrlText("a+b", "decode", "uri")).toEqual({ ok: true, value: "a+b" });
        expect(transformUrlText("a+b c", "encode", "uri")).toEqual({ ok: true, value: "a+b%20c" });
        expect(transformUrlText("a+b", "encode", "component")).toEqual({ ok: true, value: "a%2Bb" });
        expect(transformUrlText("a%2Bb", "decode", "component")).toEqual({ ok: true, value: "a+b" });
    });

    it.each(["%", "abc%", "%2", "a%2", "100%"])("rejects malformed escape %j", (text) => {
        for (const mode of ["component", "uri"] as const) {
            expect(transformUrlText(text, "decode", mode)).toEqual({ ok: false, code: "invalid-percent-escape" });
        }
    });

    it.each(["%ZZ", "%G1", "%1G", "%-1"])("rejects invalid hex in %j", (text) => {
        expect(transformUrlText(text, "decode", "component")).toEqual({ ok: false, code: "invalid-percent-escape" });
    });

    it.each(["%FF", "%C3", "%C3%28", "%80", "%C0%80", "%ED%A0%80", "%F0%9F%98"])(
        "rejects invalid percent-encoded UTF-8 %j",
        (text) => {
            expect(transformUrlText(text, "decode", "component")).toEqual({ ok: false, code: "invalid-percent-escape" });
            expect(transformUrlText(text, "decode", "uri")).toEqual({ ok: false, code: "invalid-percent-escape" });
        }
    );

    it.each(["\uD800", "\uDC00", "a\uD83D", "\uDE00b"])("rejects unpaired surrogate %j when encoding", (text) => {
        for (const mode of ["component", "uri"] as const) {
            expect(transformUrlText(text, "encode", mode)).toEqual({ ok: false, code: "invalid-unicode" });
        }
    });

    it("does not normalize Unicode", () => {
        const composed = "é";
        const decomposed = "é";
        const a = transformUrlText(composed, "encode", "component");
        const b = transformUrlText(decomposed, "encode", "component");
        expect(a).toEqual({ ok: true, value: "%C3%A9" });
        expect(b).toEqual({ ok: true, value: "e%CC%81" });
        expect(transformUrlText("e%CC%81", "decode", "component")).toEqual({ ok: true, value: decomposed });
    });

    it("decodes exactly once", () => {
        expect(transformUrlText("%2520", "decode", "component")).toEqual({ ok: true, value: "%20" });
        expect(transformUrlText("%252520", "decode", "uri")).toEqual({ ok: true, value: "%2520" });
    });

    it("encodes already-encoded text again (no idempotence shortcut)", () => {
        expect(transformUrlText("%20", "encode", "component")).toEqual({ ok: true, value: "%2520" });
    });

    it("is deterministic", () => {
        const first = transformUrlText("a b é😀", "encode", "uri");
        expect(transformUrlText("a b é😀", "encode", "uri")).toEqual(first);
    });

    it("accepts exactly the input limit", () => {
        const result = transformUrlText("a".repeat(URL_MAX_INPUT_UNITS), "encode", "component");
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.value.length).toBe(URL_MAX_INPUT_UNITS);
        }
    });

    it("rejects one UTF-16 unit beyond the input limit before processing", () => {
        for (const action of ["encode", "decode"] as const) {
            expect(transformUrlText("a".repeat(URL_MAX_INPUT_UNITS + 1), action, "component")).toEqual({
                ok: false,
                code: "input-too-large",
            });
        }
        // Over the limit wins even when the content would also be malformed.
        expect(transformUrlText("%".repeat(URL_MAX_INPUT_UNITS + 1), "decode", "uri")).toEqual({
            ok: false,
            code: "input-too-large",
        });
    });

    it("counts input in UTF-16 units, not code points", () => {
        // 524,288 emoji are 1,048,576 units; 524,289 are over the limit.
        expect(transformUrlText("😀".repeat(524_288), "decode", "component").ok).toBe(true);
        expect(transformUrlText("😀".repeat(524_289), "decode", "component")).toEqual({
            ok: false,
            code: "input-too-large",
        });
    });

    it("accepts output of exactly the output limit", () => {
        // 349,525 three-byte characters encode to 3,145,725 units; three ASCII units reach 3,145,728.
        const input = "€".repeat(349_525) + "abc";
        const result = transformUrlText(input, "encode", "component");
        expect(result.ok).toBe(true);
        if (result.ok) {
            expect(result.value.length).toBe(URL_MAX_OUTPUT_UNITS);
        }
    });

    it("rejects output beyond the output limit instead of truncating", () => {
        const input = "€".repeat(349_525) + "abcd";
        expect(transformUrlText(input, "encode", "component")).toEqual({ ok: false, code: "output-too-large" });
        expect(transformUrlText("€".repeat(349_526), "encode", "uri")).toEqual({
            ok: false,
            code: "output-too-large",
        });
    });

    it("returns typed failures and never throws URIError", () => {
        const cases: Array<[string, "encode" | "decode"]> = [
            ["%", "decode"],
            ["%E0%A4%A", "decode"],
            ["\uD800", "encode"],
        ];
        for (const [text, action] of cases) {
            for (const mode of ["component", "uri"] as const) {
                expect(() => transformUrlText(text, action, mode)).not.toThrow();
            }
        }
    });
});
