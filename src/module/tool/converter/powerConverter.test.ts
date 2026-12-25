import { afterEach, describe, expect, it, vi } from "vitest";
import { convertPower, POWER_UNIT_LIST, type PowerUnit } from "./powerConverter";

const UNIT: readonly PowerUnit[] = ["w", "kw", "mw", "hp-mech", "hp-metric"];
const exact = (text: string) => ({ ok: true, text, rounded: false });
const rounded = (text: string) => ({ ok: true, text, rounded: true });
const LARGEST = `${"9".repeat(30)}.${"9".repeat(24)}`;
const SMALLEST = `0.${"0".repeat(23)}1`;

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

it("lists the five units in order with labels and symbols that name each horsepower variant", () => {
    expect(POWER_UNIT_LIST).toEqual([
        { id: "w", label: "Watts (W)", symbol: "W" },
        { id: "kw", label: "Kilowatts (kW)", symbol: "kW" },
        { id: "mw", label: "Megawatts (MW)", symbol: "MW" },
        { id: "hp-mech", label: "Mechanical horsepower", symbol: "hp (mechanical)" },
        { id: "hp-metric", label: "Metric horsepower", symbol: "hp (metric)" },
    ]);
});

it.each<[string, PowerUnit, PowerUnit, string]>([
    ["1", "mw", "kw", "1000"],
    ["1", "kw", "w", "1000"],
    ["1", "mw", "w", "1000000"],
    ["1", "hp-mech", "w", "745.69987158227022"],
    ["1", "hp-metric", "w", "735.49875"],
    ["1", "hp-mech", "kw", "0.74569987158227022"],
    ["1", "hp-metric", "kw", "0.73549875"],
    ["-5", "kw", "w", "-5000"],
    ["-1", "hp-mech", "w", "-745.69987158227022"],
    ["0", "mw", "w", "0"],
    ["1000", "kw", "mw", "1"],
    ["1", "w", "kw", "0.001"],
    ["745.69987158227022", "w", "hp-mech", "1"],
    ["735.49875", "w", "hp-metric", "1"],
    ["100", "hp-metric", "kw", "73.549875"],
    ["-2.5", "hp-mech", "mw", "-0.00186424967895567555"],
])("converts the reference value %s %s to %s exactly", (input, from, to, expected) => {
    expect(convertPower(input, from, to)).toEqual(exact(expected));
});

it("converts one mechanical horsepower to exactly 1.013869665424 metric horsepower", () => {
    // 745.69987158227022 / 735.49875 = 63366854089 / 62500000000, whose denominator has only the factors 2 and 5.
    expect(convertPower("1", "hp-mech", "hp-metric")).toEqual(exact("1.013869665424"));
    expect(convertPower("-1", "hp-mech", "hp-metric")).toEqual(exact("-1.013869665424"));
});

it("rounds the conversions whose expansion never ends to 18 significant digits, at both signs", () => {
    expect(convertPower("1", "w", "hp-mech")).toEqual(rounded("0.00134102208959502793"));
    expect(convertPower("-1", "w", "hp-mech")).toEqual(rounded("-0.00134102208959502793"));
    expect(convertPower("1", "w", "hp-metric")).toEqual(rounded("0.00135962161730390432"));
    expect(convertPower("-1", "w", "hp-metric")).toEqual(rounded("-0.00135962161730390432"));
    expect(convertPower("1", "hp-metric", "hp-mech")).toEqual(rounded("0.986320070619531052"));
    expect(convertPower("-1", "hp-metric", "hp-mech")).toEqual(rounded("-0.986320070619531052"));
    expect(convertPower("1", "kw", "hp-mech")).toEqual(rounded("1.34102208959502793"));
    expect(convertPower("1", "kw", "hp-metric")).toEqual(rounded("1.35962161730390432"));
    expect(convertPower("1", "mw", "hp-mech")).toEqual(rounded("1341.02208959502793"));
});

it("keeps mechanical and metric horsepower distinct for every nonzero input", () => {
    for (const input of ["1", "-1", "0.5", "750", SMALLEST, LARGEST]) {
        for (const unit of ["w", "kw", "mw"] as const) {
            const fromMechanical = convertPower(input, "hp-mech", unit);
            const fromMetric = convertPower(input, "hp-metric", unit);
            expect(fromMechanical.ok && fromMetric.ok && fromMechanical.text !== fromMetric.text, `${input} ${unit}`).toBe(true);
            const toMechanical = convertPower(input, unit, "hp-mech");
            const toMetric = convertPower(input, unit, "hp-metric");
            expect(toMechanical.ok && toMetric.ok && toMechanical.text !== toMetric.text, `${input} ${unit}`).toBe(true);
        }
    }
    // Mechanical horsepower is the larger unit: the same positive amount is more watts.
    const mechanical = convertPower("1", "hp-mech", "w");
    const metric = convertPower("1", "hp-metric", "w");
    expect(mechanical.ok && metric.ok && Number(mechanical.text) > Number(metric.text)).toBe(true);
});

