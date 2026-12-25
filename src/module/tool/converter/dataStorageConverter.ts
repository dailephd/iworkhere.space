/**
 * Data storage conversion (see docs/modules/DataStorageConverter.md).
 *
 * The bit is the base quantity. Every factor is an exact integer number of bits, built on demand in exact
 * rational arithmetic, never from a JavaScript number:
 *   1 byte (B) = 8 bits,
 *   decimal (SI) prefixes: 1 kB, MB, GB, TB, PB = 1000^n bytes, n = 1 to 5,
 *   binary (IEC) prefixes: 1 KiB, MiB, GiB, TiB, PiB = 1024^n bytes, n = 1 to 5.
 * A conversion is value × from-factor ÷ to-factor. Every factor has only 2 and 5 as prime factors, so every
 * result has a terminating decimal expansion and is written exactly. Unit ids are case-sensitive: there is
 * no KB, Kb, Mb or other synonym. A fractional bit or byte is a mathematical quantity, not an addressable or
 * physically stored partial bit. Storage quantities only: no throughput, transfer time or allocation.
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

export type DataStorageUnit = "bit" | "B" | "kB" | "MB" | "GB" | "TB" | "PB" | "KiB" | "MiB" | "GiB" | "TiB" | "PiB";

export interface DataStorageUnitDefinition {
    readonly id: DataStorageUnit;
    readonly label: string;
    readonly symbol: string;
}

export const DATA_STORAGE_UNIT_LIST: readonly DataStorageUnitDefinition[] = [
    { id: "bit", label: "Bit (bit)", symbol: "bit" },
    { id: "B", label: "Byte (B)", symbol: "B" },
    { id: "kB", label: "Kilobyte (kB)", symbol: "kB" },
    { id: "MB", label: "Megabyte (MB)", symbol: "MB" },
    { id: "GB", label: "Gigabyte (GB)", symbol: "GB" },
    { id: "TB", label: "Terabyte (TB)", symbol: "TB" },
    { id: "PB", label: "Petabyte (PB)", symbol: "PB" },
    { id: "KiB", label: "Kibibyte (KiB)", symbol: "KiB" },
    { id: "MiB", label: "Mebibyte (MiB)", symbol: "MiB" },
    { id: "GiB", label: "Gibibyte (GiB)", symbol: "GiB" },
    { id: "TiB", label: "Tebibyte (TiB)", symbol: "TiB" },
    { id: "PiB", label: "Pebibyte (PiB)", symbol: "PiB" },
];

export type DataStorageConversionError = Exclude<ConverterErrorCode, "below-absolute-zero">;

export type DataStorageField = "value" | "from" | "to" | "result";

export type DataStorageConversionResult =
    | { readonly ok: true; readonly text: string; readonly rounded: boolean }
    | { readonly ok: false; readonly code: DataStorageConversionError; readonly field: DataStorageField };

/** Exact, case-sensitive identity check; no case folding or synonym is ever applied. */
function isDataStorageUnit(unit: string): unit is DataStorageUnit {
    return DATA_STORAGE_UNIT_LIST.some(definition => definition.id === unit);
}

function bitsPerByte(): Rational {
    return rational(BigInt("8"), BigInt("1"));
}

/** Bits in base^exponent bytes, by repeated integer multiplication (no bigint exponentiation). */
function byteMultiple(base: string, exponent: number): Rational {
    let byteCount = BigInt("1");
    for (let step = 0; step < exponent; step += 1) {
        byteCount = byteCount * BigInt(base);
    }
    return multiplyRational(bitsPerByte(), rational(byteCount, BigInt("1")));
}

/** Decimal (SI) prefixes: kilo, mega, giga, tera and peta are powers of 1000. */
function decimalByteMultiple(exponent: number): Rational {
    return byteMultiple("1000", exponent);
}

/** Binary (IEC) prefixes: kibi, mebi, gibi, tebi and pebi are powers of 1024. */
function binaryByteMultiple(exponent: number): Rational {
    return byteMultiple("1024", exponent);
}

/** Bits in one unit. Built on demand, so no BigInt exists before a conversion is requested. */
function bitsPer(unit: DataStorageUnit): Rational {
    switch (unit) {
        case "bit": return rational(BigInt("1"), BigInt("1"));
        case "B": return bitsPerByte();
        case "kB": return decimalByteMultiple(1);
        case "MB": return decimalByteMultiple(2);
        case "GB": return decimalByteMultiple(3);
        case "TB": return decimalByteMultiple(4);
        case "PB": return decimalByteMultiple(5);
        case "KiB": return binaryByteMultiple(1);
        case "MiB": return binaryByteMultiple(2);
        case "GiB": return binaryByteMultiple(3);
        case "TiB": return binaryByteMultiple(4);
        case "PiB": return binaryByteMultiple(5);
    }
}

function failure(code: DataStorageConversionError, field: DataStorageField): DataStorageConversionResult {
    return { ok: false, code, field };
}

export function convertDataStorage(raw: string, from: DataStorageUnit, to: DataStorageUnit): DataStorageConversionResult {
    if (!isDataStorageUnit(from)) return failure("invalid-unit", "from");
    if (!isDataStorageUnit(to)) return failure("invalid-unit", "to");

    const parsed = parseConverterDecimal(raw);
    if (!parsed.ok) {
        const code = parsed.code as DataStorageConversionError;
        return failure(code, code === "unsupported-arithmetic" ? "result" : "value");
    }

    try {
        if (compareRational(parsed.value, rational(BigInt("0"), BigInt("1"))) < 0) {
            return failure("negative-value", "value");
        }
        const bits = multiplyRational(parsed.value, bitsPer(from));
        const converted = divideRational(bits, bitsPer(to));
        const formatted = formatConverterResult(converted);
        if (!formatted.ok) return failure("result-out-of-range", "result");
        return formatted;
    } catch {
        // The arithmetic owner throws only for values beyond its defensive bounds; nothing about the input is reported.
        return failure("result-out-of-range", "result");
    }
}
