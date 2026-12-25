# Module: Temperature Converter

`src/module/tool/converter/temperatureConverter.ts` is the pure domain module
for `temperature-converter` (v0.7.0 B1). It has no React or browser dependency
and uses [Converter Arithmetic](ConverterArithmetic.md).

## Units

| Id | Label | Symbol |
|---|---|---|
| `c` | Celsius (°C) | °C |
| `f` | Fahrenheit (°F) | °F |
| `k` | Kelvin (K) | K |

`TEMPERATURE_UNIT_LIST` holds them in that order.

## Formulas and provenance

Conversion goes through kelvin with exact rationals:

- `K = °C + 273.15`
- `K = (°F + 459.67) × 5/9`
- `°C = K - 273.15`
- `°F = K × 9/5 - 459.67`

Source: NIST Special Publication 811, Guide for the Use of the International
System of Units, Appendix B.9,
<https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b9>.

## Absolute zero

A value below `-273.15 °C`, `-459.67 °F` or `0 K` is
`below-absolute-zero`, compared exactly against the source unit, including when
source and destination are the same. Exactly absolute zero is accepted.

## Interface

`convertTemperature(raw: string, from: TemperatureUnit, to: TemperatureUnit)`
returns either `{ ok: true, text, rounded }` or
`{ ok: false, code, field }`, where `field` is `value`, `from`, `to` or
`result`. Checks run in order: source unit, destination unit, input grammar,
absolute zero, arithmetic and display bounds. Unknown unit ids, including
object prototype names, are `invalid-unit`.

Numeric input and display rules are those of Converter Arithmetic: plain
decimals with at most 30 integer and 24 fraction digits; terminating results in
full; other results rounded to 18 significant digits and reported as rounded.

## Supported and excluded

Supported: absolute temperature readings in Celsius, Fahrenheit and Kelvin.
Excluded: temperature differences and intervals, Rankine and other scales.
Exact conversion of an entered value says nothing about the accuracy of the
measurement.

## Tests

`temperatureConverter.test.ts` uses hand-written reference vectors, all nine
ordered unit pairs, the absolute-zero boundaries at the 24th decimal place, an
independently written fraction oracle (`F = C × 9/5 + 32`) and round trips with
a bound derived from the display quantum. `guideExample.test.tsx` recomputes
the guide's examples and claims through `convertTemperature`.
