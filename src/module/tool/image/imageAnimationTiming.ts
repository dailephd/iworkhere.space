
import type { AnimationLoop } from "./imageAnimation";

export type AnimationFormat = "gif" | "apng" | "webp";
export type NativeAnimationFormat = Exclude<AnimationFormat, "gif">;

export type EncodedDelay =
    | { readonly format: "gif"; readonly centiseconds: number }
    | { readonly format: "webp"; readonly milliseconds: number }
    | { readonly format: "apng"; readonly numerator: number; readonly denominator: number };

interface Rational {
    readonly n: bigint;
    readonly d: bigint;
}

function gcd(a: bigint, b: bigint): bigint {
    while (b !== BigInt(0)) [a, b] = [b, a % b];
    return a;
}

function reduced(n: bigint, d: bigint): Rational {
    const divisor = gcd(n, d);
    return { n: n / divisor, d: d / divisor };
}

function exact(delay: EncodedDelay): Rational {
    switch (delay.format) {
        case "gif": return reduced(BigInt(delay.centiseconds), BigInt(100));
        case "webp": return reduced(BigInt(delay.milliseconds), BigInt(1000));
        case "apng": return reduced(BigInt(delay.numerator), BigInt(delay.denominator || 100));
    }
}

function add(a: Rational, b: Rational): Rational {
    return reduced(a.n * b.d + b.n * a.d, a.d * b.d);
}

function difference(a: Rational, b: Rational): Rational {
    const n = a.n * b.d - b.n * a.d;
    return reduced(n < BigInt(0) ? -n : n, a.d * b.d);
}

function compare(a: Rational, b: Rational): bigint {
    return a.n * b.d - b.n * a.d;
}

function nearest(value: Rational, denominator: bigint): bigint {
    return (BigInt(2) * value.n * denominator + value.d) / (BigInt(2) * value.d);
}

export function delayMilliseconds(delay: EncodedDelay): number {
    const value = exact(delay);
    return 1000 * Number(value.n) / Number(value.d);
}

export function validDelay(value: unknown): value is EncodedDelay {
    if (!value || typeof value !== "object") return false;
    const delay = value as EncodedDelay;
    const field = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max;
    if (delay.format === "gif") return field(delay.centiseconds, 65_535);
    if (delay.format === "webp") return field(delay.milliseconds, 0xff_ffff);
    return delay.format === "apng" && field(delay.numerator, 65_535) && field(delay.denominator, 65_535);
}

export function validAnimationCycle(delays: readonly EncodedDelay[]): boolean {
    return delays.every(validDelay) && compare(cycle(delays), { n: BigInt(120), d: BigInt(1) }) <= BigInt(0);
}

function cycle(delays: readonly EncodedDelay[]): Rational {
    return delays.reduce((sum, delay) => add(sum, exact(delay)), { n: BigInt(0), d: BigInt(1) });
}

function targetDelay(value: Rational, format: AnimationFormat): EncodedDelay {
    if (format === "gif") return { format, centiseconds: Number(nearest(value, BigInt(100))) };
    if (format === "webp") return { format, milliseconds: Number(nearest(value, BigInt(1000))) };
    if (value.n <= BigInt(65_535) && value.d <= BigInt(65_535)) {
        return { format, numerator: Number(value.n), denominator: Number(value.d) };
    }
    let best = { n: BigInt(0), d: BigInt(1) };
    let error: Rational | undefined;
    for (const d of [BigInt(1000), BigInt(100), BigInt(10), BigInt(1)]) {
        const rounded = nearest(value, d);
        const n = rounded > BigInt(65_535) ? BigInt(65_535) : rounded;
        const delta = difference(value, { n, d });
        if (!error || compare(delta, error) < BigInt(0)) {
            best = { n, d };
            error = delta;
        }
    }
    return { format, numerator: Number(best.n), denominator: Number(best.d) };
}

export function nativeAnimationLoop(plays: number): AnimationLoop {
    if (plays === 0) return { kind: "infinite", original: 0 };
    if (plays === 1) return { kind: "single", original: null };
    return { kind: "finite", original: plays, totalPlays: plays };
}

export function targetAnimationLoop(loop: AnimationLoop, format: AnimationFormat): number | null | undefined {
    switch (loop.kind) {
        case "single": return format === "gif" ? null : 1;
        case "infinite": return 0;
        case "finite": {
            const maximum = format === "gif" ? 65_536 : format === "webp" ? 65_535 : 0xffff_ffff;
            if (!Number.isInteger(loop.totalPlays) || loop.totalPlays < 2 || loop.totalPlays > maximum) return undefined;
            return loop.totalPlays - (format === "gif" ? 1 : 0);
        }
    }
}

export type AnimationTiming =
    | { ok: false; reason: "source-cycle" | "target-cycle" | "loop" }
    | { ok: true; delays: readonly EncodedDelay[]; loop: number | null; sourceMs: string; targetMs: string;
        maximumChangeMs: string; totalChangeMs: string; quantized: boolean };

function displayMs(value: Rational): string {
    const scaled = nearest(value, BigInt(1_000_000));
    if (scaled === BigInt(0) && value.n > BigInt(0)) return "<0.001";
    const whole = scaled / BigInt(1000);
    const remainder = (scaled % BigInt(1000)).toString().padStart(3, "0").replace(/0+$/, "");
    return remainder ? whole + "." + remainder : whole.toString();
}

export function convertAnimationTiming(delays: readonly EncodedDelay[], loop: AnimationLoop, format: AnimationFormat): AnimationTiming {
    if (!validAnimationCycle(delays)) return { ok: false, reason: "source-cycle" };
    const count = targetAnimationLoop(loop, format);
    if (count === undefined) return { ok: false, reason: "loop" };
    const converted = delays.map(delay => targetDelay(exact(delay), format));
    if (!validAnimationCycle(converted)) return { ok: false, reason: "target-cycle" };

    let total = { n: BigInt(0), d: BigInt(1) };
    let maximum = total;
    for (const [index, delay] of delays.entries()) {
        const change = difference(exact(delay), exact(converted[index]));
        total = add(total, change);
        if (compare(change, maximum) > BigInt(0)) maximum = change;
    }
    return { ok: true, delays: converted, loop: count, sourceMs: displayMs(cycle(delays)), targetMs: displayMs(cycle(converted)),
        maximumChangeMs: displayMs(maximum), totalChangeMs: displayMs(total), quantized: total.n !== BigInt(0) };
}
