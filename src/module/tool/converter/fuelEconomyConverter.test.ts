import { afterEach, describe, expect, it, vi } from "vitest";
import { convertFuelEconomy, FUEL_ECONOMY_UNIT_LIST, type FuelEconomyUnit } from "./fuelEconomyConverter";

const UNIT: readonly FuelEconomyUnit[] = ["mpg-us", "mpg-imp", "km-l", "l-100km"];
const EFFICIENCY: readonly FuelEconomyUnit[] = ["mpg-us", "mpg-imp", "km-l"];
const exact = (text: string) => ({ ok: true, text, rounded: false });
const rounded = (text: string) => ({ ok: true, text, rounded: true });
const nonPositive = { ok: false, code: "non-positive-value", field: "value" };
const LARGEST = `${"9".repeat(30)}.${"9".repeat(24)}`;
const SMALLEST = `0.${"0".repeat(23)}1`;
// 2^116 / 10^5: a valid input whose reciprocal ends only after 109 fractional digits.
const LONG_RECIPROCAL = "830767497365572420564879412675.21536";

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

it("lists the four units in order with labels and symbols that always name the gallon", () => {
    expect(FUEL_ECONOMY_UNIT_LIST).toEqual([
        { id: "mpg-us", label: "Miles per US liquid gallon (mpg US)", symbol: "mpg (US)" },
        { id: "mpg-imp", label: "Miles per Imperial gallon (mpg Imperial)", symbol: "mpg (Imperial)" },
        { id: "km-l", label: "Kilometres per litre (km/L)", symbol: "km/L" },
        { id: "l-100km", label: "Litres per 100 kilometres (L/100 km)", symbol: "L/100 km" },
    ]);
    for (const definition of FUEL_ECONOMY_UNIT_LIST) expect(definition.symbol).not.toBe("mpg");
});

it.each<[string, FuelEconomyUnit, FuelEconomyUnit, string]>([
    ["10", "km-l", "l-100km", "10"],
    ["20", "km-l", "l-100km", "5"],
    ["5", "l-100km", "km-l", "20"],
    ["2.5", "l-100km", "km-l", "40"],
    ["1", "l-100km", "km-l", "100"],
    ["0.5", "km-l", "l-100km", "200"],
    ["8", "km-l", "l-100km", "12.5"],
    ["0.000000000000000000000001", "l-100km", "km-l", "100000000000000000000000000"],
    ["0.000000000000000000000001", "km-l", "l-100km", "100000000000000000000000000"],
])("converts the exact anchor %s %s to %s", (input, from, to, expected) => {
    expect(convertFuelEconomy(input, from, to)).toEqual(exact(expected));
});

it.each<[string, FuelEconomyUnit, FuelEconomyUnit, string]>([
    // 1 US mpg = 112903/480 L/100 km, 30 US mpg = 112903/14400 L/100 km.
    ["1", "mpg-us", "l-100km", "235.214583333333333"],
    ["30", "mpg-us", "l-100km", "7.84048611111111111"],
    // 1 Imperial mpg = 56826125/201168 L/100 km.
    ["1", "mpg-imp", "l-100km", "282.480936331822159"],
    // 1 US mpg = 48000/112903 km/L, 1 Imperial mpg = 804672/2273045 km/L.
    ["1", "mpg-us", "km-l", "0.425143707430272003"],
    ["1", "mpg-imp", "km-l", "0.354006189934647136"],
    // 1 US mpg = 568261250/473176473 Imperial mpg, and the inverse.
    ["1", "mpg-us", "mpg-imp", "1.20094992550485493"],
    ["1", "mpg-imp", "mpg-us", "0.832674184628988867"],
    ["1", "km-l", "mpg-us", "2.35214583333333333"],
    ["1", "km-l", "mpg-imp", "2.82480936331822159"],
    ["1", "l-100km", "mpg-us", "235.214583333333333"],
    ["100", "l-100km", "mpg-us", "2.35214583333333333"],
    ["60", "mpg-us", "l-100km", "3.92024305555555556"],
])("rounds the nonterminating anchor %s %s to %s to 18 significant digits", (input, from, to, expected) => {
    expect(convertFuelEconomy(input, from, to)).toEqual(rounded(expected));
});

