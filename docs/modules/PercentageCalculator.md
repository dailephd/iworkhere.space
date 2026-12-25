# Module: PercentageCalculator

**Kind:** Module (pure tool logic)

> Added in v0.6.0 B3. Owned by the Percentage Calculator tool
> (`percentage-calculator`, category `math`). It is not shared with, and does
> not change, the general Calculator.

## Representative File

`src/module/tool/math/percentageCalculator.ts`

## Member Files

- `src/module/tool/math/percentageCalculator.ts` [implementation]
- `src/module/tool/math/percentageCalculator.test.ts` [test-companion]

## Responsibility

One pure entry point, `calculatePercentage(input: PercentageInput):
PercentageResult`, owns strict bounded decimal parsing, operand validation,
exact integer/rational arithmetic, the five frozen formulas, final rounding,
canonical decimal formatting, the result unit and the change direction. It has
no clock, storage, network, React or observability dependency and never
includes raw input in an error.

The exact arithmetic helpers (decimal parsing into a coefficient and a
power-of-ten denominator, rational construction, rounding and formatting) are
private to this file. There is no exported decimal type, no shared decimal
package and no `src/lib` abstraction. The general Calculator keeps its own
floating-point expression parser.

## Input

`PercentageInput` is discriminated by `mode`:

| Mode | Input A | Input B | Formula | Domain | Unit |
|---|---|---|---|---|---|
| `percent-of` (default) | Percentage (%) | Number | A × B ÷ 100 | both signed | `number` |
| `part-of-whole` | Part | Whole | 100 × A ÷ B | both signed, B ≠ 0 | `percent` |
| `percent-change` | Original value | New value | 100 × (B − A) ÷ A | A > 0, B signed | `percent` |
| `adjust-by-percent` | Original value | Percentage (%) | A × (1 ± B ÷ 100) | A ≥ 0, B ≥ 0 | `number` |
| `percent-difference` | First value | Second value | 200 × abs(A − B) ÷ (A + B) | A, B ≥ 0, not both 0 | `percent` |

`adjust-by-percent` alone carries `direction: "increase" | "decrease"`. A
decrease above 100% is allowed and is not clamped (250 decreased by 120% is
-50). A negative whole is used as entered, never as an absolute value; a
negative or zero original value for percentage change is rejected rather than
replaced by an absolute baseline. The difference is symmetric and lies in
0–200%; it is never a directional change.

## Decimal grammar

Each operand is checked in this order:

1. More than 64 raw characters, counted before trimming: `operand-too-long`.
2. ECMAScript outer whitespace is trimmed; an empty value is `missing-operand`.
3. The value must match an optional ASCII `+` or `-`, then either ASCII digits
   with an optional `.` and optional further digits (`15`, `1.`, `001.2500`), or
   `.` followed by digits (`.5`, `-.5`); otherwise `invalid-operand`. Exponents,
   commas, `%`, Unicode minus, internal whitespace, several points, a bare point
   or sign, `NaN`, `Infinity` and non-ASCII digits are all invalid.
4. More than 15 integer digits: `too-many-integer-digits`; more than 12
   fractional digits: `too-many-fraction-digits`. Digits are counted exactly as
   entered, including redundant leading and trailing zeros; `.digits` has zero
   integer digits. Input is never truncated into another value.

Operand A is fully validated before operand B. `-0` and `+0` equal zero.

## Exact arithmetic

Each operand becomes a signed `BigInt` coefficient over a positive power of
ten (`-12.345` = -12345 / 1000). The formulas combine these into one exact
rational numerator and positive denominator; no intermediate value is rounded
and no coefficient or result is converted to `Number` (Number is used only for
string lengths and digit positions). Only `BigInt()` constructors are used:
there are no bigint literals and no bigint exponentiation, so the ES2017
TypeScript target is unchanged. No BigInt value is created at module load; if
`BigInt` is not a function at calculation time the result is the fixed
`unsupported-arithmetic` failure (no floating-point fallback), and the registry,
catalog and other tools keep working.

Domain checks use exact values: `zero-denominator` (part-of-whole B = 0,
percent-change A = 0, difference A + B = 0) and `domain-violation`
(percent-change A < 0, adjust A < 0 or B < 0, difference A < 0 or B < 0).

## Rounding and output

The exact rational N / D (D > 0) is rounded once to at most 12 fractional
digits: abs(N) × 10^12 is divided by D; if twice the remainder is at least D
the quotient is incremented (ties away from zero); the sign is reapplied.
`rounded` is true exactly when that remainder is nonzero, including a nonzero
value displayed as `0`. Output has no grouping, no exponent, no leading `+`,
no trailing fractional zeros, and zero is always `0` (never `-0`).

The defensive output bound is 30 integer digits (`result-out-of-range` beyond
it). Valid inputs reach at most 10^29 in magnitude: percentage change from
`0.000000000001` to `-999999999999999.999999999999` is exactly
`-100000000000000000000000000000` percent (30 integer digits, not rounded,
`decrease`) and is accepted. The out-of-range branch is therefore defensive
only and is not reachable through valid input.

## Result

```typescript
type PercentageResult =
  | { ok: true; value: string; unit: "number" | "percent"; rounded: boolean;
      comparison: "increase" | "decrease" | "no-change" | null }
  | { ok: false; code: PercentageErrorCode; field: "a" | "b" | null };
```

`comparison` is set only for `percent-change`, from the sign of the exact
numerator (not the rounded text): an exact negative change that displays as
`0` remains `decrease` with `rounded: true`. Failure codes: `missing-operand`,
`invalid-operand`, `operand-too-long`, `too-many-integer-digits`,
`too-many-fraction-digits`, `zero-denominator`, `domain-violation`
(field-specific), and `unsupported-arithmetic`, `result-out-of-range`
(field `null`).

## Tests

`percentageCalculator.test.ts` checks every required example from the v0.6.0
plan against independently written expected values (exact decimal strings and
hand-derived rationals, never binary floating-point oracles): all five modes,
signed and zero cases, every rejection, the grammar and digit/raw limits, ties
and values either side of a tie, tiny values rounding to zero, the 10^29
boundary, values above `Number.MAX_SAFE_INTEGER`, symmetry and range
invariants of the difference, and the unsupported-BigInt boundary.
