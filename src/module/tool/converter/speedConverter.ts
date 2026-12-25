/**
 * Speed conversion (see docs/modules/SpeedConverter.md).
 *
 * The metre per second is the base quantity. Every factor is built from its exact definitions in exact
 * rational arithmetic, never from a rounded decimal coefficient:
 *   1 international mile = 1609.344 m, 1 international foot = 0.3048 m,
 *   1 nautical mile = 1852 m, 1 hour = 3600 s.
 * A conversion is value × from-factor ÷ to-factor. Speed is a non-negative scalar magnitude: no direction,
 * Mach number, acceleration, pace or fuel economy.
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

export type SpeedUnit = "m-s" | "km-h" | "mph" | "ft-s" | "knot";

export interface SpeedUnitDefinition {
    readonly id: SpeedUnit;
    readonly label: string;
    readonly symbol: string;
}

export const SPEED_UNIT_LIST: readonly SpeedUnitDefinition[] = [
    { id: "m-s", label: "Metres per second (m/s)", symbol: "m/s" },
    { id: "km-h", label: "Kilometres per hour (km/h)", symbol: "km/h" },
    { id: "mph", label: "Miles per hour (mph)", symbol: "mph" },
    { id: "ft-s", label: "Feet per second (ft/s)", symbol: "ft/s" },
    { id: "knot", label: "Knots (kn)", symbol: "kn" },
];

export type SpeedConversionError = Exclude<ConverterErrorCode, "below-absolute-zero">;

export type SpeedField = "value" | "from" | "to" | "result";

export type SpeedConversionResult =
    | { readonly ok: true; readonly text: string; readonly rounded: boolean }
    | { readonly ok: false; readonly code: SpeedConversionError; readonly field: SpeedField };

function isSpeedUnit(unit: string): unit is SpeedUnit {
    return SPEED_UNIT_LIST.some(definition => definition.id === unit);
}

function decimal(numerator: string, denominator: string): Rational {
    return rational(BigInt(numerator), BigInt(denominator));
}

function secondsPerHour(): Rational {
    return decimal("3600", "1");
}

/** Metres per second in one unit. Built on demand, so no BigInt exists before a conversion is requested. */
function metresPerSecondPer(unit: SpeedUnit): Rational {
    switch (unit) {
        case "m-s": return decimal("1", "1");
        case "km-h": return divideRational(decimal("1000", "1"), secondsPerHour());
        case "mph": return divideRational(decimal("1609344", "1000"), secondsPerHour());
        case "ft-s": return decimal("3048", "10000");
        case "knot": return divideRational(decimal("1852", "1"), secondsPerHour());
    }
}

function failure(code: SpeedConversionError, field: SpeedField): SpeedConversionResult {
    return { ok: false, code, field };
}

export function convertSpeed(raw: string, from: SpeedUnit, to: SpeedUnit): SpeedConversionResult {
    if (!isSpeedUnit(from)) return failure("invalid-unit", "from");
    if (!isSpeedUnit(to)) return failure("invalid-unit", "to");

    const parsed = parseConverterDecimal(raw);
    if (!parsed.ok) {
        const code = parsed.code as SpeedConversionError;
        return failure(code, code === "unsupported-arithmetic" ? "result" : "value");
    }

    try {
        if (compareRational(parsed.value, decimal("0", "1")) < 0) {
            return failure("negative-value", "value");
        }
        const converted = divideRational(multiplyRational(parsed.value, metresPerSecondPer(from)), metresPerSecondPer(to));
        const formatted = formatConverterResult(converted);
        if (!formatted.ok) return failure("result-out-of-range", "result");
        return formatted;
    } catch {
        // The arithmetic owner throws only for values beyond its defensive bounds; nothing about the input is reported.
        return failure("result-out-of-range", "result");
    }
}