it("keeps US and Imperial mpg distinct in both directions", () => {
    for (const input of ["1", "30", "0.5", SMALLEST, LARGEST]) {
        for (const unit of ["km-l", "l-100km"] as const) {
            const fromUs = convertFuelEconomy(input, "mpg-us", unit);
            const fromImperial = convertFuelEconomy(input, "mpg-imp", unit);
            expect(fromUs.ok && fromImperial.ok && fromUs.text !== fromImperial.text, `${input} ${unit}`).toBe(true);
            const toUs = convertFuelEconomy(input, unit, "mpg-us");
            const toImperial = convertFuelEconomy(input, unit, "mpg-imp");
            expect(toUs.ok && toImperial.ok && toUs.text !== toImperial.text, `${input} ${unit}`).toBe(true);
        }
    }
    // The Imperial gallon is larger, so the same mpg figure means more fuel per 100 km.
    expect(convertFuelEconomy("30", "mpg-imp", "l-100km")).toEqual(rounded("9.41603121106073862"));
});

it("validates every same-unit request and then returns the exact parsed value", () => {
    for (const unit of UNIT) {
        expect(convertFuelEconomy("12.5", unit, unit)).toEqual(exact("12.5"));
        expect(convertFuelEconomy(" 007.250 ", unit, unit)).toEqual(exact("7.25"));
        expect(convertFuelEconomy(SMALLEST, unit, unit)).toEqual(exact(SMALLEST));
        expect(convertFuelEconomy(LARGEST, unit, unit)).toEqual(exact(LARGEST));
        expect(convertFuelEconomy("", unit, unit)).toEqual({ ok: false, code: "missing-value", field: "value" });
        expect(convertFuelEconomy("1e3", unit, unit)).toEqual({ ok: false, code: "invalid-value", field: "value" });
        expect(convertFuelEconomy("0", unit, unit)).toEqual(nonPositive);
        expect(convertFuelEconomy("-12.5", unit, unit)).toEqual(nonPositive);
    }
});

const NON_POSITIVE = ["0", "-0", "+0", "0.000", "-0.0", "+0.0", "-0.000000000000000000000000", "  0  ", "-1", "-0.5", `-${SMALLEST}`, `-${LARGEST}`, " -30 "];

it.each(NON_POSITIVE)("rejects the nonpositive value %j in every ordered pair, including identities", input => {
    for (const from of UNIT) for (const to of UNIT) {
        expect(convertFuelEconomy(input, from, to), `${from} to ${to}`).toEqual(nonPositive);
    }
});

it("accepts the signed-decimal grammar for positive values and trims outer whitespace", () => {
    expect(convertFuelEconomy("+10", "km-l", "l-100km")).toEqual(exact("10"));
    expect(convertFuelEconomy("  10  ", "km-l", "l-100km")).toEqual(exact("10"));
    expect(convertFuelEconomy("\t20\n", "km-l", "l-100km")).toEqual(exact("5"));
    expect(convertFuelEconomy("010.000", "km-l", "l-100km")).toEqual(exact("10"));
});

it.each(["abc", "1e3", "5.", ".5", "1,000", "1 000", "--1", "+-1", "0x10", "Infinity", "NaN", "١٠", "1.2.3", "½"])(
    "rejects the malformed value %j before any positivity check",
    input => {
        for (const from of UNIT) for (const to of UNIT) {
            expect(convertFuelEconomy(input, from, to)).toEqual({ ok: false, code: "invalid-value", field: "value" });
        }
    },
);

it.each(["", "   ", "\t\n"])("reports a missing value for %j", input => {
    expect(convertFuelEconomy(input, "mpg-us", "l-100km")).toEqual({ ok: false, code: "missing-value", field: "value" });
});

