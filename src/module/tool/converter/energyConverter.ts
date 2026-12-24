/**
 * Energy conversion (see docs/modules/EnergyConverter.md).
 *
 * The joule is the base quantity. Every factor is built from its exact definition in exact rational arithmetic,
 * never from a truncated reference-table coefficient:
 *   1 Wh = 3600 J, 1 thermochemical calorie = 4.184 J,
 *   1 International Table BTU = 1055.05585262 J (4.1868 J per International Table calorie × 453.59237 g × 5/9).
 * A conversion is value × from-factor ÷ to-factor. The value is a signed scalar: positive, negative and zero amounts
 * are all valid, so there is no sign check. No power, cost, duration, nutrition or mass-energy calculation.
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

export type EnergyUnit = "j" | "kj" | "mj" | "wh" | "kwh" | "cal-th" | "kcal-th" | "btu-it";

export interface EnergyUnitDefinition {
    readonly id: EnergyUnit;
    readonly label: string;
    readonly symbol: string;
}

export const ENERGY_UNIT_LIST: readonly EnergyUnitDefinition[] = [
    { id: "j", label: "Joules (J)", symbol: "J" },
    { id: "kj", label: "Kilojoules (kJ)", symbol: "kJ" },
    { id: "mj", label: "Megajoules (MJ)", symbol: "MJ" },
    { id: "wh", label: "Watt-hours (Wh)", symbol: "Wh" },
    { id: "kwh", label: "Kilowatt-hours (kWh)", symbol: "kWh" },
    { id: "cal-th", label: "Thermochemical calories (cal (th))", symbol: "cal (th)" },
    { id: "kcal-th", label: "Thermochemical kilocalories (kcal (th))", symbol: "kcal (th)" },
    { id: "btu-it", label: "International Table British thermal units (BTU (IT))", symbol: "BTU (IT)" },
];

export type EnergyConversionError = Exclude<ConverterErrorCode, "negative-value" | "below-absolute-zero">;

export type EnergyField = "value" | "from" | "to" | "result";

export type EnergyConversionResult =
    | { readonly ok: true; readonly text: string; readonly rounded: boolean }
    | { readonly ok: false; readonly code: EnergyConversionError; readonly field: EnergyField };

function isEnergyUnit(unit: string): unit is EnergyUnit {
    return ENERGY_UNIT_LIST.some(definition => definition.id === unit);
}

function decimal(numerator: string, denominator: string): Rational {
    return rational(BigInt(numerator), BigInt(denominator));
}

/** Joules in one thermochemical calorie, exactly 4.184 J by definition. */
function joulesPerThermochemicalCalorie(): Rational {
    return decimal("4184", "1000");
}

/** Joules in one International Table British thermal unit, exactly 1055.05585262 J by definition. */
function joulesPerInternationalTableBtu(): Rational {
    return decimal("105505585262", "100000000");
}

/** Joules in one unit. Built on demand, so no BigInt exists before a conversion is requested. */
function joulesPer(unit: EnergyUnit): Rational {
    switch (unit) {
        case "j": return decimal("1", "1");
        case "kj": return decimal("1000", "1");
        case "mj": return decimal("1000000", "1");
        case "wh": return decimal("3600", "1");
        case "kwh": return decimal("3600000", "1");
        case "cal-th": return joulesPerThermochemicalCalorie();
        case "kcal-th": return multiplyRational(joulesPerThermochemicalCalorie(), decimal("1000", "1"));
        case "btu-it": return joulesPerInternationalTableBtu();
    }
}

function failure(code: EnergyConversionError, field: EnergyField): EnergyConversionResult {
    return { ok: false, code, field };
}

export function convertEnergy(raw: string, from: EnergyUnit, to: EnergyUnit): EnergyConversionResult {
    if (!isEnergyUnit(from)) return failure("invalid-unit", "from");
    if (!isEnergyUnit(to)) return failure("invalid-unit", "to");

    const parsed = parseConverterDecimal(raw);
    if (!parsed.ok) {
        const code = parsed.code as EnergyConversionError;
        return failure(code, code === "unsupported-arithmetic" ? "result" : "value");
    }

    try {
        const converted = divideRational(multiplyRational(parsed.value, joulesPer(from)), joulesPer(to));
        const formatted = formatConverterResult(converted);
        if (!formatted.ok) return failure("result-out-of-range", "result");
        return formatted;
    } catch {
        // The arithmetic owner throws only for values beyond its defensive bounds; nothing about the input is reported.
        return failure("result-out-of-range", "result");
    }
}
