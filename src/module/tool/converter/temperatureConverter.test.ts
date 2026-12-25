import { afterEach, describe, expect, it, vi } from "vitest";
import { convertTemperature, TEMPERATURE_UNIT_LIST, type TemperatureUnit } from "./temperatureConverter";

const UNIT: readonly TemperatureUnit[] = ["c", "f", "k"];
const exact = (text: string) => ({ ok: true, text, rounded: false });
const belowZero = { ok: false, code: "below-absolute-zero", field: "value" };

afterEach(() => vi.unstubAllGlobals());

it("lists the units in order with their labels and symbols", () => {
    expect(TEMPERATURE_UNIT_LIST).toEqual([
        { id: "c", label: "Celsius (°C)", symbol: "°C" },
        { id: "f", label: "Fahrenheit (°F)", symbol: "°F" },
        { id: "k", label: "Kelvin (K)", symbol: "K" },
    ]);
});

it.each<[string, TemperatureUnit, TemperatureUnit, string]>([
    ["0", "c", "f", "32"],
    ["0", "c", "k", "273.15"],
    ["100", "c", "f", "212"],
    ["100", "c", "k", "373.15"],
    ["-40", "c", "f", "-40"],
    ["-40", "f", "c", "-40"],
    ["32", "f", "c", "0"],
    ["212", "f", "c", "100"],
    ["-273.15", "c", "k", "0"],
    ["-273.15", "c", "f", "-459.67"],
    ["-459.67", "f", "k", "0"],
    ["-459.67", "f", "c", "-273.15"],
    ["0", "k", "c", "-273.15"],
    ["0", "k", "f", "-459.67"],
    ["273.15", "k", "c", "0"],
    ["273.15", "k", "f", "32"],
])("converts the reference value %s %s to %s", (input, from, to, expected) => {
    expect(convertTemperature(input, from, to)).toEqual(exact(expected));
});

// One physical temperature, 25 °C = 77 °F = 298.15 K, read through all nine ordered pairs.
const SAME_TEMPERATURE: Record<TemperatureUnit, string> = { c: "25", f: "77", k: "298.15" };

it.each(UNIT.flatMap(from => UNIT.map(to => [from, to] as const)))("converts the ordered pair %s to %s", (from, to) => {
    expect(convertTemperature(SAME_TEMPERATURE[from], from, to)).toEqual(exact(SAME_TEMPERATURE[to]));
});

it("discloses rounding for a result that never terminates", () => {
    expect(convertTemperature("1", "f", "c")).toEqual({ ok: true, text: "-17.2222222222222222", rounded: true });
    expect(convertTemperature("0", "f", "k")).toEqual({ ok: true, text: "255.372222222222222", rounded: true });
});

describe.each<[TemperatureUnit, string, string, string]>([
    ["c", "-273.15", "-273.150000000000000000000001", "-273.149999999999999999999999"],
    ["f", "-459.67", "-459.670000000000000000000001", "-459.669999999999999999999999"],
    ["k", "0", "-0.000000000000000000000001", "0.000000000000000000000001"],
])("absolute zero for %s input", (from, floor, below, above) => {
    it.each(UNIT)("accepts the floor and the value just above it, and rejects just below, converting to %s", to => {
        expect(convertTemperature(floor, from, to).ok).toBe(true);
        expect(convertTemperature(above, from, to).ok).toBe(true);
        expect(convertTemperature(below, from, to)).toEqual(belowZero);
    });

    it("validates a same-unit conversion too", () => {
        expect(convertTemperature(floor, from, from)).toEqual(exact(floor));
        expect(convertTemperature(above, from, from)).toEqual(exact(above));
        expect(convertTemperature(below, from, from)).toEqual(belowZero);
        expect(convertTemperature("-1000", from, from)).toEqual(belowZero);
    });
});

it("keeps one part in 10^24 above absolute zero visible after conversion", () => {
    expect(convertTemperature("-273.149999999999999999999999", "c", "k")).toEqual(exact("0.000000000000000000000001"));
    expect(convertTemperature("0.000000000000000000000001", "k", "c")).toEqual(exact("-273.149999999999999999999999"));
});

it("converts very large and very precise values exactly", () => {
    const largest = "9".repeat(30);
    expect(convertTemperature(largest, "c", "k")).toEqual(exact(`1${"0".repeat(27)}272.15`));
    expect(convertTemperature(largest, "k", "k")).toEqual(exact(largest));
    // (10^30 - 1) × 9/5 + 32 = 1.8 × 10^30 + 30.2
    expect(convertTemperature(largest, "c", "f")).toEqual(exact(`18${"0".repeat(27)}30.2`));
    expect(convertTemperature("0.123456789012345678901234", "c", "c")).toEqual(exact("0.123456789012345678901234"));
});

it.each(["0", "-0", "+0", "0.000", "-0.0"])("normalizes %s in Celsius", input => {
    expect(convertTemperature(input, "c", "c")).toEqual(exact("0"));
    expect(convertTemperature(input, "k", "k")).toEqual(exact("0"));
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
    ["1".repeat(31), "input-out-of-range"],
    [`0.${"1".repeat(25)}`, "input-out-of-range"],
    ["1".repeat(65), "input-out-of-range"],
])("rejects %j as %s on the value field", (input, code) => {
    expect(convertTemperature(input, "c", "f")).toEqual({ ok: false, code, field: "value" });
});

