# Component: AgeCalculatorTool

**Kind:** Component

> Added in v0.6.0 B2. Registered in `tool_definition_list`
> (`src/module/tool/registry.ts`) as `age-calculator`, category `time`,
> appended after Timestamp / Date Converter (29 tools at B2; 30 after B3).

## Representative File

`src/module/tool/time/AgeCalculatorTool.tsx`

## Member Files

- `src/module/tool/time/AgeCalculatorTool.tsx` [implementation]
- `src/module/tool/time/AgeCalculatorTool.test.tsx` [test-companion]
- `src/module/tool/time/ageCalculator.ts` [pure logic, see [AgeCalculator](../modules/AgeCalculator.md)]
- `src/module/tool/time/calendarDate.ts` [calendar primitive, see [CalendarDate](../modules/CalendarDate.md)]

## Registry contract

Name `Age Calculator`; SEO title `Age Calculator by Birth Date` (browser title
`Age Calculator by Birth Date - iworkhere`); description `Calculate calendar
age, elapsed days and the next birthday from a birth date and reference
date.`; tags `age`, `birthday`, `birth-date`, `calendar`, `years`, `months`,
`days`, `weeks`; capability `client-only`, `offline`; `statePolicy: { persist:
"none", shareableQuery: false }`; `adsEligible: false`. The page address never
carries input or results.

## Responsibility

Client Component implementing `ToolComponentProp`. `query` and `setQuery` are
ignored. It renders a `noValidate` form inside `ToolSurface` (`aria-label="Age
calculator"`):

- **Date of birth** (`#age-birth-date`) and **Age on** (`#age-reference-date`),
  plain text fields with `YYYY-MM-DD` hints (`#…-hint`).
- **Calculate age** (submit, so Enter calculates), **Use today** and **Reset**.

## Behavior

- **First render**: the server and the first client render are identical, with
  both fields empty. After mount the Age on field is filled once with the
  browser-local date from `getFullYear`/`getMonth`/`getDate` (never the UTC date
  from `toISOString`), unless the user has already edited it. The snapshot
  does not follow the clock across midnight.
- Nothing is calculated until Calculate age or Enter. Any edit removes the
  previous result and error.
- Errors come from `calculateAge` codes and are rendered under the failing
  field as `role="alert"` (`#…-error`); the field gets `aria-invalid` and an
  `aria-describedby` of error and hint, and focus moves to it.
- **Use today** samples the local date once, sets only the Age on field, clears
  any result and emits no telemetry. **Reset** clears the date of birth,
  resamples today into Age on, clears results and focuses the date of birth.
- The result (`aria-label="Age result"`) shows `Age on <date>`
  (`#age-result-heading`), the primary Years, Months and Days
  (`#age-result-years|months|days`), and Completed calendar months, Completed
  weeks, Elapsed days, Next birthday and Days until birthday
  (`#age-result-total-months|total-weeks|total-days|next-birthday|days-until-birthday`).
  An unrepresentable next birthday reads `Next birthday is outside the
  supported date range.` and its countdown `Unavailable`. When the Age on date
  is a birthday, `#age-birthday-today` states that it is the selected date, not
  necessarily today. Long values wrap instead of widening the page.
- **Copy summary** (`#age-copy-summary`) writes six newline-delimited lines
  without the date of birth:
  `Age on D: Y years, M months, N days`, `Completed months: …`,
  `Completed weeks: …`, `Elapsed days: …`, `Next birthday: …` (or
  `Outside supported range`) and `Days until birthday: …` (or `Unavailable`).
  Success shows the `role="status"` notice `Summary copied to the clipboard.`;
  failure shows `Copying failed. Select the results above and copy them
  manually.` as `role="alert"` and calls `captureError` with a fixed,
  content-free error. The shared `useClipboardResult` hook (v0.6.1 M5) ignores
  a clipboard promise that settles after the result changed, after a newer
  copy, or after unmount.

## Telemetry and privacy

Only `trackEvent("tool_executed")` after a successful calculation and
`trackEvent("tool_result_copied")` after a successful copy, each with exactly
`{ toolId, slug }`; `tool_opened` comes from `ToolClientFrame`. No date,
result or error detail is sent, logged, stored (storage, cookies, IndexedDB,
caches) or put in the URL.

## Tests

- `AgeCalculatorTool.test.tsx`: server/client first-render parity, local-getter
  use, every validation message and focus, stale-result removal, Use today,
  Reset, copy success/failure/stale/unmount, telemetry payloads and the absence
  of query, storage and network use.
- `test/e2e/v060-age-calculator.spec.ts`: worked examples, February 29,
  validation, copy text, server render and hydration, America/New_York and
  Asia/Tokyo today at 2026-12-03T02:00:00.000Z, midnight rollover, DST days,
  all thirteen appearances, detailed target-size, focus, contrast and
  containment at 1440, 390 and 320 px, and appearance changes keeping state.
- `test/e2e/v060-catalog-privacy.spec.ts`, `test/e2e/v060-offline.spec.ts` and
  `test/telemetry/tool-open.spec.ts`: catalog, search, Guide finder, related
  links, privacy sentinels, advertising isolation, warmed offline use and
  identity-only telemetry.
