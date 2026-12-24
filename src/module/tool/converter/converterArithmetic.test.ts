import { afterEach, describe, expect, it, vi } from "vitest";
import {
    addRational,
    compareRational,
    divideRational,
    formatConverterResult,
    formatConverterRoundedResult,
    multiplyRational,
    parseConverterDecimal,
    rational,
    subtractRational,
    type Rational,
} from "./converterArithmetic";

const big = (text: string) => BigInt(text);
const ten = (exponent: number) => big(`1${"0".repeat(exponent)}`);
/** A literal fraction for assertions; built without the code under test. */
const raw = (numerator: string, denominator = "1"): Rational => ({ numerator: big(numerator), denominator: big(denominator) });
const parts = (value: Rational) => [value.numerator.toString(), value.denominator.toString()];
const format = (numerator: bigint, denominator: bigint) => formatConverterResult(rational(numerator, denominator));
const exact = (text: string) => ({ ok: true, text, rounded: false });
const approximate = (text: string) => ({ ok: true, text, rounded: true });
const outOfRange = { ok: false, code: "result-out-of-range" };

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe("parseConverterDecimal", () => {
    it.each([
        ["0", "0", "1"],
        ["-0", "0", "1"],
        ["+0", "0", "1"],
        ["-0.000", "0", "1"],
        ["00012", "12", "1"],
        ["-273.15", "-5463", "20"],
        ["+32.000", "32", "1"],
        ["0.5", "1", "2"],
        ["  7  ", "7", "1"],
        ["\t\n7\r\n", "7", "1"],
        ["0.000000000000000000000001", "1", "1000000000000000000000000"],
    ])("accepts %j exactly", (input, numerator, denominator) => {
        const parsed = parseConverterDecimal(input);
        expect(parsed.ok).toBe(true);
        if (parsed.ok) expect(parts(parsed.value)).toEqual([numerator, denominator]);
    });

    it.each(["", " ", "\t \n"])("reports %j as missing", input => {
        expect(parseConverterDecimal(input)).toEqual({ ok: false, code: "missing-value" });
    });

    it.each([
        ".5", "5.", ".", "-.5", "1e3", "1E3", "1,000", "1,5", "1 000", "- 1", "--1", "+-1", "1-", "1.2.3",
        "NaN", "Infinity", "-Infinity", "0x10", "0b1", "1_000", "abc", "12°", "１２", "١٢", "−1",
    ])("rejects %j as invalid", input => {
        expect(parseConverterDecimal(input)).toEqual({ ok: false, code: "invalid-value" });
    });

    it("accepts 30 integer digits and 24 fractional digits together", () => {
        const parsed = parseConverterDecimal(`-${"9".repeat(30)}.${"9".repeat(24)}`);
        expect(parsed.ok).toBe(true);
        if (parsed.ok) {
            expect(parsed.value.numerator.toString()).toBe(`-${"9".repeat(54)}`);
            expect(parsed.value.denominator.toString()).toBe(`1${"0".repeat(24)}`);
        }
    });

    it.each([
        ["31 integer digits", "1".repeat(31)],
        ["31 integer digits made of leading zeros", "0".repeat(31)],
        ["25 fractional digits", `0.${"1".repeat(25)}`],
        ["25 fractional zeros", `1.${"0".repeat(25)}`],
    ])("rejects %s without truncating", (_name, input) => {
        expect(parseConverterDecimal(input)).toEqual({ ok: false, code: "input-out-of-range" });
    });

    it("applies the 64 unit raw cap before trimming", () => {
        expect(parseConverterDecimal(`${" ".repeat(63)}1`).ok).toBe(true);
        expect(parseConverterDecimal(`${" ".repeat(64)}1`)).toEqual({ ok: false, code: "input-out-of-range" });
        expect(parseConverterDecimal(" ".repeat(65))).toEqual({ ok: false, code: "input-out-of-range" });
    });

    it("loads and reports unsupported arithmetic when BigInt is unavailable", async () => {
        vi.stubGlobal("BigInt", undefined);
        vi.resetModules();
        const fresh = await import("./converterArithmetic");
        expect(fresh.parseConverterDecimal("1")).toEqual({ ok: false, code: "unsupported-arithmetic" });
        expect(fresh.parseConverterDecimal("")).toEqual({ ok: false, code: "missing-value" });
    });
});

