import { afterEach, describe, expect, it, vi } from "vitest";
import { convertDataStorage, DATA_STORAGE_UNIT_LIST, type DataStorageUnit } from "./dataStorageConverter";

const UNIT: readonly DataStorageUnit[] = ["bit", "B", "kB", "MB", "GB", "TB", "PB", "KiB", "MiB", "GiB", "TiB", "PiB"];
const exact = (text: string) => ({ ok: true, text, rounded: false });
const negative = { ok: false, code: "negative-value", field: "value" };
const SMALLEST = "0.000000000000000000000001";
const LARGEST = `${"9".repeat(30)}.${"9".repeat(24)}`;

afterEach(() => vi.unstubAllGlobals());

it("lists the twelve units in canonical order with case-sensitive ids, full names and symbols", () => {
    expect(DATA_STORAGE_UNIT_LIST).toEqual([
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
    ]);
});

it.each<[string, DataStorageUnit, DataStorageUnit, string]>([
    ["1", "B", "bit", "8"],
    ["8", "bit", "B", "1"],
    ["1", "kB", "B", "1000"],
    ["1", "KiB", "B", "1024"],
    ["1", "MB", "B", "1000000"],
    ["1", "MiB", "B", "1048576"],
    ["1", "GB", "B", "1000000000"],
    ["1", "GiB", "B", "1073741824"],
    ["1", "TB", "B", "1000000000000"],
    ["1", "TiB", "B", "1099511627776"],
    ["1", "PB", "B", "1000000000000000"],
    ["1", "PiB", "B", "1125899906842624"],
    ["1", "PiB", "bit", "9007199254740992"],
    ["9007199254740993", "bit", "B", "1125899906842624.125"],
    ["1", "GB", "GiB", "0.931322574615478515625"],
    ["1", "GiB", "GB", "1.073741824"],
    ["1", "KiB", "kB", "1.024"],
    ["1", "kB", "KiB", "0.9765625"],
    ["1", "bit", "B", "0.125"],
    ["1", "bit", "PB", "0.000000000000000125"],
    ["1", "bit", "PiB", "0.00000000000000011102230246251565404236316680908203125"],
    ["0.5", "B", "bit", "4"],
    ["0.125", "B", "bit", "1"],
    ["1", "MiB", "MB", "1.048576"],
    ["1", "TiB", "TB", "1.099511627776"],
    ["1", "TB", "TiB", "0.9094947017729282379150390625"],
    ["1", "PB", "PiB", "0.88817841970012523233890533447265625"],
])("converts the reference value %s %s to %s exactly", (input, from, to, expected) => {
    expect(convertDataStorage(input, from, to)).toEqual(exact(expected));
});

it("keeps decimal and binary prefixes distinct at every power", () => {
    const pairList: Array<[DataStorageUnit, DataStorageUnit, string]> = [
        ["kB", "KiB", "1000"], ["MB", "MiB", "1000000"], ["GB", "GiB", "1000000000"], ["TB", "TiB", "1000000000000"], ["PB", "PiB", "1000000000000000"],
    ];
    const binaryByte = ["1024", "1048576", "1073741824", "1099511627776", "1125899906842624"];
    pairList.forEach(([decimalUnit, binaryUnit, decimalByte], index) => {
        expect(convertDataStorage("1", decimalUnit, "B")).toEqual(exact(decimalByte));
        expect(convertDataStorage("1", binaryUnit, "B")).toEqual(exact(binaryByte[index]));
        expect(convertDataStorage("1", decimalUnit, binaryUnit)).not.toEqual(exact("1"));
    });
});

it("adds an independently specified fraction to 1 PiB and keeps every digit", () => {
    expect(convertDataStorage("1.5", "PiB", "bit")).toEqual(exact("13510798882111488"));
    expect(convertDataStorage("1.000000000000000000000001", "PiB", "bit")).toEqual(exact("9007199254740992.000000009007199254740992"));
});

it("preserves adjacent integers beyond Number.MAX_SAFE_INTEGER exactly", () => {
    expect(Number.MAX_SAFE_INTEGER).toBe(9007199254740991);
    for (const text of ["9007199254740991", "9007199254740992", "9007199254740993", "9007199254740994", "9007199254740995"]) {
        expect(convertDataStorage(text, "bit", "bit")).toEqual(exact(text));
    }
    expect(convertDataStorage("9007199254740992", "bit", "B")).toEqual(exact("1125899906842624"));
    expect(convertDataStorage("9007199254740993", "bit", "KiB")).toEqual(exact("1099511627776.0001220703125"));
    expect(convertDataStorage("9007199254740994", "bit", "B")).toEqual(exact("1125899906842624.25"));
    expect(convertDataStorage("1125899906842624.125", "B", "bit")).toEqual(exact("9007199254740993"));
    expect(convertDataStorage("123456789.000000001", "GiB", "GB")).toEqual(exact("132560717.806043137073741824"));
});

