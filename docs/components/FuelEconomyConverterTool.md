# Component: FuelEconomyConverterTool

`src/module/tool/converter/FuelEconomyConverterTool.tsx` (v0.8.0) is the
client UI for `fuel-economy-converter`. It implements `ToolComponentProp`,
owns interaction state, delegates conversion to
[Fuel Economy Converter](../modules/FuelEconomyConverter.md) and renders
through [ConverterForm](ConverterForm.md) with id prefix `fuel-economy`. It is
bound lazily in `componentRegistry.client.tsx`. It adds no tokens, hooks,
shared arithmetic or framework, and it does not change `ConverterForm` or
`converterArithmetic.ts`. It contains no conversion formula: every
mathematical step, including the reciprocal, belongs to the domain module.

## Ownership

| Owner | Responsibility |
|---|---|
| `FuelEconomyConverterTool` | Value, From and To state; the successful result; the field error and its message, including the domain-local `non-positive-value`; focus requests; Convert, Enter, Swap units, Reset and Copy result; clipboard invalidation; `tool_executed` |
| `fuelEconomyConverter.ts` | Units, exact constants, strict positivity, linear and reciprocal conversion and the typed result |
| `ConverterForm` | Presentation only: labels, options, messages and the result it is given |
| `useClipboardResult` | The clipboard write, its status and `tool_result_copied` |
| `ToolClientFrame` | `tool_opened` |

## Initial state

Value is blank, From is Miles per US liquid gallon (mpg US) and To is Litres
per 100 kilometres (L/100 km). The work surface is named "Fuel economy
conversion" and the result surface "Fuel economy result". There is no
result, no error and no Copy button; the result area says "Enter a fuel
economy value and select Convert." The page always shows the note "Enter a
value greater than zero. US and Imperial mpg use different gallons. Higher
distance-per-volume efficiency means lower fuel consumption in litres per 100
kilometres." and the form's standard disclaimer.

The unit lists offer, in order, Miles per US liquid gallon (mpg US), Miles per
Imperial gallon (mpg Imperial), Kilometres per litre (km/L) and Litres per 100
kilometres (L/100 km).

Stable ids: `fuel-economy-value`, `fuel-economy-from`, `fuel-economy-to`,
`fuel-economy-convert`, `fuel-economy-swap`, `fuel-economy-reset`, and after a
successful conversion `fuel-economy-result-value`, `fuel-economy-copy` and,
for a rounded result, `fuel-economy-rounded-notice`.

## Interaction

- Nothing converts on mount, while typing, on a unit change or on Swap.
  Convert or Enter runs one conversion.
- Only values greater than zero convert. Zero, `-0`, `+0` and negative values
  show "Enter a fuel economy value greater than zero." on Value, mark it
  invalid and focus it. This also applies when From and To are the same unit.
- Editing Value, From or To clears the result, any error and the copy status.
- Swap units exchanges From and To, keeps the raw Value (never the previous
  result), clears the result and does not convert.
- Reset restores a blank Value, US mpg and L/100 km, clears everything and
  focuses Value.
- A field error is announced, marks its field invalid and focuses it. A result
  error is shown below the note and moves no focus.
- A rounded result is marked visibly with "≈", announced as "approximately",
  and followed by the notice "Rounded to 18 significant digits". Long results
  wrap inside the result surface.
- A theme change keeps the entered value and the result. Reloading the page
  clears them.

## Messages

| Code | Message |
|---|---|
| `missing-value` | Enter a fuel economy value. |
| `invalid-value` | Enter a plain decimal number, such as 2, 0.5 or 1250. |
| `input-out-of-range` | Use at most 30 digits before the decimal point and 24 after it. |
| `non-positive-value` | Enter a fuel economy value greater than zero. |
| `invalid-unit` | Choose a unit from the list. |
| `result-out-of-range` | This result is outside the supported range. |
| `unsupported-arithmetic` | This browser does not support the exact arithmetic this converter needs. |

## Copy, telemetry and privacy

Copy result writes exactly the displayed number, one space and the destination
symbol, for example `7.84048611111111111 L/100 km`, `20 km/L`,
`30 mpg (US)` or `1.20094992550485493 mpg (Imperial)`. The mpg symbols always
name the gallon, `mpg (US)` or `mpg (Imperial)`, so a copied value is never an
unqualified mpg. It never includes "≈" or the rounding notice. It uses
`useClipboardResult` with the boundary `FuelEconomyConverterTool.handleCopy`;
a failure shows the form's manual-copy message, and a copy attempt that
finishes after the result changed is ignored.

Each successful explicit conversion sends one `tool_executed` event with only
`{ toolId, slug }`. Mounting, editing, Swap units, Reset and failed
conversions send nothing. Values, units and results are never stored, never
read from or written to the page address, and never sent to analytics,
diagnostics or the network. The tool works offline once the page has been
loaded by the current service-worker generation, it is not precached, and it
is not eligible for advertising.

## Tests

- Component: `FuelEconomyConverterTool.test.tsx`, using the real domain module
  and form.
- Unit: `clipboardConsumer.test.tsx`, `guideExample.test.tsx`,
  `componentRegistry.client.test.ts` and `toolLoadingBoundary.test.ts`.
- Browser: `v080-fuel-economy-converter.spec.ts`,
  `v080-catalog-privacy.spec.ts`, `v080-offline.spec.ts` and
  `catalog-loading.spec.ts`.
