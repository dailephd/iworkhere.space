# Module: Area Converter

`src/module/tool/converter/areaConverter.ts` is the pure domain module for
`area-converter` (v0.7.0 B2). It has no React or browser dependency and uses
[Converter Arithmetic](ConverterArithmetic.md).

## Units

| Id | Label | Symbol |
|---|---|---|
| `mm2` | Square millimetres (mm²) | mm² |
| `cm2` | Square centimetres (cm²) | cm² |
| `m2` | Square metres (m²) | m² |
| `km2` | Square kilometres (km²) | km² |
| `ha` | Hectares (ha) | ha |
| `in2` | Square inches (in²) | in² |
| `ft2` | Square feet (ft²) | ft² |
| `yd2` | Square yards (yd²) | yd² |
| `acre` | International acres (ac) | ac |
| `mi2` | Square miles (mi²) | mi² |

`AREA_UNIT_LIST` holds them in that order.

## Factors and provenance

The square metre is the base. Each square unit squares its exact defining
length in rational arithmetic; a linear factor is never reused as an area
factor:

- Lengths: mm 0.001 m, cm 0.01 m, km 1000 m, in 0.0254 m, ft 0.3048 m,
  yd 0.9144 m, mi 1609.344 m.
- 1 hectare = 10000 m².
- 1 international acre = 43560 ft² = 4046.8564224 m².
- 1 international square mile = 2589988.110336 m² (640 acres).

A conversion is `value × from-factor ÷ to-factor`. Source: NIST SP 811 and
Handbook 44. US survey units are not supported. Source URLs (recorded in the
frozen plan section 4.6, planner-verified 2026-12-10; no runtime request is made
to any of them):

- NIST international-foot area and mile definitions: https://www.nist.gov/pml/us-surveyfoot/revised-unit-conversion-factors
- NIST exact inch: https://www.nist.gov/pml/owm/si-units-length
- NIST SP 811 Chapter 5 (hectare): https://www.nist.gov/pml/special-publication-811/nist-guide-si-chapter-5-units-outside-si

## Interface

`convertArea(raw: string, from: AreaUnit, to: AreaUnit)` returns
`{ ok: true, text, rounded }` or `{ ok: false, code, field }`, with the same
check order as the other converters: source unit, destination unit, input
grammar, negative value, arithmetic and display bounds. Areas cannot be
negative; every spelling of zero returns `0`.

## Tests

`areaConverter.test.ts` (256 tests): labels and symbols, 18 reference vectors
(1 m² = 1000000 mm² = 10000 cm², 1 km² = 1000000 m², 1 ha = 10000 m²,
1 ft² = 144 in² = 0.09290304 m², 1 yd² = 9 ft², 1 acre = 43560 ft² =
4046.8564224 m², 1 mi² = 2589988.110336 m² = 640 acres), squared-versus-linear
checks, rounding disclosure, every identity, zero and negative forms in all
100 pairs, smallest and largest inputs, grammar, unknown and survey units,
missing BigInt, and an independent square-metre-literal oracle with round trips
over all 100 pairs. Mutation controls (linear instead of squared factors,
reversed direction, wrong acre, wrong hectare, omitted negative check) were
each detected. `guideExample.test.tsx` recomputes the guide's examples through
`convertArea`.