it("validates every same-unit conversion and keeps the sign", () => {
    for (const unit of UNIT) {
        expect(convertPower("12.5", unit, unit)).toEqual(exact("12.5"));
        expect(convertPower("-12.5", unit, unit)).toEqual(exact("-12.5"));
        expect(convertPower("", unit, unit)).toEqual({ ok: false, code: "missing-value", field: "value" });
        expect(convertPower("1e3", unit, unit)).toEqual({ ok: false, code: "invalid-value", field: "value" });
    }
});

it.each(["0", "-0", "+0", "0.000", "-0.0", "-0.000000000000000000000000", "  -0  "])("returns canonical zero for %j in every ordered pair", input => {
    for (const from of UNIT) for (const to of UNIT) expect(convertPower(input, from, to)).toEqual(exact("0"));
});

it.each(["-1", "-0.5", SMALLEST.replace("0.", "-0."), `-${"9".repeat(30)}`, " -745.7 "])("accepts the negative value %j in every ordered pair", input => {
    for (const from of UNIT) for (const to of UNIT) {
        const result = convertPower(input, from, to);
        expect(result.ok && result.text.startsWith("-"), `${from} to ${to}`).toBe(true);
    }
});

it("is sign-symmetric: a negated input gives the negated result with the same rounding", () => {
    for (const input of ["1", "0.5", "2.25", "745.69987158227022", "123456789.000000001", SMALLEST, LARGEST]) {
        for (const from of UNIT) for (const to of UNIT) {
            const positive = convertPower(input, from, to);
            const negative = convertPower(`-${input}`, from, to);
            expect(negative, `${input} ${from} to ${to}`).toEqual(positive.ok ? { ok: true, text: `-${positive.text}`, rounded: positive.rounded } : positive);
        }
    }
});

it("accepts an explicit plus sign and outer whitespace", () => {
    expect(convertPower("+1", "mw", "kw")).toEqual(exact("1000"));
    expect(convertPower("  1  ", "mw", "kw")).toEqual(exact("1000"));
    expect(convertPower("\t-1\n", "mw", "kw")).toEqual(exact("-1000"));
});

it("keeps the smallest accepted positive and negative inputs visible in every ordered pair", () => {
    expect(convertPower(SMALLEST, "w", "mw")).toEqual(exact(`0.${"0".repeat(29)}1`));
    expect(convertPower(SMALLEST, "hp-mech", "w")).toEqual(exact("0.00000000000000000000074569987158227022"));
    expect(convertPower(SMALLEST, "w", "hp-mech")).toEqual(rounded(`0.${"0".repeat(26)}134102208959502793`));
    expect(convertPower(`-${SMALLEST}`, "w", "hp-metric")).toEqual(rounded(`-0.${"0".repeat(26)}135962161730390432`));
    for (const input of [SMALLEST, `-${SMALLEST}`]) {
        for (const from of UNIT) for (const to of UNIT) {
            const result = convertPower(input, from, to);
            expect(result.ok && !/^-?0(\.0*)?$/.test(result.text), `${input} ${from} to ${to}`).toBe(true);
        }
    }
});

it("converts the largest accepted positive and negative inputs, never out of range", () => {
    // (10^30 - 10^-24) × 10^6, exact: 36 integer digits, the widest ratio of the family (MW to W).
    const widest = `${"9".repeat(36)}.${"9".repeat(18)}`;
    expect(convertPower(LARGEST, "mw", "w")).toEqual(exact(widest));
    expect(convertPower(`-${LARGEST}`, "mw", "w")).toEqual(exact(`-${widest}`));
    expect(widest.split(".")[0]).toHaveLength(36);
    expect(convertPower("9".repeat(30), "w", "w")).toEqual(exact("9".repeat(30)));
    expect(convertPower(`-${"9".repeat(30)}`, "mw", "w")).toEqual(exact(`-${"9".repeat(30)}000000`));
    expect(convertPower(`-${"9".repeat(30)}`, "hp-mech", "w")).toEqual(exact(`-745699871582270219999999999999254.30012841772978`));
});

