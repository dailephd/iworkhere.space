# Module: Converter Arithmetic

`src/module/tool/converter/converterArithmetic.ts` is the exact rational
arithmetic owned privately by the Converter tool family (introduced in v0.7.0
B1; used by Temperature, in B2 by Volume and Area, in B3 by Speed and in B4 by Data Storage, without change). It has no React, browser or registry dependency. It is not a general
calculation library: Percentage Calculator keeps its own arithmetic, and the
Length and Weight converters are unchanged.

## API

| Export | Contract |
|---|---|
| `Rational` | Read-only `numerator` and `denominator` (`bigint`). |
| `rational(numerator, denominator)` | Reduced fraction with a positive denominator; zero is `0/1`. Throws `RangeError` on a zero denominator or a component over 256 decimal digits. |
| `addRational`, `subtractRational`, `multiplyRational`, `divideRational` | Exact operations returning reduced values under the same bounds. |
| `compareRational(a, b)` | `-1`, `0` or `1`. |
| `parseConverterDecimal(raw)` | Parses user text to an exact `Rational`, or returns a `ConverterErrorCode`. |
| `formatConverterResult(value)` | Returns `{ ok: true, text, rounded }`, or `result-out-of-range`. |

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
  digits or 100 fraction digits is `result-out-of-range`.

## Invariants

Only the final display rounds. The project compiles to ES2017, so the module
uses `BigInt(...)` calls rather than `n` literals.

## Tests

`converterArithmetic.test.ts` owns grammar, limits, missing `BigInt`,
normalization, bounds, operations, comparison, rounding ties and carry, sign
symmetry and the formatter limits. `toolLoadingBoundary.test.ts` keeps this
module out of metadata-only consumers such as the registry.
