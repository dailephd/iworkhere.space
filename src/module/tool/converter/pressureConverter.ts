/**
 * Pressure conversion (see docs/modules/PressureConverter.md).
 *
 * The pascal is the base quantity. Every factor is built from its exact definitions in exact rational
 * arithmetic, never from a rounded decimal coefficient:
 *   1 bar = 100000 Pa, 1 standard atmosphere = 101325 Pa, 1 Torr = 1/760 standard atmosphere,
 *   1 psi = 0.45359237 kg × 9.80665 m/s² ÷ (0.0254 m)².
 * A conversion is value × from-factor ÷ to-factor. The value is an absolute pressure, so it cannot be
 * negative: no gauge-to-absolute conversion, conventional mmHg alias or environmental correction.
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

export type PressureUnit = "pa" | "kpa" | "mpa" | "bar" | "mbar" | "atm" | "psi" | "torr";

export interface PressureUnitDefinition {
    readonly id: PressureUnit;
    readonly label: string;
    readonly symbol: string;
}

export const PRESSURE_UNIT_LIST: readonly PressureUnitDefinition[] = [
    { id: "pa", label: "Pascals (Pa)", symbol: "Pa" },
    { id: "kpa", label: "Kilopascals (kPa)", symbol: "kPa" },
    { id: "mpa", label: "Megapascals (MPa)", symbol: "MPa" },
    { id: "bar", label: "Bar (bar)", symbol: "bar" },
    { id: "mbar", label: "Millibar (mbar)", symbol: "mbar" },
    { id: "atm", label: "Standard atmospheres (atm)", symbol: "atm" },
    { id: "psi", label: "Pounds per square inch (psi)", symbol: "psi" },
    { id: "torr", label: "Torr (Torr)", symbol: "Torr" },
];

export type PressureConversionError = Exclude<ConverterErrorCode, "below-absolute-zero">;

export type PressureField = "value" | "from" | "to" | "result";

export type PressureConversionResult =
    | { readonly ok: true; readonly text: string; readonly rounded: boolean }
    | { readonly ok: false; readonly code: PressureConversionError; readonly field: PressureField };

function isPressureUnit(unit: string): unit is PressureUnit {
    return PRESSURE_UNIT_LIST.some(definition => definition.id === unit);
}

function decimal(numerator: string, denominator: string): Rational {
    return rational(BigInt(numerator), BigInt(denominator));
}

function pascalsPerStandardAtmosphere(): Rational {
    return decimal("101325", "1");
}

/** One pound-force per square inch: international pound × standard gravity ÷ square international inch. */
function pascalsPerPoundPerSquareInch(): Rational {
    const kilogramsPerPound = decimal("45359237", "100000000");
    const standardGravity = decimal("980665", "100000");
    const metresPerInch = decimal("254", "10000");
    return divideRational(multiplyRational(kilogramsPerPound, standardGravity), multiplyRational(metresPerInch, metresPerInch));
}

/** Pascals in one unit. Built on demand, so no BigInt exists before a conversion is requested. */
function pascalsPer(unit: PressureUnit): Rational {
    switch (unit) {
        case "pa": return decimal("1", "1");
        case "kpa": return decimal("1000", "1");
        case "mpa": return decimal("1000000", "1");
        case "bar": return decimal("100000", "1");
        case "mbar": return decimal("100", "1");
        case "atm": return pascalsPerStandardAtmosphere();
        case "psi": return pascalsPerPoundPerSquareInch();
        case "torr": return divideRational(pascalsPerStandardAtmosphere(), decimal("760", "1"));
    }
}

function failure(code: PressureConversionError, field: PressureField): PressureConversionResult {
    return { ok: false, code, field };
}

export function convertPressure(raw: string, from: PressureUnit, to: PressureUnit): PressureConversionResult {
    if (!isPressureUnit(from)) return failure("invalid-unit", "from");
    if (!isPressureUnit(to)) return failure("invalid-unit", "to");

    const parsed = parseConverterDecimal(raw);
    if (!parsed.ok) {
        const code = parsed.code as PressureConversionError;
        return failure(code, code === "unsupported-arithmetic" ? "result" : "value");
    }

    try {
        if (compareRational(parsed.value, decimal("0", "1")) < 0) {
            return failure("negative-value", "value");
        }
        const converted = divideRational(multiplyRational(parsed.value, pascalsPer(from)), pascalsPer(to));
        const formatted = formatConverterResult(converted);
        if (!formatted.ok) return failure("result-out-of-range", "result");
        return formatted;
    } catch {
        // The arithmetic owner throws only for values beyond its defensive bounds; nothing about the input is reported.
        return failure("result-out-of-range", "result");
    }
}