it("cannot reach the result range error with accepted input: the extreme magnitudes stay inside the display bounds", () => {
    // Largest magnitude: MW to W multiplies by 10^6, so |result| < 10^36 (36 of 48 integer digits).
    // Longest exact fraction: 24 input digits, the 14 fractional digits of mechanical horsepower and the 6 of MW: 44 of 100.
    // Smallest rounded magnitude: 10^-24 W to mechanical horsepower, about 1.3 × 10^-27, shown with 44 of 100 digits.
    let widestWhole = 0;
    let widestPart = 0;
    for (const input of [LARGEST, `-${LARGEST}`, SMALLEST, `-${SMALLEST}`]) {
        for (const from of UNIT) for (const to of UNIT) {
            const result = convertPower(input, from, to);
            expect(result.ok, `${input} ${from} to ${to}`).toBe(true);
            if (!result.ok) continue;
            const [whole, part = ""] = result.text.replace("-", "").split(".");
            widestWhole = Math.max(widestWhole, whole.length);
            widestPart = Math.max(widestPart, part.length);
        }
    }
    expect(widestWhole).toBe(36);
    expect(widestPart).toBe(44);
    expect(convertPower(SMALLEST, "hp-mech", "mw")).toEqual(exact(`0.${"0".repeat(27)}74569987158227022`));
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
    ["746 W", "invalid-value"],
    ["1hp", "invalid-value"],
    ["1".repeat(31), "input-out-of-range"],
    [`-${"1".repeat(31)}`, "input-out-of-range"],
    [`0.${"1".repeat(25)}`, "input-out-of-range"],
    [`-0.${"1".repeat(25)}`, "input-out-of-range"],
    ["1".repeat(65), "input-out-of-range"],
    [` ${"1".repeat(30)}${" ".repeat(34)}`, "input-out-of-range"],
])("rejects %j as %s on the value field", (input, code) => {
    expect(convertPower(input, "hp-mech", "kw")).toEqual({ ok: false, code, field: "value" });
});

it("accepts the 30 integer and 24 fractional digit limits and a 64 code unit raw input", () => {
    expect(convertPower("1".repeat(30), "kw", "w")).toEqual(exact(`${"1".repeat(30)}000`));
    expect(convertPower(`-${"1".repeat(30)}`, "kw", "w")).toEqual(exact(`-${"1".repeat(30)}000`));
    expect(convertPower(`0.${"0".repeat(23)}1`, "kw", "w")).toEqual(exact(`0.${"0".repeat(20)}1`));
    expect(convertPower(`${" ".repeat(63)}1`, "mw", "kw")).toEqual(exact("1000"));
});