it("validates every same-unit conversion", () => {
    for (const unit of UNIT) {
        expect(convertDataStorage("12.5", unit, unit)).toEqual(exact("12.5"));
        expect(convertDataStorage("-1", unit, unit)).toEqual(negative);
        expect(convertDataStorage("1e3", unit, unit)).toEqual({ ok: false, code: "invalid-value", field: "value" });
    }
});

it.each(["0", "-0", "+0", "0.000", "-0.0", "-0.000000000000000000000000"])("accepts %s as canonical zero in every ordered pair", input => {
    for (const from of UNIT) for (const to of UNIT) expect(convertDataStorage(input, from, to)).toEqual(exact("0"));
});

it.each(["-1", "-0.5", "-0.000000000000000000000001", `-${"9".repeat(30)}`])("rejects the negative quantity %s in every ordered pair", input => {
    for (const from of UNIT) for (const to of UNIT) expect(convertDataStorage(input, from, to)).toEqual(negative);
});

it("converts the largest accepted input with the largest factor ratio exactly, within 46 integer digits", () => {
    // (10^30 − 10^−24) × 2^53 bits per PiB.
    const result = convertDataStorage(LARGEST, "PiB", "bit");
    expect(result).toEqual(exact("9007199254740991999999999999999999999999999999.999999990992800745259008"));
    expect(result.ok && result.text.split(".")[0]).toHaveLength(46);
    expect(convertDataStorage(LARGEST, "PB", "bit")).toEqual(exact("7999999999999999999999999999999999999999999999.999999992"));
    expect(convertDataStorage("9".repeat(30), "GB", "GB")).toEqual(exact("9".repeat(30)));
});

it("converts the smallest accepted input with the smallest factor ratio exactly, within 77 fractional digits", () => {
    // 10^−24 ÷ 2^53 = 1 ÷ (2^77 × 5^24).
    const result = convertDataStorage(SMALLEST, "bit", "PiB");
    expect(result).toEqual(exact("0.00000000000000000000000000000000000000011102230246251565404236316680908203125"));
    expect(result.ok && result.text.split(".")[1]).toHaveLength(77);
    expect(convertDataStorage(LARGEST, "bit", "PiB")).toEqual(exact("111022302462515.65404236316680908203124999999999999999988897769753748434595763683319091796875"));
});

it("keeps every accepted extreme within the 48 integer and 100 fractional output digits in all 144 ordered pairs", () => {
    let widestInteger = 0;
    let longestFraction = 0;
    for (const from of UNIT) for (const to of UNIT) for (const input of [SMALLEST, LARGEST, "9".repeat(30), "1"]) {
        const result = convertDataStorage(input, from, to);
        expect(result.ok && !result.rounded, `${input} ${from} to ${to}`).toBe(true);
        if (!result.ok) continue;
        expect(result.text, `${input} ${from} to ${to}`).not.toBe("0");
        const [whole, part = ""] = result.text.split(".");
        widestInteger = Math.max(widestInteger, whole.length);
        longestFraction = Math.max(longestFraction, part.length);
    }
    expect(widestInteger).toBe(46);
    expect(longestFraction).toBe(77);
});

it.each([
    ["", "missing-value"],
    ["   ", "missing-value"],
    ["1e3", "invalid-value"],
    ["1E3", "invalid-value"],
    ["1,000", "invalid-value"],
    ["1 000", "invalid-value"],
    ["1,5", "invalid-value"],
    [".5", "invalid-value"],
    ["5.", "invalid-value"],
    ["NaN", "invalid-value"],
    ["Infinity", "invalid-value"],
    ["0x10", "invalid-value"],
    ["1GB", "invalid-value"],
    ["١٢", "invalid-value"],
    ["1".repeat(31), "input-out-of-range"],
    [`0.${"1".repeat(25)}`, "input-out-of-range"],
    ["1".repeat(65), "input-out-of-range"],
])("rejects %j as %s on the value field", (input, code) => {
    expect(convertDataStorage(input, "GB", "GiB")).toEqual({ ok: false, code, field: "value" });
});

