# Component: PressureConverterTool

`src/module/tool/converter/PressureConverterTool.tsx` (v0.8.0) is the client UI
for `pressure-converter`. It implements `ToolComponentProp`, owns interaction
state, delegates conversion to [Pressure Converter](../modules/PressureConverter.md)
and renders through [ConverterForm](ConverterForm.md) with id prefix
`pressure`. It is bound lazily in `componentRegistry.client.tsx`. It adds no
tokens, hooks, shared arithmetic or framework, and it does not change
`ConverterForm` or `converterArithmetic.ts`.

## Ownership

| Owner | Responsibility |
|---|---|
| `PressureConverterTool` | Value, From and To state; the successful result; the field error; focus requests; Convert, Enter, Swap units, Reset and Copy result; clipboard invalidation; `tool_executed` |
| `pressureConverter.ts` | Units, exact factors, validation and the typed result |
| `ConverterForm` | Presentation only: labels, options, messages and the result it is given |
| `useClipboardResult` | The clipboard write, its status and `tool_result_copied` |
| `ToolClientFrame` | `tool_opened` |

## Initial state

Value is blank, From is Pounds per square inch (psi) and To is Kilopascals
(kPa). The work surface is named "Pressure conversion" and the result surface
"Pressure result". There is no result, no error and no Copy button; the result
area says "Enter a pressure and select Convert." The page always shows the
note "Enter an absolute pressure of zero or greater. This tool does not convert
between gauge and absolute pressure."

Stable ids: `pressure-value`, `pressure-from`, `pressure-to`, `pressure-convert`,
`pressure-swap`, `pressure-reset`, and after a successful conversion
`pressure-result-value`, `pressure-copy` and, for a rounded result,
`pressure-rounded-notice`.

## Interaction

- Nothing converts while typing. Convert or Enter runs one conversion.
- Editing Value, From or To clears the result, any error and the copy status.
- Swap units exchanges From and To, keeps the raw Value, clears the result and
  does not convert.
- Reset restores a blank Value, psi and kPa, clears everything and focuses
  Value.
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
| `missing-value` | Enter a pressure. |
| `invalid-value` | Enter a plain decimal number, such as 2, 0.5 or 1250. |
| `input-out-of-range` | Use at most 30 digits before the decimal point and 24 after it. |
| `invalid-unit` | Choose a unit from the list. |
| `negative-value` | Absolute pressure cannot be negative. Enter zero or a positive amount. |
| `result-out-of-range` | This result is outside the supported range. |
| `unsupported-arithmetic` | This browser does not support the exact arithmetic this converter needs. |

## Copy, telemetry and privacy

Copy result writes exactly the displayed number, one space and the destination
symbol, for example `100 kPa` or `6.89475729316836134 kPa`. It never includes
"≈" or the rounding notice. It uses `useClipboardResult` with the boundary
`PressureConverterTool.handleCopy`; a failure shows the form's manual-copy
message.

Each successful explicit conversion sends one `tool_executed` event with only
`{ toolId, slug }`. Mounting, editing, Swap units, Reset and failed conversions
send nothing. Values, units and results are never stored, never read from or
written to the page address, and never sent to analytics, diagnostics or the
network. The tool works offline once the page has been loaded by the current
service-worker generation, and it is not eligible for advertising.

## Tests

- Component: `PressureConverterTool.test.tsx`, using the real domain module and
  form.
- Unit: `clipboardConsumer.test.tsx`, `guideExample.test.tsx`,
  `componentRegistry.client.test.ts` and `toolLoadingBoundary.test.ts`.
- Browser: `v080-pressure-converter.spec.ts`, `v080-catalog-privacy.spec.ts`,
  `v080-offline.spec.ts` and `catalog-loading.spec.ts`.
