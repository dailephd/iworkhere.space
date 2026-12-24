# Module: Volume Converter

`src/module/tool/converter/volumeConverter.ts` is the pure domain module for
`volume-converter` (v0.7.0 B2). It has no React or browser dependency and uses
[Converter Arithmetic](ConverterArithmetic.md).

## Units

| Id | Label | Symbol |
|---|---|---|
| `ml` | Millilitres (mL) | mL |
| `l` | Litres (L) | L |
| `m3` | Cubic metres (m³) | m³ |
| `cm3` | Cubic centimetres (cm³) | cm³ |
| `us-fl-oz` | US fluid ounces (US fl oz) | US fl oz |
| `us-pt` | US liquid pints (US liquid pt) | US liquid pt |
| `us-qt` | US liquid quarts (US liquid qt) | US liquid qt |
| `us-gal` | US liquid gallons (US liquid gal) | US liquid gal |
| `imp-fl-oz` | Imperial fluid ounces (imp fl oz) | imp fl oz |
| `imp-pt` | Imperial pints (imp pt) | imp pt |
| `imp-qt` | Imperial quarts (imp qt) | imp qt |
| `imp-gal` | Imperial gallons (imp gal) | imp gal |

`VOLUME_UNIT_LIST` holds them in that order. Every customary label and copied
symbol names its system, so no result is an ambiguous "oz" or "gal".

## Factors and provenance

The cubic metre is the base. Factors are built on demand from strings, so no
BigInt exists before a conversion is requested:

- mL = cm³ = 10⁻⁶ m³; L = 10⁻³ m³.
- US liquid gallon = 231 × (0.0254 m)³ = 0.003785411784 m³; US fluid ounce,
  pint and quart are 1/128, 1/8 and 1/4 of it.
- Imperial gallon = 0.00454609 m³; Imperial fluid ounce, pint and quart are
  1/160, 1/8 and 1/4 of it.

A conversion is `value × from-factor ÷ to-factor` in exact rationals. Sources:
NIST (SP 811, Handbook 44), the US Code of Federal Regulations and the UK
Weights and Measures Act 1985. Source URLs (recorded in the frozen plan section
4.6, planner-verified 2026-12-10; no runtime request is made to any of them):

- NIST exact inch: https://www.nist.gov/pml/owm/si-units-length
- US gallon of 231 cubic inches: https://www.govinfo.gov/content/pkg/CFR-2024-title16-vol1/xhtml/CFR-2024-title16-vol1-chapI-subchapE.html
- US liquid subdivisions (128 fluid ounces per gallon): https://www.ilga.gov/agencies/JCAR/EntirePart?titlepart=00800600
- UK Weights and Measures Act 1985, Schedule 1: https://www.legislation.gov.uk/ukpga/1985/72/schedule/1/2026-10-14
- NIST SP 811 Chapter 5 (litre): https://www.nist.gov/pml/special-publication-811/nist-guide-si-chapter-5-units-outside-si

## Interface

`convertVolume(raw: string, from: VolumeUnit, to: VolumeUnit)` returns
`{ ok: true, text, rounded }` or `{ ok: false, code, field }`. Checks run in
order: source unit, destination unit, input grammar, negative value, arithmetic
and display bounds. Same-unit conversions are validated like any other. A value
below zero (including `-0.000…1`) is `negative-value`; every spelling of zero
returns `0`.

## Supported and excluded

Supported: the twelve units above. Excluded: US dry measures, cups,
tablespoons, teaspoons, barrels and volume-to-mass conversion.

## Tests

`volumeConverter.test.ts` (351 tests): labels and symbols, 22 reference
vectors, US/Imperial distinction, rounding disclosure, every identity, zero and
negative forms in all 144 pairs, smallest and largest inputs, grammar, unknown
units, missing BigInt, and an independent millilitre-literal oracle with round
trips over all 144 pairs. Mutation controls (reversed direction, wrong US
gallon, US gallon confused with Imperial, wrong US and Imperial fluid-ounce
subdivisions, omitted negative check) were each detected. `guideExample.test.tsx`
recomputes the guide's examples through `convertVolume`.
