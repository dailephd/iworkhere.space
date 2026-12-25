# Module: Angle Converter

Status: implemented in v0.8.0. This page states the contract
that the unit, browser and mutation tests check.

`src/module/tool/converter/angleConverter.ts` is the pure domain module for
`angle-converter` (v0.8.0). It has no React or browser dependency, imports
only [Converter Arithmetic](ConverterArithmetic.md) and imports no other
converter's domain module.

## Quantity

A plane angle is a signed scalar. Positive, negative and zero angles are all
valid, and an angle of several revolutions keeps its full magnitude: 720
degrees is 2 turns, not 0, and -90 degrees is not rewritten as 270 degrees.
The module converts units only. It does not normalize to one revolution, read
degrees-minutes-seconds notation or symbolic input such as `pi`, compute
trigonometric functions, or infer a direction or coordinate system.

## Units

| Id | Label | Symbol | Turns per unit |
|---|---|---|---|
| `deg` | Degrees (°) | ° | 1/360 |
| `rad` | Radians (rad) | rad | 1/(2π) |
| `gon` | Gradians (gon) | gon | 1/400 |
| `turn` | Turns (turn) | turn | 1 |
| `arcmin` | Arcminutes (arcmin) | arcmin | 1/21600 |
| `arcsec` | Arcseconds (arcsec) | arcsec | 1/1296000 |

`ANGLE_UNIT_LIST` holds them in that order. The tool's default is degrees to
radians. The canonical base quantity is the turn (one full revolution).

## Definitions and provenance

- One turn (revolution) is 2π radians; the degree is π/180 rad; the minute of
  arc is 1/60 degree and the second of arc 1/60 minute. SI Brochure, 9th
  edition, Table 8 (non-SI units accepted for use with the SI):
  https://www.bipm.org/documents/20126/41483022/SI-Brochure-9-EN.pdf
- The gon (grad) is exactly 0.9 degree, so 400 gon make one turn. NIST SP 811,
  Appendix B.9: https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b9

These relationships make every non-radian factor an exact rational number of
turns. The radian is the only unit whose factor involves π, which is
irrational, so no exact rational factor exists for it. No runtime request is
made to any source.

## Exact and approximate paths

Every factor is built on demand in exact rational arithmetic; no BigInt is
created while the module loads, and no operand or intermediate value is ever
converted to a JavaScript number.

1. **Zero.** A zero input, including `-0` and `+0`, converts to exact `0` for
   every unit pair.
2. **Same unit.** A valid same-unit request, including radians to radians,
   returns the parsed input exactly.
3. **Neither unit is the radian.** The result is
   `value × fromTurns ÷ toTurns` in exact rational arithmetic and is formatted
   by the shared formatter. A terminating result is exact (360 degrees is
   exactly 1 turn and exactly 400 gon). A nonterminating result is rounded
   once to 18 significant digits and marked `rounded: true`; 1 degree is
   0.00277777777777777778 turn and 1.11111111111111111 gon. This path never
   uses π.
4. **Exactly one unit is the radian and the value is nonzero.** The result is
   irrational and is computed as an interval, described next. It is always
   marked `rounded: true`.

## Certified π interval

The module stores π as an exact rational enclosure, never as a floating-point
value:

- `pi_lower = 3.14159265358979323846264338327950288419716939937510582097494459230781640628620899`
  (80 fractional digits), as the integer of those 81 digits over 10^80;
- `pi_upper = pi_lower + 10^-80`.

The enclosure `pi_lower < π < pi_upper` is certified independently by the
test suite (see Tests); it is not accepted merely because the digits are
written here. No transcendental function is evaluated at run time and no
dependency is added.

## Interval conversion

The magnitude `|x|` of the input is converted first.

- Non-radian to radian: with `t` the exact positive angle in turns, let
  `c = 2t`; the interval is `[c × pi_lower, c × pi_upper]`.
- Radian to non-radian: with `F` the destination unit's exact turns per unit,
  let `c = |x| ÷ (2F)`; the interval is `[c ÷ pi_upper, c ÷ pi_lower]`.

For a negative input the interval is reflected to `[-upper, -lower]`, so it
stays ordered. Neither the canonical value, the coefficient nor the endpoints
are rounded before the final step.

Both endpoints are then formatted with the shared forced-rounding formatter
(18 significant digits, halves away from zero). If both give the same text,
that text is the result with `rounded: true`: the true value lies between the
endpoints, so it rounds to the same 18 digits. If the two texts differ, the
module does not pick one, average them or retry with more digits; it returns
the domain-local error `precision-unresolved` on `result`. An interval whose
lower end exceeds its upper end certifies nothing and is also reported as
`precision-unresolved`, so an ordering mistake can never produce a result. If
an endpoint is outside the display bounds, the typed `result-out-of-range`
error is returned on `result`.

