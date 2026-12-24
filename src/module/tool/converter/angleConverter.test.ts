import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Rational } from "./converterArithmetic";
import {
    ANGLE_UNIT_LIST,
    convertAngle,
    formatAngleInterval,
    getAnglePiBounds,
    type AngleUnit,
} from "./angleConverter";

// Independent oracle. It imports nothing from the production arithmetic, factor table, π constant or formatter: it keeps
// its own exact BigInt fractions, its own units-per-turn table, its own π enclosure derived from Machin's formula and its
// own 18-significant-digit rounding (halves away from zero). The project compiles to ES2017, so no ** or n literals.

interface Fraction {
    readonly n: bigint;
    /** Always positive. */
    readonly d: bigint;
}

const big = (value: string | number) => BigInt(value);
const ZERO = big(0);
const ONE = big(1);

function gcd(a: bigint, b: bigint): bigint {
    let left = a < ZERO ? -a : a;
    let right = b < ZERO ? -b : b;
    while (right !== ZERO) {
        const rest = left % right;
        left = right;
        right = rest;
    }
    return left;
}

function frac(n: bigint, d: bigint = ONE): Fraction {
    const sign = d < ZERO ? -ONE : ONE;
    const divisor = gcd(n, d);
    if (divisor === ZERO) return { n: ZERO, d: ONE };
    return { n: (sign * n) / divisor, d: (sign * d) / divisor };
}

const add = (a: Fraction, b: Fraction) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
const sub = (a: Fraction, b: Fraction) => frac(a.n * b.d - b.n * a.d, a.d * b.d);
const mul = (a: Fraction, b: Fraction) => frac(a.n * b.n, a.d * b.d);
const div = (a: Fraction, b: Fraction) => frac(a.n * b.d, a.d * b.n);
const neg = (a: Fraction) => frac(-a.n, a.d);
const abs = (a: Fraction) => (a.n < ZERO ? neg(a) : a);
/** Exact comparison by integer cross-multiplication. */
const cmp = (a: Fraction, b: Fraction) => {
    const left = a.n * b.d;
    const right = b.n * a.d;
    return left === right ? 0 : left < right ? -1 : 1;
};

function power(base: bigint, exponent: number): bigint {
    let result = ONE;
    for (let index = 0; index < exponent; index += 1) result *= base;
    return result;
}

const fromRational = (value: Rational): Fraction => frac(value.numerator, value.denominator);

function parse(text: string): Fraction {
    const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(text.trim());
    if (!match) throw new Error(`oracle cannot parse ${text}`);
    const [, sign, integer, fraction = ""] = match;
    const magnitude = big(`${integer}${fraction}`);
    return frac(sign === "-" ? -magnitude : magnitude, power(big(10), fraction.length));
}

function plain(negative: boolean, coefficient: bigint, places: number): string {
    let integer: string;
    let fraction = "";
    if (places > 0) {
        const digits = coefficient.toString().padStart(places + 1, "0");
        integer = digits.slice(0, digits.length - places);
        fraction = digits.slice(digits.length - places).replace(/0+$/, "");
    } else {
        integer = `${coefficient.toString()}${"0".repeat(-places)}`;
    }
    return `${negative ? "-" : ""}${integer}${fraction === "" ? "" : `.${fraction}`}`;
}

/** The exact decimal text of a terminating value, or null when its expansion never ends. */
function exactText(value: Fraction): string | null {
    let rest = value.d;
    let twos = 0;
    let fives = 0;
    while (rest % big(2) === ZERO) { rest /= big(2); twos += 1; }
    while (rest % big(5) === ZERO) { rest /= big(5); fives += 1; }
    if (rest !== ONE) return null;
    const places = Math.max(twos, fives);
    const magnitude = abs(value);
    return plain(value.n < ZERO, (magnitude.n * power(big(10), places)) / magnitude.d, places);
}