describe("rational operations", () => {
    it.each([
        ["6", "4", "3", "2"],
        ["-6", "4", "-3", "2"],
        ["6", "-4", "-3", "2"],
        ["-6", "-4", "3", "2"],
        ["0", "-7", "0", "1"],
    ])("normalizes %s/%s", (numerator, denominator, expectedNumerator, expectedDenominator) => {
        expect(parts(rational(big(numerator), big(denominator)))).toEqual([expectedNumerator, expectedDenominator]);
    });

    it("forbids a zero denominator and division by zero", () => {
        expect(() => rational(big("1"), big("0"))).toThrow(RangeError);
        expect(() => divideRational(raw("1"), raw("0"))).toThrow(RangeError);
    });

    it("allows 256 digit parts and rejects 257", () => {
        expect(() => rational(ten(255), big("1"))).not.toThrow();
        expect(() => rational(big("1"), ten(255))).not.toThrow();
        expect(() => rational(ten(256), big("1"))).toThrow(RangeError);
        expect(() => rational(-ten(256), big("1"))).toThrow(RangeError);
        expect(() => rational(big("1"), ten(256))).toThrow(RangeError);
        expect(() => multiplyRational({ numerator: ten(200), denominator: big("1") }, { numerator: ten(200), denominator: big("1") })).toThrow(RangeError);
    });

    it("adds, subtracts, multiplies and divides exactly", () => {
        expect(parts(addRational(raw("1", "3"), raw("1", "6")))).toEqual(["1", "2"]);
        expect(parts(subtractRational(raw("1", "3"), raw("1", "2")))).toEqual(["-1", "6"]);
        expect(parts(multiplyRational(raw("-2", "3"), raw("9", "4")))).toEqual(["-3", "2"]);
        expect(parts(divideRational(raw("5", "9"), raw("-10", "3")))).toEqual(["-1", "6"]);
    });

    it("keeps a difference of one part in 10^24 beyond double precision", () => {
        const base = rational(big("9007199254740993"), big("1"));
        const next = addRational(base, rational(big("1"), ten(24)));
        expect(compareRational(base, next)).toBe(-1);
        expect(parts(subtractRational(next, base))).toEqual(["1", `1${"0".repeat(24)}`]);
    });

    it("compares by value", () => {
        expect(compareRational(raw("1", "3"), raw("333333", "1000000"))).toBe(1);
        expect(compareRational(raw("-1", "2"), raw("-1", "3"))).toBe(-1);
        expect(compareRational(raw("2", "4"), raw("1", "2"))).toBe(0);
    });
});

describe("formatConverterResult", () => {
    it.each([
        ["0", "1", "0"],
        ["1", "8", "0.125"],
        ["-1", "8", "-0.125"],
        ["-5463", "20", "-273.15"],
        ["32", "1", "32"],
        ["1000", "1", "1000"],
        ["1", "1000000", "0.000001"],
        ["12345678901234567890123", "1", "12345678901234567890123"],
        ["1000000000000000000000000000001", "1000000000000000000000000", "1000000.000000000000000000000001"],
    ])("writes %s/%s exactly", (numerator, denominator, text) => {
        expect(format(big(numerator), big(denominator))).toEqual(exact(text));
    });

    it.each([
        ["1", "3", "0.333333333333333333"],
        ["2", "3", "0.666666666666666667"],
        ["10", "3", "3.33333333333333333"],
        ["100", "3", "33.3333333333333333"],
        ["1", "3000", "0.000333333333333333333"],
        ["-155", "9", "-17.2222222222222222"],
        ["100000000000000000000", "3", "33333333333333333300"],
        ["200000000000000000000", "3", "66666666666666666700"],
        ["1", "7", "0.142857142857142857"],
    ])("rounds %s/%s once to 18 significant digits", (numerator, denominator, text) => {
        expect(format(big(numerator), big(denominator))).toEqual(approximate(text));
    });

    it("is symmetric in sign", () => {
        for (const [numerator, denominator] of [["2", "3"], ["1", "7"], ["100", "3"], ["1", "8"]]) {
            const positive = format(big(numerator), big(denominator));
            const negative = format(-big(numerator), big(denominator));
            expect(positive.ok && negative.ok && negative.text).toBe(positive.ok ? `-${positive.text}` : "");
        }
    });

    it("carries across a decimal order when rounding up", () => {
        // 1 - 1/(3 * 10^20) is 0.99999999999999999999666..., which rounds to 1.
        expect(format(big("3") * ten(20) - big("1"), big("3") * ten(20))).toEqual(approximate("1"));
        expect(format(-(big("3") * ten(20) - big("1")), big("3") * ten(20))).toEqual(approximate("-1"));
        // 1000 - 1/(3 * 10^20) rounds to 1000.
        expect(format(big("3") * ten(23) - big("1"), big("3") * ten(20))).toEqual(approximate("1000"));
    });

    it("rounds either side of a half toward the nearer digit and keeps an exact half unrounded", () => {
        // An exact half has a terminating expansion, so it is written in full.
        const half = rational(big("1000000000000000005"), ten(18));
        const nudge = rational(big("1"), big("3") * ten(30));
        expect(formatConverterResult(half)).toEqual(exact("1.000000000000000005"));
        expect(formatConverterResult(addRational(half, nudge))).toEqual(approximate("1.00000000000000001"));
        expect(formatConverterResult(subtractRational(half, nudge))).toEqual(approximate("1"));
        const negative = rational(-half.numerator, half.denominator);
        expect(formatConverterResult(subtractRational(negative, nudge))).toEqual(approximate("-1.00000000000000001"));
    });

    it("allows 48 integer digits and rejects 49", () => {
        expect(format(ten(48) - big("1"), big("1"))).toEqual(exact("9".repeat(48)));
        expect(format(ten(48), big("1"))).toEqual(outOfRange);
        expect(format(ten(49), big("3"))).toEqual(outOfRange);
    });

    it("allows 100 fractional digits and rejects more instead of showing zero", () => {
        expect(format(big("1"), ten(100))).toEqual(exact(`0.${"0".repeat(99)}1`));
        expect(format(big("1"), ten(101))).toEqual(outOfRange);
        expect(format(big("1"), big("3") * ten(101))).toEqual(outOfRange);
    });
});

