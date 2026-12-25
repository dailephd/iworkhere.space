# Component: SpeedConverterTool

`src/module/tool/converter/SpeedConverterTool.tsx` (v0.7.0 B3) is the client UI
for `speed-converter`. It implements `ToolComponentProp`, owns interaction
state, delegates conversion to [Speed Converter](../modules/SpeedConverter.md)
and renders through [ConverterForm](ConverterForm.md) with id prefix `speed`. It
is bound lazily in `componentRegistry.client.tsx`. It adds no tokens, hooks or
framework.

## Initial state

Value is blank, From is Kilometres per hour (km/h) and To is Miles per hour
(mph). There is no result, no error and no Copy button. The page always says
that speed is a magnitude and cannot be negative, and that 1 mph is exactly
1.609344 km/h and 1 knot is exactly 1.852 km/h.

## Interaction, results and copy

The contract is the same as [AreaConverterTool](AreaConverterTool.md). Copy
result writes exactly the displayed number, one space and the unit symbol, for
example `96.56064 km/h`. It uses `useClipboardResult` with the boundary
`SpeedConverterTool.handleCopy`. A rounded result shows the separate notice
"Rounded to 18 significant digits". The copied text never includes that notice.

The error messages match the Area tool except for two: "Enter a speed." and "A
speed cannot be negative. Enter zero or a positive amount."

## Telemetry and privacy

Each successful submission sends one identity-only `tool_executed` event. The
clipboard hook sends `tool_result_copied`. Values, units and results are never:

- stored;
- read from or written to the page address;
- sent anywhere.

The tool is not eligible for advertising.

## Tests

- Component: `SpeedConverterTool.test.tsx` (31 tests, using the real domain
  module and form).
- Unit: `clipboardConsumer.test.tsx` and `guideExample.test.tsx`.
- Browser: `v070-speed-converter.spec.ts`, `v070-catalog-privacy.spec.ts`,
  `v070-offline.spec.ts`, `catalog-loading.spec.ts`,
  `sitewide-tool-theme.spec.ts` and `test/telemetry/tool-open.spec.ts`.
- Observer: lanes `b3-speed-desktop` and `b3-speed-mobile`.