/** 18 significant digits, halves away from zero. */
function round18(value: Fraction): string {
    if (value.n === ZERO) return "0";
    const magnitude = abs(value);
    let order = magnitude.n.toString().length - magnitude.d.toString().length;
    if (cmp(magnitude, order >= 0 ? frac(power(big(10), order)) : frac(ONE, power(big(10), -order))) < 0) order -= 1;
    const places = 17 - order;
    const scaled = places >= 0 ? mul(magnitude, frac(power(big(10), places))) : div(magnitude, frac(power(big(10), -places)));
    let coefficient = scaled.n / scaled.d;
    if ((scaled.n % scaled.d) * big(2) >= scaled.d) coefficient += ONE;
    return plain(value.n < ZERO, coefficient, places);
}

/** Bounds of atan(1/q) from the exact alternating-series partial sums S_N and S_(N+1). */
function arctangentBounds(q: number, termCount: number): { lower: Fraction; upper: Fraction } {
    const base = big(q);
    let sum = frac(ZERO);
    let previous = sum;
    for (let k = 0; k <= termCount; k += 1) {
        previous = sum;
        const term = frac(ONE, big(2 * k + 1) * power(base, 2 * k + 1));
        sum = k % 2 === 0 ? add(sum, term) : sub(sum, term);
    }
    // previous is S_N and sum is S_(N+1); the true value lies between them.
    return cmp(previous, sum) < 0 ? { lower: previous, upper: sum } : { lower: sum, upper: previous };
}

// π = 16 atan(1/5) − 4 atan(1/239), with 64 and 20 series terms.
const ATAN_FIFTH = arctangentBounds(5, 64);
const ATAN_239TH = arctangentBounds(239, 20);
const MACHIN = {
    lower: sub(mul(frac(big(16)), ATAN_FIFTH.lower), mul(frac(big(4)), ATAN_239TH.upper)),
    upper: sub(mul(frac(big(16)), ATAN_FIFTH.upper), mul(frac(big(4)), ATAN_239TH.lower)),
};

/** Units in one turn, written independently of the production table. The radian is handled through π. */
const PER_TURN: Record<Exclude<AngleUnit, "rad">, Fraction> = {
    deg: frac(big(360)),
    gon: frac(big(400)),
    turn: frac(ONE),
    arcmin: frac(big(360 * 60)),
    arcsec: frac(big(360 * 60 * 60)),
};

interface Expected {
    text: string;
    rounded: boolean;
}

function expected(raw: string, from: AngleUnit, to: AngleUnit): Expected {
    const value = parse(raw);
    if (value.n === ZERO) return { text: "0", rounded: false };
    if (from === to) return { text: exactText(value)!, rounded: false };
    if (from !== "rad" && to !== "rad") {
        const converted = div(mul(value, PER_TURN[to]), PER_TURN[from]);
        const text = exactText(converted);
        return text === null ? { text: round18(converted), rounded: true } : { text, rounded: false };
    }
    const magnitude = abs(value);
    let lower: Fraction;
    let upper: Fraction;
    if (to === "rad" && from !== "rad") {
        const twiceTurns = mul(frac(big(2)), div(magnitude, PER_TURN[from]));
        lower = mul(twiceTurns, MACHIN.lower);
        upper = mul(twiceTurns, MACHIN.upper);
    } else {
        const perTurn = PER_TURN[to as Exclude<AngleUnit, "rad">];
        lower = div(mul(magnitude, perTurn), mul(frac(big(2)), MACHIN.upper));
        upper = div(mul(magnitude, perTurn), mul(frac(big(2)), MACHIN.lower));
    }
    if (value.n < ZERO) [lower, upper] = [neg(upper), neg(lower)];
    const lowerText = round18(lower);
    if (round18(upper) !== lowerText) throw new Error(`oracle interval unresolved for ${raw} ${from} -> ${to}`);
    return { text: lowerText, rounded: true };
}

