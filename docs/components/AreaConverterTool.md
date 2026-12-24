# Component: AreaConverterTool

`src/module/tool/converter/AreaConverterTool.tsx` (v0.7.0 B2) is the client UI
for `area-converter`. It implements `ToolComponentProp`, owns interaction
state, delegates conversion to [Area Converter](../modules/AreaConverter.md)
and renders through [ConverterForm](ConverterForm.md) with id prefix `area`. It
is bound lazily in `componentRegistry.client.tsx`.

## Initial state

Value blank, From Square metres (m²), To Square feet (ft²), no result, no
error, no Copy button. The page always states that areas cannot be negative and
that acres are international acres (43,560 square feet, or 4,046.8564224 m²).

## Interaction, results and copy

The same contract as [TemperatureConverterTool](TemperatureConverterTool.md)
and [VolumeConverterTool](VolumeConverterTool.md). Copy result writes exactly
the displayed number, one space and the unit symbol (for example `43560 ft²`),
through `useClipboardResult` with boundary `AreaConverterTool.handleCopy`.

Error messages match the Volume tool except "Enter an area." and "An area
cannot be negative. Enter zero or a positive amount."

## Telemetry and privacy

One identity-only `tool_executed` per successful submission and
`tool_result_copied` from the clipboard hook. Values, units and results are not
stored, read from or written to the page address, or sent anywhere. The tool is
ineligible for advertising.

## Tests

`AreaConverterTool.test.tsx` (31 tests, real domain module and form),
`clipboardConsumer.test.tsx`, `guideExample.test.tsx`, and in the browser
`v070-area-converter.spec.ts`, `v070-catalog-privacy.spec.ts`,
`v070-offline.spec.ts`, `catalog-loading.spec.ts`,
`sitewide-tool-theme.spec.ts` and `test/telemetry/tool-open.spec.ts`.
