import { expect, it } from "vitest";
import { executeRegex } from "./regexEngine";

function run(pattern: string, flags: string, text: string) {
    const result = executeRegex(pattern, flags, text);
    if (!result.ok) throw new Error(result.code);
    return result.value;
}

const cases: [string, string, string, string, number[], string[]][] = [
    ["literal first match", "a", "", "baaa", [1], ["a"]],
    ["no match", "x", "", "a", [], []],
    ["global", "a", "g", "baba", [1, 3], ["a", "a"]],
    ["ignore case", "a", "i", "BA", [1], ["A"]],
    ["multiline", "^b", "m", "a\nb", [2], ["b"]],
    ["dot all", "a.b", "s", "a\nb", [0], ["a\nb"]],
    ["Unicode", ".", "gu", "😀a", [0, 2], ["😀", "a"]],
    ["empty pattern", "", "", "a", [0], [""]],
    ["empty text", "", "g", "", [0], [""]],
    ["zero-width lookahead", "(?=a)", "g", "aa", [0, 1], ["", ""]],
    ["zero-width UTF-16", "", "g", "😀", [0, 1, 2], ["", "", ""]],
    ["zero-width Unicode", "", "gu", "😀", [0, 2], ["", ""]],
    ["lone surrogates", "", "gu", "\ud800x\udc00", [0, 1, 2, 3], ["", "", "", ""]],
    ["terminal zero-width", "$", "g", "abc", [3], [""]],
    ["UTF-16 offsets", "x", "u", "😀x", [2], ["x"]],
];

it.each(cases)("%s", (_name, pattern, flags, text, offset, matched) => {
    const result = run(pattern, flags, text);
    expect(result.matches.map(row => row.index)).toEqual(offset);
    expect(result.matches.map(row => row.text)).toEqual(matched);
    expect(result.truncated).toBe(false);
});

it("preserves positional and named empty and unmatched captures and special own keys", () => {
    const result = run("(?<__proto__>a)(?<constructor>b)?()", "", "a").matches[0];
    expect(result.groups).toEqual(["a", null, ""]);
    expect(Object.getPrototypeOf(result.namedGroups)).toBeNull();
    expect(Object.entries(result.namedGroups)).toEqual([["__proto__", "a"], ["constructor", null]]);
});

it("accepts all 32 ordered flag subsets", () => {
    for (let mask = 0; mask < 32; mask++) {
        const flags = [..."gimsu"].filter((_flag, i) => (mask & (1 << i)) !== 0).join("");
        expect(run("a", flags, "a").matches).toHaveLength(1);
    }
});

it.each(["ig", "gg", "d", "v", "y", "G", "g\n"])("rejects unsupported or noncanonical flags %j", flags => {
    expect(executeRegex("a", flags, "a")).toEqual({ ok: false, code: "invalid-flags" });
});

it("returns a fixed syntax error without the private pattern", () => {
    expect(executeRegex("(PRIVATE-REGEX-SYNTAX", "", "PRIVATE-TEST-TEXT")).toEqual({ ok: false, code: "invalid-pattern" });
});

it("enforces UTF-16 input boundaries before flags", () => {
    const pattern = "😀".repeat(256);
    const text = "😀".repeat(16_384);
    expect(run(pattern, "", text).matches[0].text).toBe(pattern);
    expect(executeRegex(pattern + "x", "d", text)).toEqual({ ok: false, code: "input-too-large" });
    expect(executeRegex(pattern, "", text + "x")).toEqual({ ok: false, code: "input-too-large" });
});

it.each([100, 101])("reports truncation accurately for %i available matches", count => {
    const result = run("a", "g", "a".repeat(count));
    expect(result.matches.map(match => match.index)).toEqual(Array.from({ length: 100 }, (_, i) => i));
    expect(result.truncated).toBe(count > 100);
});

it("allows 20 actual captures and rejects 21 without publishing a result", () => {
    const pattern = "()".repeat(20);
    expect(run(pattern, "", "").matches[0].groups).toEqual(Array(20).fill(""));
    expect(executeRegex(pattern + "()", "", "")).toEqual({ ok: false, code: "result-too-large" });
    expect(run(pattern + "()z", "", "").matches).toEqual([]);
});

it("counts matched text, positional captures, named keys and named values at the exact result bound", () => {
    const text = "a".repeat(21_845);
    expect(run("(?<x>a+)", "", text).matches[0].groups).toEqual([text]);
    expect(executeRegex("(?<xx>a+)", "", text)).toEqual({ ok: false, code: "result-too-large" });
});

it("rejects without partial matches after crossing the cumulative budget", () => {
    const text = "a".repeat(32_767) + "b";
    expect(executeRegex("(?<x>a+)?b?", "g", text)).toEqual({ ok: false, code: "result-too-large" });
    expect(executeRegex("a|(?<x>b+)", "g", "a" + "b".repeat(32_767))).toEqual({ ok: false, code: "result-too-large" });
});

it("returns deterministic results on repeat calls", () => {
    expect(run("(a)?", "g", "aba")).toEqual(run("(a)?", "g", "aba"));
});