const UNIT: AngleUnit[] = ["deg", "rad", "gon", "turn", "arcmin", "arcsec"];
const PAIR = UNIT.flatMap(from => UNIT.map(to => [from, to] as const));
const LARGEST = `${"9".repeat(30)}.${"9".repeat(24)}`;
const SMALLEST = `0.${"0".repeat(23)}1`;
const radianPair = (from: AngleUnit, to: AngleUnit) => (from === "rad") !== (to === "rad");

afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe("independent certification of the production π enclosure", () => {
    let production: { lower: Fraction; upper: Fraction };
    beforeAll(() => {
        const bounds = getAnglePiBounds();
        production = { lower: fromRational(bounds.lower), upper: fromRational(bounds.upper) };
    });

    it("uses arctangent bounds whose series partial sums really enclose each other", () => {
        expect(cmp(ATAN_FIFTH.lower, ATAN_FIFTH.upper)).toBe(-1);
        expect(cmp(ATAN_239TH.lower, ATAN_239TH.upper)).toBe(-1);
        // The 64th and 20th omitted terms bound the error: 1/(129 × 5^129) and 1/(41 × 239^41).
        expect(cmp(sub(ATAN_FIFTH.upper, ATAN_FIFTH.lower), frac(ONE, big(129) * power(big(5), 129)))).toBe(0);
        expect(cmp(sub(ATAN_239TH.upper, ATAN_239TH.lower), frac(ONE, big(41) * power(big(239), 41)))).toBe(0);
    });

    it("encloses the independently certified Machin interval strictly inside the production interval", () => {
        expect(cmp(MACHIN.lower, MACHIN.upper)).toBeLessThanOrEqual(0);
        expect(cmp(production.lower, MACHIN.lower)).toBe(-1);
        expect(cmp(MACHIN.upper, production.upper)).toBe(-1);
    });

    it("has positive, correctly ordered production endpoints exactly 10^-80 apart", () => {
        expect(production.lower.n > ZERO).toBe(true);
        expect(production.upper.n > ZERO).toBe(true);
        expect(cmp(production.lower, production.upper)).toBe(-1);
        expect(cmp(sub(production.upper, production.lower), frac(ONE, power(big(10), 80)))).toBe(0);
    });

    it("stores the lower endpoint as exactly the 80-place decimal and returns fresh equal values on each call", () => {
        const lower = "314159265358979323846264338327950288419716939937510582097494459230781640628620899";
        expect(cmp(production.lower, frac(big(lower), power(big(10), 80)))).toBe(0);
        const again = getAnglePiBounds();
        expect(cmp(fromRational(again.lower), production.lower)).toBe(0);
        expect(cmp(fromRational(again.upper), production.upper)).toBe(0);
    });
});

describe("units", () => {
    it("offers six units in the fixed order with their labels and copied symbols", () => {
        expect(ANGLE_UNIT_LIST.map(unit => [unit.id, unit.label, unit.symbol])).toEqual([
            ["deg", "Degrees (°)", "°"],
            ["rad", "Radians (rad)", "rad"],
            ["gon", "Gradians (gon)", "gon"],
            ["turn", "Turns (turn)", "turn"],
            ["arcmin", "Arcminutes (arcmin)", "arcmin"],
            ["arcsec", "Arcseconds (arcsec)", "arcsec"],
        ]);
    });
});

describe("every ordered unit pair against the independent oracle", () => {
    const INPUT = ["1", "-1", "0.5", "2.75", "45", "-90", "123.456", "360", "-720", "1296000", SMALLEST, `-${SMALLEST}`, LARGEST, `-${LARGEST}`];

    it("covers 36 ordered pairs", () => {
        expect(PAIR).toHaveLength(36);
    });

    it.each(PAIR)("%s -> %s", (from, to) => {
        for (const raw of INPUT) {
            expect(convertAngle(raw, from, to), `${raw} ${from} -> ${to}`).toEqual({ ok: true, ...expected(raw, from, to) });
        }
    });
});

