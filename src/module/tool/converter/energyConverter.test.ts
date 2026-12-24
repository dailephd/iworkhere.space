import { afterEach, describe, expect, it, vi } from "vitest";
import { convertEnergy, ENERGY_UNIT_LIST, type EnergyUnit } from "./energyConverter";

const UNIT: readonly EnergyUnit[] = ["j", "kj", "mj", "wh", "kwh", "cal-th", "kcal-th", "btu-it"];
const exact = (text: string) => ({ ok: true, text, rounded: false });
const rounded = (text: string) => ({ ok: true, text, rounded: true });
const LARGEST = `${"9".repeat(30)}.${"9".repeat(24)}`;
const SMALLEST = `0.${"0".repeat(23)}1`;

afterEach(() => vi.unstubAllGlobals());

it("lists the eight units in order with labels and symbols that name every calorie and BTU variant", () => {
    expect(ENERGY_UNIT_LIST).toEqual([
        { id: "j", label: "Joules (J)", symbol: "J" },
        { id: "kj", label: "Kilojoules (kJ)", symbol: "kJ" },
        { id: "mj", label: "Megajoules (MJ)", symbol: "MJ" },
        { id: "wh", label: "Watt-hours (Wh)", symbol: "Wh" },
        { id: "kwh", label: "Kilowatt-hours (kWh)", symbol: "kWh" },
        { id: "cal-th", label: "Thermochemical calories (cal (th))", symbol: "cal (th)" },
        { id: "kcal-th", label: "Thermochemical kilocalories (kcal (th))", symbol: "kcal (th)" },
        { id: "btu-it", label: "International Table British thermal units (BTU (IT))", symbol: "BTU (IT)" },
    ]);
});

it.each<[string, EnergyUnit, EnergyUnit, string]>([
    ["1", "kwh", "j", "3600000"],
    ["1", "kwh", "mj", "3.6"],
    ["1", "wh", "j", "3600"],
    ["1", "kcal-th", "j", "4184"],
    ["1", "cal-th", "j", "4.184"],
    ["1000", "cal-th", "kcal-th", "1"],
    ["1", "btu-it", "j", "1055.05585262"],
    ["-2", "kwh", "mj", "-7.2"],
    ["-1", "wh", "j", "-3600"],
    ["1", "btu-it", "kj", "1.05505585262"],
    ["3.6", "mj", "kwh", "1"],
    ["4184", "j", "kcal-th", "1"],
    ["1055.05585262", "j", "btu-it", "1"],
    ["1", "kj", "j", "1000"],
    ["1", "mj", "kj", "1000"],
    ["1", "kwh", "wh", "1000"],
    ["100", "kcal-th", "kj", "418.4"],
    ["-0.25", "kcal-th", "cal-th", "-250"],
])("converts the reference value %s %s to %s exactly", (input, from, to, expected) => {
    expect(convertEnergy(input, from, to)).toEqual(exact(expected));
});

it("converts 1 J to 1/3600 Wh, rounded once to 18 significant digits, at both signs", () => {
    expect(convertEnergy("1", "j", "wh")).toEqual(rounded("0.000277777777777777778"));
    expect(convertEnergy("-1", "j", "wh")).toEqual(rounded("-0.000277777777777777778"));
});

it("discloses rounding for results that never terminate", () => {
    expect(convertEnergy("1", "kwh", "btu-it")).toEqual(rounded("3412.14163312794192"));
    expect(convertEnergy("1", "wh", "btu-it")).toEqual(rounded("3.41214163312794192"));
    expect(convertEnergy("1", "kcal-th", "wh")).toEqual(rounded("1.16222222222222222"));
    expect(convertEnergy("1", "j", "cal-th")).toEqual(rounded("0.239005736137667304"));
    expect(convertEnergy("1", "kwh", "kcal-th")).toEqual(rounded("860.420650095602294"));
    expect(convertEnergy("1", "btu-it", "cal-th")).toEqual(rounded("252.164400721797323"));
    expect(convertEnergy("1", "cal-th", "btu-it")).toEqual(rounded("0.00396566683139091916"));
    expect(convertEnergy("1", "btu-it", "kwh")).toEqual(rounded("0.000293071070172222222"));
    expect(convertEnergy("1", "mj", "kwh")).toEqual(rounded("0.277777777777777778"));
    expect(convertEnergy("-0.5", "mj", "kcal-th")).toEqual(rounded("-119.502868068833652"));
    expect(convertEnergy("12345", "kwh", "btu-it")).toEqual(rounded("42122888.460964443"));
});