it("enforces the raw, integer and fractional digit bounds", () => {
    const tooLongRaw = `${" ".repeat(40)}30${" ".repeat(30)}`;
    expect(tooLongRaw.trim()).toBe("30");
    expect(convertFuelEconomy(tooLongRaw, "mpg-us", "l-100km")).toEqual({ ok: false, code: "input-out-of-range", field: "value" });
    // Exactly 64 UTF-16 units is still accepted.
    expect(convertFuelEconomy(`${" ".repeat(31)}30${" ".repeat(31)}`, "km-l", "l-100km")).toEqual(rounded("3.33333333333333333"));
    expect(convertFuelEconomy("1".repeat(31), "km-l", "km-l")).toEqual({ ok: false, code: "input-out-of-range", field: "value" });
    expect(convertFuelEconomy(`1.${"1".repeat(25)}`, "km-l", "km-l")).toEqual({ ok: false, code: "input-out-of-range", field: "value" });
    expect(convertFuelEconomy(`-${"1".repeat(31)}`, "km-l", "km-l")).toEqual({ ok: false, code: "input-out-of-range", field: "value" });
    // Grammar and bounds are checked before positivity, so an oversized zero is a range error.
    expect(convertFuelEconomy(`0.${"0".repeat(25)}`, "km-l", "l-100km")).toEqual({ ok: false, code: "input-out-of-range", field: "value" });
});

it("converts the smallest and largest accepted inputs in every pair without a range error or a zero", () => {
    for (const input of [SMALLEST, LARGEST]) {
        for (const from of UNIT) for (const to of UNIT) {
            const result = convertFuelEconomy(input, from, to);
            expect(result.ok, `${input} ${from} to ${to}`).toBe(true);
            if (result.ok) expect(/[1-9]/.test(result.text), `${input} ${from} to ${to}`).toBe(true);
        }
    }
    expect(convertFuelEconomy(LARGEST, "km-l", "l-100km")).toEqual(rounded(`0.${"0".repeat(27)}1`));
});

it("reports, rather than shortens, an exact reciprocal that needs more than 100 fractional digits", () => {
    expect(convertFuelEconomy(LONG_RECIPROCAL, "km-l", "l-100km")).toEqual({ ok: false, code: "result-out-of-range", field: "result" });
    expect(convertFuelEconomy(LONG_RECIPROCAL, "l-100km", "km-l")).toEqual({ ok: false, code: "result-out-of-range", field: "result" });
    // 2^99 has 30 digits; its reciprocal ends after 97 fractional digits and is shown exactly.
    const result = convertFuelEconomy("633825300114114700748351602688", "km-l", "l-100km");
    expect(result.ok && !result.rounded && result.text.split(".")[1].length === 97).toBe(true);
    // The same long input is still accepted where its result is in range.
    expect(convertFuelEconomy(LONG_RECIPROCAL, "km-l", "km-l")).toEqual(exact(LONG_RECIPROCAL));
});

