import { afterEach, describe, expect, it, vi } from "vitest";
import { convertPressure, PRESSURE_UNIT_LIST, type PressureUnit } from "./pressureConverter";

const UNIT: readonly PressureUnit[] = ["pa", "kpa", "mpa", "bar", "mbar", "atm", "psi", "torr"];
const exact = (text: string) => ({ ok: true, text, rounded: false });
const rounded = (text: string) => ({ ok: true, text, rounded: true });
const negative = { ok: false, code: "negative-value", field: "value" };

afterEach(() => vi.unstubAllGlobals());

it("lists the eight units in order with unambiguous labels and symbols", () => {
    expect(PRESSURE_UNIT_LIST).toEqual([
        { id: "pa", label: "Pascals (Pa)", symbol: "Pa" },
        { id: "kpa", label: "Kilopascals (kPa)", symbol: "kPa" },
        { id: "mpa", label: "Megapascals (MPa)", symbol: "MPa" },
        { id: "bar", label: "Bar (bar)", symbol: "bar" },
        { id: "mbar", label: "Millibar (mbar)", symbol: "mbar" },
        { id: "atm", label: "Standard atmospheres (atm)", symbol: "atm" },
        { id: "psi", label: "Pounds per square inch (psi)", symbol: "psi" },
        { id: "torr", label: "Torr (Torr)", symbol: "Torr" },
    ]);
});

it.each<[string, PressureUnit, PressureUnit, string]>([
    ["1", "bar", "kpa", "100"],
    ["1", "atm", "pa", "101325"],
    ["760", "torr", "atm", "1"],
    ["1", "mpa", "kpa", "1000"],
    ["1", "mbar", "pa", "100"],
    ["100", "kpa", "bar", "1"],
    ["1", "atm", "torr", "760"],
    ["1013.25", "mbar", "atm", "1"],
    ["1", "atm", "kpa", "101.325"],
    ["1", "bar", "mbar", "1000"],
    ["1", "mpa", "bar", "10"],
    ["2.5", "bar", "pa", "250000"],
    ["101325", "pa", "atm", "1"],
])("converts the reference value %s %s to %s exactly", (input, from, to, expected) => {
    expect(convertPressure(input, from, to)).toEqual(exact(expected));
});

it("converts 1 psi to about 6894.75729316836 Pa, rounded once to 18 significant digits", () => {
    // Exact: 0.45359237 × 9.80665 / 0.0254² = 8896443230521/1290320000 = 6894.757293168361336722… Pa.
    // The published anchor 6894.75729316836 is a shorter rounding of the same value; the display keeps 18 digits.
    const result = convertPressure("1", "psi", "pa");
    expect(result).toEqual(rounded("6894.75729316836134"));
    expect(result.ok && result.text.startsWith("6894.75729316836")).toBe(true);
    expect(convertPressure("1", "psi", "kpa")).toEqual(rounded("6.89475729316836134"));
    expect(convertPressure("100", "psi", "kpa")).toEqual(rounded("689.475729316836134"));
});

it("keeps the psi factor exact: 1290320000 psi is exactly 8896443230521 Pa", () => {
    expect(convertPressure("1290320000", "psi", "pa")).toEqual(exact("8896443230521"));
    expect(convertPressure("8896443230521", "pa", "psi")).toEqual(exact("1290320000"));
});

it("keeps Torr exact as 1/760 atm, not the conventional millimetre of mercury", () => {
    expect(convertPressure("760", "torr", "pa")).toEqual(exact("101325"));
    // 101325/760 Pa = 133.3223684210526315789…; the conventional mmHg (133.322387415 Pa) is a different unit.
    expect(convertPressure("1", "torr", "pa")).toEqual(rounded("133.322368421052632"));
});

it("discloses rounding for results that never terminate", () => {
    expect(convertPressure("1", "atm", "psi")).toEqual(rounded("14.6959487755134487"));
    expect(convertPressure("1", "bar", "psi")).toEqual(rounded("14.5037737730209215"));
    expect(convertPressure("1", "kpa", "psi")).toEqual(rounded("0.145037737730209215"));
    expect(convertPressure("1", "pa", "torr")).toEqual(rounded("0.00750061682704169751"));
    expect(convertPressure("1", "mbar", "torr")).toEqual(rounded("0.750061682704169751"));
    expect(convertPressure("1", "torr", "atm")).toEqual(rounded("0.00131578947368421053"));
    expect(convertPressure("1", "psi", "torr")).toEqual(rounded("51.7149325715070774"));
    expect(convertPressure("32", "psi", "bar")).toEqual(rounded("2.20632233381387563"));
    // 0.986923266716012830 is shown without its trailing zero.
    expect(convertPressure("1", "bar", "atm")).toEqual(rounded("0.98692326671601283"));
    expect(convertPressure("30", "psi", "kpa")).toEqual(rounded("206.84271879505084"));
});