describe("anchors", () => {
    it.each([
        ["360", "deg", "turn", "1"],
        ["360", "deg", "gon", "400"],
        ["1", "deg", "arcmin", "60"],
        ["1", "deg", "arcsec", "3600"],
        ["1", "arcmin", "arcsec", "60"],
        ["1", "gon", "deg", "0.9"],
        ["1", "gon", "turn", "0.0025"],
        ["-720", "deg", "turn", "-2"],
        ["720", "deg", "turn", "2"],
        ["1.5", "turn", "deg", "540"],
        ["1", "rad", "rad", "1"],
        ["0", "rad", "deg", "0"],
        ["0", "deg", "rad", "0"],
    ] as const)("%s %s is exactly %s %s", (raw, from, to, text) => {
        expect(convertAngle(raw, from, to)).toEqual({ ok: true, text, rounded: false });
    });

    it.each([
        ["1", "deg", "turn", "0.00277777777777777778"],
        ["1", "deg", "gon", "1.11111111111111111"],
    ] as const)("%s %s to %s is the ordinary rational rounding %s without π", (raw, from, to, text) => {
        expect(convertAngle(raw, from, to)).toEqual({ ok: true, text, rounded: true });
    });

    it.each([
        ["180", "deg", "rad", "3.14159265358979324"],
        ["-180", "deg", "rad", "-3.14159265358979324"],
        ["1", "turn", "rad", "6.28318530717958648"],
        ["1", "rad", "deg", "57.2957795130823209"],
        ["-1", "rad", "deg", "-57.2957795130823209"],
    ] as const)("%s %s to %s is approximately %s", (raw, from, to, text) => {
        expect(convertAngle(raw, from, to)).toEqual({ ok: true, text, rounded: true });
    });
});

describe("exact and approximate paths", () => {
    it("keeps zero exact for every pair, including -0 and +0", () => {
        for (const [from, to] of PAIR) {
            for (const raw of ["0", "-0", "+0", "0.000", "-0.0"]) {
                expect(convertAngle(raw, from, to), `${raw} ${from} -> ${to}`).toEqual({ ok: true, text: "0", rounded: false });
            }
        }
    });

    it("returns every valid same-unit request exactly as entered", () => {
        for (const unit of UNIT) {
            expect(convertAngle("-12.50", unit, unit)).toEqual({ ok: true, text: "-12.5", rounded: false });
            expect(convertAngle(LARGEST, unit, unit)).toEqual({ ok: true, text: LARGEST, rounded: false });
            expect(convertAngle(` ${SMALLEST} `, unit, unit)).toEqual({ ok: true, text: SMALLEST, rounded: false });
        }
    });

    it("marks every nonzero conversion with exactly one radian unit as approximate", () => {
        for (const [from, to] of PAIR.filter(([from, to]) => radianPair(from, to))) {
            for (const raw of ["1", "-1", "360", "0.5", SMALLEST, LARGEST]) {
                expect(convertAngle(raw, from, to), `${raw} ${from} -> ${to}`).toMatchObject({ ok: true, rounded: true });
            }
        }
    });

    it("keeps terminating non-radian results exact, so those paths never use π", () => {
        for (const [from, to] of PAIR.filter(([from, to]) => from !== "rad" && to !== "rad")) {
            // 1296000 is divisible by every units-per-turn denominator ratio, so each of these results terminates.
            const result = convertAngle("1296000", from, to);
            expect(result, `${from} -> ${to}`).toMatchObject({ ok: true, rounded: false });
        }
        expect(convertAngle("90", "deg", "turn")).toEqual({ ok: true, text: "0.25", rounded: false });
    });
});

