# Module: Energy Converter

`src/module/tool/converter/energyConverter.ts` is the pure domain module for
`energy-converter` (v0.8.0). It has no React or browser dependency, imports
only [Converter Arithmetic](ConverterArithmetic.md) and imports no other
converter's domain module.

## Quantity

The module converts a signed scalar amount of energy. Positive values, negative
values and zero are all valid. A signed value can describe an energy change or
an energy transfer under whatever sign convention the user has chosen; the
module does not decide whether a stored amount of energy must be positive or
negative, and it never rejects a value because of its sign.

It converts units only. It does not calculate power, electricity cost,
consumption duration, food or nutrition values, mass-energy equivalence or
temperature.

## Units

| Id | Label | Symbol |
|---|---|---|
| `j` | Joules (J) | J |
| `kj` | Kilojoules (kJ) | kJ |
| `mj` | Megajoules (MJ) | MJ |
| `wh` | Watt-hours (Wh) | Wh |
| `kwh` | Kilowatt-hours (kWh) | kWh |
| `cal-th` | Thermochemical calories (cal (th)) | cal (th) |
| `kcal-th` | Thermochemical kilocalories (kcal (th)) | kcal (th) |
| `btu-it` | International Table British thermal units (BTU (IT)) | BTU (IT) |

`ENERGY_UNIT_LIST` holds them in that order. The tool's default is kWh to MJ.

The calorie and the British thermal unit each exist in several variants of
different size. Only the thermochemical calorie and kilocalorie and the
International Table British thermal unit are offered, and their labels and
symbols always name the variant. There is no unqualified "calorie", "Calorie",
"kcal" or "BTU" unit, and no International Table calorie, 15 °C calorie or
mean BTU.

## Factors and provenance

The joule is the base. Each factor is built on demand from exact definitions in
rational arithmetic; no truncated reference-table coefficient is stored:

| Unit | Joules | Kind |
|---|---|---|
| J | 1 | base |
| kJ | 1000 | SI prefix |
| MJ | 1000000 | SI prefix |
| Wh | 3600 | derived exactly (1 W × 3600 s) |
| kWh | 3600000 | derived exactly (1000 Wh) |
| cal (th) | 4.184 | defining |
| kcal (th) | 4184 | defining (1000 cal (th)) |
| BTU (IT) | 1055.05585262 | defining, exact |

The International Table British thermal unit is exactly 1055.05585262 J. The
same value follows from the International Table calorie (4.1868 J), the
international pound (453.59237 g) and the ratio of the Fahrenheit and Celsius
degree intervals (5/9): 4.1868 × 453.59237 × 5/9 = 1055.05585262 J. The
International Table calorie appears only in that derivation; it is a different
unit from the thermochemical calorie (4.184 J) the converter offers.

A conversion is `value × from-factor ÷ to-factor`. Sources (no runtime request
is made to any of them):

- NIST SP 811 (2008), thermochemical calorie and International Table British
  thermal unit:
  https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication811e2008.pdf
- BIPM SI Brochure, 9th edition, the joule, SI prefixes and the hour (3600 s):
  https://www.bipm.org/documents/20126/41483022/SI-Brochure-9-EN.pdf
- NIST Handbook 44 (2024), Appendix C, international pound:
  https://nvlpubs.nist.gov/nistpubs/hb/2024/NIST.HB.44-2024.pdf

## Interface

```ts
type EnergyUnit = "j" | "kj" | "mj" | "wh" | "kwh" | "cal-th" | "kcal-th" | "btu-it";
type EnergyConversionError = Exclude<ConverterErrorCode, "negative-value" | "below-absolute-zero">;
type EnergyField = "value" | "from" | "to" | "result";
type EnergyConversionResult =
    | { ok: true; text: string; rounded: boolean }
    | { ok: false; code: EnergyConversionError; field: EnergyField };

convertEnergy(raw: string, from: EnergyUnit, to: EnergyUnit): EnergyConversionResult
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
are shown in full. Any other result is rounded once to 18 significant digits,
with halves rounded away from zero, and reported with `rounded: true`; for
example 1 J is 1/3600 Wh, shown as 0.000277777777777777778. A nonzero result is
never displayed as zero.

With the accepted input bounds and these factors the result-range error cannot
be reached: the largest magnitude is about 3.6 × 10^36 (kWh to J, 37 integer
digits, below the 48-digit display bound), the longest exact fraction has 32
digits (24 input digits plus the 8 of the BTU factor), and the smallest
rounded magnitude is about 2.8 × 10^-31 (J to kWh), well inside the 100
fractional digits. The branch remains as a defensive guard.

## Tests

`energyConverter.test.ts` checks the module against an independent oracle that
does not read the production factor table or call the production formatter. The
oracle uses BigInt fractions built from the published values above, with the
BTU also rebuilt from the International Table calorie, the pound and 5/9. It
covers:

- labels, symbols and order;
- all 64 ordered pairs at signed inputs: an exact match when the expansion
  ends, otherwise a rounded value within half a unit in the 18th significant
  digit of the exact value, with the reported rounding flag;
- the anchors 1 kWh = 3600000 J = 3.6 MJ, 1 Wh = 3600 J, 1 kcal (th) = 4184 J,
  1 cal (th) = 4.184 J, 1000 cal (th) = 1 kcal (th),
  1 BTU (IT) = 1055.05585262 J, −2 kWh = −7.2 MJ, −1 Wh = −3600 J and the
  rounded 1 J ≈ 0.000277777777777777778 Wh;
- positive and negative identities, zero and signed zero in every pair, and
  sign symmetry;
- unknown units, including identity requests and prototype keys;
- grammar, whitespace and bounds, and missing BigInt;
- the smallest and largest positive and negative inputs, the unreachable
  range error, and monotonicity;
- round trips and inverse pairs within the propagated rounding.

`converterBound.test.ts` adds the 64 Energy pairs, at both signs, to the shared
bound suite. `guideExample.test.tsx` recomputes the guide's examples through
`convertEnergy`.
