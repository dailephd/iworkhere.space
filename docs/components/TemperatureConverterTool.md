# Component: TemperatureConverterTool

`src/module/tool/converter/TemperatureConverterTool.tsx` (v0.7.0 B1) is the
client UI for `temperature-converter`. It implements `ToolComponentProp`, owns
only interaction state and delegates all conversion to
[Temperature Converter](../modules/TemperatureConverter.md). It is bound lazily
in `componentRegistry.client.tsx`. Since B2 it renders through the shared
[ConverterForm](ConverterForm.md) (id prefix `temperature`); its ids, markup,
messages and behavior below are unchanged by that extraction.

## Initial state

Value blank, From Celsius, To Fahrenheit, no result, no error, no Copy button.

## Interaction

- Controls: Value (a text input, so a minus sign can be typed everywhere),
  From, To, Convert, Swap units, Reset and, after a success, Copy result.
- Conversion is explicit: Convert or Enter. Mounting, typing, changing a unit,
  Swap and Reset never convert.
- Any edit clears the result and errors and invalidates the copy status.
- Swap units exchanges From and To and keeps the typed text exactly.
- Reset restores the initial state and focuses Value.

## Result and errors

- A result shows the number and destination symbol. A rounded result is marked
  approximate and shows "Rounded to 18 significant digits".
- A field error clears any result, is linked to its control with
  `aria-describedby`, sets `aria-invalid`, uses `role="alert"` and moves focus
  to the control. Errors with no field (unsupported arithmetic, result range)
  appear above the actions.
- The result region is a polite status region.
- The page always states the absolute-zero limits and that exact conversion does
  not establish measurement accuracy.

## Copy

Copy result writes exactly the displayed number, one space and the destination
symbol (for example `32 °F`), without the approximation mark or notice. It uses
`useClipboardResult` with boundary `TemperatureConverterTool.handleCopy`, so
stale completions are ignored.

## Layout

One row of Value, From and To from the `sm` breakpoint; stacked below it.
Controls and actions use the shared 44px classes. Long results wrap. Only
existing theme tokens are used, and changing the appearance keeps all state.

## Telemetry and privacy

One `tool_executed` per successful submission and `tool_result_copied` from the
clipboard hook, both with only `toolId` and `slug`. `ToolClientFrame` remains
the sole owner of `tool_opened`. Values, units and results are not stored, read
from or written to the page address, or sent anywhere. The tool is ineligible
for advertising.

## Tests

`TemperatureConverterTool.test.tsx` (real domain module),
`clipboardConsumer.test.tsx`, and in the browser
`v070-temperature-converter.spec.ts`, `v070-catalog-privacy.spec.ts`,
`v070-offline.spec.ts`, `catalog-loading.spec.ts` and
`test/telemetry/tool-open.spec.ts`.
