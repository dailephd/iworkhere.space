import { afterEach, describe, expect, it, vi } from "vitest";
import { convertSpeed, SPEED_UNIT_LIST, type SpeedUnit } from "./speedConverter";

const UNIT: readonly SpeedUnit[] = ["m-s", "km-h", "mph", "ft-s", "knot"];
const exact = (text: string) => ({ ok: true, text, rounded: false });
const rounded = (text: string) => ({ ok: true, text, rounded: true });
const negative = { ok: false, code: "negative-value", field: "value" };

afterEach(() => vi.unstubAllGlobals());

it("lists the five units in order with unambiguous labels and symbols", () => {
    expect(SPEED_UNIT_LIST).toEqual([
        { id: "m-s", label: "Metres per second (m/s)", symbol: "m/s" },
        { id: "km-h", label: "Kilometres per hour (km/h)", symbol: "km/h" },
        { id: "mph", label: "Miles per hour (mph)", symbol: "mph" },
        { id: "ft-s", label: "Feet per second (ft/s)", symbol: "ft/s" },
        { id: "knot", label: "Knots (kn)", symbol: "kn" },
    ]);
});

it.each<[string, SpeedUnit, SpeedUnit, string]>([
    ["1", "m-s", "km-h", "3.6"],
    ["1", "mph", "m-s", "0.44704"],
    ["1", "mph", "km-h", "1.609344"],
    ["1", "knot", "km-h", "1.852"],
    ["1", "ft-s", "m-s", "0.3048"],
    ["1", "ft-s", "km-h", "1.09728"],
    ["60", "mph", "km-h", "96.56064"],
    ["3.6", "km-h", "m-s", "1"],
    ["0.44704", "m-s", "mph", "1"],
    ["1.852", "km-h", "knot", "1"],
    ["1.09728", "km-h", "ft-s", "1"],
    ["96.56064", "km-h", "mph", "60"],
    ["15", "mph", "ft-s", "22"],
])("converts the reference value %s %s to %s", (input, from, to, expected) => {
    expect(convertSpeed(input, from, to)).toEqual(exact(expected));
});

it("rounds 100 km/h to mph once, to 18 significant digits", () => {
    // Exact: 100 / 1.609344 = 62.137119223733396961743… The first 18 digits truncated are
    // 62.1371192237333969; rounded half away from zero they are 62.1371192237333970, shown without the
    // trailing zero as the formatting contract requires.
    expect(convertSpeed("100", "km-h", "mph")).toEqual(rounded("62.137119223733397"));
});

it("holds 1 knot as exactly 463/900 m/s before rounding", () => {
    expect(convertSpeed("1", "knot", "m-s")).toEqual(rounded("0.514444444444444444"));
    // 900 knots is exactly 463 m/s, so no rounding has entered the factor.
    expect(convertSpeed("900", "knot", "m-s")).toEqual(exact("463"));
    expect(convertSpeed("463", "m-s", "knot")).toEqual(exact("900"));
});

it("discloses rounding for results that never terminate", () => {
    expect(convertSpeed("1", "m-s", "mph")).toEqual(rounded("2.23693629205440229"));
    expect(convertSpeed("1", "knot", "mph")).toEqual(rounded("1.15077944802354251"));
    expect(convertSpeed("1", "m-s", "ft-s")).toEqual(rounded("3.28083989501312336"));
    expect(convertSpeed("1", "km-h", "knot")).toEqual(rounded("0.539956803455723542"));
    expect(convertSpeed("1", "km-h", "m-s")).toEqual(rounded("0.277777777777777778"));
});

it("validates every same-unit conversion", () => {
    for (const unit of UNIT) {
        expect(convertSpeed("12.5", unit, unit)).toEqual(exact("12.5"));
        expect(convertSpeed("-1", unit, unit)).toEqual(negative);
    }
});

it.each(["0", "-0", "+0", "0.000", "-0.0", "-0.000000000000000000000000"])("accepts %s as canonical zero in every ordered pair", input => {
    for (const from of UNIT) for (const to of UNIT) expect(convertSpeed(input, from, to)).toEqual(exact("0"));
});

it.each(["-1", "-0.5", "-0.000000000000000000000001", `-${"9".repeat(30)}`])("rejects the negative speed %s", input => {
    for (const from of UNIT) for (const to of UNIT) expect(convertSpeed(input, from, to)).toEqual(negative);
});

it("keeps the smallest accepted positive input visible in every ordered pair", () => {
    const smallest = "0.000000000000000000000001";
    expect(convertSpeed(smallest, "m-s", "km-h")).toEqual(exact("0.0000000000000000000000036"));
    expect(convertSpeed(smallest, "km-h", "knot")).toEqual(rounded("0.000000000000000000000000539956803455723542"));
    for (const from of UNIT) for (const to of UNIT) {
        const result = convertSpeed(smallest, from, to);
        expect(result.ok && result.text !== "0", `${from} to ${to}`).toBe(true);
    }
});

it("converts the largest accepted input exactly", () => {
    const largest = `${"9".repeat(30)}.${"9".repeat(24)}`;
    // (10^30 - 10^-24) × 3.6, exact.
    expect(convertSpeed(largest, "m-s", "km-h")).toEqual(exact("3599999999999999999999999999999.9999999999999999999999964"));
    expect(convertSpeed("9".repeat(30), "km-h", "km-h")).toEqual(exact("9".repeat(30)));
});