it("validates every same-unit conversion", () => {
    for (const unit of UNIT) {
        expect(convertPressure("12.5", unit, unit)).toEqual(exact("12.5"));
        expect(convertPressure("-1", unit, unit)).toEqual(negative);
        expect(convertPressure("", unit, unit)).toEqual({ ok: false, code: "missing-value", field: "value" });
        expect(convertPressure("1e3", unit, unit)).toEqual({ ok: false, code: "invalid-value", field: "value" });
    }
});

it.each(["0", "-0", "+0", "0.000", "-0.0", "-0.000000000000000000000000", "  -0  "])("accepts %j as canonical zero in every ordered pair", input => {
    for (const from of UNIT) for (const to of UNIT) expect(convertPressure(input, from, to)).toEqual(exact("0"));
});

it.each(["-1", "-0.5", "-0.000000000000000000000001", `-${"9".repeat(30)}`, " -14.7 "])("rejects the negative absolute pressure %j", input => {
    for (const from of UNIT) for (const to of UNIT) expect(convertPressure(input, from, to)).toEqual(negative);
});

it("accepts an explicit plus sign and outer whitespace", () => {
    expect(convertPressure("+1", "bar", "kpa")).toEqual(exact("100"));
    expect(convertPressure("  1  ", "bar", "kpa")).toEqual(exact("100"));
    expect(convertPressure("\t1\n", "bar", "kpa")).toEqual(exact("100"));
});

it("keeps the smallest accepted positive input visible in every ordered pair", () => {
    const smallest = "0.000000000000000000000001";
    expect(convertPressure(smallest, "pa", "mpa")).toEqual(exact("0.000000000000000000000000000001"));
    expect(convertPressure(smallest, "torr", "psi")).toEqual(rounded("0.0000000000000000000000000193367747046229588"));
    expect(convertPressure(smallest, "pa", "torr")).toEqual(rounded("0.00000000000000000000000000750061682704169751"));
    for (const from of UNIT) for (const to of UNIT) {
        const result = convertPressure(smallest, from, to);
        expect(result.ok && result.text !== "0" && !/^0(\.0*)?$/.test(result.text), `${from} to ${to}`).toBe(true);
    }
});

it("converts the largest accepted input exactly or with disclosed rounding, never out of range", () => {
    const largest = `${"9".repeat(30)}.${"9".repeat(24)}`;
    // (10^30 - 10^-24) × 10^6, exact.
    expect(convertPressure(largest, "mpa", "pa")).toEqual(exact(`${"9".repeat(36)}.${"9".repeat(18)}`));
    expect(convertPressure("9".repeat(30), "pa", "pa")).toEqual(exact("9".repeat(30)));
    // The widest ratio, MPa to Torr (about 7500.6), stays well inside the 48 displayed integer digits.
    const widest = convertPressure(largest, "mpa", "torr");
    expect(widest.ok && widest.rounded && widest.text.length).toBe(34);
    expect(widest).toEqual(rounded("7500616827041697510000000000000000"));
});

it.each([
    ["", "missing-value"],
    ["   ", "missing-value"],
    ["1e3", "invalid-value"],
    ["1,000", "invalid-value"],
    ["1 000", "invalid-value"],
    [".5", "invalid-value"],
    ["5.", "invalid-value"],
    ["+-1", "invalid-value"],
    ["--1", "invalid-value"],
    ["NaN", "invalid-value"],
    ["Infinity", "invalid-value"],
    ["0x10", "invalid-value"],
    ["١٢", "invalid-value"],
    ["14.7 psi", "invalid-value"],
    ["1".repeat(31), "input-out-of-range"],
    [`0.${"1".repeat(25)}`, "input-out-of-range"],
    ["1".repeat(65), "input-out-of-range"],
    [` ${"1".repeat(30)}${" ".repeat(34)}`, "input-out-of-range"],
])("rejects %j as %s on the value field", (input, code) => {
    expect(convertPressure(input, "psi", "kpa")).toEqual({ ok: false, code, field: "value" });
});

it("accepts the 30 integer and 24 fractional digit limits and a 64 code unit raw input", () => {
    expect(convertPressure("1".repeat(30), "kpa", "pa")).toEqual(exact(`${"1".repeat(30)}000`));
    expect(convertPressure(`0.${"0".repeat(23)}1`, "kpa", "pa")).toEqual(exact(`0.${"0".repeat(20)}1`));
    expect(convertPressure(`${" ".repeat(63)}1`, "bar", "kpa")).toEqual(exact("100"));
});

