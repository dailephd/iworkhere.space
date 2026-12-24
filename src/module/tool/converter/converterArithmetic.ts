/**
 * Exact rational arithmetic private to the converter tool family (see docs/modules/ConverterArithmetic.md).
 *
 * It owns decimal parsing, elementary rational operations and display formatting. It knows no units,
 * quantities, tools or UI. Operands and intermediate values are never converted to Number.
 *
 * No BigInt literals or ** (the compile target is ES2017), and no BigInt is created while the module
 * loads, so a browser without BigInt still reaches the "unsupported-arithmetic" result.
 */

export interface Rational {
    readonly numerator: bigint;
    /** Always positive; numerator and denominator share no common factor. */
    readonly denominator: bigint;
}

export type ConverterErrorCode =
    | "missing-value"
    | "invalid-value"
    | "input-out-of-range"
    | "invalid-unit"
    | "negative-value"
    | "below-absolute-zero"
    | "result-out-of-range"
    | "unsupported-arithmetic";

export type ConverterParseResult =
    | { readonly ok: true; readonly value: Rational }
    | { readonly ok: false; readonly code: ConverterErrorCode };

export type ConverterFormatResult =
    | { readonly ok: true; readonly text: string; readonly rounded: boolean }
    | { readonly ok: false; readonly code: ConverterErrorCode };

const RAW_LIMIT = 64;
const INPUT_INTEGER_DIGIT_LIMIT = 30;
const INPUT_FRACTION_DIGIT_LIMIT = 24;
const INTERMEDIATE_DIGIT_LIMIT = 256;
const RESULT_INTEGER_DIGIT_LIMIT = 48;
const RESULT_FRACTION_DIGIT_LIMIT = 100;
const ROUNDED_SIGNIFICANT_DIGITS = 18;

/** ASCII only: optional sign, digits, and an optional point that must be followed by digits. */
const DECIMAL_PATTERN = /^([+-]?)([0-9]+)(?:\.([0-9]+))?$/;

function powerOfTen(exponent: number): bigint {
    return BigInt(`1${"0".repeat(exponent)}`);
}

function absolute(value: bigint): bigint {
    return value < BigInt(0) ? -value : value;
}

function greatestCommonDivisor(a: bigint, b: bigint): bigint {
    let left = absolute(a);
    let right = absolute(b);
    while (right !== BigInt(0)) {
        const remainder = left % right;
        left = right;
        right = remainder;
    }
    return left;
}

/** Builds a reduced rational. Throws RangeError for a zero denominator or a part beyond the defensive bound. */
export function rational(numerator: bigint, denominator: bigint): Rational {
    const zero = BigInt(0);
    if (denominator === zero) {
        throw new RangeError("Rational denominator is zero");
    }
    if (numerator === zero) {
        return { numerator: zero, denominator: BigInt(1) };
    }
    const sign = denominator < zero ? BigInt(-1) : BigInt(1);
    const divisor = greatestCommonDivisor(numerator, denominator);
    const reducedNumerator = (sign * numerator) / divisor;
    const reducedDenominator = (sign * denominator) / divisor;
    if (
        absolute(reducedNumerator).toString().length > INTERMEDIATE_DIGIT_LIMIT ||
        reducedDenominator.toString().length > INTERMEDIATE_DIGIT_LIMIT
    ) {
        throw new RangeError("Rational exceeds the supported size");
    }
    return { numerator: reducedNumerator, denominator: reducedDenominator };
}

export function addRational(a: Rational, b: Rational): Rational {
    return rational(a.numerator * b.denominator + b.numerator * a.denominator, a.denominator * b.denominator);
}

export function subtractRational(a: Rational, b: Rational): Rational {
    return rational(a.numerator * b.denominator - b.numerator * a.denominator, a.denominator * b.denominator);
}

export function multiplyRational(a: Rational, b: Rational): Rational {
    return rational(a.numerator * b.numerator, a.denominator * b.denominator);
}

/** Throws RangeError when dividing by zero. */
export function divideRational(a: Rational, b: Rational): Rational {
    return rational(a.numerator * b.denominator, a.denominator * b.numerator);
}

export function compareRational(a: Rational, b: Rational): -1 | 0 | 1 {
    const left = a.numerator * b.denominator;
    const right = b.numerator * a.denominator;
    if (left === right) return 0;
    return left < right ? -1 : 1;
}