describe("signed and multi-turn semantics", () => {
    it("never normalizes to one revolution", () => {
        expect(convertAngle("720", "deg", "turn")).toEqual({ ok: true, text: "2", rounded: false });
        expect(convertAngle("-90", "deg", "turn")).toEqual({ ok: true, text: "-0.25", rounded: false });
        expect(convertAngle("450", "deg", "gon")).toEqual({ ok: true, text: "500", rounded: false });
        expect(convertAngle("3", "turn", "deg")).toEqual({ ok: true, text: "1080", rounded: false });
        expect(convertAngle("450", "deg", "rad")).toEqual({ ok: true, ...expected("450", "deg", "rad") });
        expect(convertAngle("450", "deg", "rad")).toEqual({ ok: true, text: "7.8539816339744831", rounded: true });
        expect(convertAngle("-7", "rad", "turn")).toEqual({ ok: true, text: "-1.11408460164326735", rounded: true });
    });

    it("is symmetric in sign for every pair", () => {
        for (const [from, to] of PAIR) {
            for (const raw of ["1", "0.5", "45", "123.456", LARGEST, SMALLEST]) {
                const positive = convertAngle(raw, from, to);
                const negative = convertAngle(`-${raw}`, from, to);
                expect(positive.ok && negative.ok, `${raw} ${from} -> ${to}`).toBe(true);
                if (positive.ok && negative.ok) {
                    expect(negative.text).toBe(`-${positive.text}`);
                    expect(negative.rounded).toBe(positive.rounded);
                }
            }
        }
    });

    it("is strictly increasing in the input for every pair", () => {
        const ladder = [`-${LARGEST}`, "-360", "-1", `-${SMALLEST}`, "0", SMALLEST, "1", "1.000000000000000000000001", "360", LARGEST];
        for (const [from, to] of PAIR) {
            const value = ladder.map(raw => {
                const result = convertAngle(raw, from, to);
                if (!result.ok) throw new Error(`${raw} ${from} -> ${to} failed`);
                return parse(result.text);
            });
            for (let index = 1; index < value.length; index += 1) {
                // 1 and 1 + 10^-24 may round to the same text; every other step is strictly larger.
                const step = cmp(value[index - 1], value[index]);
                if (ladder[index] === "1.000000000000000000000001") expect(step).toBeLessThanOrEqual(0);
                else expect(step, `${from} -> ${to} at ${ladder[index]}`).toBe(-1);
            }
        }
    });

    it("round-trips exactly through exact results and within the rounding bound through rounded results", () => {
        for (const [from, to] of PAIR) {
            for (const raw of ["1", "-45", "123.456", "0.5"]) {
                const forward = convertAngle(raw, from, to);
                if (!forward.ok) throw new Error(`${raw} ${from} -> ${to} failed`);
                const back = convertAngle(forward.text, to, from);
                if (!back.ok) throw new Error(`back ${forward.text} ${to} -> ${from} failed`);
                const original = parse(raw);
                const difference = abs(sub(parse(back.text), original));
                if (!forward.rounded && !back.rounded) expect(cmp(difference, frac(ZERO)), `${raw} ${from} <-> ${to}`).toBe(0);
                // Two roundings to 18 significant digits (and, on radian pairs, the π enclosure): relative error below 2 × 10^-17.
                else expect(cmp(difference, mul(abs(original), frac(big(2), power(big(10), 17)))), `${raw} ${from} <-> ${to}`).toBe(-1);
            }
        }
    });

    it("never shows a supported nonzero result as zero", () => {
        for (const [from, to] of PAIR) {
            for (const raw of [SMALLEST, `-${SMALLEST}`]) {
                const result = convertAngle(raw, from, to);
                expect(result.ok && result.text, `${raw} ${from} -> ${to}`).not.toMatch(/^-?0(\.0*)?$/);
            }
        }
    });
});

