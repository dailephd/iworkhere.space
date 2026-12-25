/**
 * Absolute temperature conversion (see docs/modules/TemperatureConverter.md).
 *
 * Kelvin is the base quantity. All relationships are exact:
 *   K = C + 273.15        C = K - 273.15
 *   K = (F + 459.67) × 5/9    F = K × 9/5 - 459.67
 * Temperature differences are a different quantity and are not converted here.
 */

import {
    addRational,
    compareRational,
    formatConverterResult,
    multiplyRational,
    parseConverterDecimal,
    rational,
    subtractRational,
    type ConverterErrorCode,
    type Rational,
} from "./converterArithmetic";

export type TemperatureUnit = "c" | "f" | "k";

export interface TemperatureUnitDefinition {
    readonly id: TemperatureUnit;
    readonly label: string;
    readonly symbol: string;
}

export const TEMPERATURE_UNIT_LIST: readonly TemperatureUnitDefinition[] = [
    { id: "c", label: "Celsius (°C)", symbol: "°C" },
    { id: "f", label: "Fahrenheit (°F)", symbol: "°F" },
    { id: "k", label: "Kelvin (K)", symbol: "K" },
];

export type TemperatureConversionError = Exclude<ConverterErrorCode, "negative-value">;

export type TemperatureField = "value" | "from" | "to" | "result";

export type TemperatureConversionResult =
    | { readonly ok: true; readonly text: string; readonly rounded: boolean }
    | { readonly ok: false; readonly code: TemperatureConversionError; readonly field: TemperatureField };

function isTemperatureUnit(unit: string): unit is TemperatureUnit {
    return TEMPERATURE_UNIT_LIST.some(definition => definition.id === unit);
}

function decimal(numerator: string, denominator: string): Rational {
    return rational(BigInt(numerator), BigInt(denominator));
}

/** The lowest physical value expressed in the entered unit, so the check needs no conversion. */
function absoluteZero(unit: TemperatureUnit): Rational {
    if (unit === "c") return decimal("-27315", "100");
    if (unit === "f") return decimal("-45967", "100");
    return decimal("0", "1");
}

function toKelvin(value: Rational, unit: TemperatureUnit): Rational {
    if (unit === "c") return addRational(value, decimal("27315", "100"));
    if (unit === "f") return multiplyRational(addRational(value, decimal("45967", "100")), decimal("5", "9"));
    return value;
}

function fromKelvin(kelvin: Rational, unit: TemperatureUnit): Rational {
    if (unit === "c") return subtractRational(kelvin, decimal("27315", "100"));
    if (unit === "f") return subtractRational(multiplyRational(kelvin, decimal("9", "5")), decimal("45967", "100"));
    return kelvin;
}

function failure(code: TemperatureConversionError, field: TemperatureField): TemperatureConversionResult {
    return { ok: false, code, field };
}

export function convertTemperature(raw: string, from: TemperatureUnit, to: TemperatureUnit): TemperatureConversionResult {
    if (!isTemperatureUnit(from)) return failure("invalid-unit", "from");
    if (!isTemperatureUnit(to)) return failure("invalid-unit", "to");

    const parsed = parseConverterDecimal(raw);
    if (!parsed.ok) {
        const code = parsed.code as TemperatureConversionError;
        return failure(code, code === "unsupported-arithmetic" ? "result" : "value");
    }

    try {
        if (compareRational(parsed.value, absoluteZero(from)) < 0) {
            return failure("below-absolute-zero", "value");
        }
        const formatted = formatConverterResult(fromKelvin(toKelvin(parsed.value, from), to));
        if (!formatted.ok) return failure("result-out-of-range", "result");
        return formatted;
    } catch {
        // The arithmetic owner throws only for values beyond its defensive bounds; nothing about the input is reported.
        return failure("result-out-of-range", "result");
    }
}
