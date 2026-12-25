# Module: Power Converter

`src/module/tool/converter/powerConverter.ts` is the pure domain module for
`power-converter` (v0.8.0). It has no React or browser dependency, imports
only [Converter Arithmetic](ConverterArithmetic.md) and imports no other
converter's domain module.

## Quantity

The module converts a signed scalar amount of power, the rate at which energy
is transferred. Positive values, negative values and zero are all valid. A
negative value can describe the direction of an energy transfer under whatever
sign convention the user has chosen, for example power exported rather than
imported; the module never rejects a value because of its sign and never takes
an absolute value.

It converts units only. Power is not energy: the module never assumes a
duration, so it does not convert between watts and watt-hours and does not
calculate energy use, electricity cost, torque, motor efficiency or any other
derived quantity.

## Units

| Id | Label | Symbol |
|---|---|---|
| `w` | Watts (W) | W |
| `kw` | Kilowatts (kW) | kW |
| `mw` | Megawatts (MW) | MW |
| `hp-mech` | Mechanical horsepower | hp (mechanical) |
| `hp-metric` | Metric horsepower | hp (metric) |

`POWER_UNIT_LIST` holds them in that order. The tool's default is mechanical
horsepower to kilowatts.

"Horsepower" names several units of different size. Only mechanical
horsepower and metric horsepower are offered, as two separate units whose
labels and symbols always name the variant. There is no unqualified
"horsepower" or "hp" unit, and no electrical or boiler horsepower.

## Factors and provenance

The watt is the base. Each factor is built on demand from exact definitions in
rational arithmetic; no rounded reference-table coefficient is stored:

| Unit | Watts | Kind |
|---|---|---|
| W | 1 | base |
| kW | 1000 | SI prefix |
| MW | 1000000 | SI prefix |
| hp (mechanical) | 745.69987158227022 | derived exactly from 550 ft·lbf/s |
| hp (metric) | 735.49875 | derived exactly from 75 kgf·m/s |

Mechanical horsepower is 550 foot pound-force per second. With the
international foot (0.3048 m), the international pound (0.45359237 kg) and
standard gravity (9.80665 m/s²), one pound-force is 0.45359237 × 9.80665 N and

550 × 0.3048 × 0.45359237 × 9.80665 = 745.69987158227022 W, exactly.

Metric horsepower is 75 kilogram-force metre per second. One kilogram-force is
exactly 9.80665 N, so

75 × 9.80665 = 735.49875 W, exactly.

The two variants differ by about 1.4 %: one mechanical horsepower is exactly
1.013869665424 metric horsepower. Reference tables often print rounded values
such as 745.6999 W and 735.4988 W; those are rounded table entries, not the
definitions, and the module does not use them. 746 W is a different, electrical
horsepower and is not offered.

A conversion is `value × from-factor ÷ to-factor`. Sources (no runtime request
is made to any of them):

- OIML D 2:2007, *Legal units of measurement*, Annex B.4 and B.7
  (kilogram-force = 9.80665 N; metric horsepower = 735.49875 W):
  https://www.oiml.org/en/files/pdf_d/d002-e07.pdf#page=14
- Office québécois de la langue française, *Grand dictionnaire terminologique*,
  "cheval-vapeur métrique" (75 kilogram-force metre per second):
  https://vitrinelinguistique.oqlf.gouv.qc.ca/fiche-gdt/fiche/8877871/cheval-vapeur-metrique
- NIST SP 811, Appendix B.9, Power (mechanical horsepower = 550 ft·lbf/s, and
  rounded reference values for both variants):
  https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b9
- NIST Handbook 44 (2024), Appendix C, international foot and pound:
  https://nvlpubs.nist.gov/nistpubs/hb/2024/NIST.HB.44-2024.pdf
- BIPM SI Brochure, 9th edition, the watt, SI prefixes and standard gravity:
  https://www.bipm.org/documents/20126/41483022/SI-Brochure-9-EN.pdf