it("validates every same-unit conversion and keeps the sign", () => {
    for (const unit of UNIT) {
        expect(convertEnergy("12.5", unit, unit)).toEqual(exact("12.5"));
        expect(convertEnergy("-12.5", unit, unit)).toEqual(exact("-12.5"));
        expect(convertEnergy("", unit, unit)).toEqual({ ok: false, code: "missing-value", field: "value" });
        expect(convertEnergy("1e3", unit, unit)).toEqual({ ok: false, code: "invalid-value", field: "value" });
    }
});

it.each(["0", "-0", "+0", "0.000", "-0.0", "-0.000000000000000000000000", "  -0  "])("returns canonical zero for %j in every ordered pair", input => {
    for (const from of UNIT) for (const to of UNIT) expect(convertEnergy(input, from, to)).toEqual(exact("0"));
});

it.each(["-1", "-0.5", SMALLEST.replace("0.", "-0."), `-${"9".repeat(30)}`, " -7.2 "])("accepts the negative value %j in every ordered pair", input => {
    for (const from of UNIT) for (const to of UNIT) {
        const result = convertEnergy(input, from, to);
        expect(result.ok && result.text.startsWith("-"), `${from} to ${to}`).toBe(true);
    }
});

it("is sign-symmetric: a negated input gives the negated result with the same rounding", () => {
    for (const input of ["1", "0.5", "2.25", "3600", "123456789.000000001", SMALLEST, LARGEST]) {
        for (const from of UNIT) for (const to of UNIT) {
            const positive = convertEnergy(input, from, to);
            const negative = convertEnergy(`-${input}`, from, to);
            expect(negative, `${input} ${from} to ${to}`).toEqual(positive.ok ? { ok: true, text: `-${positive.text}`, rounded: positive.rounded } : positive);
        }
    }
});

it("accepts an explicit plus sign and outer whitespace", () => {
    expect(convertEnergy("+1", "kwh", "mj")).toEqual(exact("3.6"));
    expect(convertEnergy("  1  ", "kwh", "mj")).toEqual(exact("3.6"));
    expect(convertEnergy("\t-1\n", "kwh", "mj")).toEqual(exact("-3.6"));
});

it("keeps the smallest accepted positive and negative inputs visible in every ordered pair", () => {
    expect(convertEnergy(SMALLEST, "j", "mj")).toEqual(exact(`0.${"0".repeat(29)}1`));
    expect(convertEnergy(SMALLEST, "btu-it", "j")).toEqual(exact("0.00000000000000000000105505585262"));
    expect(convertEnergy(SMALLEST, "j", "kwh")).toEqual(rounded(`0.${"0".repeat(30)}277777777777777778`));
    expect(convertEnergy(`-${SMALLEST}`, "j", "kwh")).toEqual(rounded(`-0.${"0".repeat(30)}277777777777777778`));
    for (const input of [SMALLEST, `-${SMALLEST}`]) {
        for (const from of UNIT) for (const to of UNIT) {
            const result = convertEnergy(input, from, to);
            expect(result.ok && !/^-?0(\.0*)?$/.test(result.text), `${input} ${from} to ${to}`).toBe(true);
        }
    }
});

it("converts the largest accepted positive and negative inputs, never out of range", () => {
    // (10^30 - 10^-24) × 3600000, exact: 37 integer digits, the widest ratio of the family (kWh to J).
    const widest = `35${"9".repeat(35)}.${"9".repeat(17)}64`;
    expect(convertEnergy(LARGEST, "kwh", "j")).toEqual(exact(widest));
    expect(convertEnergy(`-${LARGEST}`, "kwh", "j")).toEqual(exact(`-${widest}`));
    expect(widest.split(".")[0]).toHaveLength(37);
    expect(convertEnergy("9".repeat(30), "j", "j")).toEqual(exact("9".repeat(30)));
    // (10^30 - 1) × 3600000.
    expect(convertEnergy(`-${"9".repeat(30)}`, "kwh", "j")).toEqual(exact(`-35${"9".repeat(28)}6400000`));
    expect(convertEnergy(LARGEST, "kwh", "cal-th")).toEqual(rounded(`860420650095602294${"0".repeat(18)}`));
});

