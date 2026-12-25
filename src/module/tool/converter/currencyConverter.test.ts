import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { afterEach, expect, it, vi } from "vitest";
import * as arithmetic from "./converterArithmetic";
import { convertCurrency } from "./currencyConverter";
import { parseEcbDailyXml } from "./currencyRates.ecb.server";
import { buildRateSnapshot, type RateSnapshot } from "./currencyRates";

const FOLDER = "test/fixtures/currency-rates/";
const NOW = Date.parse("2026-12-15T12:11:30Z");

function loadSnapshot(name: string): RateSnapshot {
    const xml = parseEcbDailyXml(readFileSync(FOLDER + name));
    if (!xml.ok) throw new Error(xml.code);
    const data = buildRateSnapshot(xml.document, NOW);
    if (!data.ok) throw new Error(data.code);
    return data.snapshot;
}

const snapshot = loadSnapshot("f01-valid-ecb-daily-2026-12-14.xml");
const missingUsd = loadSnapshot("f05-missing-usd.xml");

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it.each([
    ["E-T05-01", "100", "EUR", "USD", "107.54", false],
    ["E-T05-02", "1.0754", "USD", "EUR", "1", false],
    ["E-T05-03", "100", "USD", "GBP", "77.6808629347219639", true],
    ["E-T05-04", "5.500", "EUR", "EUR", "5.5", false],
    ["E-T05-05", "0", "EUR", "USD", "0", false],
    ["E-T05-06", "-0.000", "USD", "EUR", "0", false],
    ["E-T05-08", "0.000000000000000000000001", "IDR", "GBP", "0.0000000000000000000000000000421777445221642942", true],
    ["E-T05-09", "9".repeat(30) + "." + "9".repeat(24), "USD", "IDR", "18417500464943276900000000000000000", true],
    ["E-T05-14", "0.9306", "CHF", "DKK", "7.4754", false],
    ["E-T05-15", "100", "USD", "EUR", "92.9886553840431467", true],
    ["E-T05-18 plus", "+2", "USD", "USD", "2", false],
    ["E-T05-18 trim", " 2 ", "USD", "USD", "2", false],
    ["E-T05-19", " ".repeat(63) + "1", "EUR", "EUR", "1", false],
] as const)("%s converts known amounts with one formatting step", (_id, raw, from, to, text, rounded) => {
    expect(convertCurrency(raw, from, to, snapshot, NOW)).toEqual({ ok: true, text, rounded });
});

it.each([
    ["E-T05-07", "-5", "USD", "USD", "negative-value", "value"],
    ["E-T05-10 unknown", "1", "RUB", "EUR", "currency-unavailable", "from"],
    ["E-T05-10 lowercase", "1", "usd", "EUR", "currency-unavailable", "from"],
    ["E-T05-16 empty", "", "USD", "EUR", "missing-value", "value"],
    ["E-T05-16 whitespace", " \t ", "USD", "EUR", "missing-value", "value"],
    ...["1e3", "1,000", "1,5", ".5", "1.", "１２"].map(raw => [
        "E-T05-17 " + raw, raw, "USD", "EUR", "invalid-value", "value",
    ] as const),
    ["E-T05-20", " ".repeat(64) + "1", "USD", "EUR", "input-out-of-range", "value"],
    ["E-T05-21 integer", "9".repeat(31), "USD", "EUR", "input-out-of-range", "value"],
    ["E-T05-21 fraction", "0." + "9".repeat(25), "USD", "EUR", "input-out-of-range", "value"],
] as const)("%s rejects the isolated invalid partition with its field", (_id, raw, from, to, code, field) => {
    expect(convertCurrency(raw, from, to, snapshot, NOW)).toEqual({ ok: false, code, field });
});

it("E-T05-11 E-T05-12 E-T05-13 checks missing, same and unsupported code before allowing zero or an identity", () => {
    expect(convertCurrency("0", "EUR", "USD", missingUsd, NOW)).toEqual({ ok: false, code: "currency-unavailable", field: "to" });
    expect(convertCurrency("1", "USD", "USD", missingUsd, NOW)).toEqual({ ok: false, code: "currency-unavailable", field: "from" });
    const extended = { ...snapshot, rates: { ...snapshot.rates, AAA: "2" } };
    expect(convertCurrency("1", "EUR", "AAA", extended, NOW)).toEqual({ ok: false, code: "currency-unavailable", field: "to" });
});