describe("interval acceptance through formatAngleInterval", () => {
    const decimalRational = (text: string): Rational => {
        const value = parse(text);
        return { numerator: value.n, denominator: value.d };
    };
    const interval = (lower: string, upper: string) => formatAngleInterval(decimalRational(lower), decimalRational(upper));

    it("returns the agreed text when both ends round alike, in both signs", () => {
        expect(interval("1.23456789012345678001", "1.23456789012345678002")).toEqual({ ok: true, text: "1.23456789012345678", rounded: true });
        expect(interval("-1.23456789012345678002", "-1.23456789012345678001")).toEqual({ ok: true, text: "-1.23456789012345678", rounded: true });
    });

    it("refuses an interval that straddles an 18-digit rounding boundary instead of choosing an end or a midpoint", () => {
        expect(interval("1.23456789012345678499", "1.23456789012345678501")).toEqual({ ok: false, code: "precision-unresolved", field: "result" });
        expect(interval("-1.23456789012345678501", "-1.23456789012345678499")).toEqual({ ok: false, code: "precision-unresolved", field: "result" });
        expect(interval("9.999999999999999994", "9.999999999999999996")).toEqual({ ok: false, code: "precision-unresolved", field: "result" });
        expect(interval("3.14159265358979323", "3.14159265358979324")).toEqual({ ok: false, code: "precision-unresolved", field: "result" });
    });

    it("accepts a degenerate interval and refuses an inverted one", () => {
        expect(interval("0.125", "0.125")).toEqual({ ok: true, text: "0.125", rounded: true });
        expect(interval("1.23456789012345678002", "1.23456789012345678001")).toEqual({ ok: false, code: "precision-unresolved", field: "result" });
        expect(interval("-1.23456789012345678001", "-1.23456789012345678002")).toEqual({ ok: false, code: "precision-unresolved", field: "result" });
    });

    it("reports a typed range error when an end is outside the display bounds", () => {
        const huge = `1${"0".repeat(48)}`;
        expect(interval(huge, `${huge}.5`)).toEqual({ ok: false, code: "result-out-of-range", field: "result" });
        expect(interval(`-${huge}.5`, `-${huge}`)).toEqual({ ok: false, code: "result-out-of-range", field: "result" });
        const tiny = { numerator: big(1), denominator: power(big(10), 120) };
        expect(formatAngleInterval(tiny, { numerator: big(2), denominator: power(big(10), 120) })).toEqual({ ok: false, code: "result-out-of-range", field: "result" });
    });

    it("agrees with the production endpoints for real conversions: the production interval must resolve", () => {
        const bounds = getAnglePiBounds();
        // 180° -> rad is the interval [π_lower, π_upper] itself.
        expect(formatAngleInterval(bounds.lower, bounds.upper)).toEqual({ ok: true, text: "3.14159265358979324", rounded: true });
        expect(round18(fromRational(bounds.lower))).toBe(round18(MACHIN.lower));
    });
});

