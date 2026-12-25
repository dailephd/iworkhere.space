# Component: AngleConverterTool

Status: implemented in v0.8.0. This page states the contract
that the unit, browser and mutation tests check.

`src/module/tool/converter/AngleConverterTool.tsx` (v0.8.0) is the client UI
for `angle-converter`. It implements `ToolComponentProp`, owns interaction
state, delegates conversion to [Angle Converter](../modules/AngleConverter.md)
and renders through [ConverterForm](ConverterForm.md) with id prefix `angle`.
It is bound lazily in `componentRegistry.client.tsx`. It adds no tokens,
hooks or framework and contains no formula or interval operation: every
mathematical step belongs to the domain module.

## Ownership

| Owner | Responsibility |
|---|---|
| `AngleConverterTool` | Value, From and To state; the successful result and the unit pair it was converted with; the field or result error and its message, including the domain-local `precision-unresolved`; choice of rounding notice; focus requests; Convert, Enter, Swap units, Reset and Copy result; clipboard invalidation; `tool_executed` |
| `angleConverter.ts` | Units, exact factors, the certified π interval, exact and interval conversion, and the typed result |
| `ConverterForm` | Presentation only: labels, options, messages, the result and the notice and disclaimer text it is given |
| `useClipboardResult` | The clipboard write, its status and `tool_result_copied` |
| `ToolClientFrame` | `tool_opened` |

## Initial state

Value is blank, From is Degrees (°) and To is Radians (rad). The work surface
is named "Angle conversion" and the result surface "Angle result". There is no
result, no error and no Copy button; the result area says "Enter an angle and
select Convert." The page always shows the note "Enter a positive or negative
angle, or zero. Angles are not normalized to one revolution. Conversions
involving radians may require approximation because pi is irrational." and,
in place of the form's default disclaimer, "Conversions involving radians may
be approximate. Mathematical precision does not establish measurement
accuracy."

The unit lists offer, in order, Degrees (°), Radians (rad), Gradians (gon),
Turns (turn), Arcminutes (arcmin) and Arcseconds (arcsec).

Stable ids: `angle-value`, `angle-from`, `angle-to`, `angle-convert`,
`angle-swap`, `angle-reset`, and after a successful conversion
`angle-result-value`, `angle-copy` and, for a rounded result,
`angle-rounded-notice`.

## Interaction

- Nothing converts on mount, while typing, on a unit change or on Swap.
  Convert or Enter runs one conversion.
- Positive, negative and zero angles convert. Angles are never wrapped to one
  revolution.
- Editing Value, From or To clears the result, its notice, any error and the
  copy status. No notice outlives the result it described.
- Swap units exchanges From and To, keeps the raw Value (never the previous
  result), clears the result and does not convert.
- Reset restores a blank Value, degrees and radians, clears everything and
  focuses Value.
- A field error is announced, marks its field invalid and focuses it. A
  result error (`result-out-of-range`, `precision-unresolved`,
  `unsupported-arithmetic`) is shown below the note and moves no focus.
- A theme change keeps the entered value and the result. Reloading the page
  clears them.

## Rounding notices

The notice is chosen from the successful result's `rounded` flag and the unit
pair of that conversion:

| Result | Marker | Notice |
|---|---|---|
| Exact (`rounded: false`), including zero and same-unit results | none | none |
| Rounded, neither unit is the radian | "≈", "approximately" | Rounded to 18 significant digits |
| Rounded, exactly one unit is the radian | "≈", "approximately" | Approximate result, rounded to 18 significant digits. |

A zero result through a radian pair, and radians to radians, are exact and
show no notice.

## Messages

| Code | Message |
|---|---|
| `missing-value` | Enter an angle. |
| `invalid-value` | Enter a plain decimal number, such as -90, 0.5 or 360. |
| `input-out-of-range` | Use at most 30 digits before the decimal point and 24 after it. |
| `invalid-unit` | Choose a unit from the list. |
| `result-out-of-range` | This result is outside the supported range. |
| `unsupported-arithmetic` | This browser does not support the exact arithmetic this converter needs. |
| `precision-unresolved` | The angle result could not be determined at the supported precision. |

## Copy, telemetry and privacy

Copy result writes exactly the displayed number, one space and the destination
symbol, for example `1 turn`, `3600 arcsec`, `3.14159265358979324 rad` or
`57.2957795130823209 °`. It never includes "≈", "approximately" or either
notice. It uses `useClipboardResult` with the boundary
`AngleConverterTool.handleCopy`; a failure shows the form's manual-copy
message, and a copy attempt that finishes after the result changed is ignored.

Each successful explicit conversion sends one `tool_executed` event with only
`{ toolId, slug }`. Mounting, editing, Swap units, Reset and failed
conversions, including `precision-unresolved`, send nothing. Values, units,
results and errors are never stored, never read from or written to the page
address, and never sent to analytics, diagnostics or the network. The tool
works offline once the page has been loaded by the current service-worker
generation, it is not precached, and it is not eligible for advertising.

## Tests

- Component: `AngleConverterTool.test.tsx`, using the real domain module and
  form; the `precision-unresolved` presentation is exercised by replacing the
  domain result in that isolated test only, because no accepted input is
  known to reach it.
- Unit: `clipboardConsumer.test.tsx`, `guideExample.test.tsx`,
  `componentRegistry.client.test.ts` and `toolLoadingBoundary.test.ts`.
- Browser: `v080-angle-converter.spec.ts`, `v080-catalog-privacy.spec.ts`,
  `v080-offline.spec.ts` and `catalog-loading.spec.ts`.
