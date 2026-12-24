import { afterEach, describe, expect, it, vi } from "vitest";
import {
    PERCENTAGE_FRACTION_DIGIT_LIMIT,
    PERCENTAGE_INTEGER_DIGIT_LIMIT,
    PERCENTAGE_OPERAND_RAW_LIMIT,
    PERCENTAGE_RESULT_INTEGER_DIGIT_LIMIT,
    calculatePercentage,
    type AdjustmentDirection,
    type PercentageInput,
    type PercentageMode,
    type PercentageResult,
    type PercentageSuccess,
} from "./percentageCalculator";

/*
 * Expected values are independent: exact decimal strings worked out by hand (for example 1/3 = 0.333... so
 * 100/3 rounds to 33.333333333333), or rationals built in the test from digit strings with BigInt and
 * rounded by a separate half-away-from-zero reference written below. No expectation is derived from the
 * module under test, and no binary floating-point value is used as an oracle.
 */

// Non-ASCII characters are built from code points so the source stays ASCII.
const NBSP = String.fromCharCode(0x00a0);
const EM_SPACE = String.fromCharCode(0x2003);
const UNICODE_MINUS = String.fromCharCode(0x2212);
const ARABIC_INDIC_ONE_TWO = String.fromCharCode(0x0661, 0x0662);
const FULLWIDTH_ONE = String.fromCharCode(0xff11);

type SimpleMode = Exclude<PercentageMode, "adjust-by-percent">;

function input(mode: SimpleMode, a: string, b: string): PercentageInput;
function input(mode: "adjust-by-percent", a: string, b: string, direction: AdjustmentDirection): PercentageInput;
function input(mode: PercentageMode, a: string, b: string, direction?: AdjustmentDirection): PercentageInput {
    return mode === "adjust-by-percent" ? { mode, a, b, direction: direction ?? "increase" } : { mode, a, b };
}

function ok(result: PercentageResult): PercentageSuccess {
    if (!result.ok) throw new Error(`expected success, got ${result.code} on ${String(result.field)}`);
    return result;
}

const of = (a: string, b: string) => ok(calculatePercentage(input("percent-of", a, b)));
const part = (a: string, b: string) => ok(calculatePercentage(input("part-of-whole", a, b)));
const change = (a: string, b: string) => ok(calculatePercentage(input("percent-change", a, b)));
const adjust = (a: string, b: string, direction: AdjustmentDirection) => ok(calculatePercentage(input("adjust-by-percent", a, b, direction)));
const difference = (a: string, b: string) => ok(calculatePercentage(input("percent-difference", a, b)));

function expectValue(result: PercentageSuccess, value: string, rounded: boolean) {
    expect(result.value).toBe(value);
    expect(result.rounded).toBe(rounded);
}

function expectFailure(result: PercentageResult, code: string, field: "a" | "b" | null) {
    expect(result).toEqual({ ok: false, code, field });
}

/** Independent reference: exact decimal text "-12.345" as numerator/denominator BigInts. */
function exact(text: string): { n: bigint; d: bigint } {
    const negative = text.startsWith("-");
    const body = text.replace(/^[+-]/, "");
    const [whole, fraction = ""] = body.split(".");
    const n = BigInt(`${whole}${fraction}` || "0");
    return { n: negative ? -n : n, d: BigInt(`1${"0".repeat(fraction.length)}`) };
}

