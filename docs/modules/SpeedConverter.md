# Module: Speed Converter

`src/module/tool/converter/speedConverter.ts` is the pure domain module for
`speed-converter` (v0.7.0 B3). It has no React or browser dependency and uses
[Converter Arithmetic](ConverterArithmetic.md).

## Units

| Id | Label | Symbol |
|---|---|---|
| `m-s` | Metres per second (m/s) | m/s |
| `km-h` | Kilometres per hour (km/h) | km/h |
| `mph` | Miles per hour (mph) | mph |
| `ft-s` | Feet per second (ft/s) | ft/s |
| `knot` | Knots (kn) | kn |

`SPEED_UNIT_LIST` holds them in that order. The tool's default is km/h to mph.

## Factors and provenance

The metre per second is the base. Each factor is built on demand from exact
definitions in rational arithmetic; no rounded decimal coefficient is stored:

- 1 hour = 3600 s.
- km/h: 1000/3600 m/s.
- mph: 1609.344/3600 m/s (1 international mile = 1609.344 m), so
  1 mph = 0.44704 m/s = 1.609344 km/h exactly.
- ft/s: 0.3048 m/s (1 international foot = 0.3048 m).
- knot: 1852/3600 m/s (1 international nautical mile = 1852 m), so
  1 knot = 1.852 km/h = 463/900 m/s exactly.

A conversion is `value × from-factor ÷ to-factor`. Sources: NIST SP 811 and
Handbook 44. Source URLs (recorded in the frozen plan section 4.6,
planner-verified 2026-12-10; no runtime request is made to any of them):

- NIST international-foot and mile definitions: https://www.nist.gov/pml/us-surveyfoot/revised-unit-conversion-factors
- NIST SP 811 Chapter 5 (nautical mile and knot): https://www.nist.gov/pml/special-publication-811/nist-guide-si-chapter-5-units-outside-si

Speed is a non-negative scalar magnitude; there is no direction
(velocity), Mach number, acceleration, pace or fuel economy.

## Interface

`convertSpeed(raw: string, from: SpeedUnit, to: SpeedUnit)` returns
`{ ok: true, text, rounded }` or `{ ok: false, code, field }`. The checks run
in the same order as the other converters: source unit, destination unit
(including same-unit requests), input grammar, negative value, then arithmetic
and display bounds. Negative speeds are rejected, and every spelling of zero,
including `-0`, returns `0`. Results that end are shown in full. Any other
result is rounded once to 18 significant digits, with halves rounded away from
zero.

Rounding note: 100 km/h is exactly 62.137119223733396961743… mph. The
18-significant-digit rounding is 62.1371192237333970, which is displayed as
`62.137119223733397` because trailing fractional zeros are removed. The
published reference value 62.1371192237333969 is the truncation of the same
exact value. A test asserts that it bounds the exact result from below.

## Tests

`speedConverter.test.ts` (129 tests) covers:

- labels and symbols;
- 13 exact reference and inverse vectors (1 m/s = 3.6 km/h, 1 mph = 0.44704 m/s
  = 1.609344 km/h, 1 knot = 1.852 km/h, 1 ft/s = 0.3048 m/s = 1.09728 km/h,
  60 mph = 96.56064 km/h, 15 mph = 22 ft/s);
- 900 knots = 463 m/s, the rounding of 100 km/h and of 1 knot in m/s, and other
  repeating results;
- every identity;
- zero, signed-zero and negative forms in all 25 ordered pairs;
- the smallest input, which never displays as zero, and the largest input;
- grammar and bounds;
- unknown units, including identity requests and prototype keys, and missing
  BigInt.

An independent oracle uses published km/h decimal literals on a different base.
Over all 25 pairs it checks exact matches or a bound of half a quantum, round
trips within the propagated display rounding, and exact inverses.

Mutation controls were each detected:

- reversed direction;
- wrong hour-to-second factor;
- wrong international mile;
- wrong nautical mile;
- omitted negative check;
- premature intermediate rounding.

`guideExample.test.tsx` recomputes the guide's examples through
`convertSpeed`.
