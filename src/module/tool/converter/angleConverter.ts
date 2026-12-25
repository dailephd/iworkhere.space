/**
 * Angle conversion (see docs/modules/AngleConverter.md).
 *
 * The turn (one revolution) is the base quantity. Degrees, gradians, arcminutes and arcseconds are exact rational
 * fractions of a turn, so a conversion between them is value × from-turns ÷ to-turns in exact rational arithmetic.
 * The radian is 1/(2π) turn and π is irrational, so a nonzero conversion with exactly one radian unit is computed as
 * an interval from a stored rational enclosure of π and is accepted only when both ends round to the same
 * 18-significant-digit text. Zero and same-unit requests stay exact. Angles are signed and never normalized to one
 * revolution. No BigInt exists before a conversion is requested, and no value is converted to Number.
 */

import {
    compareRational,
    divideRational,
    formatConverterResult,
    formatConverterRoundedResult,
    multiplyRational,
    parseConverterDecimal,
    rational,
    type ConverterErrorCode,
    type Rational,
} from "./converterArithmetic";

export type AngleUnit = "deg" | "rad" | "gon" | "turn" | "arcmin" | "arcsec";

export interface AngleUnitDefinition {
    readonly id: AngleUnit;
    readonly label: string;
    readonly symbol: string;
}

export const ANGLE_UNIT_LIST: readonly AngleUnitDefinition[] = [
    { id: "deg", label: "Degrees (°)", symbol: "°" },
    { id: "rad", label: "Radians (rad)", symbol: "rad" },
    { id: "gon", label: "Gradians (gon)", symbol: "gon" },
    { id: "turn", label: "Turns (turn)", symbol: "turn" },
    { id: "arcmin", label: "Arcminutes (arcmin)", symbol: "arcmin" },
    { id: "arcsec", label: "Arcseconds (arcsec)", symbol: "arcsec" },
];

export type AngleConversionError =
    | Exclude<ConverterErrorCode, "negative-value" | "below-absolute-zero">
    | "precision-unresolved";

export type AngleField = "value" | "from" | "to" | "result";

export type AngleConversionResult =
    | { readonly ok: true; readonly text: string; readonly rounded: boolean }
    | { readonly ok: false; readonly code: AngleConversionError; readonly field: AngleField };

type RationalAngleUnit = Exclude<AngleUnit, "rad">;

interface AngleInterval {
    readonly lower: Rational;
    readonly upper: Rational;
}

/**
 * The 81 digits of the lower end of the π enclosure: π lies strictly between this integer over 10^80 and the next
 * integer over 10^80. The enclosure is certified independently by angleConverter.test.ts.
 */
const PI_LOWER_DIGITS = "314159265358979323846264338327950288419716939937510582097494459230781640628620899";
const PI_FRACTION_DIGIT_COUNT = 80;

function isAngleUnit(unit: string): unit is AngleUnit {
    return ANGLE_UNIT_LIST.some(definition => definition.id === unit);
}

function decimal(numerator: string, denominator: string): Rational {
    return rational(BigInt(numerator), BigInt(denominator));
}

function negate(value: Rational): Rational {
    return rational(-value.numerator, value.denominator);
}

/** Turns in one unit: exact definitions (1° = 1/360 turn, 1 gon = 0.9°, 1′ = 1/60°, 1″ = 1/60′). Built on demand. */
function turnsPer(unit: RationalAngleUnit): Rational {
    switch (unit) {
        case "deg": return decimal("1", "360");
        case "gon": return decimal("1", "400");
        case "turn": return decimal("1", "1");
        case "arcmin": return decimal("1", "21600");
        case "arcsec": return decimal("1", "1296000");
    }
}

/** The production π enclosure, pi_lower < π < pi_upper, with width exactly 10^-80. Exported for independent tests only. */
export function getAnglePiBounds(): { readonly lower: Rational; readonly upper: Rational } {
    const denominator = BigInt(`1${"0".repeat(PI_FRACTION_DIGIT_COUNT)}`);
    const lowerNumerator = BigInt(PI_LOWER_DIGITS);
    return {
        lower: rational(lowerNumerator, denominator),
        upper: rational(lowerNumerator + BigInt(1), denominator),
    };
}

