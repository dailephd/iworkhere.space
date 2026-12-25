/**
 * Fuel economy conversion (see docs/modules/FuelEconomyConverter.md).
 *
 * Efficiency (distance per volume) and consumption (volume per distance) are reciprocal, so this is not one linear
 * scale. The canonical quantity is efficiency in kilometres per litre. Every constant is built from its exact
 * definition in exact rational arithmetic, never from a rounded reference-table coefficient:
 *   1 international mile = 1.609344 km,
 *   1 US liquid gallon = 231 cubic inches, with 1 in = 0.0254 m, = 3.785411784 L,
 *   1 Imperial gallon = 4.54609 L.
 * Every supported value is strictly positive, for every pair including identities, so the reciprocal 100 ÷ x always
 * has a nonzero divisor. The Volume and Speed converters are deliberately not imported.
 */

import {
    compareRational,
    divideRational,
    formatConverterResult,
    multiplyRational,
    parseConverterDecimal,
    rational,
    type ConverterErrorCode,
    type Rational,
} from "./converterArithmetic";

export type FuelEconomyUnit = "mpg-us" | "mpg-imp" | "km-l" | "l-100km";

export interface FuelEconomyUnitDefinition {
    readonly id: FuelEconomyUnit;
    readonly label: string;
    readonly symbol: string;
}

export const FUEL_ECONOMY_UNIT_LIST: readonly FuelEconomyUnitDefinition[] = [
    { id: "mpg-us", label: "Miles per US liquid gallon (mpg US)", symbol: "mpg (US)" },
    { id: "mpg-imp", label: "Miles per Imperial gallon (mpg Imperial)", symbol: "mpg (Imperial)" },
    { id: "km-l", label: "Kilometres per litre (km/L)", symbol: "km/L" },
    { id: "l-100km", label: "Litres per 100 kilometres (L/100 km)", symbol: "L/100 km" },
];

export type FuelEconomyConversionError =
    | Exclude<ConverterErrorCode, "negative-value" | "below-absolute-zero">
    | "non-positive-value";

export type FuelEconomyField = "value" | "from" | "to" | "result";

export type FuelEconomyConversionResult =
    | { readonly ok: true; readonly text: string; readonly rounded: boolean }
    | { readonly ok: false; readonly code: FuelEconomyConversionError; readonly field: FuelEconomyField };

function isFuelEconomyUnit(unit: string): unit is FuelEconomyUnit {
    return FUEL_ECONOMY_UNIT_LIST.some(definition => definition.id === unit);
}

function decimal(numerator: string, denominator: string): Rational {
    return rational(BigInt(numerator), BigInt(denominator));
}

/** Kilometres in one international mile: exactly 1.609344 km. */
function kilometresPerMile(): Rational {
    return decimal("1609344", "1000000");
}

/** Litres in one US liquid gallon: 231 cubic inches of 0.0254 m, at 1000 L per cubic metre, exactly 3.785411784 L. */
function litresPerUsGallon(): Rational {
    const inch = decimal("254", "10000");
    const cubicInch = multiplyRational(inch, multiplyRational(inch, inch));
    return multiplyRational(multiplyRational(decimal("231", "1"), cubicInch), decimal("1000", "1"));
}

/** Litres in one Imperial gallon: exactly 4.54609 L. */
function litresPerImperialGallon(): Rational {
    return decimal("454609", "100000");
}

/** Litres per 100 kilometres and kilometres per litre are reciprocal through this constant. */
function hundredKilometres(): Rational {
    return decimal("100", "1");
}

/** Converts a strictly positive value in `unit` to efficiency in km/L. Built on demand: no BigInt at module load. */
function toKilometresPerLitre(value: Rational, unit: FuelEconomyUnit): Rational {
    switch (unit) {
        case "mpg-us": return divideRational(multiplyRational(value, kilometresPerMile()), litresPerUsGallon());
        case "mpg-imp": return divideRational(multiplyRational(value, kilometresPerMile()), litresPerImperialGallon());
        case "km-l": return value;
        case "l-100km": return divideRational(hundredKilometres(), value);
    }
}

/** Converts a strictly positive efficiency in km/L to `unit`. */
function fromKilometresPerLitre(efficiency: Rational, unit: FuelEconomyUnit): Rational {
    switch (unit) {
        case "mpg-us": return divideRational(multiplyRational(efficiency, litresPerUsGallon()), kilometresPerMile());
        case "mpg-imp": return divideRational(multiplyRational(efficiency, litresPerImperialGallon()), kilometresPerMile());
        case "km-l": return efficiency;
        case "l-100km": return divideRational(hundredKilometres(), efficiency);
    }
}

function failure(code: FuelEconomyConversionError, field: FuelEconomyField): FuelEconomyConversionResult {
    return { ok: false, code, field };
}

export function convertFuelEconomy(raw: string, from: FuelEconomyUnit, to: FuelEconomyUnit): FuelEconomyConversionResult {
    if (!isFuelEconomyUnit(from)) return failure("invalid-unit", "from");
    if (!isFuelEconomyUnit(to)) return failure("invalid-unit", "to");

    const parsed = parseConverterDecimal(raw);
    if (!parsed.ok) {
        const code = parsed.code as FuelEconomyConversionError;
        return failure(code, code === "unsupported-arithmetic" ? "result" : "value");
    }

    try {
        // Strict positivity comes before any reciprocal, and applies to same-unit requests too.
        if (compareRational(parsed.value, decimal("0", "1")) <= 0) {
            return failure("non-positive-value", "value");
        }
        const converted = from === to
            ? parsed.value
            : fromKilometresPerLitre(toKilometresPerLitre(parsed.value, from), to);
        const formatted = formatConverterResult(converted);
        if (!formatted.ok) return failure("result-out-of-range", "result");
        return formatted;
    } catch {
        // The arithmetic owner throws only for values beyond its defensive bounds; nothing about the input is reported.
        return failure("result-out-of-range", "result");
    }
}