/** Independent reference rounding of n/d (d > 0) to 12 places, half away from zero, via string long division. */
function reference(n: bigint, d: bigint): { value: string; rounded: boolean } {
    const negative = n < BigInt(0);
    let remainder = negative ? -n : n;
    const whole = remainder / d;
    remainder = remainder % d;
    let fraction = "";
    for (let index = 0; index < 12; index += 1) {
        remainder *= BigInt(10);
        fraction += (remainder / d).toString();
        remainder = remainder % d;
    }
    const exactRemainder = remainder !== BigInt(0);
    // Round half away from zero on the 13th digit and beyond: compare 2 * remainder with d.
    let digits = BigInt(`${whole.toString()}${fraction}`);
    if (remainder * BigInt(2) >= d && exactRemainder) digits += BigInt(1);
    const padded = digits.toString().padStart(13, "0");
    const integer = padded.slice(0, -12);
    const decimals = padded.slice(-12).replace(/0+$/, "");
    const text = digits === BigInt(0) ? "0" : `${negative ? "-" : ""}${integer}${decimals ? `.${decimals}` : ""}`;
    return { value: text, rounded: exactRemainder };
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("percent-of: A * B / 100", () => {
    it.each([
        ["15", "240", "36"],
        ["0", "100", "0"],
        ["150", "200", "300"],
        ["-10", "100", "-10"],
        ["10", "-100", "-10"],
        ["0.1", "0.3", "0.0003"],
        ["-10", "-100", "10"],
        ["12.5", "80", "10"],
    ])("%s%% of %s = %s exactly", (a, b, value) => {
        const result = of(a, b);
        expectValue(result, value, false);
        expect(result.unit).toBe("number");
        expect(result.comparison).toBeNull();
    });

    it("normalizes signed zero to 0", () => {
        expectValue(of("-0", "100"), "0", false);
        expectValue(of("+0", "-5"), "0", false);
        expectValue(of("-0.000", "-0"), "0", false);
        expectValue(of("10", "-0"), "0", false);
    });

    it("obeys sign rules: the result is negative only when exactly one operand is negative", () => {
        for (const [a, b, negative] of [["3", "7", false], ["-3", "7", true], ["3", "-7", true], ["-3", "-7", false]] as const) {
            expect(of(a, b).value.startsWith("-")).toBe(negative);
        }
    });
});

describe("part-of-whole: 100 * A / B", () => {
    it.each([
        ["45", "180", "25", false],
        ["200", "100", "200", false],
        ["0", "100", "0", false],
        ["-10", "20", "-50", false],
        ["10", "-20", "-50", false],
        ["-10", "-20", "50", false],
        ["1", "3", "33.333333333333", true],
        ["2", "3", "66.666666666667", true],
    ])("%s of %s = %s%%", (a, b, value, rounded) => {
        const result = part(a, b);
        expectValue(result, value, rounded);
        expect(result.unit).toBe("percent");
        expect(result.comparison).toBeNull();
    });

    it("rejects a zero whole, including signed zero forms, on the whole field", () => {
        expectFailure(calculatePercentage(input("part-of-whole", "10", "0")), "zero-denominator", "b");
        expectFailure(calculatePercentage(input("part-of-whole", "0", "0")), "zero-denominator", "b");
        expectFailure(calculatePercentage(input("part-of-whole", "5", "-0.000")), "zero-denominator", "b");
    });

    it("uses a negative whole as entered, never as an absolute value", () => {
        expect(part("10", "-40").value).toBe("-25");
        expect(part("10", "40").value).toBe("25");
    });
});

describe("percent-change: 100 * (B - A) / A", () => {
    it.each([
        ["80", "100", "25", "increase"],
        ["100", "80", "-20", "decrease"],
        ["100", "100", "0", "no-change"],
        ["100", "0", "-100", "decrease"],
        ["100", "-50", "-150", "decrease"],
        ["0.5", "1", "100", "increase"],
    ])("%s to %s = %s%% (%s)", (a, b, value, comparison) => {
        const result = change(a, b);
        expectValue(result, value, false);
        expect(result.unit).toBe("percent");
        expect(result.comparison).toBe(comparison);
    });

    it("rejects a zero original value as a zero denominator and a negative one as a domain violation", () => {
        expectFailure(calculatePercentage(input("percent-change", "0", "100")), "zero-denominator", "a");
        expectFailure(calculatePercentage(input("percent-change", "-0", "100")), "zero-denominator", "a");
        expectFailure(calculatePercentage(input("percent-change", "-100", "-50")), "domain-violation", "a");
        expectFailure(calculatePercentage(input("percent-change", "-0.000000000001", "1")), "domain-violation", "a");
    });

    it("keeps the exact direction when a tiny nonzero change rounds to zero", () => {
        // A change of 0.000000000001 on a base near 10^15 is about 10^-25 percent: nonzero, displayed as 0.
        const up = change("999999999999999.999999999998", "999999999999999.999999999999");
        expectValue(up, "0", true);
        expect(up.comparison).toBe("increase");
        const down = change("999999999999999.999999999999", "999999999999999.999999999998");
        expectValue(down, "0", true);
        expect(down.comparison).toBe("decrease");
        // A negative change that rounds to zero is displayed as 0, never -0, and remains a decrease.
        expect(down.value).not.toContain("-");
    });

    it("accepts the exact negative 10^29 boundary with 30 integer digits, unrounded", () => {
        const result = calculatePercentage(input("percent-change", "0.000000000001", "-999999999999999.999999999999"));
        expect(result).toEqual({
            ok: true,
            value: "-100000000000000000000000000000",
            unit: "percent",
            rounded: false,
            comparison: "decrease",
        });
        if (result.ok) {
            expect(result.value.replace("-", "")).toHaveLength(PERCENTAGE_RESULT_INTEGER_DIGIT_LIMIT);
            expect(result.value).toBe(`-1${"0".repeat(29)}`);
        }
    });

    it("uses the exact positive baseline, so equal relative moves from different bases differ", () => {
        expect(change("50", "75").value).toBe("50");
        expect(change("75", "50").value).toBe("-33.333333333333");
    });
});

describe("adjust-by-percent: A * (1 +/- B / 100)", () => {
    it.each([
        ["250", "20", "increase", "300"],
        ["250", "20", "decrease", "200"],
        ["250", "100", "decrease", "0"],
        ["250", "120", "decrease", "-50"],
        ["0", "35", "increase", "0"],
        ["0", "35", "decrease", "0"],
        ["250", "0", "increase", "250"],
        ["250", "0", "decrease", "250"],
        ["19.99", "15", "decrease", "16.9915"],
    ] as const)("%s adjusted by %s%% (%s) = %s", (a, b, direction, value) => {
        const result = adjust(a, b, direction);
        expectValue(result, value, false);
        expect(result.unit).toBe("number");
        expect(result.comparison).toBeNull();
    });

    it("does not clamp a decrease above 100% to zero", () => {
        expect(adjust("1", "250", "decrease").value).toBe("-1.5");
    });

    it("rejects negative original values and negative percentages on their own field", () => {
        expectFailure(calculatePercentage(input("adjust-by-percent", "-250", "20", "increase")), "domain-violation", "a");
        expectFailure(calculatePercentage(input("adjust-by-percent", "250", "-20", "decrease")), "domain-violation", "b");
        expectFailure(calculatePercentage(input("adjust-by-percent", "-1", "-1", "decrease")), "domain-violation", "a");
    });

    it("matches exact rational semantics for repeating adjustments", () => {
        // 1 * (1 + 0.333333333333 / 100) = 1.00333333333333, rounded to 12 places.
        expectValue(adjust("1", "0.333333333333", "increase"), "1.003333333333", true);
        const expected = reference(BigInt(100) * BigInt(1000000000000) + BigInt(333333333333), BigInt(100) * BigInt(1000000000000));
        expect(adjust("1", "0.333333333333", "increase").value).toBe(expected.value);
    });
});

describe("percent-difference: 200 * abs(A - B) / (A + B)", () => {
    it.each([
        ["80", "100", "22.222222222222", true],
        ["100", "80", "22.222222222222", true],
        ["50", "50", "0", false],
        ["0", "100", "200", false],
        ["100", "0", "200", false],
    ])("%s and %s differ by %s%%", (a, b, value, rounded) => {
        const result = difference(a, b);
        expectValue(result, value, rounded);
        expect(result.unit).toBe("percent");
        expect(result.comparison).toBeNull();
    });

    it("rejects both values zero and any negative value", () => {
        expectFailure(calculatePercentage(input("percent-difference", "0", "0")), "zero-denominator", "a");
        expectFailure(calculatePercentage(input("percent-difference", "-0", "+0.0")), "zero-denominator", "a");
        expectFailure(calculatePercentage(input("percent-difference", "-1", "5")), "domain-violation", "a");
        expectFailure(calculatePercentage(input("percent-difference", "1", "-5")), "domain-violation", "b");
    });

    it("is symmetric and stays within 0 to 200 percent for valid inputs", () => {
        const values = ["0", "0.000000000001", "1", "3", "80", "100", "123.456", "999999999999999.999999999999"];
        for (const a of values) {
            for (const b of values) {
                if (a === "0" && b === "0") continue;
                const forward = difference(a, b);
                const backward = difference(b, a);
                expect(forward).toEqual(backward);
                expect(forward.value.startsWith("-")).toBe(false);
                const integer = BigInt(forward.value.split(".")[0]);
                expect(integer <= BigInt(200)).toBe(true);
            }
        }
    });

    it("differs from directional change for the same pair", () => {
        expect(difference("80", "100").value).not.toBe(change("80", "100").value);
    });
});

describe("decimal grammar and limits", () => {
    it.each([
        ["0", "0"], ["-0", "0"], ["+0", "0"], ["15", "15"], ["-15", "-15"], ["+15", "15"],
        ["0.125", "0.125"], [".5", "0.5"], ["-.5", "-0.5"], ["1.", "1"], ["001.2500", "1.25"],
        ["  42  ", "42"], ["\t7\n", "7"], [`${NBSP}3${EM_SPACE}`, "3"],
    ])("accepts %j as %s", (text, expected) => {
        // Percent-of with 100 returns the operand unchanged, which exposes the parsed exact value.
        expect(of(text, "100").value).toBe(expected);
        expect(of("100", text).value).toBe(expected);
    });

    it.each([
        "", "   ", ".", "+", "-", "+.", "-.", "1e3", "1E3", "1,000", "1 000", "50%", `${UNICODE_MINUS}5`, "1..2", "1.2.3",
        "NaN", "Infinity", "-Infinity", ARABIC_INDIC_ONE_TWO, FULLWIDTH_ONE, "0x10", "--1", "+-1", "1-",
    ])("rejects %j", (text) => {
        const result = calculatePercentage(input("percent-of", text, "1"));
        expect(result.ok).toBe(false);
        if (!result.ok) {
            expect(result.field).toBe("a");
            expect(["invalid-operand", "missing-operand"]).toContain(result.code);
            expect(result.code === "missing-operand").toBe(text.trim() === "");
        }
    });

    it("rejects a blank second operand after a valid first operand", () => {
        expectFailure(calculatePercentage(input("percent-of", "15", " ")), "missing-operand", "b");
        expectFailure(calculatePercentage(input("percent-of", "", "")), "missing-operand", "a");
    });

    it("accepts exactly 15 integer and 12 fractional digits and rejects one more of either, counting redundant zeros", () => {
        const maxInteger = "9".repeat(PERCENTAGE_INTEGER_DIGIT_LIMIT);
        const maxFraction = "9".repeat(PERCENTAGE_FRACTION_DIGIT_LIMIT);
        expect(of(`${maxInteger}.${maxFraction}`, "100").value).toBe(`${maxInteger}.${maxFraction}`);
        expect(of(`-${maxInteger}.${maxFraction}`, "100").value).toBe(`-${maxInteger}.${maxFraction}`);
        expectFailure(calculatePercentage(input("percent-of", "1".repeat(16), "1")), "too-many-integer-digits", "a");
        expectFailure(calculatePercentage(input("percent-of", `0${"0".repeat(14)}1`, "1")), "too-many-integer-digits", "a");
        expectFailure(calculatePercentage(input("percent-of", "1", `0.${"0".repeat(13)}`)), "too-many-fraction-digits", "b");
        expectFailure(calculatePercentage(input("percent-of", "1", `.${"1".repeat(13)}`)), "too-many-fraction-digits", "b");
        // Fifteen integer digits that are all redundant zeros are still within the limit.
        expect(of(`${"0".repeat(15)}.5`, "100").value).toBe("0.5");
    });

    it("checks the 64-character raw cap before trimming", () => {
        const padded = `${" ".repeat(PERCENTAGE_OPERAND_RAW_LIMIT - 2)}15`;
        expect(padded).toHaveLength(64);
        expect(of(padded, "100").value).toBe("15");
        expectFailure(calculatePercentage(input("percent-of", ` ${padded}`, "100")), "operand-too-long", "a");
        expectFailure(calculatePercentage(input("percent-of", "1", "x".repeat(65))), "operand-too-long", "b");
        expectFailure(calculatePercentage(input("percent-of", " ".repeat(65), "1")), "operand-too-long", "a");
    });

    it("validates operand A completely before operand B", () => {
        expectFailure(calculatePercentage(input("part-of-whole", "abc", "0")), "invalid-operand", "a");
        expectFailure(calculatePercentage(input("percent-change", "-5", "1e3")), "invalid-operand", "b");
    });
});

describe("exactness and rounding", () => {
    it("handles the smallest nonzero operand exactly", () => {
        expectValue(of("100", "0.000000000001"), "0.000000000001", false);
        expectValue(of("-100", "0.000000000001"), "-0.000000000001", false);
        expectValue(change("0.000000000001", "0.000000000002"), "100", false);
    });

    it("stays exact above Number.MAX_SAFE_INTEGER", () => {
        // 999999999999999.999999999999 * 999999999999999.999999999999 / 100, written out by hand:
        // (10^15 - 10^-12)^2 / 100 = (10^30 - 2*10^3 + 10^-24) / 100 = 10^28 - 20 + 10^-26.
        const result = of("999999999999999.999999999999", "999999999999999.999999999999");
        expectValue(result, `${"9".repeat(26)}80`, true);
        // 900719925474099.9 * 1000 / 100 = 9007199254740999, above Number.MAX_SAFE_INTEGER (9007199254740991);
        // a binary double would show 9007199254741000.
        expectValue(of("900719925474099.9", "1000"), "9007199254740999", false);
        expectValue(adjust("900719925474099.3", "100", "increase"), "1801439850948198.6", false);
    });

    it("rounds the percent-of tie 0.00000000005% of 1 away from zero", () => {
        // Exact value 0.0000000000005 lies exactly halfway between 0 and 0.000000000001.
        expectValue(of("0.00000000005", "1"), "0.000000000001", true);
        expectValue(of("-0.00000000005", "1"), "-0.000000000001", true);
        expectValue(of("0.00000000005", "-1"), "-0.000000000001", true);
    });

    it("rounds values immediately below the tie toward zero and above the tie away from zero", () => {
        // 0.000000000049% of 1 = 0.00000000000049 (below half a unit); 0.000000000051% of 1 = 0.00000000000051.
        expectValue(of("0.000000000049", "1"), "0", true);
        expectValue(of("-0.000000000049", "1"), "0", true);
        expectValue(of("0.000000000051", "1"), "0.000000000001", true);
        expectValue(of("-0.000000000051", "1"), "-0.000000000001", true);
        // 1.000000000049% of 1 = 0.01000000000049: the thirteenth and fourteenth digits (49) round down.
        expectValue(of("1.000000000049", "1"), "0.01", true);
        // 1.000000000051% of 1 = 0.01000000000051: they round up.
        expectValue(of("1.000000000051", "1"), "0.010000000001", true);
    });

    it("normalizes a tiny negative result to 0 while reporting it as rounded", () => {
        const result = of("-0.000000000001", "0.000000000001");
        expect(result.value).toBe("0");
        expect(result.rounded).toBe(true);
    });

    it("distinguishes exact and rounded results by the remainder, not by digit count", () => {
        expectValue(of("1", "0.000000000001"), "0", true); // 1e-14 exactly, shown as 0
        expectValue(of("100", "0.000000000001"), "0.000000000001", false); // exactly 12 places
        expectValue(part("1", "8"), "12.5", false);
        expectValue(part("1", "7"), "14.285714285714", true);
    });

    it("never uses exponent notation, grouping or a leading plus", () => {
        const samples = [
            of("999999999999999.999999999999", "999999999999999.999999999999"),
            of("0.000000000001", "0.000000000001"),
            part("1", "0.000000000001"),
            change("0.000000000001", "999999999999999.999999999999"),
            adjust("+5", "+5", "increase"),
        ];
        for (const sample of samples) {
            expect(sample.value).toMatch(/^-?(0|[1-9][0-9]*)(\.[0-9]*[1-9])?$/);
        }
    });

    it("matches an independent rational reference across all modes", () => {
        const pairs: Array<[string, string]> = [
            ["15", "240"], ["-7.25", "3.5"], ["0.000000000007", "123456789.987654321"], ["33", "0.03"],
            ["999999999999999.999999999999", "0.000000000001"], ["1", "3"], ["2.5", "-0.4"],
        ];
        for (const [aText, bText] of pairs) {
            const a = exact(aText);
            const b = exact(bText);
            const percentOf = reference(a.n * b.n, a.d * b.d * BigInt(100));
            expect(of(aText, bText)).toEqual({ ok: true, ...percentOf, unit: "number", comparison: null });
            const quotient = b.n < BigInt(0)
                ? reference(-(BigInt(100) * a.n * b.d), -(a.d * b.n))
                : reference(BigInt(100) * a.n * b.d, a.d * b.n);
            expect(part(aText, bText)).toEqual({ ok: true, ...quotient, unit: "percent", comparison: null });
        }
    });

    it("keeps every maximum-magnitude result within the 30 integer-digit defensive bound", () => {
        const big = "999999999999999.999999999999";
        const tiny = "0.000000000001";
        const results = [
            of(big, big), of(`-${big}`, big), part(big, tiny), part(`-${big}`, tiny),
            change(tiny, big), change(tiny, `-${big}`), adjust(big, big, "increase"), adjust(big, big, "decrease"),
            difference(big, tiny),
        ];
        for (const result of results) {
            expect(result.value.replace("-", "").split(".")[0].length).toBeLessThanOrEqual(PERCENTAGE_RESULT_INTEGER_DIGIT_LIMIT);
        }
        // 100 * 999999999999999.999999999999 / 0.000000000001 = 999999999999999999999999999 * 100, exactly.
        expectValue(part(big, tiny), `${"9".repeat(27)}00`, false);
    });
});

describe("unsupported exact arithmetic", () => {
    it("returns the fixed unsupported failure without a floating-point fallback when BigInt is unavailable", () => {
        vi.stubGlobal("BigInt", undefined);
        expectFailure(calculatePercentage(input("percent-of", "15", "240")), "unsupported-arithmetic", null);
        expectFailure(calculatePercentage(input("percent-change", "80", "100")), "unsupported-arithmetic", null);
    });

    it("still reports operand syntax errors first when BigInt is unavailable", () => {
        vi.stubGlobal("BigInt", undefined);
        expectFailure(calculatePercentage(input("percent-of", "1e3", "240")), "invalid-operand", "a");
    });

    it("works again once BigInt is restored", () => {
        expect(of("15", "240").value).toBe("36");
    });
});
