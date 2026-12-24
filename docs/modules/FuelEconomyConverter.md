# Module: Fuel Economy Converter

`src/module/tool/converter/fuelEconomyConverter.ts` is the pure domain module
for `fuel-economy-converter` (v0.8.0). It has no React or browser dependency,
imports only [Converter Arithmetic](ConverterArithmetic.md) and imports no
other converter's domain module. It does not import the Volume or Speed
converter: the mile and both gallons are defined again locally from their
exact definitions.

## Quantity

Fuel economy is stated in two opposite ways:

- **Fuel efficiency** is distance per volume of fuel: miles per gallon or
  kilometres per litre. A higher number means less fuel is used.
- **Fuel consumption** is volume of fuel per distance: litres per 100
  kilometres. A lower number means less fuel is used.

The two are reciprocal, so the conversion is not one linear scale factor.
Doubling miles per gallon halves litres per 100 kilometres.

Every supported value is a strictly positive amount. This is a product-domain
choice for this tool, not a claim that zero fuel use is physically
impossible: the reciprocal relationship between efficiency and consumption
has no finite value at zero, and the tool keeps one finite contract for every
unit pair. Zero, `-0`, `+0` and negative values are therefore rejected for
every pair, including same-unit requests.

The module converts units only. It does not calculate trip cost, fuel used for
a distance, emissions, energy content or electric-vehicle efficiency.

## Units

| Id | Label | Symbol | Kind |
|---|---|---|---|
| `mpg-us` | Miles per US liquid gallon (mpg US) | mpg (US) | efficiency |
| `mpg-imp` | Miles per Imperial gallon (mpg Imperial) | mpg (Imperial) | efficiency |
| `km-l` | Kilometres per litre (km/L) | km/L | efficiency |
| `l-100km` | Litres per 100 kilometres (L/100 km) | L/100 km | consumption |

`FUEL_ECONOMY_UNIT_LIST` holds them in that order. The tool's default is US
mpg to L/100 km.

"Miles per gallon" names two different units because the US liquid gallon and
the Imperial gallon differ by about 20 %. Both are offered as separate units
whose labels and symbols always name the gallon. There is no unqualified
"mpg" unit.

## Defining constants and provenance

Each constant is built on demand from its exact definition in rational
arithmetic. No rounded reference-table coefficient is stored, and no BigInt
is created while the module loads.

| Constant | Exact value | Definition |
|---|---|---|
| M, international mile | 1.609344 km | 1609.344 m |
| international inch | 0.0254 m | 2.54 cm |
| G_US, US liquid gallon | 3.785411784 L | 231 cubic inches = 231 × (0.0254 m)³ × 1000 L/m³ |
| G_IMP, Imperial gallon | 4.54609 L | 4.54609 dm³ |

The US gallon is derived from 231 cubic inches rather than stored as a decimal
coefficient. Sources (no runtime request is made to any of them):

- NIST Handbook 44 (2024), Appendix C, the international inch, the
  international mile and the US gallon of 231 cubic inches:
  https://nvlpubs.nist.gov/nistpubs/hb/2024/NIST.HB.44-2024.pdf
- NIST SP 811 (2008 edition), the litre and customary-unit conversions:
  https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication811e2008.pdf
- UK Weights and Measures Act 1985, Schedule 1, the gallon of 4.54609 cubic
  decimetres: https://www.legislation.gov.uk/ukpga/1985/72/schedule/1

These are the same definitions used by the Volume and Speed converters.

## Algorithm

The canonical quantity is efficiency `e` in kilometres per litre. The parsed
input `x` is converted to `e`, then `e` to the destination value `y`:

| Unit | To canonical | From canonical |
|---|---|---|
| `mpg-us` | e = x × M ÷ G_US | y = e × G_US ÷ M |
| `mpg-imp` | e = x × M ÷ G_IMP | y = e × G_IMP ÷ M |
| `km-l` | e = x | y = e |
| `l-100km` | e = 100 ÷ x | y = 100 ÷ e |

Efficiency units convert to each other linearly. Any path between an
efficiency unit and L/100 km is reciprocal: L/100 km is never treated as
another fixed scale factor, and the reciprocal is 100 ÷ x, never x ÷ 100.

All steps are exact rational operations from Converter Arithmetic. The
canonical value is never rounded and the result is never converted through a
displayed decimal. Rounding happens once, in the shared formatter. A valid
same-unit request returns the parsed exact value, after the unit, grammar and
positivity checks.

Because every accepted value is positive, every division has a nonzero
divisor and every result is positive and finite.