it("cannot reach the result range error with accepted input: the extreme magnitudes stay inside the display bounds", () => {
    // Largest magnitude: kWh to J multiplies by 3.6 × 10^6, so |result| < 3.6 × 10^36 (37 of 48 integer digits).
    // Longest exact fraction: 24 input digits times the 8 fractional digits of the BTU factor, 32 of 100 digits.
    // Smallest rounded magnitude: 10^-24 J to kWh, about 2.8 × 10^-31, shown with 48 of 100 fractional digits.
    for (const input of [LARGEST, `-${LARGEST}`, SMALLEST, `-${SMALLEST}`]) {
        for (const from of UNIT) for (const to of UNIT) {
            const result = convertEnergy(input, from, to);
            expect(result.ok, `${input} ${from} to ${to}`).toBe(true);
            if (!result.ok) continue;
            const [whole, part = ""] = result.text.replace("-", "").split(".");
            expect(whole.length, `${from} to ${to}`).toBeLessThanOrEqual(37);
            expect(part.length, `${from} to ${to}`).toBeLessThanOrEqual(48);
        }
    }
});

it.each([
    ["", "missing-value"],
    ["   ", "missing-value"],
    ["1e3", "invalid-value"],
    ["1,000", "invalid-value"],
    ["1 000", "invalid-value"],
    [".5", "invalid-value"],
    ["5.", "invalid-value"],
    ["-.5", "invalid-value"],
    ["+-1", "invalid-value"],
    ["--1", "invalid-value"],
    ["- 1", "invalid-value"],
    ["−1", "invalid-value"],
    ["NaN", "invalid-value"],
    ["Infinity", "invalid-value"],
    ["-Infinity", "invalid-value"],
    ["0x10", "invalid-value"],
    ["١٢", "invalid-value"],
    ["3.6 MJ", "invalid-value"],
    ["1".repeat(31), "input-out-of-range"],
    [`-${"1".repeat(31)}`, "input-out-of-range"],
    [`0.${"1".repeat(25)}`, "input-out-of-range"],
    [`-0.${"1".repeat(25)}`, "input-out-of-range"],
    ["1".repeat(65), "input-out-of-range"],
    [` ${"1".repeat(30)}${" ".repeat(34)}`, "input-out-of-range"],
])("rejects %j as %s on the value field", (input, code) => {
    expect(convertEnergy(input, "kwh", "mj")).toEqual({ ok: false, code, field: "value" });
});

it("accepts the 30 integer and 24 fractional digit limits and a 64 code unit raw input", () => {
    expect(convertEnergy("1".repeat(30), "kj", "j")).toEqual(exact(`${"1".repeat(30)}000`));
    expect(convertEnergy(`-${"1".repeat(30)}`, "kj", "j")).toEqual(exact(`-${"1".repeat(30)}000`));
    expect(convertEnergy(`0.${"0".repeat(23)}1`, "kj", "j")).toEqual(exact(`0.${"0".repeat(20)}1`));
    expect(convertEnergy(`${" ".repeat(63)}1`, "kwh", "mj")).toEqual(exact("3.6"));
});