// v0.8.0: the forced-rounding presentation used by approximate Angle results. Every expected text below is written out by
// hand from the value's decimal expansion (18 significant digits, halves away from zero), not produced by the code under test.
describe("formatConverterRoundedResult", () => {
    const forced = (numerator: bigint, denominator: bigint) => formatConverterRoundedResult(rational(numerator, denominator));

    it("forces a terminating value through the rounded presentation while the ordinary formatter keeps it exact", () => {
        expect(forced(big("1"), big("8"))).toEqual(approximate("0.125"));
        expect(format(big("1"), big("8"))).toEqual(exact("0.125"));
        expect(forced(big("-1"), big("8"))).toEqual(approximate("-0.125"));
        expect(forced(big("360"), big("1"))).toEqual(approximate("360"));
        expect(format(big("360"), big("1"))).toEqual(exact("360"));
        expect(forced(big("-5463"), big("20"))).toEqual(approximate("-273.15"));
        expect(format(big("-5463"), big("20"))).toEqual(exact("-273.15"));
    });

    it("keeps zero canonical and exact, including a normalized negative zero", () => {
        expect(forced(big("0"), big("1"))).toEqual(exact("0"));
        expect(forced(big("0"), big("-7"))).toEqual(exact("0"));
        expect(formatConverterRoundedResult(raw("0"))).toEqual(exact("0"));
    });

    it.each([
        ["1", "3", "0.333333333333333333"],
        ["-1", "3", "-0.333333333333333333"],
        ["2", "3", "0.666666666666666667"],
        ["-2", "3", "-0.666666666666666667"],
        ["1", "7", "0.142857142857142857"],
        ["10", "9", "1.11111111111111111"],
        ["1", "360", "0.00277777777777777778"],
    ])("rounds the nonterminating %s/%s exactly as the ordinary formatter does", (numerator, denominator, text) => {
        expect(forced(big(numerator), big(denominator))).toEqual(approximate(text));
        expect(format(big(numerator), big(denominator))).toEqual(approximate(text));
    });

    it("rounds a tie away from zero in both signs", () => {
        expect(forced(big("1234567890123456785"), big("1"))).toEqual(approximate("1234567890123456790"));
        expect(forced(big("-1234567890123456785"), big("1"))).toEqual(approximate("-1234567890123456790"));
        // The same 19-digit integers are terminating, so the ordinary formatter keeps every digit.
        expect(format(big("1234567890123456785"), big("1"))).toEqual(exact("1234567890123456785"));
        expect(format(big("-1234567890123456785"), big("1"))).toEqual(exact("-1234567890123456785"));
    });

    it("rounds just below a tie down and just above a tie up", () => {
        expect(forced(big("1234567890123456784"), big("1"))).toEqual(approximate("1234567890123456780"));
        expect(forced(big("1234567890123456786"), big("1"))).toEqual(approximate("1234567890123456790"));
        expect(forced(big("-1234567890123456784"), big("1"))).toEqual(approximate("-1234567890123456780"));
        expect(forced(big("-1234567890123456786"), big("1"))).toEqual(approximate("-1234567890123456790"));
        // 1.234567890123456785 minus or plus one part in 10^30.
        expect(forced(big("1234567890123456784999999999999"), ten(30))).toEqual(approximate("1.23456789012345678"));
        expect(forced(big("1234567890123456785000000000001"), ten(30))).toEqual(approximate("1.23456789012345679"));
        expect(forced(big("1234567890123456785"), ten(18))).toEqual(approximate("1.23456789012345679"));
        expect(forced(big("-1234567890123456785"), ten(18))).toEqual(approximate("-1.23456789012345679"));
    });

    it("carries a rounding up across an integer digit boundary", () => {
        expect(forced(big("9999999999999999995"), ten(18))).toEqual(approximate("10"));
        expect(forced(big("-9999999999999999995"), ten(18))).toEqual(approximate("-10"));
        expect(forced(big("9999999999999999994"), ten(18))).toEqual(approximate("9.99999999999999999"));
        expect(forced(big("99999999999999999995"), big("1"))).toEqual(approximate("100000000000000000000"));
        // -0.009999999999999999995: eighteen nines followed by a half, so the magnitude carries to 0.01.
        expect(forced(big("-999999999999999999500"), ten(23))).toEqual(approximate("-0.01"));
    });

    it("writes small values in plain decimal without an exponent", () => {
        expect(forced(big("1"), ten(30))).toEqual(approximate(`0.${"0".repeat(29)}1`));
        expect(forced(big("-1"), big("3") * ten(30))).toEqual(approximate(`-0.${"0".repeat(30)}333333333333333333`));
        expect(forced(big("2"), big("3") * ten(40))).toEqual(approximate(`0.${"0".repeat(40)}666666666666666667`));
        const text = forced(big("1"), big("7") * ten(20));
        expect(text.ok && text.text).not.toMatch(/e|E/);
    });

    it("keeps every digit of a value that fits in 18 significant digits", () => {
        expect(forced(big("123456789012345678"), big("1"))).toEqual(approximate("123456789012345678"));
        expect(forced(big("-123456789012345678"), ten(17))).toEqual(approximate("-1.23456789012345678"));
        expect(forced(big("1000000000000000000000000000000"), big("1"))).toEqual(approximate("1000000000000000000000000000000"));
    });

    it("applies the 48 integer digit bound after rounding", () => {
        expect(forced(big("5") * ten(47), big("1"))).toEqual(approximate(`5${"0".repeat(47)}`));
        expect(forced(-big("5") * ten(47), big("1"))).toEqual(approximate(`-5${"0".repeat(47)}`));
        // 48 nines round up to 10^48, which has 49 integer digits; the ordinary formatter still writes the exact 48 nines.
        expect(forced(ten(48) - big("1"), big("1"))).toEqual(outOfRange);
        expect(format(ten(48) - big("1"), big("1"))).toEqual(exact("9".repeat(48)));
        expect(forced(ten(48), big("1"))).toEqual(outOfRange);
        expect(forced(-ten(49), big("3"))).toEqual(outOfRange);
    });

    it("applies the 100 fractional digit bound instead of showing zero or truncating", () => {
        expect(forced(big("1"), big("3") * ten(82))).toEqual(approximate(`0.${"0".repeat(82)}333333333333333333`));
        expect(forced(big("-1"), big("3") * ten(82))).toEqual(approximate(`-0.${"0".repeat(82)}333333333333333333`));
        expect(forced(big("1"), big("3") * ten(83))).toEqual(outOfRange);
        expect(forced(big("1"), ten(101))).toEqual(outOfRange);
        expect(forced(big("-1"), ten(101))).toEqual(outOfRange);
    });

    it("leaves the ordinary formatter's terminating range rejection unchanged", () => {
        // An exact expansion needing 101 places is rejected, never rounded to fit.
        expect(format(big("1"), ten(101))).toEqual(outOfRange);
        expect(format(big("1"), big("2535301200456458802993406410752"))).toEqual(outOfRange);
        expect(format(big("1"), ten(100))).toEqual(exact(`0.${"0".repeat(99)}1`));
    });
});
