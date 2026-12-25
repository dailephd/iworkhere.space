import { afterEach, describe, expect, it, vi } from "vitest";
import { convertVolume, VOLUME_UNIT_LIST, type VolumeUnit } from "./volumeConverter";

const UNIT: readonly VolumeUnit[] = ["ml", "l", "m3", "cm3", "us-fl-oz", "us-pt", "us-qt", "us-gal", "imp-fl-oz", "imp-pt", "imp-qt", "imp-gal"];
const exact = (text: string) => ({ ok: true, text, rounded: false });
const rounded = (text: string) => ({ ok: true, text, rounded: true });
const negative = { ok: false, code: "negative-value", field: "value" };

afterEach(() => vi.unstubAllGlobals());

it("lists the twelve units in order with unambiguous labels and symbols", () => {
    expect(VOLUME_UNIT_LIST).toEqual([
        { id: "ml", label: "Millilitres (mL)", symbol: "mL" },
        { id: "l", label: "Litres (L)", symbol: "L" },
        { id: "m3", label: "Cubic metres (m³)", symbol: "m³" },
        { id: "cm3", label: "Cubic centimetres (cm³)", symbol: "cm³" },
        { id: "us-fl-oz", label: "US fluid ounces (US fl oz)", symbol: "US fl oz" },
        { id: "us-pt", label: "US liquid pints (US liquid pt)", symbol: "US liquid pt" },
        { id: "us-qt", label: "US liquid quarts (US liquid qt)", symbol: "US liquid qt" },
        { id: "us-gal", label: "US liquid gallons (US liquid gal)", symbol: "US liquid gal" },
        { id: "imp-fl-oz", label: "Imperial fluid ounces (imp fl oz)", symbol: "imp fl oz" },
        { id: "imp-pt", label: "Imperial pints (imp pt)", symbol: "imp pt" },
        { id: "imp-qt", label: "Imperial quarts (imp qt)", symbol: "imp qt" },
        { id: "imp-gal", label: "Imperial gallons (imp gal)", symbol: "imp gal" },
    ]);
    // Every customary unit names its measurement system in both its label and its copied symbol.
    for (const definition of VOLUME_UNIT_LIST.filter(one => one.id.startsWith("us-") || one.id.startsWith("imp-"))) {
        const system = definition.id.startsWith("us-") ? /^US / : /^Imperial |^imp /;
        expect(definition.label, definition.id).toMatch(/^US |^Imperial /);
        expect(definition.symbol, definition.id).toMatch(system);
    }
    expect(new Set(VOLUME_UNIT_LIST.map(one => one.symbol)).size).toBe(12);
});

it.each<[string, VolumeUnit, VolumeUnit, string]>([
    ["1", "l", "ml", "1000"],
    ["1", "cm3", "ml", "1"],
    ["1", "m3", "l", "1000"],
    ["1", "us-gal", "l", "3.785411784"],
    ["1", "us-fl-oz", "ml", "29.5735295625"],
    ["1", "us-pt", "ml", "473.176473"],
    ["1", "us-qt", "l", "0.946352946"],
    ["1", "imp-gal", "l", "4.54609"],
    ["1", "imp-fl-oz", "ml", "28.4130625"],
    ["1", "imp-pt", "ml", "568.26125"],
    ["1", "imp-qt", "l", "1.1365225"],
    ["1", "us-gal", "us-fl-oz", "128"],
    ["1", "imp-gal", "imp-fl-oz", "160"],
    ["1", "us-gal", "us-pt", "8"],
    ["1", "imp-gal", "imp-pt", "8"],
    ["1", "us-gal", "us-qt", "4"],
    ["1", "imp-gal", "imp-qt", "4"],
    ["1", "us-qt", "us-pt", "2"],
    ["1", "imp-pt", "imp-fl-oz", "20"],
    ["1", "us-pt", "us-fl-oz", "16"],
    ["3785.411784", "ml", "us-gal", "1"],
    ["4546.09", "ml", "imp-gal", "1"],
])("converts the reference value %s %s to %s", (input, from, to, expected) => {
    expect(convertVolume(input, from, to)).toEqual(exact(expected));
});

it("keeps US liquid and Imperial units distinct", () => {
    expect(convertVolume("1", "us-gal", "imp-gal")).toEqual(rounded("0.832674184628988867"));
    expect(convertVolume("1", "imp-gal", "us-gal")).toEqual(rounded("1.20094992550485493"));
    for (const [us, imperial] of [["us-fl-oz", "imp-fl-oz"], ["us-pt", "imp-pt"], ["us-qt", "imp-qt"], ["us-gal", "imp-gal"]] as const) {
        const there = convertVolume("1", us, "ml");
        const here = convertVolume("1", imperial, "ml");
        expect(there.ok && here.ok && there.text !== here.text, `${us} vs ${imperial}`).toBe(true);
    }
});