## Interface

```ts
type FuelEconomyUnit = "mpg-us" | "mpg-imp" | "km-l" | "l-100km";
interface FuelEconomyUnitDefinition { id: FuelEconomyUnit; label: string; symbol: string }
type FuelEconomyConversionError =
    | Exclude<ConverterErrorCode, "negative-value" | "below-absolute-zero">
    | "non-positive-value";
type FuelEconomyField = "value" | "from" | "to" | "result";
type FuelEconomyConversionResult =
    | { ok: true; text: string; rounded: boolean }
    | { ok: false; code: FuelEconomyConversionError; field: FuelEconomyField };

convertFuelEconomy(raw: string, from: FuelEconomyUnit, to: FuelEconomyUnit): FuelEconomyConversionResult
```

`non-positive-value` is local to this module. It is not added to the shared
`ConverterErrorCode` union.

The checks run in this order, and same-unit requests take the same path:

1. Source unit, then destination unit: an id outside the list returns
   `invalid-unit` on `from` or `to`.
2. Input grammar and bounds from the shared parser: `missing-value`,
   `invalid-value` or `input-out-of-range` on `value`, or
   `unsupported-arithmetic` on `result` when the browser has no BigInt.
3. Strict positivity: a parsed value that is zero or negative, including `-0`
   and `+0`, returns `non-positive-value` on `value`. This check runs before
   any reciprocal operation.
4. The exact conversion, then the shared formatter: a result beyond the
   display bounds, or an operand beyond the defensive rational bound, returns
   `result-out-of-range` on `result`.

## Bounds and formatting

Input grammar and bounds are those of Converter Arithmetic: at most 64 UTF-16
code units before the outer trim, an optional sign, at most 30 integer and 24
fractional ASCII digits, no commas, inner spaces or exponents. Reduced
rational parts are limited to 256 digits; displayed results to 48 integer and
100 fractional digits.

A result whose decimal expansion ends is shown in full and exactly:
10 km/L is 10 L/100 km, 20 km/L is 5 L/100 km, 2.5 L/100 km is 40 km/L, and
the smallest accepted input, 0.000000000000000000000001 L/100 km, is exactly
100000000000000000000000000 km/L. Any other result is rounded once to 18
significant digits, halves away from zero, and reported with `rounded: true`;
for example 30 US mpg is 7.84048611111111111 L/100 km (exactly 112903/14400)
and 1 US mpg is 1.20094992550485493 Imperial mpg. A nonzero result is never
shown as zero.

Unlike the linear converters, the range error is reachable with valid input.
A reciprocal of a long input that is a power of two divided by a power of ten
ends, but may need more than 100 fractional digits: for example
830767497365572420564879412675.21536 km/L (2^116 ÷ 10^5) converts to an
exact L/100 km value with 109 fractional digits. Such a result is reported as
`result-out-of-range` rather than cut short. Integer parts stay far below the
48-digit bound (at most 31 digits), rounded results stay far inside the 100
fractional digits (the smallest is about 10^-28), and reduced rational parts
stay far below 256 digits, so those limits are defensive only.

## Tests

`fuelEconomyConverter.test.ts` checks the module against an independent
oracle written in the test. The oracle does not read the production unit
list or factors and does not call the production formatter; it uses BigInt
fractions built from the definitions above and its own rounding. It covers:

- labels, symbols and order, and the distinct US and Imperial units;
- all 16 ordered pairs at several positive inputs, exact text when the
  expansion ends and digit-for-digit rounded text otherwise, with the rounding
  flag;
- the exact anchors 10 km/L = 10 L/100 km, 20 km/L = 5 L/100 km,
  5 L/100 km = 20 km/L, 2.5 L/100 km = 40 km/L and 1 L/100 km = 100 km/L, and
  the rounded anchors for 1 and 30 US mpg, 1 Imperial mpg and US to Imperial
  mpg;
- doubling mpg halves L/100 km, doubling L/100 km halves km/L, and
  monotonicity by exact comparison: increasing between efficiency units,
  decreasing between efficiency and consumption;
- exact reciprocal round trips and round trips through displayed values
  within the propagated rounding bound;
- zero, `-0`, `+0` and negative values rejected for every pair, including
  identities;
- unknown units, grammar, whitespace, bounds, missing BigInt, the smallest
  and largest inputs and the reachable range error.

`converterBound.test.ts` adds the 16 Fuel Economy pairs to the shared bound
suite. `guideExample.test.tsx` recomputes the guide's examples through
`convertFuelEconomy`.
