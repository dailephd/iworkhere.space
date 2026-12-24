import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { normalizeOcrText, planOcrPreparation, scoreOcrText } from "./imageOcr";

it.each([[1, 29_999_999], [6000, 5000]])("B-T01-12 permits %i × %i at the area limit", (width, height) => {
    expect(planOcrPreparation({ width, height }).kind).toBe("ready");
});

it("B-T01-13 rejects one pixel above the source area maximum", () => {
    expect(planOcrPreparation({ width: 1, height: 30_000_001 })).toEqual({ kind: "failed", code: "pixel-limit" });
});

it.each([[0, 1], [1, 0], [-1, 1], [1.5, 1], [Infinity, 1], [NaN, 1]])("B-T01-14 rejects dimensions %s × %s", (width, height) => {
    expect(planOcrPreparation({ width, height })).toEqual({ kind: "failed", code: "invalid-dimensions" });
});

it.each([
    ["B-T02-01", 600, 4800, 313, 2500, true],
    ["B-T02-02", 6000, 4500, 2500, 1875, true],
    ["B-T02-03", 2501, 2501, 2500, 2500, true],
    ["B-T02-04", 2, 2499, 2, 2499, false],
    ["B-T02-04", 2500, 100, 2500, 100, false],
    ["B-T02-04", 2501, 100, 2500, 100, true],
    ["B-T02-04", 1, 1, 1, 1, false],
    ["B-T02-05", 1, 9000, 1, 2500, true],
    ["B-T02-05", 9000, 1, 2500, 1, true],
    ["B-T02-05", 5000, 3, 2500, 2, true],
    ["B-SUP-13", 75, 3040, 62, 2500, true],
    ["B-SUP-13", 76, 3040, 63, 2500, true],
    ["B-SUP-13", 77, 3040, 63, 2500, true],
    ["B-SUP-13", 3040, 76, 2500, 63, true],
] as const)("%s prepares %i × %i as %i × %i (reduced %s)", (_id, width, height, targetWidth, targetHeight, reduced) => {
    expect(planOcrPreparation({ width, height })).toEqual({
        kind: "ready",
        preparation: { source: { width, height }, target: { width: targetWidth, height: targetHeight }, reduced },
    });
});

it.each([
    ["B-T09-01", "The quick fox.", "The quick fox."],
    ["B-T09-02", "  first\r\n\r\nsecond  line\rthird  ", "first\n\nsecond  line\nthird"],
    ["B-T09-03", "á 🧪\n東京 é", "á 🧪\n東京 é"],
])("%s normalizes %j to %j", (_id, raw, text) => {
    expect(normalizeOcrText(raw)).toEqual({ kind: "valid", result: { kind: "text", text } });
});

it.each([["B-T09-04", ""], ["B-T09-05", " \n\r\t\u00a0 "]])("%s accepts a blank outcome (%j)", (_id, text) => {
    expect(normalizeOcrText(text)).toEqual({ kind: "valid", result: { kind: "no-text" } });
});

const getText = vi.fn(() => { throw new Error("Must not coerce or inspect an input object"); });
it.each([
    ["undefined", undefined], ["null", null], ["array", []], ["zero", 0], ["boxed string", Object("text")],
    ["own getter", Object.defineProperty({}, "text", { get: getText })],
])("B-T09-06 refuses %s", (_label, raw) => {
    expect(normalizeOcrText(raw)).toEqual({ kind: "invalid" });
    expect(getText).not.toHaveBeenCalled();
});

it.each([["A", 6_250_000, true], ["A", 6_250_001, false], [" ", 6_250_001, false]] as const)(
    "B-T09-08 enforces the incoming code-unit bound (%j × %i)", (symbol, count, valid) => {
        const text = symbol.repeat(count);
        expect(normalizeOcrText(text)).toEqual(valid ? { kind: "valid", result: { kind: "text", text } } : { kind: "invalid" });
    },
);

it.each([
    ["B-T10-01 exact", ["cat sat"], "cat sat", 7, 7, 0, 0, 2, 2, 0, 0, true],
    ["B-T10-01 substitution", ["cat sat"], "bat sat", 7, 7, 1, 1 / 7, 2, 2, 1, 1 / 2, false],
    ["B-T10-02 deletion", ["red fox"], "red", 7, 3, 4, 4 / 7, 2, 1, 1, 1 / 2, false],
    ["B-T10-03 insertion", ["cat"], "cat dog", 3, 7, 4, 4 / 3, 1, 2, 1, 1, false],
    ["B-T10-04 code point", ["a🧪"], "a😀", 2, 2, 1, 1 / 2, 1, 1, 1, 1, false],
    ["B-T10-05 scoring whitespace", [" A", "", "B  c "], "A\tB\nc", 5, 5, 0, 0, 3, 3, 0, 0, true],
    ["B-T10-06 both empty", [""], "", 0, 0, 0, null, 0, 0, 0, null, true],
    ["B-T10-06 empty reference", [""], "one two", 0, 7, 7, null, 0, 2, 2, null, false],
    ["B-T10-06 empty hypothesis", ["a"], "", 1, 0, 1, 1, 1, 0, 1, 1, false],
    ["B-T10-08 punctuation and casing", ["Cat!"], "cat?", 4, 4, 2, 1 / 2, 1, 1, 1, 1, false],
] as const)("%s compares known-answer edit counts and denominators",
    (_label, reference, hypothesis, refChars, hypChars, charEdits, cer, refWords, hypWords, wordEdits, wer, exact) => {
        expect(scoreOcrText(reference, hypothesis)).toEqual({ refChars, hypChars, charEdits, cer, refWords, hypWords, wordEdits, wer, exact });
    },
);

it("B-T10-07 clean-set weighting differs from averaging fixture error rates", () => {
    const a = scoreOcrText(["x"], "y");
    const b = scoreOcrText(["123456789"], "123456789");
    expect([a.charEdits, a.refChars, b.charEdits, b.refChars]).toEqual([1, 1, 0, 9]);
    expect((a.charEdits + b.charEdits) / (a.refChars + b.refChars)).toBe(1 / 10);
    expect(((a.cer ?? 0) + (b.cer ?? 0)) / 2).toBe(1 / 2);
});

it("B-SUP-06 preserves the original synthetic corpus and independent transcript bytes", () => {
    const folder = new URL("../../../../test/fixtures/image-ocr/", import.meta.url);
    const manifest = JSON.parse(readFileSync(new URL("manifest.json", folder), "utf8")) as {
        file: { name: string; bytes: number; sha256: string }[];
        referenceSha256: string;
    };
    expect(manifest.file.map(asset => asset.name).sort()).toEqual([
        "B01.png", "B02.png", "B03.png", "B04.png", "B05.png", "B06.png", "B07a.png", "B07b.png", "B07c.svg", "B07d.png", "B08.png",
    ]);
    for (const asset of manifest.file) {
        const bytes = readFileSync(new URL(asset.name, folder));
        expect(bytes.length).toBe(asset.bytes);
        expect(createHash("sha256").update(bytes).digest("hex")).toBe(asset.sha256);
    }
    const reference = readFileSync(new URL("reference.json", folder));
    expect(createHash("sha256").update(reference).digest("hex")).toBe("e298f36fd27b9ce8fc6f88c70ffbe154012a129f0061b7f01aae0719205a4082");
});