With an interval of relative width about 3 × 10^-81, the two endpoints agree
for every value checked by the tests; agreement is nevertheless tested on
each conversion rather than assumed.

Examples: 180 degrees ≈ 3.14159265358979324 rad, 1 turn ≈
6.28318530717958648 rad, 1 rad ≈ 57.2957795130823209 degrees, and
-1 rad ≈ -57.2957795130823209 degrees.

## Interface

```ts
type AngleUnit = "deg" | "rad" | "gon" | "turn" | "arcmin" | "arcsec";
interface AngleUnitDefinition { id: AngleUnit; label: string; symbol: string }
type AngleConversionError =
    | Exclude<ConverterErrorCode, "negative-value" | "below-absolute-zero">
    | "precision-unresolved";
type AngleField = "value" | "from" | "to" | "result";
type AngleConversionResult =
    | { ok: true; text: string; rounded: boolean }
    | { ok: false; code: AngleConversionError; field: AngleField };

convertAngle(raw: string, from: AngleUnit, to: AngleUnit): AngleConversionResult
```

`precision-unresolved` is local to this module; the shared
`ConverterErrorCode` union is unchanged.

Two further exports exist only as implementation and test boundaries of this
module. They are not application APIs and no other converter imports them:

- `getAnglePiBounds(): { lower: Rational; upper: Rational }` returns the
  production enclosure itself, so the tests certify the actual endpoints.
- `formatAngleInterval(lower, upper): AngleConversionResult` applies the
  agreement rule above to an ordered nonzero interval.

The checks run in this order, and same-unit requests take the same path:

1. Source unit, then destination unit: an id outside the list returns
   `invalid-unit` on `from` or `to`.
2. Input grammar and bounds from the shared parser: `missing-value`,
   `invalid-value` or `input-out-of-range` on `value`, or
   `unsupported-arithmetic` on `result` when the browser has no BigInt.
3. The exact or interval path, then formatting: `result-out-of-range` or
   `precision-unresolved` on `result`.

## Bounds

Input grammar and bounds are those of Converter Arithmetic: at most 64 UTF-16
code units before the outer trim, an optional sign, at most 30 integer and 24
fractional ASCII digits, no commas, inner spaces, exponents, degree signs,
minute or second marks, or `pi`. Reduced rational parts are limited to 256
digits; displayed results to 48 integer and 100 fractional digits. The
largest accepted magnitude converted to arcseconds needs at most 37 integer
digits and the smallest rounded result (10^-24 arcsecond in turns, about
7.7 × 10^-31) 48 fractional digits, so these
limits are defensive and every accepted input converts. A nonzero result is
never shown as zero.

## Tests

`angleConverter.test.ts` uses an oracle written in the test. It does not read
the production unit list, factors or π constant and does not call the
production formatter; it uses BigInt fractions and its own rounding. It
covers:

- independent certification of the production π enclosure returned by
  `getAnglePiBounds()`: test-only exact partial sums of the arctangent series
  for atan(1/5) (64 terms) and atan(1/239) (20 terms) bound each arctangent
  between consecutive partial sums, Machin's formula
  π = 16 atan(1/5) − 4 atan(1/239) combines them into an interval, and exact
  cross-multiplication shows `pi_lower < Machin lower ≤ Machin upper <
  pi_upper`, with the production width exactly 10^-80;
- labels, symbols and order; all 36 ordered pairs at several inputs, exact
  and rounded text, and the rounding flag;
- the exact anchors (360° = 1 turn = 400 gon, 1° = 60 arcmin = 3600 arcsec,
  1 arcmin = 60 arcsec, 1 gon = 0.9° = 0.0025 turn, ±720° = ±2 turns,
  1.5 turns = 540°), the rational rounded anchors and the radian anchors;
- exact zero for every pair, exact identities including radians, every
  nonzero radian conversion marked rounded, and no use of π on non-radian
  pairs;
- no normalization, signed symmetry, monotonicity and round trips;
- synthetic intervals through `formatAngleInterval`: agreement,
  disagreement across a rounding boundary, negative intervals and range
  errors;
- unknown units, grammar including `pi` and degrees-minutes-seconds
  rejection, whitespace, bounds, missing BigInt and the input extremes.

`converterBound.test.ts` adds the 36 Angle pairs, including signed extremes,
to the shared bound suite.