it.each(["Pa", "PSI", "mmhg", "mmHg", "inhg", "kgf-cm2", "at", "", "__proto__", "toString", "constructor"])("rejects the unknown unit %j", unit => {
    expect(convertPressure("1", unit as PressureUnit, "pa")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    expect(convertPressure("1", "pa", unit as PressureUnit)).toEqual({ ok: false, code: "invalid-unit", field: "to" });
    expect(convertPressure("1", unit as PressureUnit, unit as PressureUnit)).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    // Unit validation precedes input validation.
    expect(convertPressure("-1", "pa", unit as PressureUnit)).toEqual({ ok: false, code: "invalid-unit", field: "to" });
});

it("reports unsupported arithmetic when BigInt is unavailable, after unit and grammar checks", () => {
    vi.stubGlobal("BigInt", undefined);
    expect(convertPressure("1", "psi", "kpa")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
    expect(convertPressure("1", "psi", "psi")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
    expect(convertPressure("1", "mmhg" as PressureUnit, "kpa")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    expect(convertPressure("abc", "psi", "kpa")).toEqual({ ok: false, code: "invalid-value", field: "value" });
});

/*
 * Independent oracle: pascals per unit written as literal fractions of the published definitions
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

function pascal(unit: PressureUnit): Fraction {
    switch (unit) {
        case "pa": return fraction("1");
        case "kpa": return fraction("1000");
        case "mpa": return fraction("1000000");
        case "bar": return fraction("100000");
        case "mbar": return fraction("100");
        case "atm": return fraction("101325");
        case "torr": return over(fraction("101325"), fraction("760"));
        // Pound-force per square inch: 0.45359237 kg × 9.80665 m/s² over (0.0254 m)².
        case "psi": return over(times(fraction("0.45359237"), fraction("9.80665")), times(fraction("0.0254"), fraction("0.0254")));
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
    const [whole, part = ""] = text.split(".");
    return whole.length <= 30 && part.length <= 24;
}

it("holds the published psi anchor 6894.75729316836 as a rounding of the exact factor", () => {
    const psi = pascal("psi");
    expect(sameValue(psi, { n: int("8896443230521"), d: int("1290320000") })).toBe(true);
    // |exact - 6894.75729316836| < 0.5 × 10^-11, so the anchor is the exact value rounded to 15 significant digits.
    expect(atMost(minus(psi, fraction("6894.75729316836")), { n: int("1"), d: int("200000000000") })).toBe(true);
});

const GRID = ["0", "0.000000000000000000000001", "0.5", "1", "2.25", "14.7", "100", "760", "101325", "123456789.000000001", "9".repeat(30)];

describe.each(UNIT.flatMap(from => UNIT.map(to => [from, to] as const)))("independent oracle %s to %s", (from, to) => {
    const ratio = over(pascal(from), pascal(to));

    it("matches exactly when the result ends, otherwise within half of the last shown digit with rounding disclosed", () => {
        for (const input of GRID) {
            const result = convertPressure(input, from, to);
            expect(result.ok, input).toBe(true);
            if (!result.ok) continue;
            const expected = times(fraction(input), ratio);
            const shown = fraction(result.text);
            // The arithmetic result and its display are different things: only a terminating value is shown exactly.
            expect(result.rounded, `${input} -> ${result.text}`).toBe(!terminates(expected));
            if (result.rounded) expect(atMost(minus(shown, expected), halfQuantum(result.text)), `${input} -> ${result.text}`).toBe(true);
            else expect(sameValue(shown, expected), `${input} -> ${result.text}`).toBe(true);
        }
    });

    it("never decreases as the input increases", () => {
        let previous: Fraction | null = null;
        for (const input of GRID) {
            const result = convertPressure(input, from, to);
            if (!result.ok) throw new Error(input);
            const shown = fraction(result.text);
            if (previous !== null) expect(shown.n * previous.d >= previous.n * shown.d, `${input} -> ${result.text}`).toBe(true);
            previous = shown;
        }
    });

    it("returns to the starting value exactly, or within the propagated display rounding", () => {
        for (const input of GRID) {
            const there = convertPressure(input, from, to);
            if (!there.ok) throw new Error(input);
            const back = convertPressure(there.text, to, from);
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
        const reverse = over(pascal(to), pascal(from));
        expect(ratio.n * reverse.n).toBe(ratio.d * reverse.d);
    });
});
