/**
 * Percentage Calculator domain: strict bounded decimal parsing, exact rational arithmetic with native BigInt,
 * the five frozen percentage formulas, final rounding and canonical formatting.
 *
 * The exact helpers below are private to this file. No BigInt value is created at module load, so an engine
 * without BigInt can still load the registry; calculatePercentage then returns "unsupported-arithmetic".
 * Only BigInt() constructors are used (no bigint literals or exponentiation) to keep the ES2017 target.
 * Number is used only for string lengths and digit positions, never for operand or result values.
 */

export type PercentageMode = "percent-of" | "part-of-whole" | "percent-change" | "adjust-by-percent" | "percent-difference";
export type AdjustmentDirection = "increase" | "decrease";
export type PercentageField = "a" | "b";
export type PercentageUnit = "number" | "percent";
export type PercentageComparison = "increase" | "decrease" | "no-change";

export type PercentageInput =
    | { mode: "percent-of"; a: string; b: string }
    | { mode: "part-of-whole"; a: string; b: string }
    | { mode: "percent-change"; a: string; b: string }
    | { mode: "adjust-by-percent"; a: string; b: string; direction: AdjustmentDirection }
    | { mode: "percent-difference"; a: string; b: string };

export type PercentageErrorCode =
    | "missing-operand"
    | "invalid-operand"
    | "operand-too-long"
    | "too-many-integer-digits"
    | "too-many-fraction-digits"
    | "zero-denominator"
    | "domain-violation"
    | "unsupported-arithmetic"
    | "result-out-of-range";

export interface PercentageSuccess {
    ok: true;
    value: string;
    unit: PercentageUnit;
    rounded: boolean;
    comparison: PercentageComparison | null;
}

export interface PercentageFailure {
    ok: false;
    code: PercentageErrorCode;
    field: PercentageField | null;
}

export type PercentageResult = PercentageSuccess | PercentageFailure;

export const PERCENTAGE_OPERAND_RAW_LIMIT = 64;
export const PERCENTAGE_INTEGER_DIGIT_LIMIT = 15;
export const PERCENTAGE_FRACTION_DIGIT_LIMIT = 12;
export const PERCENTAGE_RESULT_FRACTION_DIGITS = 12;
export const PERCENTAGE_RESULT_INTEGER_DIGIT_LIMIT = 30;

/** ASCII-only grammar: optional sign, then digits with an optional point and digits, or a point and digits. */
const DECIMAL_PATTERN = /^([+-]?)(?:([0-9]+)(?:\.([0-9]*))?|\.([0-9]+))$/;

/** Validated operand text before any BigInt use. */
interface DecimalText {
    negative: boolean;
    integerDigits: string;
    fractionDigits: string;
}

/** Exact decimal: coefficient / denominator with denominator a positive power of ten. */
interface ExactDecimal {
    coefficient: bigint;
    denominator: bigint;
}

/** Exact rational with a positive denominator. */
interface Rational {
    numerator: bigint;
    denominator: bigint;
}

type ParseResult = { ok: true; value: DecimalText } | { ok: false; code: PercentageErrorCode };

function parseDecimalText(raw: string): ParseResult {
    if (raw.length > PERCENTAGE_OPERAND_RAW_LIMIT) {
        return { ok: false, code: "operand-too-long" };
    }
    const text = raw.trim();
    if (text === "") {
        return { ok: false, code: "missing-operand" };
    }
    const match = DECIMAL_PATTERN.exec(text);
    if (!match) {
        return { ok: false, code: "invalid-operand" };
    }
    const negative = match[1] === "-";
    const integerDigits = match[2] ?? "";
    const fractionDigits = match[2] !== undefined ? (match[3] ?? "") : (match[4] ?? "");
    if (integerDigits.length > PERCENTAGE_INTEGER_DIGIT_LIMIT) {
        return { ok: false, code: "too-many-integer-digits" };
    }
    if (fractionDigits.length > PERCENTAGE_FRACTION_DIGIT_LIMIT) {
        return { ok: false, code: "too-many-fraction-digits" };
    }
    return { ok: true, value: { negative, integerDigits, fractionDigits } };
}

function powerOfTen(exponent: number): bigint {
    return BigInt(`1${"0".repeat(exponent)}`);
}

function toExactDecimal(text: DecimalText): ExactDecimal {
    const magnitude = BigInt(`${text.integerDigits}${text.fractionDigits}` || "0");
    return {
        coefficient: text.negative ? -magnitude : magnitude,
        denominator: powerOfTen(text.fractionDigits.length),
    };
}

/** Builds a rational with a positive denominator; the caller guarantees a nonzero denominator. */
function rational(numerator: bigint, denominator: bigint): Rational {
    const zero = BigInt(0);
    return denominator < zero
        ? { numerator: -numerator, denominator: -denominator }
        : { numerator, denominator };
}

interface RoundedText {
    text: string;
    rounded: boolean;
    integerDigitCount: number;
}