it.each(["J", "KWH", "kWh", "cal", "kcal", "Cal", "btu", "BTU", "cal-it", "kcal-it", "btu-th", "btu-mean", "ev", "erg", "therm", "", "__proto__", "toString", "constructor"])("rejects the unknown unit %j", unit => {
    expect(convertEnergy("1", unit as EnergyUnit, "j")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    expect(convertEnergy("1", "j", unit as EnergyUnit)).toEqual({ ok: false, code: "invalid-unit", field: "to" });
    expect(convertEnergy("1", unit as EnergyUnit, unit as EnergyUnit)).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    // Unit validation precedes input validation.
    expect(convertEnergy("abc", "j", unit as EnergyUnit)).toEqual({ ok: false, code: "invalid-unit", field: "to" });
});

it("reports unsupported arithmetic when BigInt is unavailable, after unit and grammar checks", () => {
    vi.stubGlobal("BigInt", undefined);
    expect(convertEnergy("1", "kwh", "mj")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
    expect(convertEnergy("-1", "kwh", "kwh")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
    expect(convertEnergy("1", "cal" as EnergyUnit, "mj")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    expect(convertEnergy("abc", "kwh", "mj")).toEqual({ ok: false, code: "invalid-value", field: "value" });
});

/*
 * Independent oracle: joules per unit written as literal fractions of the published definitions
 * (NIST SP 811, the SI Brochure and NIST Handbook 44), never read from the production module.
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

function joule(unit: EnergyUnit): Fraction {
    switch (unit) {
        case "j": return fraction("1");
        case "kj": return fraction("1000");
        case "mj": return fraction("1000000");
        // One watt for one hour of 3600 seconds.
        case "wh": return times(fraction("1"), fraction("3600"));
        case "kwh": return times(fraction("1000"), fraction("3600"));
        case "cal-th": return fraction("4.184");
        case "kcal-th": return times(fraction("1000"), fraction("4.184"));
        case "btu-it": return fraction("1055.05585262");
    }
}

/** Whether the reduced value has a terminating decimal expansion: its denominator has only the prime factors 2 and 5. */
function terminates(value: Fraction): boolean {
    let a = absolute(value.n);
    let b = absolute(value.d);
    while (b !== int("0")) [a, b] = [b, a % b];
    let rest = absolute(value.d) / a;
    while (rest % int("2") === int("0")) rest /= int("2");
    while (rest % int("5") === int("0")) rest /= int("5");
    return rest === int("1");
}

/** Half of one unit in the 18th significant digit of a rounded result. */
function halfQuantum(text: string): Fraction {
    const digitList = text.replace("-", "").replace(".", "").replace(/^0+/, "");
    const fractionLength = text.split(".")[1]?.length ?? 0;
    const places = 18 - (digitList.length - fractionLength);
    return places >= 0 ? { n: int("1"), d: int(`2${"0".repeat(places)}`) } : { n: int(`5${"0".repeat(-places - 1)}`), d: int("1") };
}

function atMost(value: Fraction, bound: Fraction): boolean {
    return absolute(value.n) * absolute(bound.d) <= absolute(bound.n) * absolute(value.d);
}

function fitsInputGrammar(text: string): boolean {
    const [whole, part = ""] = text.replace("-", "").split(".");
    return whole.length <= 30 && part.length <= 24;
}

it("holds the International Table BTU as 4.1868 J × 453.59237 g × 5/9, distinct from the thermochemical calorie", () => {
    const derived = times(times(fraction("4.1868"), fraction("453.59237")), { n: int("5"), d: int("9") });
    expect(sameValue(derived, fraction("1055.05585262"))).toBe(true);
    expect(sameValue(joule("btu-it"), derived)).toBe(true);
    // The International Table calorie of the derivation is not the thermochemical calorie the tool offers.
    expect(sameValue(fraction("4.1868"), joule("cal-th"))).toBe(false);
});

// Ascending signed inputs, so the monotonicity check can walk the list in order.
const GRID = [`-${"9".repeat(30)}`, "-3600", "-2.25", "-1", "-0.5", `-${SMALLEST}`, "0", SMALLEST, "0.5", "1", "2.25", "3.6", "4.184", "1055.05585262", "3600", "123456789.000000001", "9".repeat(30)];

describe.each(UNIT.flatMap(from => UNIT.map(to => [from, to] as const)))("independent oracle %s to %s", (from, to) => {
    const ratio = over(joule(from), joule(to));

    it("matches exactly when the result ends, otherwise within half of the last shown digit with rounding disclosed", () => {
        for (const input of GRID) {
            const result = convertEnergy(input, from, to);
            expect(result.ok, input).toBe(true);
            if (!result.ok) continue;
            const expected = times(fraction(input), ratio);
            const shown = fraction(result.text);
            expect(result.rounded, `${input} -> ${result.text}`).toBe(!terminates(expected));
            if (result.rounded) expect(atMost(minus(shown, expected), halfQuantum(result.text)), `${input} -> ${result.text}`).toBe(true);
            else expect(sameValue(shown, expected), `${input} -> ${result.text}`).toBe(true);
        }
    });

    it("never decreases as the signed input increases", () => {
        let previous: Fraction | null = null;
        for (const input of GRID) {
            const result = convertEnergy(input, from, to);
            if (!result.ok) throw new Error(input);
            const shown = fraction(result.text);
            if (previous !== null) expect(shown.n * previous.d >= previous.n * shown.d, `${input} -> ${result.text}`).toBe(true);
            previous = shown;
        }
    });

    it("returns to the starting value exactly, or within the propagated display rounding", () => {
        for (const input of GRID) {
            const there = convertEnergy(input, from, to);
            if (!there.ok) throw new Error(input);
            const back = convertEnergy(there.text, to, from);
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
            const forward = there.rounded ? over(halfQuantum(there.text), ratio) : { n: int("0"), d: int("1") };
            const bound = back.rounded ? plus(forward, halfQuantum(back.text)) : forward;
            expect(atMost(difference, bound), `${input} -> ${there.text} -> ${back.text}`).toBe(true);
        }
    });

    it("is the exact rational inverse of the reverse pair", () => {
        const reverse = over(joule(to), joule(from));
        expect(ratio.n * reverse.n).toBe(ratio.d * reverse.d);
    });
});
