import { afterEach, describe, expect, it, vi } from "vitest";
import { AREA_UNIT_LIST, convertArea, type AreaUnit } from "./areaConverter";

const UNIT: readonly AreaUnit[] = ["mm2", "cm2", "m2", "km2", "ha", "in2", "ft2", "yd2", "acre", "mi2"];
const exact = (text: string) => ({ ok: true, text, rounded: false });
const rounded = (text: string) => ({ ok: true, text, rounded: true });
const negative = { ok: false, code: "negative-value", field: "value" };

afterEach(() => vi.unstubAllGlobals());

it("lists the ten units in order with unambiguous labels and symbols", () => {
    expect(AREA_UNIT_LIST).toEqual([
        { id: "mm2", label: "Square millimetres (mm²)", symbol: "mm²" },
        { id: "cm2", label: "Square centimetres (cm²)", symbol: "cm²" },
        { id: "m2", label: "Square metres (m²)", symbol: "m²" },
        { id: "km2", label: "Square kilometres (km²)", symbol: "km²" },
        { id: "ha", label: "Hectares (ha)", symbol: "ha" },
        { id: "in2", label: "Square inches (in²)", symbol: "in²" },
        { id: "ft2", label: "Square feet (ft²)", symbol: "ft²" },
        { id: "yd2", label: "Square yards (yd²)", symbol: "yd²" },
        { id: "acre", label: "International acres (ac)", symbol: "ac" },
        { id: "mi2", label: "Square miles (mi²)", symbol: "mi²" },
    ]);
    expect(new Set(AREA_UNIT_LIST.map(one => one.symbol)).size).toBe(10);
});

it.each<[string, AreaUnit, AreaUnit, string]>([
    ["1", "m2", "mm2", "1000000"],
    ["1", "m2", "cm2", "10000"],
    ["1", "km2", "m2", "1000000"],
    ["1", "ha", "m2", "10000"],
    ["1", "km2", "ha", "100"],
    ["1", "ft2", "in2", "144"],
    ["1", "in2", "m2", "0.00064516"],
    ["1", "ft2", "m2", "0.09290304"],
    ["1", "yd2", "ft2", "9"],
    ["1", "yd2", "m2", "0.83612736"],
    ["1", "acre", "ft2", "43560"],
    ["1", "acre", "m2", "4046.8564224"],
    ["1", "acre", "yd2", "4840"],
    ["1", "mi2", "m2", "2589988.110336"],
    ["1", "mi2", "acre", "640"],
    ["1", "mi2", "ft2", "27878400"],
    ["0.09290304", "m2", "ft2", "1"],
    ["4046.8564224", "m2", "acre", "1"],
])("converts the reference value %s %s to %s", (input, from, to, expected) => {
    expect(convertArea(input, from, to)).toEqual(exact(expected));
});

it("squares the defining length instead of reusing the linear factor", () => {
    // A linear factor would give 1000 mm and 3.280839895013123... ft per metre.
    expect(convertArea("1", "m2", "mm2")).toEqual(exact("1000000"));
    expect(convertArea("1", "m2", "ft2")).toEqual(rounded("10.7639104167097223"));
});

it("discloses rounding for results that never terminate", () => {
    expect(convertArea("1", "m2", "acre")).toEqual(rounded("0.000247105381467165342"));
    expect(convertArea("1", "ha", "acre")).toEqual(rounded("2.47105381467165342"));
    expect(convertArea("1", "km2", "mi2")).toEqual(rounded("0.386102158542445847"));
});

it("validates every same-unit conversion", () => {
    for (const unit of UNIT) {
        expect(convertArea("12.5", unit, unit)).toEqual(exact("12.5"));
        expect(convertArea("-1", unit, unit)).toEqual(negative);
    }
});

it.each(["0", "-0", "+0", "0.000", "-0.0", "-0.000000000000000000000000"])("accepts %s as canonical zero in every ordered pair", input => {
    for (const from of UNIT) for (const to of UNIT) expect(convertArea(input, from, to)).toEqual(exact("0"));
});

it.each(["-1", "-0.5", "-0.000000000000000000000001", `-${"9".repeat(30)}`])("rejects the negative area %s", input => {
    for (const from of UNIT) for (const to of UNIT) expect(convertArea(input, from, to)).toEqual(negative);
});

it("keeps the smallest accepted positive input visible", () => {
    const smallest = "0.000000000000000000000001";
    expect(convertArea(smallest, "mm2", "km2")).toEqual(exact(`0.${"0".repeat(35)}1`));
    expect(convertArea(smallest, "mm2", "mi2")).toEqual(rounded("0.000000000000000000000000000000000000386102158542445847"));
});

it("converts the largest accepted input exactly", () => {
    const largest = "9".repeat(30);
    expect(convertArea(largest, "mi2", "mm2")).toEqual(exact("2589988110335999999999999999997410011889664"));
    expect(convertArea(`${largest}.${"9".repeat(24)}`, "ha", "ha")).toEqual(exact(`${largest}.${"9".repeat(24)}`));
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
])("rejects %j as %s on the value field", (input, code) => {
    expect(convertArea(input, "m2", "ft2")).toEqual({ ok: false, code, field: "value" });
});

it.each(["m", "ft", "sq-ft", "M2", "us-survey-acre", "survey-ft2", "", "__proto__", "toString"])("rejects the unknown unit %j", unit => {
    expect(convertArea("1", unit as AreaUnit, "m2")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    expect(convertArea("1", "m2", unit as AreaUnit)).toEqual({ ok: false, code: "invalid-unit", field: "to" });
    expect(convertArea("1", unit as AreaUnit, unit as AreaUnit)).toEqual({ ok: false, code: "invalid-unit", field: "from" });
});

it("reports unsupported arithmetic when BigInt is unavailable", () => {
    vi.stubGlobal("BigInt", undefined);
    expect(convertArea("1", "m2", "ft2")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
});

/*
 * Independent oracle: square metres per unit, written as published decimal values
 * (NIST SP 811 and Handbook 44), not from the production squaring.
 */
const SQUARE_METRE: Record<AreaUnit, string> = {
    "mm2": "0.000001",
    "cm2": "0.0001",
    "m2": "1",
    "km2": "1000000",
    "ha": "10000",
    "in2": "0.00064516",
    "ft2": "0.09290304",
    "yd2": "0.83612736",
    "acre": "4046.8564224",
    "mi2": "2589988.110336",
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

const GRID = ["0", "0.000000000000000000000001", "0.5", "1", "2.25", "0.09290304", "4046.8564224", "640", "1000", "123456789.000000001", "9".repeat(30)];

describe.each(UNIT.flatMap(from => UNIT.map(to => [from, to] as const)))("independent oracle %s to %s", (from, to) => {
    const ratio = over(fraction(SQUARE_METRE[from]), fraction(SQUARE_METRE[to]));

    it("matches exactly, or within half of the last shown digit when rounded", () => {
        for (const input of GRID) {
            const result = convertArea(input, from, to);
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
            const there = convertArea(input, from, to);
            if (!there.ok) throw new Error(input);
            const back = convertArea(there.text, to, from);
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
});