it.each(["r", "C", "K", "", "celsius", "__proto__", "toString"])("rejects the unknown unit %j", unit => {
    expect(convertTemperature("1", unit as TemperatureUnit, "c")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    expect(convertTemperature("1", "c", unit as TemperatureUnit)).toEqual({ ok: false, code: "invalid-unit", field: "to" });
    expect(convertTemperature("1", unit as TemperatureUnit, unit as TemperatureUnit)).toEqual({ ok: false, code: "invalid-unit", field: "from" });
});

it("reports unsupported arithmetic when BigInt is unavailable", () => {
    vi.stubGlobal("BigInt", undefined);
    expect(convertTemperature("1", "c", "f")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
});

/*
 * Independent oracle: its own fractions and the freezing-point form of the relationships
 * (F = C × 9/5 + 32, K = C + 273.15), which shares no constant with the production -459.67 offset.
 */
interface Fraction { n: bigint; d: bigint }
const int = (text: string) => BigInt(text);
const fraction = (text: string): Fraction => {
    const negative = text.startsWith("-");
    const [whole, part = ""] = text.replace(/^-/, "").split(".");
    const magnitude = int(whole + part);
    return { n: negative ? -magnitude : magnitude, d: int(`1${"0".repeat(part.length)}`) };
};
const plus = (a: Fraction, b: Fraction): Fraction => ({ n: a.n * b.d + b.n * a.d, d: a.d * b.d });
const minus = (a: Fraction, b: Fraction): Fraction => plus(a, { n: -b.n, d: b.d });
const times = (a: Fraction, n: string, d: string): Fraction => ({ n: a.n * int(n), d: a.d * int(d) });
const toCelsius: Record<TemperatureUnit, (value: Fraction) => Fraction> = {
    c: value => value,
    f: value => times(minus(value, fraction("32")), "5", "9"),
    k: value => minus(value, fraction("273.15")),
};
const fromCelsius: Record<TemperatureUnit, (value: Fraction) => Fraction> = {
    c: value => value,
    f: value => plus(times(value, "9", "5"), fraction("32")),
    k: value => plus(value, fraction("273.15")),
};
const absolute = (value: bigint) => (value < int("0") ? -value : value);

/** Half of one unit in the 18th significant digit of a rounded result. */
function halfQuantum(text: string): Fraction {
    const digitList = text.replace("-", "").replace(".", "").replace(/^0+/, "");
    const fractionLength = text.split(".")[1]?.length ?? 0;
    // Position of the 18th significant digit, counted in decimal places (negative means left of the point).
    // Trailing zeros removed from the display shorten digitList and fractionLength equally.
    const places = 18 - (digitList.length - fractionLength);
    return places >= 0 ? { n: int("1"), d: int(`2${"0".repeat(places)}`) } : { n: int(`5${"0".repeat(-places - 1)}`), d: int("1") };
}

function atMost(value: Fraction, bound: Fraction): boolean {
    return absolute(value.n) * bound.d <= bound.n * absolute(value.d);
}

/** Size of one degree of each unit relative to a kelvin step, as [numerator, denominator]. */
const DEGREE_PER_KELVIN: Record<TemperatureUnit, [string, string]> = { c: ["1", "1"], f: ["9", "5"], k: ["1", "1"] };

const GRID: Record<TemperatureUnit, string[]> = {
    c: ["-273.15", "-100.5", "-40", "-17.78", "0", "0.01", "36.6", "100", "5505", "123456789.000000001"],
    f: ["-459.67", "-100.5", "-40", "0", "1", "32", "98.6", "212", "9941", "123456789.000000001"],
    k: ["0", "0.001", "1", "233.15", "255.37", "273.15", "310.15", "373.15", "5778", "123456789.000000001"],
};

describe.each(UNIT.flatMap(from => UNIT.map(to => [from, to] as const)))("independent oracle %s to %s", (from, to) => {
    it("matches exactly, or within half of the last shown digit when rounded", () => {
        for (const input of GRID[from]) {
            const result = convertTemperature(input, from, to);
            const expected = fromCelsius[to](toCelsius[from](fraction(input)));
            expect(result.ok).toBe(true);
            if (!result.ok) continue;
            const shown = fraction(result.text);
            if (result.rounded) expect(atMost(minus(shown, expected), halfQuantum(result.text)), `${input} -> ${result.text}`).toBe(true);
            else expect(shown.n * expected.d, `${input} -> ${result.text}`).toBe(expected.n * shown.d);
        }
    });

    it("returns to the starting value when converted back", () => {
        for (const input of GRID[from]) {
            const there = convertTemperature(input, from, to);
            expect(there.ok).toBe(true);
            if (!there.ok) continue;
            const back = convertTemperature(there.text, to, from);
            expect(back.ok, `${input} -> ${there.text}`).toBe(true);
            if (!back.ok) continue;
            const difference = minus(fraction(back.text), fraction(input));
            if (there.rounded) {
                // The forward rounding error scaled by the inverse slope, plus the return rounding if any.
                const [fromStep, fromBase] = DEGREE_PER_KELVIN[from];
                const [toStep, toBase] = DEGREE_PER_KELVIN[to];
                const forward = times(times(halfQuantum(there.text), fromStep, fromBase), toBase, toStep);
                const bound = back.rounded ? plus(forward, halfQuantum(back.text)) : forward;
                expect(atMost(difference, bound), `${input} -> ${there.text} -> ${back.text}`).toBe(true);
            } else {
                expect(difference.n).toBe(int("0"));
            }
        }
    });
});
