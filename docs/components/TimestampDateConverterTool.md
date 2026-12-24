# Component: TimestampDateConverterTool

**Kind:** Component

> Added in v0.6.0 B1. Registered in `tool_definition_list`
> (`src/module/tool/registry.ts`) as `timestamp-date-converter`, category
> `time`, appended after the 27 v0.5.0 tools.

## Representative File

`src/module/tool/time/TimestampDateConverterTool.tsx`

## Member Files

- `src/module/tool/time/TimestampDateConverterTool.tsx` [implementation]
- `src/module/tool/time/TimestampDateConverterTool.test.tsx` [test-companion]
- `src/module/tool/time/timestampDateConverter.ts` [pure logic, see [TimestampDateConverter](../modules/TimestampDateConverter.md)]
- `src/module/tool/time/calendarDate.ts` [calendar primitive, see [CalendarDate](../modules/CalendarDate.md)]

## Registry contract

Name `Timestamp / Date Converter`; SEO title `Unix Timestamp and Date
Converter`; capability `client-only`, `offline`; `statePolicy: { persist:
"none", shareableQuery: false }`; `adsEligible: false`. The page address never
carries input or results. v0.6.0 B2 leaves this component and its conversion
semantics unchanged; only the page's guide gains a second related link, to Age
Calculator, after Time Arithmetic.

## Responsibility

Client Component implementing `ToolComponentProp`. `query` and `setQuery` are
ignored. It renders a `noValidate` form inside `ToolSurface`:

- **Conversion mode** (`#timestamp-mode`): Timestamp to date or Date to timestamp.
- Timestamp mode: **Unix timestamp** (`#timestamp-input`) and **Timestamp unit**
  (`#timestamp-unit`, Seconds or Milliseconds).
- Date mode: **Date** (`#timestamp-date`), **Time** (`#timestamp-time`, default
  `00:00`) and **UTC offset** (`#timestamp-offset`, default `Z`).
- **Convert** (submit, so Enter converts), **Use now** and **Reset**.

## Behavior

- Nothing converts until Convert, Enter or Use now. Any edit, unit change or
  mode change removes the previous result and error; a mode change resets all
  fields.
- Errors come from `convertTimestampDate` codes. The message is rendered under
  the failing field as `role="alert"`, the field gets `aria-invalid` and an
  `aria-describedby` that includes the error, and focus moves to that field.
- **Use now** samples `Date.now()` exactly once, writes that instant into the
  current mode's inputs (seconds without exponent, milliseconds, or the UTC
  date and time with offset `Z`) and converts the same instant. It never
  refreshes on its own.
- **Reset** returns to Timestamp to date, clears everything and focuses the
  Unix timestamp field.
- The result (`aria-label="Conversion result"`) lists UTC / ISO 8601,
  Browser-local time, Unix seconds and Unix milliseconds
  (`#timestamp-result-utc|local|seconds|milliseconds`). Long values wrap
  (`overflow-wrap:anywhere`) instead of widening the page. When the browser
  cannot describe the local time, its reason is shown and that row has no Copy
  button. A note explains that local output depends on browser time-zone data.
- Each **Copy** button writes exactly the displayed value. Success shows the
  `role="status"` notice `<label> copied to the clipboard.`; failure shows the
  `role="alert"` notice `Copying failed. Select the value above and copy it
  manually.` and calls `captureError` with a fixed, content-free error. The
  shared `useClipboardResult` hook (v0.6.1 M5) ignores a clipboard promise that
  settles after the result changed, after a newer copy (of any row), or after
  unmount; only the latest copied row shows `Copied`.

## Telemetry and privacy

Only `trackEvent("tool_executed")` after a successful conversion and
`trackEvent("tool_result_copied")` after a successful copy, each with
`{ toolId, slug }`; `tool_opened` comes from `ToolClientFrame`. No input,
result, unit, mode, offset or error detail is sent, stored or put in the URL.

## Tests

- `TimestampDateConverterTool.test.tsx`: rendering, both modes, field errors and
  focus, stale-result removal, Use now with an advancing clock, Reset, copy
  success/failure/stale promises, unmount safety and telemetry payloads.
- `test/e2e/v060-timestamp-date-converter.spec.ts`: real time zones (UTC,
  America/New_York including the repeated 01:30, Asia/Kathmandu, Europe/Paris
  1900), fixed-clock Use now, copy, all thirteen appearances and detailed
  target-size, focus, contrast and containment checks at 1440, 390 and 320 px.
- `test/e2e/v060-catalog-privacy.spec.ts` and `test/e2e/v060-offline.spec.ts`:
  catalog, search, Guide finder, privacy sentinels, advertising isolation and
  warmed offline use.