/** Rounds once to 12 fractional digits, ties away from zero, and formats canonical decimal text. */
function roundAndFormat(value: Rational): RoundedText {
    const zero = BigInt(0);
    const one = BigInt(1);
    const two = BigInt(2);
    const negative = value.numerator < zero;
    const magnitude = negative ? -value.numerator : value.numerator;
    const scaled = magnitude * powerOfTen(PERCENTAGE_RESULT_FRACTION_DIGITS);
    let quotient = scaled / value.denominator;
    const remainder = scaled % value.denominator;
    if (remainder * two >= value.denominator) {
        quotient += one;
    }
    const rounded = remainder !== zero;
    if (quotient === zero) {
        return { text: "0", rounded, integerDigitCount: 1 };
    }
    const digits = quotient.toString().padStart(PERCENTAGE_RESULT_FRACTION_DIGITS + 1, "0");
    const integerPart = digits.slice(0, digits.length - PERCENTAGE_RESULT_FRACTION_DIGITS);
    const fractionPart = digits.slice(digits.length - PERCENTAGE_RESULT_FRACTION_DIGITS).replace(/0+$/, "");
    const text = `${negative ? "-" : ""}${integerPart}${fractionPart === "" ? "" : `.${fractionPart}`}`;
    return { text, rounded, integerDigitCount: integerPart.length };
}

function failure(code: PercentageErrorCode, field: PercentageField | null): PercentageFailure {
    return { ok: false, code, field };
}

type Computation = { ok: true; value: Rational; unit: PercentageUnit } | PercentageFailure;

function compute(input: PercentageInput, a: ExactDecimal, b: ExactDecimal): Computation {
    const zero = BigInt(0);
    const hundred = BigInt(100);
    const twoHundred = BigInt(200);
    switch (input.mode) {
        case "percent-of":
            // A * B / 100
            return {
                ok: true,
                unit: "number",
                value: rational(a.coefficient * b.coefficient, a.denominator * b.denominator * hundred),
            };
        case "part-of-whole":
            // 100 * A / B, with the sign of B kept as entered.
            if (b.coefficient === zero) return failure("zero-denominator", "b");
            return {
                ok: true,
                unit: "percent",
                value: rational(hundred * a.coefficient * b.denominator, a.denominator * b.coefficient),
            };
        case "percent-change": {
            // 100 * (B - A) / A with A strictly positive.
            if (a.coefficient === zero) return failure("zero-denominator", "a");
            if (a.coefficient < zero) return failure("domain-violation", "a");
            const difference = b.coefficient * a.denominator - a.coefficient * b.denominator;
            return {
                ok: true,
                unit: "percent",
                value: rational(hundred * difference * a.denominator, a.denominator * b.denominator * a.coefficient),
            };
        }
        case "adjust-by-percent": {
            // A * (1 + B / 100) or A * (1 - B / 100), with A and B nonnegative; no clamping.
            if (a.coefficient < zero) return failure("domain-violation", "a");
            if (b.coefficient < zero) return failure("domain-violation", "b");
            const base = hundred * b.denominator;
            const factor = input.direction === "increase" ? base + b.coefficient : base - b.coefficient;
            return {
                ok: true,
                unit: "number",
                value: rational(a.coefficient * factor, a.denominator * base),
            };
        }
        case "percent-difference": {
            // 200 * abs(A - B) / (A + B), with A and B nonnegative and not both zero.
            if (a.coefficient < zero) return failure("domain-violation", "a");
            if (b.coefficient < zero) return failure("domain-violation", "b");
            const left = a.coefficient * b.denominator;
            const right = b.coefficient * a.denominator;
            const sum = left + right;
            if (sum === zero) return failure("zero-denominator", "a");
            const gap = left >= right ? left - right : right - left;
            return { ok: true, unit: "percent", value: rational(twoHundred * gap, sum) };
        }
    }
}

function comparisonOf(value: Rational): PercentageComparison {
    const zero = BigInt(0);
    if (value.numerator > zero) return "increase";
    if (value.numerator < zero) return "decrease";
    return "no-change";
}

export function calculatePercentage(input: PercentageInput): PercentageResult {
    const parsedA = parseDecimalText(input.a);
    if (!parsedA.ok) return failure(parsedA.code, "a");
    const parsedB = parseDecimalText(input.b);
    if (!parsedB.ok) return failure(parsedB.code, "b");

    // Exact arithmetic requires native BigInt; there is deliberately no floating-point fallback.
    if (typeof BigInt !== "function") return failure("unsupported-arithmetic", null);

    const computation = compute(input, toExactDecimal(parsedA.value), toExactDecimal(parsedB.value));
    if (!computation.ok) return computation;

    const formatted = roundAndFormat(computation.value);
    if (formatted.integerDigitCount > PERCENTAGE_RESULT_INTEGER_DIGIT_LIMIT) {
        return failure("result-out-of-range", null);
    }
    return {
        ok: true,
        value: formatted.text,
        unit: computation.unit,
        rounded: formatted.rounded,
        comparison: input.mode === "percent-change" ? comparisonOf(computation.value) : null,
    };
}
