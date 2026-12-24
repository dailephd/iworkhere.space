# Component: PowerConverterTool

`src/module/tool/converter/PowerConverterTool.tsx` (v0.8.0) is the client UI
for `power-converter`. It implements `ToolComponentProp`, owns interaction
state, delegates conversion to [Power Converter](../modules/PowerConverter.md)
and renders through [ConverterForm](ConverterForm.md) with id prefix `power`.
It is bound lazily in `componentRegistry.client.tsx`. It adds no tokens, hooks,
shared arithmetic or framework, and it does not change `ConverterForm` or
`converterArithmetic.ts`.

## Ownership

| Owner | Responsibility |
|---|---|
| `PowerConverterTool` | Value, From and To state; the successful result; the field error; focus requests; Convert, Enter, Swap units, Reset and Copy result; clipboard invalidation; `tool_executed` |
| `powerConverter.ts` | Units, exact factors, validation and the typed result |
| `ConverterForm` | Presentation only: labels, options, messages and the result it is given |
| `useClipboardResult` | The clipboard write, its status and `tool_result_copied` |
| `ToolClientFrame` | `tool_opened` |

## Initial state

Value is blank, From is Mechanical horsepower and To is Kilowatts (kW). The
work surface is named "Power conversion" and the result surface "Power result".
There is no result, no error and no Copy button; the result area says "Enter a
power value and select Convert." The page always shows the note "Enter a
positive or negative power value, or zero. Mechanical and metric horsepower are
different units. This tool does not calculate energy or duration." and the
form's standard disclaimer.

Stable ids: `power-value`, `power-from`, `power-to`, `power-convert`,
`power-swap`, `power-reset`, and after a successful conversion
`power-result-value`, `power-copy` and, for a rounded result,
`power-rounded-notice`.

## Interaction

- Nothing converts while typing. Convert or Enter runs one conversion.
- Positive, negative and zero values convert; a sign is never an error. `-0`
  is shown as `0`.
- Editing Value, From or To clears the result, any error and the copy status.
- Swap units exchanges From and To, keeps the raw Value, clears the result and
  does not convert.
- Reset restores a blank Value, mechanical horsepower and kilowatts, clears
  everything and focuses Value.
- A field error is announced, marks its field invalid and focuses it. A result
  error is shown below the note and moves no focus.
- A rounded result is marked visibly with "≈", announced as "approximately",
  and followed by the notice "Rounded to 18 significant digits". Long results,
  including long negative results, wrap inside the result surface.
- A theme change keeps the entered value and the result. Reloading the page
  clears them.

## Messages

| Code | Message |
|---|---|
| `missing-value` | Enter a power value. |
| `invalid-value` | Enter a plain decimal number, such as -2, 0.5 or 1250. |
| `input-out-of-range` | Use at most 30 digits before the decimal point and 24 after it. |
| `invalid-unit` | Choose a unit from the list. |
| `result-out-of-range` | This result is outside the supported range. |
| `unsupported-arithmetic` | This browser does not support the exact arithmetic this converter needs. |

## Copy, telemetry and privacy

Copy result writes exactly the displayed number, one space and the destination
symbol, for example `0.74569987158227022 kW`, `1000 kW`, `-5000 W`,
`1.013869665424 hp (metric)` or `0.00134102208959502793 hp (mechanical)`. The
horsepower symbols always name the variant, `hp (mechanical)` or
`hp (metric)`, so a copied value is never an unqualified horsepower. It never
includes "≈" or the rounding notice. It uses `useClipboardResult` with the
boundary `PowerConverterTool.handleCopy`; a failure shows the form's
manual-copy message.

Each successful explicit conversion sends one `tool_executed` event with only
`{ toolId, slug }`. Mounting, editing, Swap units, Reset and failed conversions
send nothing. Values, units and results are never stored, never read from or
written to the page address, and never sent to analytics, diagnostics or the
network. The tool works offline once the page has been loaded by the current
service-worker generation, and it is not eligible for advertising.

## Tests

- Component: `PowerConverterTool.test.tsx`, using the real domain module and
  form.
- Unit: `clipboardConsumer.test.tsx`, `guideExample.test.tsx`,
  `componentRegistry.client.test.ts` and `toolLoadingBoundary.test.ts`.
- Browser: `v080-power-converter.spec.ts`, `v080-catalog-privacy.spec.ts`,
  `v080-offline.spec.ts` and `catalog-loading.spec.ts`.