it.each(["mpg", "hp", "", "km/l", "L/100km", "toString", "__proto__", "constructor"])("rejects the unknown unit %j, source first", unit => {
    expect(convertFuelEconomy("1", unit as FuelEconomyUnit, "km-l")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    expect(convertFuelEconomy("1", "km-l", unit as FuelEconomyUnit)).toEqual({ ok: false, code: "invalid-unit", field: "to" });
    expect(convertFuelEconomy("1", unit as FuelEconomyUnit, unit as FuelEconomyUnit)).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    // Unit validation precedes input and positivity validation.
    expect(convertFuelEconomy("abc", "km-l", unit as FuelEconomyUnit)).toEqual({ ok: false, code: "invalid-unit", field: "to" });
    expect(convertFuelEconomy("0", unit as FuelEconomyUnit, "km-l")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
});

it("reports unsupported arithmetic when BigInt is unavailable, after unit and grammar checks", () => {
    vi.stubGlobal("BigInt", undefined);
    expect(convertFuelEconomy("30", "mpg-us", "l-100km")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
    expect(convertFuelEconomy("30", "km-l", "km-l")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
    expect(convertFuelEconomy("0", "km-l", "l-100km")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
    expect(convertFuelEconomy("1", "mpg" as FuelEconomyUnit, "km-l")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    expect(convertFuelEconomy("abc", "mpg-us", "km-l")).toEqual({ ok: false, code: "invalid-value", field: "value" });
});

it("evaluates the module without BigInt: constants are built only when a conversion runs", async () => {
    vi.stubGlobal("BigInt", undefined);
    vi.resetModules();
    const fresh = await import("./fuelEconomyConverter");
    expect(fresh.FUEL_ECONOMY_UNIT_LIST).toHaveLength(4);
    expect(fresh.convertFuelEconomy("30", "mpg-us", "l-100km")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
});

/*
 * Independent oracle. It uses consumption in litres per kilometre as its own canonical quantity (the production
 * module uses efficiency in km/L), literal fractions of the published definitions (NIST Handbook 44 for the inch,
 * mile and 231-cubic-inch US gallon; the UK Weights and Measures Act 1985 for the Imperial gallon), and its own
 * formatter. It never reads the production unit list or constants and never calls the production formatter.
 */
interface Fraction { n: bigint; d: bigint }
const int = (text: string) => BigInt(text);
const fraction = (text: string): Fraction => {
    const negativeSign = text.startsWith("-");
    const [whole, part = ""] = text.replace(/^[-+]/, "").split(".");
    const magnitude = int(whole + part);
    return { n: negativeSign ? -magnitude : magnitude, d: int(`1${"0".repeat(part.length)}`) };
};
const times = (a: Fraction, b: Fraction): Fraction => ({ n: a.n * b.n, d: a.d * b.d });
const over = (a: Fraction, b: Fraction): Fraction => ({ n: a.n * b.d, d: a.d * b.n });
const plus = (a: Fraction, b: Fraction): Fraction => ({ n: a.n * b.d + b.n * a.d, d: a.d * b.d });
const minus = (a: Fraction, b: Fraction): Fraction => plus(a, { n: -b.n, d: b.d });
const absolute = (value: bigint) => (value < int("0") ? -value : value);
const sameValue = (a: Fraction, b: Fraction) => a.n * b.d === b.n * a.d;
const compare = (a: Fraction, b: Fraction) => {
    const left = a.n * b.d * (a.d * b.d < int("0") ? int("-1") : int("1"));
    const right = b.n * a.d * (a.d * b.d < int("0") ? int("-1") : int("1"));
    return left === right ? 0 : left < right ? -1 : 1;
};
const ten = (power: number) => int(`1${"0".repeat(power)}`);
const ONE = fraction("1");

// Published defining values.
const INCH_IN_METRE = fraction("0.0254");
const MILE_IN_KILOMETRE = fraction("1.609344");
const US_GALLON_IN_LITRE = times(times(fraction("231"), times(INCH_IN_METRE, times(INCH_IN_METRE, INCH_IN_METRE))), fraction("1000"));
const IMPERIAL_GALLON_IN_LITRE = fraction("4.54609");

/** Litres per kilometre for a positive value in `unit`. */
function litresPerKilometre(value: Fraction, unit: FuelEconomyUnit): Fraction {
    switch (unit) {
        case "mpg-us": return over(US_GALLON_IN_LITRE, times(value, MILE_IN_KILOMETRE));
        case "mpg-imp": return over(IMPERIAL_GALLON_IN_LITRE, times(value, MILE_IN_KILOMETRE));
        case "km-l": return over(ONE, value);
        case "l-100km": return over(value, fraction("100"));
    }
}

/** The value in `unit` for a positive consumption in litres per kilometre. */
function fromLitresPerKilometre(consumption: Fraction, unit: FuelEconomyUnit): Fraction {
    switch (unit) {
        case "mpg-us": return over(US_GALLON_IN_LITRE, times(consumption, MILE_IN_KILOMETRE));
        case "mpg-imp": return over(IMPERIAL_GALLON_IN_LITRE, times(consumption, MILE_IN_KILOMETRE));
        case "km-l": return over(ONE, consumption);
        case "l-100km": return times(consumption, fraction("100"));
    }
}

const oracleValue = (input: string, from: FuelEconomyUnit, to: FuelEconomyUnit) =>
    fromLitresPerKilometre(litresPerKilometre(fraction(input), from), to);

function reduce(value: Fraction): Fraction {
    let a = absolute(value.n);
    let b = absolute(value.d);
    while (b !== int("0")) [a, b] = [b, a % b];
    const sign = value.d < int("0") ? int("-1") : int("1");
    return a === int("0") ? { n: int("0"), d: int("1") } : { n: (sign * value.n) / a, d: absolute(value.d) / a };
}

function terminates(value: Fraction): boolean {
    let rest = reduce(value).d;
    while (rest % int("2") === int("0")) rest /= int("2");
    while (rest % int("5") === int("0")) rest /= int("5");
    return rest === int("1");
}

function placeDecimalPoint(digits: string, fractionLength: number): string {
    if (fractionLength <= 0) return digits + "0".repeat(-fractionLength);
    const padded = digits.padStart(fractionLength + 1, "0");
    const text = `${padded.slice(0, padded.length - fractionLength)}.${padded.slice(padded.length - fractionLength)}`;
    return text.replace(/0+$/, "").replace(/\.$/, "");
}

type OracleResult = { ok: true; text: string; rounded: boolean } | { ok: false; code: "result-out-of-range"; field: "result" };

/** Independent display: the full expansion when it ends, otherwise 18 significant digits with halves away from zero. */
function oracleText(value: Fraction): OracleResult {
    const { n, d } = reduce(value);
    const magnitude = absolute(n);
    let result: { text: string; rounded: boolean };
    if (terminates(value)) {
        let places = 0;
        while ((magnitude * ten(places)) % d !== int("0")) places += 1;
        result = { text: placeDecimalPoint(((magnitude * ten(places)) / d).toString(), places), rounded: false };
    } else {
        let shift = 0;
        const scaled = (s: number) => (s >= 0 ? { n: magnitude * ten(s), d } : { n: magnitude, d: d * ten(-s) });
        while (scaled(shift).n < scaled(shift).d * ten(17)) shift += 1;
        while (scaled(shift).n >= scaled(shift).d * ten(18)) shift -= 1;
        const { n: top, d: bottom } = scaled(shift);
        let digits = top / bottom;
        if (int("2") * (top % bottom) >= bottom) digits += int("1");
        if (digits === ten(18)) {
            digits = ten(17);
            shift -= 1;
        }
        result = { text: placeDecimalPoint(digits.toString(), shift), rounded: true };
    }
    const [whole, part = ""] = result.text.split(".");
    if (whole.length > 48 || part.length > 100) return { ok: false, code: "result-out-of-range", field: "result" };
    return { ok: true, ...result };
}

/** Half of one unit in the 18th significant digit of a rounded result. */
function halfQuantum(text: string): Fraction {
    const digitList = text.replace(".", "").replace(/^0+/, "");
    const fractionLength = text.split(".")[1]?.length ?? 0;
    const places = 18 - (digitList.length - fractionLength);
    return places >= 0 ? { n: int("1"), d: int(`2${"0".repeat(places)}`) } : { n: int(`5${"0".repeat(-places - 1)}`), d: int("1") };
}

function atMost(value: Fraction, bound: Fraction): boolean {
    return absolute(value.n) * absolute(bound.d) <= absolute(bound.n) * absolute(value.d);
}

function fitsInputGrammar(text: string): boolean {
    const [whole, part = ""] = text.split(".");
    return whole.length <= 30 && part.length <= 24;
}

const isReciprocal = (from: FuelEconomyUnit, to: FuelEconomyUnit) => (from === "l-100km") !== (to === "l-100km");

it("holds the published constants as the exact products of their definitions", () => {
    expect(sameValue(US_GALLON_IN_LITRE, fraction("3.785411784"))).toBe(true);
    expect(sameValue(MILE_IN_KILOMETRE, times(fraction("63360"), fraction("0.0000254")))).toBe(true);
    // The rounded table entries are different numbers, and the two gallons differ.
    expect(sameValue(US_GALLON_IN_LITRE, fraction("3.785"))).toBe(false);
    expect(sameValue(US_GALLON_IN_LITRE, IMPERIAL_GALLON_IN_LITRE)).toBe(false);
    expect(reduce(oracleValue("1", "mpg-us", "l-100km"))).toEqual({ n: int("112903"), d: int("480") });
    expect(reduce(oracleValue("30", "mpg-us", "l-100km"))).toEqual({ n: int("112903"), d: int("14400") });
    expect(reduce(oracleValue("1", "mpg-imp", "l-100km"))).toEqual({ n: int("56826125"), d: int("201168") });
    expect(reduce(oracleValue("1", "mpg-us", "km-l"))).toEqual({ n: int("48000"), d: int("112903") });
    expect(reduce(oracleValue("1", "mpg-imp", "km-l"))).toEqual({ n: int("804672"), d: int("2273045") });
    expect(reduce(oracleValue("1", "mpg-us", "mpg-imp"))).toEqual({ n: int("568261250"), d: int("473176473") });
});

it("rounds the oracle the same way as the published examples", () => {
    expect(oracleText(oracleValue("30", "mpg-us", "l-100km"))).toEqual(rounded("7.84048611111111111"));
    expect(oracleText(oracleValue("1", "mpg-us", "mpg-imp"))).toEqual(rounded("1.20094992550485493"));
    expect(oracleText({ n: int("2"), d: int("3") })).toEqual(rounded("0.666666666666666667"));
    expect(oracleText({ n: ten(18) * int("3") - int("1"), d: int("3") })).toEqual(rounded("1000000000000000000"));
    expect(oracleText(oracleValue(LONG_RECIPROCAL, "km-l", "l-100km"))).toEqual({ ok: false, code: "result-out-of-range", field: "result" });
});

// Ascending, distinguishable positive inputs, so monotonicity can walk the list in order.
const GRID = [SMALLEST, "0.000001", "0.5", "1", "2.5", "5", "7.84048611111111111", "10", "20", "30", "100", "235.214583333333333", "123456789.000000001", "633825300114114700748351602688", LARGEST];

describe.each(UNIT.flatMap(from => UNIT.map(to => [from, to] as const)))("independent oracle %s to %s", (from, to) => {
    it("shows the oracle's exact or 18-significant-digit text and discloses rounding", () => {
        for (const input of GRID) {
            expect(convertFuelEconomy(input, from, to), input).toEqual(oracleText(oracleValue(input, from, to)));
        }
    });

    it("moves in the mathematically required direction as the input increases", () => {
        // Efficiency to efficiency, and consumption to consumption, increase; efficiency to consumption and back decrease.
        const direction = isReciprocal(from, to) ? -1 : 1;
        let previousExact: Fraction | null = null;
        let previousShown: Fraction | null = null;
        for (const input of GRID) {
            const exactValue = oracleValue(input, from, to);
            const result = convertFuelEconomy(input, from, to);
            if (!result.ok) throw new Error(input);
            const shown = fraction(result.text);
            if (previousExact !== null && previousShown !== null) {
                // Strict for the exact mathematics; the rounded display may only tie, never reverse.
                expect(compare(exactValue, previousExact), input).toBe(direction);
                expect(compare(shown, previousShown) !== -direction, `${input} -> ${result.text}`).toBe(true);
            }
            previousExact = exactValue;
            previousShown = shown;
        }
    });

    it("returns to the starting value exactly, or within the propagated display rounding", () => {
        for (const input of GRID) {
            const there = convertFuelEconomy(input, from, to);
            if (!there.ok) throw new Error(input);
            const back = convertFuelEconomy(there.text, to, from);
            if (!fitsInputGrammar(there.text)) {
                // A displayed value longer than the input grammar cannot be entered again; it is refused, not shortened.
                expect(back, `${input} -> ${there.text}`).toEqual({ ok: false, code: "input-out-of-range", field: "value" });
                continue;
            }
            if (!back.ok) throw new Error(`${input} -> ${there.text}`);
            const difference = minus(fraction(back.text), fraction(input));
            if (!there.rounded && !back.rounded) {
                expect(difference.n, `${input} -> ${there.text} -> ${back.text}`).toBe(int("0"));
                continue;
            }
            // Error carried back from the forward display: |g(y') - g(y)| with y the exact forward value.
            const forwardExact = oracleValue(input, from, to);
            const h = there.rounded ? halfQuantum(there.text) : fraction("0");
            const carried = isReciprocal(from, to)
                // g(y) = k / y with k = x·y, so |k/y' - k/y| = k·|y - y'| / (y·y') <= k·h / (y·(y - h)).
                ? over(times(times(fraction(input), forwardExact), h), times(forwardExact, minus(forwardExact, h)))
                // g(y) = y · x / y, a fixed ratio.
                : times(h, over(fraction(input), forwardExact));
            const bound = back.rounded ? plus(carried, halfQuantum(back.text)) : carried;
            expect(atMost(difference, bound), `${input} -> ${there.text} -> ${back.text}`).toBe(true);
        }
    });

    it("is the exact inverse of the reverse pair", () => {
        for (const input of ["1", "30", "7.5", SMALLEST]) {
            const forward = oracleValue(input, from, to);
            const back = fromLitresPerKilometre(litresPerKilometre(forward, to), from);
            expect(sameValue(back, fraction(input)), input).toBe(true);
        }
    });
});

describe("reciprocal scaling", () => {
    /** Whether 2·shown(2x) and shown(x) agree within the two display roundings, so f(2x) = f(x) / 2. */
    function halves(input: string, doubled: string, from: FuelEconomyUnit, to: FuelEconomyUnit): boolean {
        const single = convertFuelEconomy(input, from, to);
        const twice = convertFuelEconomy(doubled, from, to);
        if (!single.ok || !twice.ok) return false;
        const gap = minus(times(fraction("2"), fraction(twice.text)), fraction(single.text));
        const bound = plus(
            twice.rounded ? times(fraction("2"), halfQuantum(twice.text)) : fraction("0"),
            single.rounded ? halfQuantum(single.text) : fraction("0"),
        );
        return atMost(gap, bound);
    }

    it("halves L/100 km when mpg or km/L doubles", () => {
        for (const from of EFFICIENCY) {
            for (const [input, doubled] of [["1", "2"], ["15", "30"], ["30", "60"], ["0.75", "1.5"]]) {
                expect(halves(input, doubled, from, "l-100km"), `${from} ${input}`).toBe(true);
                // A linear (x / 100 or x · factor) path would double instead.
                expect(halves(doubled, input, from, "l-100km"), `${from} ${input} reversed`).toBe(false);
            }
        }
    });

    it("halves km/L and mpg when L/100 km doubles", () => {
        for (const to of EFFICIENCY) {
            for (const [input, doubled] of [["5", "10"], ["2.5", "5"], ["7.84048611111111111", "15.68097222222222222"]]) {
                expect(halves(input, doubled, "l-100km", to), `${to} ${input}`).toBe(true);
            }
        }
        expect(convertFuelEconomy("10", "l-100km", "km-l")).toEqual(exact("10"));
        expect(convertFuelEconomy("20", "l-100km", "km-l")).toEqual(exact("5"));
    });

    it("doubles between efficiency units when the input doubles", () => {
        expect(convertFuelEconomy("2", "km-l", "km-l")).toEqual(exact("2"));
        expect(halves("2", "1", "mpg-us", "km-l")).toBe(true);
        expect(halves("2", "1", "mpg-imp", "mpg-us")).toBe(true);
    });
});