it.each(["W", "KW", "kW", "MW", "hp", "HP", "horsepower", "hp-electric", "hp-boiler", "hp-e", "ps", "PS", "cv", "mw-th", "", "__proto__", "toString", "constructor"])("rejects the unknown unit %j", unit => {
    expect(convertPower("1", unit as PowerUnit, "w")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    expect(convertPower("1", "w", unit as PowerUnit)).toEqual({ ok: false, code: "invalid-unit", field: "to" });
    expect(convertPower("1", unit as PowerUnit, unit as PowerUnit)).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    // Unit validation precedes input validation.
    expect(convertPower("abc", "w", unit as PowerUnit)).toEqual({ ok: false, code: "invalid-unit", field: "to" });
});

it("reports unsupported arithmetic when BigInt is unavailable, after unit and grammar checks", () => {
    vi.stubGlobal("BigInt", undefined);
    expect(convertPower("1", "hp-mech", "kw")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
    expect(convertPower("-1", "kw", "kw")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
    expect(convertPower("1", "hp" as PowerUnit, "kw")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    expect(convertPower("abc", "hp-mech", "kw")).toEqual({ ok: false, code: "invalid-value", field: "value" });
});

it("evaluates the module without BigInt: factors are built only when a conversion runs", async () => {
    vi.stubGlobal("BigInt", undefined);
    vi.resetModules();
    const fresh = await import("./powerConverter");
    expect(fresh.POWER_UNIT_LIST).toHaveLength(5);
    expect(fresh.convertPower("1", "hp-mech", "kw")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
});

/*
 * Independent oracle: watts per unit written as literal fractions of the published definitions
 * (OIML D 2, NIST SP 811 and NIST Handbook 44), never read from the production module, and an
 * independent formatter, never the production one.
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
const ten = (power: number) => int(`1${"0".repeat(power)}`);

// Published defining values.
const FOOT_IN_METRE = fraction("0.3048");
const POUND_IN_KILOGRAM = fraction("0.45359237");
const STANDARD_GRAVITY = fraction("9.80665");

function watt(unit: PowerUnit): Fraction {
    switch (unit) {
        case "w": return fraction("1");
        case "kw": return fraction("1000");
        case "mw": return fraction("1000000");
        // 550 foot pound-force per second; one pound-force is the pound under standard gravity.
        case "hp-mech": return times(times(fraction("550"), FOOT_IN_METRE), times(POUND_IN_KILOGRAM, STANDARD_GRAVITY));
        // 75 kilogram-force metre per second; one kilogram-force is one kilogram under standard gravity.
        case "hp-metric": return times(fraction("75"), STANDARD_GRAVITY);
    }
}

function reduce(value: Fraction): Fraction {
    let a = absolute(value.n);
    let b = absolute(value.d);
    while (b !== int("0")) [a, b] = [b, a % b];
    const sign = value.d < int("0") ? int("-1") : int("1");
    return a === int("0") ? { n: int("0"), d: int("1") } : { n: (sign * value.n) / a, d: absolute(value.d) / a };
}

/** Whether the reduced value has a terminating decimal expansion: its denominator has only the prime factors 2 and 5. */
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

/** Independent display: the full expansion when it ends, otherwise 18 significant digits with halves away from zero. */
function oracleText(value: Fraction): { ok: true; text: string; rounded: boolean } {
    const { n, d } = reduce(value);
    if (n === int("0")) return { ok: true, text: "0", rounded: false };
    const sign = n < int("0") ? "-" : "";
    const magnitude = absolute(n);
    if (terminates(value)) {
        let places = 0;
        while ((magnitude * ten(places)) % d !== int("0")) places += 1;
        return { ok: true, text: sign + placeDecimalPoint(((magnitude * ten(places)) / d).toString(), places), rounded: false };
    }
    // Find the shift that puts 18 digits before the point: 10^17 <= magnitude × 10^shift / d < 10^18.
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
    return { ok: true, text: sign + placeDecimalPoint(digits.toString(), shift), rounded: true };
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

it("holds the published horsepower values as the exact products of their definitions", () => {
    expect(sameValue(watt("hp-mech"), fraction("745.69987158227022"))).toBe(true);
    expect(sameValue(watt("hp-metric"), fraction("735.49875"))).toBe(true);
    // The rounded reference-table entries and the electrical 746 W are different numbers.
    for (const text of ["745.6999", "745.7", "746"]) expect(sameValue(watt("hp-mech"), fraction(text)), text).toBe(false);
    expect(sameValue(watt("hp-metric"), fraction("735.4988"))).toBe(false);
    expect(oracleText(over(watt("hp-mech"), watt("hp-metric")))).toEqual(exact("1.013869665424"));
});

it("rounds the oracle the same way as the published examples", () => {
    expect(oracleText(over(fraction("1"), watt("hp-mech")))).toEqual(rounded("0.00134102208959502793"));
    expect(oracleText(over(fraction("1"), watt("hp-metric")))).toEqual(rounded("0.00135962161730390432"));
    expect(oracleText(over(watt("hp-metric"), watt("hp-mech")))).toEqual(rounded("0.986320070619531052"));
    // Halves round away from zero, at both signs, and a carry adds a digit.
    expect(oracleText({ n: int("2"), d: int("3") })).toEqual(rounded("0.666666666666666667"));
    expect(oracleText({ n: int("-2"), d: int("3") })).toEqual(rounded("-0.666666666666666667"));
    expect(oracleText({ n: ten(18) * int("3") - int("1"), d: int("3") })).toEqual(rounded("1000000000000000000"));
});

// Ascending signed inputs, so the monotonicity check can walk the list in order.
const GRID = [`-${"9".repeat(30)}`, "-745.69987158227022", "-735.49875", "-2.25", "-1", "-0.5", `-${SMALLEST}`, "0", SMALLEST, "0.5", "1", "2.25", "735.49875", "745.69987158227022", "1000", "123456789.000000001", "9".repeat(30)];

describe.each(UNIT.flatMap(from => UNIT.map(to => [from, to] as const)))("independent oracle %s to %s", (from, to) => {
    const ratio = over(watt(from), watt(to));

    it("shows the oracle's exact or 18-significant-digit text and discloses rounding", () => {
        for (const input of GRID) {
            const expected = oracleText(times(fraction(input), ratio));
            expect(convertPower(input, from, to), input).toEqual(expected);
        }
    });

    it("never decreases as the signed input increases", () => {
        let previous: Fraction | null = null;
        for (const input of GRID) {
            const result = convertPower(input, from, to);
            if (!result.ok) throw new Error(input);
            const shown = fraction(result.text);
            if (previous !== null) expect(shown.n * previous.d >= previous.n * shown.d, `${input} -> ${result.text}`).toBe(true);
            previous = shown;
        }
    });

    it("returns to the starting value exactly, or within the propagated display rounding", () => {
        for (const input of GRID) {
            const there = convertPower(input, from, to);
            if (!there.ok) throw new Error(input);
            const back = convertPower(there.text, to, from);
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
        const reverse = over(watt(to), watt(from));
        expect(ratio.n * reverse.n).toBe(ratio.d * reverse.d);
    });
});