export function parseConverterDecimal(raw: string): ConverterParseResult {
    // The raw cap applies before trimming so oversized input is never silently shortened into a valid value.
    if (raw.length > RAW_LIMIT) {
        return { ok: false, code: "input-out-of-range" };
    }
    const text = raw.trim();
    if (text === "") {
        return { ok: false, code: "missing-value" };
    }
    const match = DECIMAL_PATTERN.exec(text);
    if (!match) {
        return { ok: false, code: "invalid-value" };
    }
    const [, sign, integerDigits, fractionDigits = ""] = match;
    if (integerDigits.length > INPUT_INTEGER_DIGIT_LIMIT || fractionDigits.length > INPUT_FRACTION_DIGIT_LIMIT) {
        return { ok: false, code: "input-out-of-range" };
    }
    if (typeof BigInt !== "function") {
        return { ok: false, code: "unsupported-arithmetic" };
    }
    const magnitude = BigInt(`${integerDigits}${fractionDigits}`);
    return { ok: true, value: rational(sign === "-" ? -magnitude : magnitude, powerOfTen(fractionDigits.length)) };
}

/** Number of fractional digits of an exact decimal expansion, or null when the expansion never ends. */
function terminatingPlaceCount(denominator: bigint): number | null {
    const zero = BigInt(0);
    let rest = denominator;
    let twoCount = 0;
    let fiveCount = 0;
    while (rest % BigInt(2) === zero) {
        rest = rest / BigInt(2);
        twoCount += 1;
    }
    while (rest % BigInt(5) === zero) {
        rest = rest / BigInt(5);
        fiveCount += 1;
    }
    return rest === BigInt(1) ? Math.max(twoCount, fiveCount) : null;
}

/** The exponent e with 10^e <= numerator / denominator < 10^(e + 1), for positive parts, using integers only. */
function decimalOrder(numerator: bigint, denominator: bigint): number {
    const estimate = numerator.toString().length - denominator.toString().length;
    const belowEstimate = estimate >= 0
        ? numerator < denominator * powerOfTen(estimate)
        : numerator * powerOfTen(-estimate) < denominator;
    return belowEstimate ? estimate - 1 : estimate;
}

/** Writes coefficient * 10^-placeCount as plain decimal text without trailing fractional zeros. */
function plainDecimal(negative: boolean, coefficient: bigint, placeCount: number, rounded: boolean): ConverterFormatResult {
    let integerPart: string;
    let fractionPart = "";
    if (placeCount > 0) {
        const digits = coefficient.toString().padStart(placeCount + 1, "0");
        integerPart = digits.slice(0, digits.length - placeCount);
        fractionPart = digits.slice(digits.length - placeCount).replace(/0+$/, "");
    } else {
        integerPart = `${coefficient.toString()}${"0".repeat(-placeCount)}`;
    }
    if (integerPart.length > RESULT_INTEGER_DIGIT_LIMIT || fractionPart.length > RESULT_FRACTION_DIGIT_LIMIT) {
        return { ok: false, code: "result-out-of-range" };
    }
    const text = `${negative ? "-" : ""}${integerPart}${fractionPart === "" ? "" : `.${fractionPart}`}`;
    return { ok: true, text, rounded };
}

/**
 * A value with a terminating decimal expansion is written exactly. Any other value is rounded once to
 * 18 significant digits, ties away from zero, by formatConverterRoundedResult.
 */
export function formatConverterResult(value: Rational): ConverterFormatResult {
    const zero = BigInt(0);
    if (value.numerator === zero) {
        return { ok: true, text: "0", rounded: false };
    }
    const negative = value.numerator < zero;
    const numerator = absolute(value.numerator);
    const denominator = value.denominator;

    const exactPlaceCount = terminatingPlaceCount(denominator);
    if (exactPlaceCount !== null) {
        if (exactPlaceCount > RESULT_FRACTION_DIGIT_LIMIT) {
            return { ok: false, code: "result-out-of-range" };
        }
        return plainDecimal(negative, (numerator * powerOfTen(exactPlaceCount)) / denominator, exactPlaceCount, false);
    }

    return formatConverterRoundedResult(value);
}

/**
 * The single owner of the 18-significant-digit rounding, ties away from zero. A nonzero value is always rounded and
 * reported with rounded: true, even when its expansion terminates within 18 digits; zero stays the exact "0".
 * Used directly only where a result is known to be approximate (Angle radian conversions).
 */
export function formatConverterRoundedResult(value: Rational): ConverterFormatResult {
    const zero = BigInt(0);
    if (value.numerator === zero) {
        return { ok: true, text: "0", rounded: false };
    }
    const negative = value.numerator < zero;
    const numerator = absolute(value.numerator);
    const denominator = value.denominator;

    const placeCount = ROUNDED_SIGNIFICANT_DIGITS - 1 - decimalOrder(numerator, denominator);
    const scaledNumerator = placeCount > 0 ? numerator * powerOfTen(placeCount) : numerator;
    const scaledDenominator = placeCount < 0 ? denominator * powerOfTen(-placeCount) : denominator;
    let coefficient = scaledNumerator / scaledDenominator;
    if ((scaledNumerator % scaledDenominator) * BigInt(2) >= scaledDenominator) {
        coefficient += BigInt(1);
    }
    return plainDecimal(negative, coefficient, placeCount, true);
}