it.each(["KB", "Kb", "kb", "kiB", "KIB", "kib", "Mb", "mb", "mB", "MIB", "gb", "Gb", "GIB", "gib", "tb", "pib", "b", "BIT", "Bit", "bits", "byte", "bytes", "EB", "EiB", "kbit", "Mbit", "Mbps", " GB", "GB ", "", "__proto__", "toString"])("rejects the unknown or incorrectly cased unit %j", unit => {
    expect(convertDataStorage("1", unit as DataStorageUnit, "B")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    expect(convertDataStorage("1", "B", unit as DataStorageUnit)).toEqual({ ok: false, code: "invalid-unit", field: "to" });
    expect(convertDataStorage("1", unit as DataStorageUnit, unit as DataStorageUnit)).toEqual({ ok: false, code: "invalid-unit", field: "from" });
});

it("checks units before the value", () => {
    expect(convertDataStorage("-1", "Kb" as DataStorageUnit, "B")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    expect(convertDataStorage("abc", "B", "mb" as DataStorageUnit)).toEqual({ ok: false, code: "invalid-unit", field: "to" });
});

it("reports unsupported arithmetic when BigInt is unavailable", () => {
    vi.stubGlobal("BigInt", undefined);
    expect(convertDataStorage("1", "GB", "GiB")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
});

/*
 * Independent oracle: bits per unit written as literal integers (1 byte = 8 bits; 8 × 1000^n and 8 × 1024^n
 * multiplied out by hand), and an exact decimal writer implemented here. Nothing is imported from production
 * factors or the production formatter.
 */
const BIT_PER: Record<DataStorageUnit, string> = {
    "bit": "1",
    "B": "8",
    "kB": "8000",
    "MB": "8000000",
    "GB": "8000000000",
    "TB": "8000000000000",
    "PB": "8000000000000000",
    "KiB": "8192",
    "MiB": "8388608",
    "GiB": "8589934592",
    "TiB": "8796093022208",
    "PiB": "9007199254740992",
};

interface Fraction { n: bigint; d: bigint }
const int = (text: string) => BigInt(text);
const fraction = (text: string): Fraction => {
    const trimmed = text.trim().replace(/^\+/, "");
    const negativeSign = trimmed.startsWith("-");
    const [whole, part = ""] = trimmed.replace(/^-/, "").split(".");
    const magnitude = int(whole + part);
    return { n: negativeSign ? -magnitude : magnitude, d: int(`1${"0".repeat(part.length)}`) };
};
const times = (a: Fraction, b: Fraction): Fraction => ({ n: a.n * b.n, d: a.d * b.d });
const over = (a: Fraction, b: Fraction): Fraction => ({ n: a.n * b.d, d: a.d * b.n });
const sameValue = (a: Fraction, b: Fraction) => a.n * b.d === b.n * a.d;

/** Exact plain decimal of a non-negative fraction whose denominator divides a power of ten. */
function oracleDecimal(value: Fraction): string {
    if (value.n === int("0")) return "0";
    let scale = int("1");
    let placeCount = 0;
    while ((value.n * scale) % value.d !== int("0")) {
        scale *= int("10");
        placeCount += 1;
        if (placeCount > 200) throw new Error("not a terminating decimal");
    }
    const digits = ((value.n * scale) / value.d).toString().padStart(placeCount + 1, "0");
    const whole = digits.slice(0, digits.length - placeCount);
    const part = digits.slice(digits.length - placeCount).replace(/0+$/, "");
    return part === "" ? whole : `${whole}.${part}`;
}

function fitsInputGrammar(text: string): boolean {
    const [whole, part = ""] = text.split(".");
    return whole.length <= 30 && part.length <= 24;
}

const GRID = [
    "0", SMALLEST, "0.125", "0.5", "1", "8", "1000", "1024", "7.3",
    "9007199254740993", "123456789.000000001", "9".repeat(30), LARGEST,
];

describe.each(UNIT.flatMap(from => UNIT.map(to => [from, to] as const)))("independent oracle %s to %s", (from, to) => {
    const ratio = over(fraction(BIT_PER[from]), fraction(BIT_PER[to]));

    it("matches the exact oracle digit for digit, never rounded", () => {
        for (const input of GRID) {
            const result = convertDataStorage(input, from, to);
            expect(result, `${input} ${from} to ${to}`).toEqual(exact(oracleDecimal(times(fraction(input), ratio))));
        }
    });

    it("is the exact inverse of the reverse pair, through the input grammar where the shown result fits it", () => {
        const reverse = over(fraction(BIT_PER[to]), fraction(BIT_PER[from]));
        expect(ratio.n * reverse.n).toBe(ratio.d * reverse.d);
        for (const input of GRID) {
            const there = convertDataStorage(input, from, to);
            if (!there.ok) throw new Error(input);
            // The shown text is the exact value, so applying the reverse ratio to it returns the input exactly.
            expect(sameValue(times(fraction(there.text), reverse), fraction(input)), `${input} -> ${there.text}`).toBe(true);
            const back = convertDataStorage(there.text, to, from);
            if (fitsInputGrammar(there.text)) {
                expect(back, `${input} -> ${there.text}`).toEqual(exact(oracleDecimal(fraction(input))));
            } else {
                // A shown exact result longer than the input grammar is refused if entered again, never shortened.
                expect(back, `${input} -> ${there.text}`).toEqual({ ok: false, code: "input-out-of-range", field: "value" });
            }
        }
    });
});
