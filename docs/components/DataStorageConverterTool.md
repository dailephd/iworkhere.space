# Component: DataStorageConverterTool

`src/module/tool/converter/DataStorageConverterTool.tsx` (v0.7.0 B4) is the
client UI for `data-storage-converter`. It implements `ToolComponentProp`, owns
interaction state, delegates conversion to
[Data Storage Converter](../modules/DataStorageConverter.md) and renders through
[ConverterForm](ConverterForm.md) with id prefix `data-storage`. It is bound
lazily in `componentRegistry.client.tsx`. It adds no tokens, hooks or framework.

## Initial state

Value is blank, From is Gigabyte (GB) and To is Gibibyte (GiB). There is no
result, no error and no Copy button. The twelve units are listed with full
names: bit and byte, then the decimal kilobyte to petabyte, then the binary
kibibyte to pebibyte. The page always says that 1 byte (B) is 8 bits (bit), that
kB, MB, GB, TB and PB use powers of 1000 while KiB, MiB, GiB, TiB and PiB use
powers of 1024, and that 1 GB is exactly 0.931322574615478515625 GiB.

## Interaction, results and copy

The contract is the same as [SpeedConverterTool](SpeedConverterTool.md):
explicit Convert or Enter, Swap units keeps the raw amount and does not convert,
Reset restores GB to GiB and focuses Value, and every edit clears the result,
errors and copy status. Every valid result is exact, so the rounding notice is
never shown. Long results wrap inside the result region. Copy result writes
exactly the displayed number, one space and the case-preserved unit symbol, for
example `1024 B`, `9007199254740992 bit` or `0.931322574615478515625 GiB`. It
uses `useClipboardResult` with the boundary
`DataStorageConverterTool.handleCopy`.

The error messages match the Speed tool except for two: "Enter a data storage
amount." and "A data storage amount cannot be negative. Enter zero or a positive
amount."

## Telemetry, privacy and offline use

Each successful submission sends one identity-only `tool_executed` event
(`{ toolId: "data-storage-converter", slug: "data-storage-converter" }`). The
clipboard hook sends `tool_result_copied`. Values, units and results are never:

- stored;
- read from or written to the page address;
- sent anywhere or logged.

A query string is ignored. After the route has been visited once with the
service worker active, the tool works offline; the implementation is not
precached. The tool is not eligible for advertising.

## Tests

- Component: `DataStorageConverterTool.test.tsx` (42 tests, using the real
  domain module and form).
- Unit: `clipboardConsumer.test.tsx` and `guideExample.test.tsx`.
- Browser: `v070-data-storage-converter.spec.ts`, `v070-catalog-privacy.spec.ts`,
  `v070-offline.spec.ts`, `catalog-loading.spec.ts`,
  `sitewide-tool-theme.spec.ts` and `test/telemetry/tool-open.spec.ts`.
- Observer: lanes `b4-data-storage-desktop` and `b4-data-storage-mobile`.
