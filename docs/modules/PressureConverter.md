# Module: Pressure Converter

`src/module/tool/converter/pressureConverter.ts` is the pure domain module for
`pressure-converter` (v0.8.0). It has no React or browser dependency, imports
only [Converter Arithmetic](ConverterArithmetic.md) and imports no other
converter's domain module.

## Quantity

The module converts an absolute pressure: a force per unit area measured from
a perfect vacuum. It is a non-negative scalar. It does not convert between
gauge pressure (measured relative to the surrounding atmosphere) and absolute
pressure, apply altitude, temperature or weather corrections, or treat Torr as
the conventional millimetre of mercury (mmHg). There is no mmHg unit or alias.

## Units

| Id | Label | Symbol |
|---|---|---|
| `pa` | Pascals (Pa) | Pa |
| `kpa` | Kilopascals (kPa) | kPa |
| `mpa` | Megapascals (MPa) | MPa |
| `bar` | Bar (bar) | bar |
| `mbar` | Millibar (mbar) | mbar |
| `atm` | Standard atmospheres (atm) | atm |
| `psi` | Pounds per square inch (psi) | psi |
| `torr` | Torr (Torr) | Torr |

`PRESSURE_UNIT_LIST` holds them in that order. The tool's default is psi to
kPa.

## Factors and provenance

The pascal is the base. Each factor is built on demand from exact definitions
in rational arithmetic; no rounded decimal coefficient is stored:

| Unit | Pascals | Kind |
|---|---|---|
| Pa | 1 | base |
| kPa | 1000 | SI prefix |
| MPa | 1000000 | SI prefix |
| bar | 100000 | defining |
| mbar | 100 | defining (1/1000 bar) |
| atm | 101325 | defining |
| Torr | 101325/760 | defining (1/760 atm) |
| psi | 0.45359237 × 9.80665 / 0.0254² | derived exactly |

The pound-force per square inch is the force of one international pound
(0.45359237 kg) under standard gravity (9.80665 m/s²) spread over one square
international inch (0.0254 m)². It is the exact fraction
8896443230521/1290320000 Pa (6894.757293168361336722…), about
6894.75729316836134 Pa to 18 significant digits; that decimal is a rounding of
the exact value, not the factor itself.

A conversion is `value × from-factor ÷ to-factor`. Sources (no runtime request
is made to any of them):

- NIST SP 811 (2008), standard atmosphere, Torr and standard gravity:
  https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication811e2008.pdf
- BIPM SI Brochure, 9th edition, Table 8 (bar = 100000 Pa) and standard
  gravity: https://www.bipm.org/documents/20126/41483022/SI-Brochure-9-EN.pdf
- NIST Handbook 44 (2024), Appendix C, international pound and inch:
  https://nvlpubs.nist.gov/nistpubs/hb/2024/NIST.HB.44-2024.pdf

## Interface

```ts
type PressureUnit = "pa" | "kpa" | "mpa" | "bar" | "mbar" | "atm" | "psi" | "torr";
type PressureConversionError = Exclude<ConverterErrorCode, "below-absolute-zero">;
type PressureField = "value" | "from" | "to" | "result";
type PressureConversionResult =
    | { ok: true; text: string; rounded: boolean }
    | { ok: false; code: PressureConversionError; field: PressureField };

convertPressure(raw: string, from: PressureUnit, to: PressureUnit): PressureConversionResult
```

The checks run in the same order as the other converters, and same-unit
requests take the same path:

1. Source unit, then destination unit: an id outside the list returns
   `invalid-unit` on `from` or `to`.
2. Input grammar and bounds from the shared parser: `missing-value`,
   `invalid-value` or `input-out-of-range` on `value`, or
   `unsupported-arithmetic` on `result` when the browser has no BigInt.
3. A negative pressure returns `negative-value` on `value`. Every spelling of
   zero, including `-0`, returns `0`.
4. The exact conversion, then the shared formatter: a result beyond the display
   bounds, or an operand beyond the defensive rational bound, returns
   `result-out-of-range` on `result`.

Input grammar and bounds are those of Converter Arithmetic: at most 64 UTF-16
code units before the outer trim, an optional sign, at most 30 integer and 24
fractional ASCII digits, no commas, inner spaces or exponents. Results that end
are shown in full. Any other result is rounded once to 18 significant digits,
with halves rounded away from zero, and reported with `rounded: true`. A nonzero
result is never displayed as zero.

## Tests

`pressureConverter.test.ts` checks the module against an independent oracle
that does not read the production factor table or call the production
formatter. The oracle uses BigInt fractions built from published values: the
pascal values above written as literal fractions, with psi built from the
pound, standard gravity and the inch. It covers:

- labels, symbols and order;
- all 64 ordered pairs at several inputs: an exact match when the expansion
  ends, otherwise a rounded value within half a unit in the 18th significant
  digit of the exact value, with the reported rounding flag;
- the anchors 1 bar = 100 kPa, 1 atm = 101325 Pa, 760 Torr = 1 atm,
  1 MPa = 1000 kPa, 1 mbar = 100 Pa and 1 psi ≈ 6894.75729316836 Pa;
- identities, zero, signed zero and negative values in every pair;
- unknown units, including identity requests and prototype keys;
- grammar, whitespace and bounds, and missing BigInt;
- the smallest and largest inputs, overflow, and monotonicity;
- round trips and inverse pairs within the propagated rounding.

`converterBound.test.ts` adds the 64 Pressure pairs to the shared bound suite.
`guideExample.test.tsx` recomputes the guide's examples through
`convertPressure`.
