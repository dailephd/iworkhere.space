/**
 * Volume conversion (see docs/modules/VolumeConverter.md).
 *
 * The cubic metre is the base quantity. Every factor is an exact defining ratio:
 *   1 mL = 1 cm³ = 10^-6 m³, 1 L = 10^-3 m³
 *   1 US liquid gallon = 231 cubic inches, with 1 in = 0.0254 m (0.003785411784 m³);
 *     128 US fluid ounces, 8 US liquid pints or 4 US liquid quarts make one US liquid gallon
 *   1 Imperial gallon = 0.00454609 m³; 160 Imperial fluid ounces, 8 Imperial pints or 4 Imperial quarts
 *     make one Imperial gallon
 * A conversion is value × from-factor ÷ to-factor in exact rational arithmetic. Volumes cannot be negative.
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

export type VolumeUnit =
    | "ml"
    | "l"
    | "m3"
    | "cm3"
    | "us-fl-oz"
    | "us-pt"
    | "us-qt"
    | "us-gal"
    | "imp-fl-oz"
    | "imp-pt"
    | "imp-qt"
    | "imp-gal";

export interface VolumeUnitDefinition {
    readonly id: VolumeUnit;
    readonly label: string;
    readonly symbol: string;
}

export const VOLUME_UNIT_LIST: readonly VolumeUnitDefinition[] = [
    { id: "ml", label: "Millilitres (mL)", symbol: "mL" },
    { id: "l", label: "Litres (L)", symbol: "L" },
    { id: "m3", label: "Cubic metres (m³)", symbol: "m³" },
    { id: "cm3", label: "Cubic centimetres (cm³)", symbol: "cm³" },
    { id: "us-fl-oz", label: "US fluid ounces (US fl oz)", symbol: "US fl oz" },
    { id: "us-pt", label: "US liquid pints (US liquid pt)", symbol: "US liquid pt" },
    { id: "us-qt", label: "US liquid quarts (US liquid qt)", symbol: "US liquid qt" },
    { id: "us-gal", label: "US liquid gallons (US liquid gal)", symbol: "US liquid gal" },
    { id: "imp-fl-oz", label: "Imperial fluid ounces (imp fl oz)", symbol: "imp fl oz" },
    { id: "imp-pt", label: "Imperial pints (imp pt)", symbol: "imp pt" },
    { id: "imp-qt", label: "Imperial quarts (imp qt)", symbol: "imp qt" },
    { id: "imp-gal", label: "Imperial gallons (imp gal)", symbol: "imp gal" },
];

export type VolumeConversionError = Exclude<ConverterErrorCode, "below-absolute-zero">;

export type VolumeField = "value" | "from" | "to" | "result";

export type VolumeConversionResult =
    | { readonly ok: true; readonly text: string; readonly rounded: boolean }
    | { readonly ok: false; readonly code: VolumeConversionError; readonly field: VolumeField };

function isVolumeUnit(unit: string): unit is VolumeUnit {
    return VOLUME_UNIT_LIST.some(definition => definition.id === unit);
}

function decimal(numerator: string, denominator: string): Rational {
    return rational(BigInt(numerator), BigInt(denominator));
}

/** 231 cubic inches, built from the exact inch rather than a rounded gallon coefficient. */
function usGallon(): Rational {
    const inch = decimal("254", "10000");
    return multiplyRational(decimal("231", "1"), multiplyRational(inch, multiplyRational(inch, inch)));
}

function imperialGallon(): Rational {
    return decimal("454609", "100000000");
}

/** Cubic metres in one unit. Built on demand, so no BigInt exists before a conversion is requested. */
function cubicMetresPer(unit: VolumeUnit): Rational {
    switch (unit) {
        case "ml": return decimal("1", "1000000");
        case "l": return decimal("1", "1000");
        case "m3": return decimal("1", "1");
        case "cm3": return decimal("1", "1000000");
        case "us-fl-oz": return divideRational(usGallon(), decimal("128", "1"));
        case "us-pt": return divideRational(usGallon(), decimal("8", "1"));
        case "us-qt": return divideRational(usGallon(), decimal("4", "1"));
        case "us-gal": return usGallon();
        case "imp-fl-oz": return divideRational(imperialGallon(), decimal("160", "1"));
        case "imp-pt": return divideRational(imperialGallon(), decimal("8", "1"));
        case "imp-qt": return divideRational(imperialGallon(), decimal("4", "1"));
        case "imp-gal": return imperialGallon();
    }
}

function failure(code: VolumeConversionError, field: VolumeField): VolumeConversionResult {
    return { ok: false, code, field };
}

export function convertVolume(raw: string, from: VolumeUnit, to: VolumeUnit): VolumeConversionResult {
    if (!isVolumeUnit(from)) return failure("invalid-unit", "from");
    if (!isVolumeUnit(to)) return failure("invalid-unit", "to");

    const parsed = parseConverterDecimal(raw);
    if (!parsed.ok) {
        const code = parsed.code as VolumeConversionError;
        return failure(code, code === "unsupported-arithmetic" ? "result" : "value");
    }

    try {
        if (compareRational(parsed.value, decimal("0", "1")) < 0) {
            return failure("negative-value", "value");
        }
        const converted = divideRational(multiplyRational(parsed.value, cubicMetresPer(from)), cubicMetresPer(to));
        const formatted = formatConverterResult(converted);
        if (!formatted.ok) return failure("result-out-of-range", "result");
        return formatted;
    } catch {
        // The arithmetic owner throws only for values beyond its defensive bounds; nothing about the input is reported.
        return failure("result-out-of-range", "result");
    }
}