it("E-T05-22 refuses conversion at the fourth missed publication", () => {
    expect(convertCurrency("100", "USD", "EUR", snapshot, Date.parse("2026-12-18T16:00:00Z")))
        .toEqual({ ok: false, code: "rates-unavailable", field: "result" });
});

it("E-T05-23 yields a compatibility error with BigInt unavailable", () => {
    vi.stubGlobal("BigInt", undefined);
    expect(convertCurrency("1", "USD", "EUR", snapshot, NOW)).toEqual({ ok: false, code: "unsupported-arithmetic", field: "value" });
});

it("E-T05-24 maps one formatter failure and thrown rational overflow to a safe result error", () => {
    const formatter = vi.spyOn(arithmetic, "formatConverterResult").mockReturnValueOnce({ ok: false, code: "result-out-of-range" });
    expect(convertCurrency("1", "USD", "EUR", snapshot, NOW)).toEqual({ ok: false, code: "result-out-of-range", field: "result" });
    expect(formatter).toHaveBeenCalledOnce();
    const multiply = vi.spyOn(arithmetic, "multiplyRational").mockImplementationOnce(() => { throw new RangeError("private diagnostic"); });
    expect(convertCurrency("1", "USD", "EUR", snapshot, NOW)).toEqual({ ok: false, code: "result-out-of-range", field: "result" });
    expect(multiply).toHaveBeenCalledOnce();
});

interface OracleInput { id: string; amount: string; from: string; to: string; fromRate: string; toRate: string }
interface OracleOutput { id: string; text: string; rounded: boolean }

it("E-T06-01 matches the independent 10,800-case oracle for all 30 by 30 pairs and 12 amounts", () => {
    function rows<T>(filename: string): T[] {
        return gunzipSync(readFileSync(FOLDER + filename)).toString("utf8").trim().split(/\r?\n/).map(line => JSON.parse(line) as T);
    }
    const input = rows<OracleInput>("oracle-input.jsonl.gz");
    const output = rows<OracleOutput>("oracle-output.jsonl.gz");
    expect(input).toHaveLength(10_800);
    expect(output).toHaveLength(10_800);
    const unique = new Set<string>();
    for (let index = 0; index < input.length; index += 1) {
        const { id, amount, from, to, fromRate, toRate } = input[index];
        const expected = output[index];
        if (expected.id !== id || unique.has(id) || snapshot.rates[from] !== fromRate || snapshot.rates[to] !== toRate) throw new Error("Invalid independent oracle row " + id);
        unique.add(id);
        const actual = convertCurrency(amount, from, to, snapshot, NOW);
        if (!actual.ok || actual.text !== expected.text || actual.rounded !== expected.rounded) {
            expect(actual, id).toEqual({ ok: true, text: expected.text, rounded: expected.rounded });
        }
    }
    expect(unique.size).toBe(10_800);
    expect(new Set(input.map(row => row.amount)).size).toBe(12);
    expect(new Set(input.map(row => row.from)).size).toBe(30);
    expect(new Set(input.map(row => row.to)).size).toBe(30);
});

it("E-T06-02 E-T06-03 preserves reciprocal and exact cross composition known answers", () => {
    const example = { ...snapshot, rates: { EUR: "1", USD: "2", GBP: "3", JPY: "4" } };
    expect(convertCurrency("3", "GBP", "JPY", example, NOW)).toEqual({ ok: true, text: "4", rounded: false });
    expect(convertCurrency("4", "JPY", "GBP", example, NOW)).toEqual({ ok: true, text: "3", rounded: false });
    expect(convertCurrency("2", "USD", "GBP", example, NOW)).toEqual({ ok: true, text: "3", rounded: false });
    expect(convertCurrency("2", "USD", "JPY", example, NOW)).toEqual({ ok: true, text: "4", rounded: false });
    const first = convertCurrency("100", "USD", "JPY", snapshot, NOW);
    expect(first.ok).toBe(true);
    if (first.ok) expect(convertCurrency(first.text, "JPY", "USD", snapshot, NOW)).toMatchObject({ ok: true, text: "100" });
});
