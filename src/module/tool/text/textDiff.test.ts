import { expect, it } from "vitest";
import {
    compareTextLines,
    DIFF_MAX_LINES_PER_SIDE,
    DIFF_MAX_MATRIX_CELLS,
    DIFF_MAX_SIDE_BYTES,
    type DiffRow,
} from "./textDiff";

function equal(text: string, beforeLine: number, afterLine = beforeLine): DiffRow {
    return { kind: "equal", text, beforeLine, afterLine };
}

function removed(text: string, beforeLine: number): DiffRow {
    return { kind: "delete", text, beforeLine, afterLine: null };
}

function added(text: string, afterLine: number): DiffRow {
    return { kind: "insert", text, beforeLine: null, afterLine };
}

const fixture: [string, string, string, DiffRow[]][] = [
    ["two empty inputs", "", "", [equal("", 1)]],
    ["empty original", "", "a", [removed("", 1), added("a", 1)]],
    ["empty revision", "a", "", [removed("a", 1), added("", 1)]],
    ["identical line", "a", "a", [equal("a", 1)]],
    ["identical multiline text", "a\nb", "a\nb", [equal("a", 1), equal("b", 2)]],
    ["deletion", "a\nb\nc", "a\nc", [equal("a", 1), removed("b", 2), equal("c", 3, 2)]],
    ["insertion", "a\nc", "a\nb\nc", [equal("a", 1), added("b", 2), equal("c", 2, 3)]],
    ["replacement", "a\nb", "a\nc", [equal("a", 1), removed("b", 2), added("c", 2)]],
    ["separated edits", "a\nb\nc\nd", "x\nb\nd\ny", [
        removed("a", 1), added("x", 1), equal("b", 2), removed("c", 3), equal("d", 4, 3), added("y", 4),
    ]],
    ["different content", "a\nb", "c\nd", [removed("a", 1), removed("b", 2), added("c", 1), added("d", 2)]],
    ["repeated lines", "a\na\na", "a\na", [equal("a", 1), equal("a", 2), removed("a", 3)]],
    ["ambiguous repeats with delete-first alignment", "x\ny\nx", "y\nx\ny", [
        removed("x", 1), equal("y", 2, 1), equal("x", 3, 2), added("y", 3),
    ]],
    ["subsequence", "b\nd", "a\nb\nc\nd", [added("a", 1), equal("b", 1, 2), added("c", 3), equal("d", 2, 4)]],
    ["CRLF", "a\r\nb\r\n", "a\nb\n", [equal("a", 1), equal("b", 2), equal("", 3)]],
    ["lone CR", "a\rb\r", "a\nb\n", [equal("a", 1), equal("b", 2), equal("", 3)]],
    ["mixed line endings", "a\rb\r\nc\n", "a\nb\nc\r", [equal("a", 1), equal("b", 2), equal("c", 3), equal("", 4)]],
    ["final newline", "a", "a\n", [equal("a", 1), added("", 2)]],
    ["trailing blank lines", "a\n", "a\n\n", [equal("a", 1), equal("", 2), added("", 3)]],
    ["leading blank line", "\na", "a", [removed("", 1), equal("a", 2, 1)]],
    ["interior blank line", "a\nb", "a\n\nb", [equal("a", 1), added("", 2), equal("b", 2, 3)]],
    ["significant whitespace", " a\t", "a ", [removed(" a\t", 1), added("a ", 1)]],
    ["case sensitivity", "A", "a", [removed("A", 1), added("a", 1)]],
    ["Unicode and emoji", "漢字\n🙂", "漢字\n🙃", [equal("漢字", 1), removed("🙂", 2), added("🙃", 2)]],
    ["distinct Unicode normalization forms", "\u00e9", "e\u0301", [removed("\u00e9", 1), added("e\u0301", 1)]],
];

it.each(fixture)("compares %s", (_name, before, after, value) => {
    expect(compareTextLines(before, after)).toEqual({ ok: true, value });
});

it("accepts exactly 131,072 UTF-8 bytes and rejects one extra byte on either side", () => {
    const limit = "🙂".repeat(32_768);
    expect(limit.length).toBe(65_536);
    expect(new TextEncoder().encode(limit).length).toBe(131_072);
    expect(DIFF_MAX_SIDE_BYTES).toBe(131_072);
    expect(compareTextLines(limit, limit)).toEqual({ ok: true, value: [equal(limit, 1)] });
    expect(compareTextLines(limit + "a", "")).toEqual({ ok: false, code: "input-too-large" });
    expect(compareTextLines("", limit + "a")).toEqual({ ok: false, code: "input-too-large" });
});

it("accepts a 601-by-601 matrix and returns all 1,200 distinct edits", () => {
    const before = Array.from({ length: 600 }, (_, i) => "original " + (i + 1));
    const after = Array.from({ length: 600 }, (_, i) => "revised " + (i + 1));
    expect(DIFF_MAX_LINES_PER_SIDE).toBe(600);
    // After the line guard, this maximum makes matrix overflow unreachable via public input.
    expect((before.length + 1) * (after.length + 1)).toBe(361_201);
    expect(DIFF_MAX_MATRIX_CELLS).toBe(361_201);
    expect(compareTextLines(before.join("\n"), after.join("\n"))).toEqual({
        ok: true,
        value: [...before.map((text, i) => removed(text, i + 1)), ...after.map((text, i) => added(text, i + 1))],
    });
});

it("rejects 601 logical lines on either side before considering matrix complexity", () => {
    const maximum = "\n".repeat(599);
    const overflow = maximum + "\n";
    expect(compareTextLines(overflow, maximum)).toEqual({ ok: false, code: "too-many-lines" });
    expect(compareTextLines(maximum, overflow)).toEqual({ ok: false, code: "too-many-lines" });
});

it("prioritizes oversized input over excess lines on either side", () => {
    const lines = "\n".repeat(600);
    const bytes = "é".repeat(65_537);
    expect(compareTextLines(lines, bytes)).toEqual({ ok: false, code: "input-too-large" });
    expect(compareTextLines(bytes, lines)).toEqual({ ok: false, code: "input-too-large" });
});

it("returns identical results on repeated calls while preserving the raw inputs", () => {
    const input = Object.freeze({ before: "a\r\nb\r", after: "b\na\n" });
    const expected = { ok: true, value: [removed("a", 1), equal("b", 2, 1), added("a", 2), equal("", 3)] };
    expect(compareTextLines(input.before, input.after)).toEqual(expected);
    expect(compareTextLines(input.before, input.after)).toEqual(expected);
    expect(input).toEqual({ before: "a\r\nb\r", after: "b\na\n" });
});
