/**
 * Area conversion (see docs/modules/AreaConverter.md).
 *
 * The square metre is the base quantity. Every square unit is built by squaring its exact defining length
 * in exact rational arithmetic, never by reusing a linear factor:
 *   mm = 0.001 m, cm = 0.01 m, km = 1000 m, in = 0.0254 m, ft = 0.3048 m, yd = 0.9144 m, mi = 1609.344 m
 *   1 hectare = 10000 m²
 *   1 international acre = 43560 international square feet (4046.8564224 m²)
 *   1 international square mile = 1609.344² m² (2589988.110336 m²)
 * US survey units are not supported. A conversion is value × from-factor ÷ to-factor. Areas cannot be negative.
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

export type AreaUnit = "mm2" | "cm2" | "m2" | "km2" | "ha" | "in2" | "ft2" | "yd2" | "acre" | "mi2";

export interface AreaUnitDefinition {
    readonly id: AreaUnit;
    readonly label: string;
    readonly symbol: string;
}

export const AREA_UNIT_LIST: readonly AreaUnitDefinition[] = [
    { id: "mm2", label: "Square millimetres (mm²)", symbol: "mm²" },
    { id: "cm2", label: "Square centimetres (cm²)", symbol: "cm²" },
    { id: "m2", label: "Square metres (m²)", symbol: "m²" },
    { id: "km2", label: "Square kilometres (km²)", symbol: "km²" },
    { id: "ha", label: "Hectares (ha)", symbol: "ha" },
    { id: "in2", label: "Square inches (in²)", symbol: "in²" },
    { id: "ft2", label: "Square feet (ft²)", symbol: "ft²" },
    { id: "yd2", label: "Square yards (yd²)", symbol: "yd²" },
    { id: "acre", label: "International acres (ac)", symbol: "ac" },
    { id: "mi2", label: "Square miles (mi²)", symbol: "mi²" },
];

export type AreaConversionError = Exclude<ConverterErrorCode, "below-absolute-zero">;

export type AreaField = "value" | "from" | "to" | "result";

export type AreaConversionResult =
    | { readonly ok: true; readonly text: string; readonly rounded: boolean }
    | { readonly ok: false; readonly code: AreaConversionError; readonly field: AreaField };

function isAreaUnit(unit: string): unit is AreaUnit {
    return AREA_UNIT_LIST.some(definition => definition.id === unit);
}

function decimal(numerator: string, denominator: string): Rational {
    return rational(BigInt(numerator), BigInt(denominator));
}

function square(length: Rational): Rational {
    return multiplyRational(length, length);
}

function squareFoot(): Rational {
    return square(decimal("3048", "10000"));
}

/** Square metres in one unit. Built on demand, so no BigInt exists before a conversion is requested. */
function squareMetresPer(unit: AreaUnit): Rational {
    switch (unit) {
        case "mm2": return square(decimal("1", "1000"));
        case "cm2": return square(decimal("1", "100"));
        case "m2": return decimal("1", "1");
        case "km2": return square(decimal("1000", "1"));
        case "ha": return decimal("10000", "1");
        case "in2": return square(decimal("254", "10000"));
        case "ft2": return squareFoot();
        case "yd2": return square(decimal("9144", "10000"));
        case "acre": return multiplyRational(decimal("43560", "1"), squareFoot());
        case "mi2": return square(decimal("1609344", "1000"));
    }
}

function failure(code: AreaConversionError, field: AreaField): AreaConversionResult {
    return { ok: false, code, field };
}

export function convertArea(raw: string, from: AreaUnit, to: AreaUnit): AreaConversionResult {
    if (!isAreaUnit(from)) return failure("invalid-unit", "from");
    if (!isAreaUnit(to)) return failure("invalid-unit", "to");

    const parsed = parseConverterDecimal(raw);
    if (!parsed.ok) {
        const code = parsed.code as AreaConversionError;
        return failure(code, code === "unsupported-arithmetic" ? "result" : "value");
    }

    try {
        if (compareRational(parsed.value, decimal("0", "1")) < 0) {
            return failure("negative-value", "value");
        }
        const converted = divideRational(multiplyRational(parsed.value, squareMetresPer(from)), squareMetresPer(to));
        const formatted = formatConverterResult(converted);
        if (!formatted.ok) return failure("result-out-of-range", "result");
        return formatted;
    } catch {
        // The arithmetic owner throws only for values beyond its defensive bounds; nothing about the input is reported.
        return failure("result-out-of-range", "result");
    }
}