it("discloses rounding for a result that never terminates", () => {
    expect(convertVolume("1", "l", "us-gal")).toEqual(rounded("0.264172052358148415"));
});

it("validates every same-unit conversion", () => {
    for (const unit of UNIT) {
        expect(convertVolume("12.5", unit, unit)).toEqual(exact("12.5"));
        expect(convertVolume("-1", unit, unit)).toEqual(negative);
    }
});

it.each(["0", "-0", "+0", "0.000", "-0.0", "-0.000000000000000000000000"])("accepts %s as canonical zero in every ordered pair", input => {
    for (const from of UNIT) for (const to of UNIT) expect(convertVolume(input, from, to)).toEqual(exact("0"));
});

it.each(["-1", "-0.5", "-0.000000000000000000000001", `-${"9".repeat(30)}`])("rejects the negative volume %s", input => {
    for (const from of UNIT) for (const to of UNIT) expect(convertVolume(input, from, to)).toEqual(negative);
});

it("keeps the smallest accepted positive input visible", () => {
    const smallest = "0.000000000000000000000001";
    expect(convertVolume(smallest, "ml", "m3")).toEqual(exact(`0.${"0".repeat(29)}1`));
    expect(convertVolume(smallest, "ml", "imp-gal")).toEqual(rounded("0.000000000000000000000000000219969248299087788"));
    expect(convertVolume(smallest, "m3", "ml")).toEqual(exact("0.000000000000000001"));
});

it("converts the largest accepted input exactly", () => {
    const largest = "9".repeat(30);
    expect(convertVolume(largest, "imp-gal", "ml")).toEqual(exact("4546089999999999999999999999995453.91"));
    expect(convertVolume(largest, "m3", "ml")).toEqual(exact(`${"9".repeat(30)}000000`));
    expect(convertVolume(`${largest}.${"9".repeat(24)}`, "l", "l")).toEqual(exact(`${largest}.${"9".repeat(24)}`));
});

it.each([
    ["", "missing-value"],
    ["   ", "missing-value"],
    ["1e3", "invalid-value"],
    ["1,000", "invalid-value"],
    ["1 000", "invalid-value"],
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
    expect(convertVolume(input, "l", "us-gal")).toEqual({ ok: false, code, field: "value" });
});

it.each(["gal", "oz", "fl-oz", "L", "US-GAL", "us-cup", "us-dry-gal", "", "__proto__", "toString"])("rejects the unknown unit %j", unit => {
    expect(convertVolume("1", unit as VolumeUnit, "l")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    expect(convertVolume("1", "l", unit as VolumeUnit)).toEqual({ ok: false, code: "invalid-unit", field: "to" });
    expect(convertVolume("1", unit as VolumeUnit, unit as VolumeUnit)).toEqual({ ok: false, code: "invalid-unit", field: "from" });
});

it("reports unsupported arithmetic when BigInt is unavailable", () => {
    vi.stubGlobal("BigInt", undefined);
    expect(convertVolume("1", "l", "ml")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
});

/*
 * Independent oracle: millilitres per unit, written from the published reference values
 * (NIST and the UK Weights and Measures Act), not from the production factor construction.
 */
const MILLILITRE: Record<VolumeUnit, string> = {
    "ml": "1",
    "l": "1000",
    "m3": "1000000",
    "cm3": "1",
    "us-fl-oz": "29.5735295625",
    "us-pt": "473.176473",
    "us-qt": "946.352946",
    "us-gal": "3785.411784",
    "imp-fl-oz": "28.4130625",
    "imp-pt": "568.26125",
    "imp-qt": "1136.5225",
    "imp-gal": "4546.09",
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

const GRID = ["0", "0.000000000000000000000001", "0.5", "1", "2.25", "3.785411784", "4.54609", "128", "1000", "123456789.000000001", "9".repeat(30)];

describe.each(UNIT.flatMap(from => UNIT.map(to => [from, to] as const)))("independent oracle %s to %s", (from, to) => {
    const ratio = over(fraction(MILLILITRE[from]), fraction(MILLILITRE[to]));

    it("matches exactly, or within half of the last shown digit when rounded", () => {
        for (const input of GRID) {
            const result = convertVolume(input, from, to);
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
            const there = convertVolume(input, from, to);
            if (!there.ok) throw new Error(input);
            const back = convertVolume(there.text, to, from);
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