it.each([
    ["", "missing-value"],
    ["   ", "missing-value"],
    ["1e3", "invalid-value"],
    ["1,000", "invalid-value"],
    [".5", "invalid-value"],
    ["5.", "invalid-value"],
    ["NaN", "invalid-value"],
    ["Infinity", "invalid-value"],
    ["0x10", "invalid-value"],
    ["١٢", "invalid-value"],
    ["1".repeat(31), "input-out-of-range"],
    [`0.${"1".repeat(25)}`, "input-out-of-range"],
    ["1".repeat(65), "input-out-of-range"],
])("rejects %j as %s on the value field", (input, code) => {
    expect(convertSpeed(input, "km-h", "mph")).toEqual({ ok: false, code, field: "value" });
});

it.each(["kmh", "km/h", "KM-H", "mach", "kph", "m/s", "", "__proto__", "toString"])("rejects the unknown unit %j", unit => {
    expect(convertSpeed("1", unit as SpeedUnit, "m-s")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    expect(convertSpeed("1", "m-s", unit as SpeedUnit)).toEqual({ ok: false, code: "invalid-unit", field: "to" });
    expect(convertSpeed("1", unit as SpeedUnit, unit as SpeedUnit)).toEqual({ ok: false, code: "invalid-unit", field: "from" });
});

it("reports unsupported arithmetic when BigInt is unavailable", () => {
    vi.stubGlobal("BigInt", undefined);
    expect(convertSpeed("1", "km-h", "mph")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
});

/*
 * Independent oracle: kilometres per hour per unit, written as published decimal values
 * (NIST SP 811 and Handbook 44), on a different base from the production metre-per-second factors.
 */
const KILOMETRE_PER_HOUR: Record<SpeedUnit, string> = {
    "m-s": "3.6",
    "km-h": "1",
    "mph": "1.609344",
    "ft-s": "1.09728",
    "knot": "1.852",
};

interface Fraction { n: bigint; d: bigint }
const int = (text: string) => BigInt(text);
const fraction = (text: string): Fraction => {
    const negativeSign = text.startsWith("-");
    const [whole, part = ""] = text.replace(/^-/, "").split(".");
    const magnitude = int(whole + part);
    return { n: negativeSign ? -magnitude : magnitude, d: int(`1${"0".repeat(part.length)}`) };
};
const times = (a: Fraction, b: Fraction): Fraction => ({ n: a.n * b.n, d: a.d * b.d });
const over = (a: Fraction, b: Fraction): Fraction => ({ n: a.n * b.d, d: a.d * b.n });
const plus = (a: Fraction, b: Fraction): Fraction => ({ n: a.n * b.d + b.n * a.d, d: a.d * b.d });
const minus = (a: Fraction, b: Fraction): Fraction => plus(a, { n: -b.n, d: b.d });
const absolute = (value: bigint) => (value < int("0") ? -value : value);

it("holds the published 100 km/h digits as a truncation of the exact value", () => {
    const value = over(fraction("100"), fraction(KILOMETRE_PER_HOUR.mph));
    // 62.1371192237333969 <= exact < 62.1371192237333970
    const low = fraction("62.1371192237333969");
    const high = fraction("62.137119223733397");
    expect(value.n * low.d >= low.n * value.d).toBe(true);
    expect(value.n * high.d < high.n * value.d).toBe(true);
});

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

const GRID = ["0", "0.000000000000000000000001", "0.5", "1", "2.25", "3.6", "60", "100", "1852", "123456789.000000001", "9".repeat(30)];

describe.each(UNIT.flatMap(from => UNIT.map(to => [from, to] as const)))("independent oracle %s to %s", (from, to) => {
    const ratio = over(fraction(KILOMETRE_PER_HOUR[from]), fraction(KILOMETRE_PER_HOUR[to]));

    it("matches exactly, or within half of the last shown digit when rounded", () => {
        for (const input of GRID) {
            const result = convertSpeed(input, from, to);
            expect(result.ok, input).toBe(true);
            if (!result.ok) continue;
            const expected = times(fraction(input), ratio);
            const shown = fraction(result.text);
            if (result.rounded) expect(atMost(minus(shown, expected), halfQuantum(result.text)), `${input} -> ${result.text}`).toBe(true);
            else expect(shown.n * expected.d, `${input} -> ${result.text}`).toBe(expected.n * shown.d);
        }
    });

    it("returns to the starting value exactly, or within the propagated display rounding", () => {
        for (const input of GRID) {
            const there = convertSpeed(input, from, to);
            if (!there.ok) throw new Error(input);
            const back = convertSpeed(there.text, to, from);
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

    it("is the exact rational inverse of the reverse pair before display", () => {
        const reverse = over(fraction(KILOMETRE_PER_HOUR[to]), fraction(KILOMETRE_PER_HOUR[from]));
        expect(ratio.n * reverse.n).toBe(ratio.d * reverse.d);
        // An exactly representable forward result converts back to the identical input.
        for (const input of ["1", "3.6", "60"]) {
            const there = convertSpeed(input, from, to);
            if (!there.ok || there.rounded || !fitsInputGrammar(there.text)) continue;
            const back = convertSpeed(there.text, to, from);
            expect(back.ok && !back.rounded && fraction(back.text).n * fraction(input).d).toBe(fraction(input).n * fraction(back.ok ? back.text : "0").d);
        }
    });
});