These references record both horsepower units for conversion. That a
metrology reference lists a legacy unit does not make it a recommended unit
for legal measurement; the watt is the SI unit of power.

## Interface

```ts
type PowerUnit = "w" | "kw" | "mw" | "hp-mech" | "hp-metric";
type PowerConversionError = Exclude<ConverterErrorCode, "negative-value" | "below-absolute-zero">;
type PowerField = "value" | "from" | "to" | "result";
type PowerConversionResult =
    | { ok: true; text: string; rounded: boolean }
    | { ok: false; code: PowerConversionError; field: PowerField };

convertPower(raw: string, from: PowerUnit, to: PowerUnit): PowerConversionResult
```

The checks run in the same order as the other converters, and same-unit
requests take the same path:

1. Source unit, then destination unit: an id outside the list returns
   `invalid-unit` on `from` or `to`.
2. Input grammar and bounds from the shared parser: `missing-value`,
   `invalid-value` or `input-out-of-range` on `value`, or
   `unsupported-arithmetic` on `result` when the browser has no BigInt.
3. The exact conversion, then the shared formatter: a result beyond the display
   bounds, or an operand beyond the defensive rational bound, returns
   `result-out-of-range` on `result`.

There is no sign check. Every spelling of zero, including `-0`, returns `0`.

Input grammar and bounds are those of Converter Arithmetic: at most 64 UTF-16
code units before the outer trim, an optional sign, at most 30 integer and 24
fractional ASCII digits, no commas, inner spaces or exponents. Results that end
are shown in full: 1 mechanical horsepower is 0.74569987158227022 kW and 1
metric horsepower is 0.73549875 kW. Any other result is rounded once to 18
significant digits, with halves rounded away from zero, and reported with
`rounded: true`; for example 1 W is 0.00134102208959502793 mechanical
horsepower and 0.00135962161730390432 metric horsepower. A nonzero result is
never displayed as zero.

With the accepted input bounds and these factors the result-range error cannot
be reached: the largest magnitude is just under 10^36 (MW to W, 36 integer
digits, below the 48-digit display bound), the longest exact fraction has 44
digits (24 input digits, the 14 of the mechanical horsepower factor and the 6
of the megawatt), and the smallest rounded magnitude is about 1.3 × 10^-27
(W to mechanical horsepower), well inside the 100 fractional digits. The
branch remains as a defensive guard.

## Tests

`powerConverter.test.ts` checks the module against an independent oracle that
does not read the production factor table or call the production formatter.
The oracle uses BigInt fractions built from the published definitions above.
It covers:

- labels, symbols and order;
- all 25 ordered pairs at signed inputs: an exact match when the expansion
  ends, otherwise a rounded value checked digit for digit against the oracle's
  own 18-significant-digit rounding, with the reported rounding flag;
- the anchors 1 MW = 1000 kW, 1 kW = 1000 W,
  1 hp (mechanical) = 745.69987158227022 W = 0.74569987158227022 kW,
  1 hp (metric) = 735.49875 W = 0.73549875 kW, −5 kW = −5000 W,
  −1 hp (mechanical) = −745.69987158227022 W and 0 MW = 0 W;
- the rounded conversions of 1 W to each horsepower and of metric to
  mechanical horsepower, and the exact mechanical to metric ratio;
- positive and negative identities, zero and signed zero in every pair, and
  sign symmetry;
- unknown units, including identity requests, an unqualified `hp` and
  prototype keys;
- grammar, whitespace and bounds, and missing BigInt;
- the smallest and largest positive and negative inputs, the unreachable
  range error, and monotonicity;
- round trips and inverse pairs within the propagated rounding.

`converterBound.test.ts` adds the 25 Power pairs, at both signs, to the shared
bound suite. `guideExample.test.tsx` recomputes the guide's examples through
`convertPower`.
