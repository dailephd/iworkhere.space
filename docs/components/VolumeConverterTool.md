# Component: VolumeConverterTool

`src/module/tool/converter/VolumeConverterTool.tsx` (v0.7.0 B2) is the client UI
for `volume-converter`. It implements `ToolComponentProp`, owns interaction
state, delegates conversion to [Volume Converter](../modules/VolumeConverter.md)
and renders through [ConverterForm](ConverterForm.md) with id prefix `volume`.
It is bound lazily in `componentRegistry.client.tsx`.

## Initial state

Value blank, From Litres (L), To US liquid gallons, no result, no error, no
Copy button. The page always states that volumes cannot be negative and that
1 US liquid gallon is 3.785411784 L and 1 Imperial gallon is 4.54609 L.

## Interaction, results and copy

The same contract as [TemperatureConverterTool](TemperatureConverterTool.md):
conversion only on Convert or Enter; any edit, unit change, Swap units or Reset
clears the result and errors and invalidates the copy status; Swap keeps the
typed text; Reset restores the defaults and focuses Value; a field error moves
focus to its control. Copy result writes exactly the displayed number, one
space and the system-qualified symbol (for example `1 US liquid gal`), through
`useClipboardResult` with boundary `VolumeConverterTool.handleCopy`.

Error messages: "Enter a volume.", "Enter a plain decimal number, such as 2,
0.5 or 1250.", "Use at most 30 digits before the decimal point and 24 after
it.", "Choose a unit from the list.", "A volume cannot be negative. Enter zero
or a positive amount.", "This result is outside the supported range." and "This
browser does not support the exact arithmetic this converter needs."

## Telemetry and privacy

One identity-only `tool_executed` per successful submission and
`tool_result_copied` from the clipboard hook. Values, units and results are not
stored, read from or written to the page address, or sent anywhere. The tool is
ineligible for advertising.

## Tests

`VolumeConverterTool.test.tsx` (31 tests, real domain module and form),
`clipboardConsumer.test.tsx`, `guideExample.test.tsx`, and in the browser
`v070-volume-converter.spec.ts`, `v070-catalog-privacy.spec.ts`,
`v070-offline.spec.ts`, `catalog-loading.spec.ts`,
`sitewide-tool-theme.spec.ts` and `test/telemetry/tool-open.spec.ts`.