describe("validation", () => {
    it("rejects unknown units, source first, including same-unit requests", () => {
        expect(convertAngle("1", "grad" as AngleUnit, "deg")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
        expect(convertAngle("1", "deg", "degree" as AngleUnit)).toEqual({ ok: false, code: "invalid-unit", field: "to" });
        expect(convertAngle("1", "pi" as AngleUnit, "pi" as AngleUnit)).toEqual({ ok: false, code: "invalid-unit", field: "from" });
        expect(convertAngle("", "x" as AngleUnit, "y" as AngleUnit)).toEqual({ ok: false, code: "invalid-unit", field: "from" });
        expect(convertAngle("abc", "rad", "rad " as AngleUnit)).toEqual({ ok: false, code: "invalid-unit", field: "to" });
    });

    it.each(["", " ", "\t\n"])("reports %j as missing in every pair", raw => {
        for (const [from, to] of PAIR) {
            expect(convertAngle(raw, from, to)).toEqual({ ok: false, code: "missing-value", field: "value" });
        }
    });

    it.each([
        "pi", "π", "2pi", "2*pi", "pi/2", "180°", "45deg", "1rad", "10°30'", "10°30′15″", "10 30 15", "10:30:15", "10d30m",
        "1e3", "1,5", ".5", "5.", "--1", "−1", "NaN", "Infinity", "0x10", "１８０",
    ])("rejects %j as invalid", raw => {
        expect(convertAngle(raw, "deg", "rad")).toEqual({ ok: false, code: "invalid-value", field: "value" });
        expect(convertAngle(raw, "rad", "rad")).toEqual({ ok: false, code: "invalid-value", field: "value" });
    });

    it("accepts surrounding whitespace and an explicit plus sign", () => {
        expect(convertAngle("  360  ", "deg", "turn")).toEqual({ ok: true, text: "1", rounded: false });
        expect(convertAngle("+180", "deg", "rad")).toEqual({ ok: true, text: "3.14159265358979324", rounded: true });
    });

    it("applies the raw, integer and fraction limits without truncating", () => {
        expect(convertAngle(`${" ".repeat(63)}1`, "deg", "turn")).toMatchObject({ ok: true });
        expect(convertAngle(`${" ".repeat(64)}1`, "deg", "turn")).toEqual({ ok: false, code: "input-out-of-range", field: "value" });
        expect(convertAngle("1".repeat(31), "deg", "rad")).toEqual({ ok: false, code: "input-out-of-range", field: "value" });
        expect(convertAngle(`0.${"1".repeat(25)}`, "rad", "deg")).toEqual({ ok: false, code: "input-out-of-range", field: "value" });
        expect(convertAngle(`-${"1".repeat(31)}`, "rad", "rad")).toEqual({ ok: false, code: "input-out-of-range", field: "value" });
    });

    it("converts the largest and smallest signed accepted magnitudes between every pair", () => {
        for (const [from, to] of PAIR) {
            for (const raw of [LARGEST, `-${LARGEST}`, SMALLEST, `-${SMALLEST}`]) {
                expect(convertAngle(raw, from, to), `${raw} ${from} -> ${to}`).toEqual({ ok: true, ...expected(raw, from, to) });
            }
        }
        expect(convertAngle(LARGEST, "turn", "arcsec")).toEqual({ ok: true, text: "1295999999999999999999999999999999999.999999999999999998704", rounded: false });
    });

    it("loads without BigInt and reports unsupported arithmetic on the result", async () => {
        vi.stubGlobal("BigInt", undefined);
        vi.resetModules();
        const fresh = await import("./angleConverter");
        expect(fresh.convertAngle("1", "deg", "rad")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
        expect(fresh.convertAngle("1", "rad", "rad")).toEqual({ ok: false, code: "unsupported-arithmetic", field: "result" });
        expect(fresh.convertAngle("", "deg", "rad")).toEqual({ ok: false, code: "missing-value", field: "value" });
        expect(fresh.convertAngle("1", "x" as AngleUnit, "rad")).toEqual({ ok: false, code: "invalid-unit", field: "from" });
    });
});

describe("module boundary", () => {
    it("imports only the shared arithmetic and holds no floating-point or transcendental code", () => {
        const source = readFileSync(path.join(__dirname, "angleConverter.ts"), "utf8");
        const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
        expect([...source.matchAll(/from\s+["']([^"']+)["']/g)].map(match => match[1])).toEqual(["./converterArithmetic"]);
        for (const forbidden of ["Number(", "parseFloat", "parseInt", "Math.", "toFixed", "toPrecision", "**"]) {
            expect(code, forbidden).not.toContain(forbidden);
        }
        expect(code).not.toMatch(/\b\d+n\b/);
    });

    it("is imported by no other converter domain module", () => {
        const directory = __dirname;
        const importer = readdirSync(directory)
            .filter(name => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && name !== "angleConverter.ts")
            .filter(name => readFileSync(path.join(directory, name), "utf8").includes("./angleConverter"));
        expect(importer).toEqual(["AngleConverterTool.tsx"]);
    });
});
