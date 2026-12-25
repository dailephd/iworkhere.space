/**
 * Power conversion (see docs/modules/PowerConverter.md).
 *
 * The watt is the base quantity. Every factor is built from its exact definition in exact rational arithmetic,
 * never from a rounded reference-table coefficient:
 *   1 mechanical horsepower = 550 ft·lbf/s = 550 × 0.3048 m × 0.45359237 kg × 9.80665 m/s² per second
 *                           = 745.69987158227022 W,
 *   1 metric horsepower = 75 kgf·m/s = 75 × 9.80665 N·m/s = 735.49875 W.
 * A conversion is value × from-factor ÷ to-factor. The value is a signed scalar: positive, negative and zero amounts
 * are all valid, so there is no sign check. No energy, duration, torque, efficiency or cost calculation.
 */

import {
    divideRational,
    formatConverterResult,
    multiplyRational,
    parseConverterDecimal,
    rational,
    type ConverterErrorCode,
    type Rational,
} from "./converterArithmetic";

export type PowerUnit = "w" | "kw" | "mw" | "hp-mech" | "hp-metric";

export interface PowerUnitDefinition {
    readonly id: PowerUnit;
    readonly label: string;
    readonly symbol: string;
}

export const POWER_UNIT_LIST: readonly PowerUnitDefinition[] = [
    { id: "w", label: "Watts (W)", symbol: "W" },
    { id: "kw", label: "Kilowatts (kW)", symbol: "kW" },
    { id: "mw", label: "Megawatts (MW)", symbol: "MW" },
    { id: "hp-mech", label: "Mechanical horsepower", symbol: "hp (mechanical)" },
    { id: "hp-metric", label: "Metric horsepower", symbol: "hp (metric)" },
];

export type PowerConversionError = Exclude<ConverterErrorCode, "negative-value" | "below-absolute-zero">;

export type PowerField = "value" | "from" | "to" | "result";

export type PowerConversionResult =
    | { readonly ok: true; readonly text: string; readonly rounded: boolean }
    | { readonly ok: false; readonly code: PowerConversionError; readonly field: PowerField };

function isPowerUnit(unit: string): unit is PowerUnit {
    return POWER_UNIT_LIST.some(definition => definition.id === unit);
}

function decimal(numerator: string, denominator: string): Rational {
    return rational(BigInt(numerator), BigInt(denominator));
}

/** Newtons in one kilogram-force: standard gravity, exactly 9.80665 m/s², acting on one kilogram. */
function newtonsPerKilogramForce(): Rational {
    return decimal("980665", "100000");
}

/** Watts in one mechanical horsepower: 550 foot pound-force per second, exactly 745.69987158227022 W. */
function wattsPerMechanicalHorsepower(): Rational {
    const metresPerFoot = decimal("3048", "10000");
    const kilogramsPerPound = decimal("45359237", "100000000");
    const newtonsPerPoundForce = multiplyRational(kilogramsPerPound, newtonsPerKilogramForce());
    return multiplyRational(multiplyRational(decimal("550", "1"), metresPerFoot), newtonsPerPoundForce);
}

/** Watts in one metric horsepower: 75 kilogram-force metre per second, exactly 735.49875 W. */
function wattsPerMetricHorsepower(): Rational {
    return multiplyRational(decimal("75", "1"), newtonsPerKilogramForce());
}

/** Watts in one unit. Built on demand, so no BigInt exists before a conversion is requested. */
function wattsPer(unit: PowerUnit): Rational {
    switch (unit) {
        case "w": return decimal("1", "1");
        case "kw": return decimal("1000", "1");
        case "mw": return decimal("1000000", "1");
        case "hp-mech": return wattsPerMechanicalHorsepower();
        case "hp-metric": return wattsPerMetricHorsepower();
    }
}

function failure(code: PowerConversionError, field: PowerField): PowerConversionResult {
    return { ok: false, code, field };
}

export function convertPower(raw: string, from: PowerUnit, to: PowerUnit): PowerConversionResult {
    if (!isPowerUnit(from)) return failure("invalid-unit", "from");
    if (!isPowerUnit(to)) return failure("invalid-unit", "to");

    const parsed = parseConverterDecimal(raw);
    if (!parsed.ok) {
        const code = parsed.code as PowerConversionError;
        return failure(code, code === "unsupported-arithmetic" ? "result" : "value");
    }

    try {
        const converted = divideRational(multiplyRational(parsed.value, wattsPer(from)), wattsPer(to));
        const formatted = formatConverterResult(converted);
        if (!formatted.ok) return failure("result-out-of-range", "result");
        return formatted;
    } catch {
        // The arithmetic owner throws only for values beyond its defensive bounds; nothing about the input is reported.
        return failure("result-out-of-range", "result");
    }
}
