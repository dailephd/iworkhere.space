# Module: Converter Arithmetic

`src/module/tool/converter/converterArithmetic.ts` is the exact rational
arithmetic owned privately by the Converter tool family (introduced in v0.7.0
B1; used by Temperature, in B2 by Volume and Area, in B3 by Speed and in B4 by Data Storage, without change). It has no React, browser or registry dependency. It is not a general
calculation library: Percentage Calculator keeps its own arithmetic, and the
Length and Weight converters are unchanged.

In v0.8.0 the Pressure, Energy, Power and Fuel Economy converters use it
without change. The Angle converter adds one export,
`formatConverterRoundedResult`, for its approximate radian results (status:
implemented and verified). The
existing exports, limits, error codes and `formatConverterResult` behavior
are unchanged.

Consumers of `formatConverterResult`: Temperature, Volume, Area, Speed, Data
Storage, Pressure, Energy, Power, Fuel Economy and Angle. Consumer of
`formatConverterRoundedResult`: Angle only.

## API

| Export | Contract |
|---|---|
| `Rational` | Read-only `numerator` and `denominator` (`bigint`). |
| `rational(numerator, denominator)` | Reduced fraction with a positive denominator; zero is `0/1`. Throws `RangeError` on a zero denominator or a component over 256 decimal digits. |
| `addRational`, `subtractRational`, `multiplyRational`, `divideRational` | Exact operations returning reduced values under the same bounds. |
| `compareRational(a, b)` | `-1`, `0` or `1`. |
| `parseConverterDecimal(raw)` | Parses user text to an exact `Rational`, or returns a `ConverterErrorCode`. |
| `formatConverterResult(value)` | Returns `{ ok: true, text, rounded }`, or `result-out-of-range`. |
| `formatConverterRoundedResult(value)` | Always applies the 18-significant-digit rounding to a nonzero value, even one whose expansion terminates, and returns `rounded: true`; zero is `{ text: "0", rounded: false }`; or `result-out-of-range`. |

Result and error types:

```ts
type ConverterErrorCode =
    | "missing-value" | "invalid-value" | "input-out-of-range" | "invalid-unit"
    | "negative-value" | "below-absolute-zero" | "result-out-of-range"
    | "unsupported-arithmetic";
type ConverterParseResult =
    | { ok: true; value: Rational }
    | { ok: false; code: ConverterErrorCode };
type ConverterFormatResult =
    | { ok: true; text: string; rounded: boolean }
    | { ok: false; code: ConverterErrorCode };
```

A valid input does not guarantee a displayable result: the display bounds below
still apply, and [Fuel Economy](FuelEconomyConverter.md#bounds-and-formatting)
can reach them with accepted input.

## Input grammar and bounds

Checked in this order:

1. More than 64 raw characters: `input-out-of-range` (before trimming).
2. Surrounding whitespace is trimmed; empty text is `missing-value`.
3. The text must match an optional ASCII `+` or `-`, one or more ASCII digits,
   and optionally a point followed by one or more ASCII digits. Anything else,
   including exponents, commas, `.5`, `1.` and non-ASCII digits, is
   `invalid-value`.
4. More than 30 integer or 24 fraction digits as entered: `input-out-of-range`.
5. If `BigInt` is unavailable: `unsupported-arithmetic`. No `BigInt` value is
   created when the module loads, so loading it never fails on such a browser.

## Display

- Zero is `0`; there is no negative zero.
- A terminating decimal (the reduced denominator has no prime factor other than
  2 and 5) is shown in full, up to 100 fraction digits, with `rounded: false`.
- Otherwise the value is rounded once to 18 significant digits, ties away from
  zero, using integer arithmetic only, with `rounded: true`.
- Exponent notation and digit grouping are never produced. More than 48 integer
  digits or 100 fraction digits is `result-out-of-range`. A terminating value
  that needs more than 100 fraction digits is also `result-out-of-range`; it
  is never rounded instead.

### Forced rounding

`formatConverterRoundedResult` is the single owner of the 18-significant-digit
rounding: `formatConverterResult` delegates its nonterminating branch to it,
so there is one rounding algorithm. Called directly, it rounds any nonzero
value, including a terminating one, and reports `rounded: true` to record that
the rounded presentation was used even when no digit was discarded:
1/8 is `0.125` with `rounded: true`, while `formatConverterResult` writes the
same value as `0.125` with `rounded: false`. Zero stays the canonical exact
`0`. Halves round away from zero, a carry may add an integer digit
(9.999999999999999995 becomes `10`), and the same display bounds apply.
Existing terminating results never pass through it. It takes no precision
argument.

## Invariants

Only the final display rounds. The project compiles to ES2017, so the module
uses `BigInt(...)` calls rather than `n` literals.

## Tests

`converterArithmetic.test.ts` owns grammar, limits, missing `BigInt`,
normalization, bounds, operations, comparison, rounding ties and carry, sign
symmetry and the formatter limits, and for the forced formatter: terminating
values forced to the rounded presentation beside their unchanged ordinary
formatting, zero, ties and near-ties in both signs, carry across an integer
digit, small values, plain output without exponents and the range errors.
`converterBound.test.ts` checks every ordered unit pair of every converter at
the input extremes. `toolLoadingBoundary.test.ts` keeps this
module out of metadata-only consumers such as the registry.