/**
 * Accepts an ordered nonzero interval known to contain the true result. Both ends are forced to 18 significant digits;
 * equal texts are the result, different texts are precision-unresolved, never one end or a midpoint. An interval
 * whose ends are out of order certifies nothing and is also precision-unresolved. Exported for independent tests only.
 */
export function formatAngleInterval(lower: Rational, upper: Rational): AngleConversionResult {
    if (compareRational(lower, upper) > 0) return failure("precision-unresolved", "result");
    const lowerText = formatConverterRoundedResult(lower);
    const upperText = formatConverterRoundedResult(upper);
    if (!lowerText.ok || !upperText.ok) return failure("result-out-of-range", "result");
    if (lowerText.text !== upperText.text) return failure("precision-unresolved", "result");
    return { ok: true, text: lowerText.text, rounded: true };
}

/** A positive angle in a non-radian unit, in radians: [2t × pi_lower, 2t × pi_upper] with t the angle in turns. */
function toRadianInterval(magnitude: Rational, from: RationalAngleUnit): AngleInterval {
    const pi = getAnglePiBounds();
    const coefficient = multiplyRational(decimal("2", "1"), multiplyRational(magnitude, turnsPer(from)));
    return { lower: multiplyRational(coefficient, pi.lower), upper: multiplyRational(coefficient, pi.upper) };
}

/** A positive angle in radians, in a non-radian unit: [c ÷ pi_upper, c ÷ pi_lower] with c = x ÷ (2 × to-turns). */
function fromRadianInterval(magnitude: Rational, to: RationalAngleUnit): AngleInterval {
    const pi = getAnglePiBounds();
    const coefficient = divideRational(magnitude, multiplyRational(decimal("2", "1"), turnsPer(to)));
    return { lower: divideRational(coefficient, pi.upper), upper: divideRational(coefficient, pi.lower) };
}

/** Restores the sign of the input: a negative angle reflects the positive interval [l, u] to [-u, -l]. */
function formatSignedInterval(interval: AngleInterval, negative: boolean): AngleConversionResult {
    if (negative) return formatAngleInterval(negate(interval.upper), negate(interval.lower));
    return formatAngleInterval(interval.lower, interval.upper);
}

function formatExact(value: Rational): AngleConversionResult {
    const formatted = formatConverterResult(value);
    if (!formatted.ok) return failure("result-out-of-range", "result");
    return formatted;
}

function failure(code: AngleConversionError, field: AngleField): AngleConversionResult {
    return { ok: false, code, field };
}

export function convertAngle(raw: string, from: AngleUnit, to: AngleUnit): AngleConversionResult {
    if (!isAngleUnit(from)) return failure("invalid-unit", "from");
    if (!isAngleUnit(to)) return failure("invalid-unit", "to");

    const parsed = parseConverterDecimal(raw);
    if (!parsed.ok) {
        const code = parsed.code as AngleConversionError;
        return failure(code, code === "unsupported-arithmetic" ? "result" : "value");
    }

    try {
        const value = parsed.value;
        const sign = compareRational(value, decimal("0", "1"));
        // Zero is zero in every unit, so it never takes the approximate radian path.
        if (sign === 0) return formatExact(value);

        if (from !== "rad" && to !== "rad") {
            const converted = from === to ? value : divideRational(multiplyRational(value, turnsPer(from)), turnsPer(to));
            return formatExact(converted);
        }

        const negative = sign < 0;
        const magnitude = negative ? negate(value) : value;
        if (from === "rad" && to !== "rad") return formatSignedInterval(fromRadianInterval(magnitude, to), negative);
        if (to === "rad" && from !== "rad") return formatSignedInterval(toRadianInterval(magnitude, from), negative);

        // Both units are radians: a validated same-unit request returns the entered value exactly.
        return formatExact(value);
    } catch {
        // The arithmetic owner throws only for values beyond its defensive bounds; nothing about the input is reported.
        return failure("result-out-of-range", "result");
    }
}
