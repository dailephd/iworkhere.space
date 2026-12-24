# Component: PercentageCalculatorTool

**Kind:** Component

> Added in v0.6.0 B3. Registered in `tool_definition_list`
> (`src/module/tool/registry.ts`) as `percentage-calculator`, category `math`,
> appended after Age Calculator (30 tools in total).

## Representative File

`src/module/tool/math/PercentageCalculatorTool.tsx`

## Member Files

- `src/module/tool/math/PercentageCalculatorTool.tsx` [implementation]
- `src/module/tool/math/PercentageCalculatorTool.test.tsx` [test-companion]
- `src/module/tool/math/percentageCalculator.ts` [pure logic, see [PercentageCalculator](../modules/PercentageCalculator.md)]

## Registry contract

Name `Percentage Calculator`; SEO title `Percentage Calculator` (browser title
`Percentage Calculator - iworkhere`); description `Calculate percentages,
percentage change, increases, decreases and percentage differences.`; tags
`percentage`, `percent`, `discount`, `increase`, `decrease`, `change`,
`difference`, `ratio`; capability `client-only`, `offline`; `statePolicy:
{ persist: "none", shareableQuery: false }`; `adsEligible: false`. The tool
ignores any supplied query and never calls `setQuery` or storage.

## Interface

A `ToolSurface kind="work"` labelled "Percentage calculator" holds a short
explanation and a `noValidate` form:

- `#percentage-mode` — native select "Calculation type" with the five modes
  (default "Percentage of a number").
- `#percentage-a`, `#percentage-b` — text inputs (never `type=number`) whose
  labels follow the mode (Percentage (%) / Number, Part / Whole, Original value
  / New value, Original value / Percentage (%), First value / Second value),
  each with a shared grammar hint and a mode note on the allowed values.
- `#percentage-direction` — native select "Adjustment direction"
  (Increase/Decrease), rendered only in "Increase or decrease by a percentage".
- `#percentage-calculate` (submit; Enter in a field submits the same action)
  and `#percentage-reset`, both 44 px tool actions.

A `ToolSurface kind="result"` labelled "Percentage result" shows, after a
successful Calculate: the canonical value (`#percentage-result-value`, `%`
suffix only for percentage-unit modes), the separate Increase / Decrease /
No change label for percentage change (`#percentage-result-comparison`), the
"Rounded to 12 decimal places" notice in a warning-tone feedback box when the
result is rounded (`#percentage-rounded-notice`), the formula as plain text for
the mode and direction (`#percentage-formula`) and `#percentage-copy`. Long
values wrap with `[overflow-wrap:anywhere]` inside `min-w-0` containers (the F1
containment precedent); nothing is truncated or hidden.

## Interaction

- Initial: percent-of, empty operands, Increase, no result or error.
- Calculate/Enter: on success shows the result and emits one `tool_executed`
  `{ toolId, slug: "percentage-calculator" }`. On failure the stale result is
  removed, a fixed message appears under the field (`role="alert"`,
  `aria-invalid`, `aria-describedby="<id>-error <id>-hint"`) and focus moves to
  the first invalid field; unsupported arithmetic shows one fixed general alert.
  No telemetry on failure.
- Editing an operand clears the result, errors, copy notices and the pending
  copy identity. Changing the direction keeps the operands and clears the same
  state. Changing the mode clears both operands, restores Increase and clears
  the same state. Reset restores the default mode, empty operands and Increase,
  clears everything and focuses the first operand. Nothing calculates or copies
  automatically.
- Copy writes exactly the displayed value plus `%` where shown (for example
  `36`, `25%`, `33.333333333333%`), never the formula, label, notice or
  operands. Success shows "Result copied to the clipboard." and emits one
  `tool_result_copied` with the same identity. A rejected write keeps the result
  and shows "Copying failed. Select the result above and copy it manually.";
  only the fixed `Clipboard write failed` error is captured. The shared
  `useClipboardResult` hook (v0.6.1 M5) discards copy completions after an
  edit, mode or direction change, Reset, a new calculation, a newer copy or
  unmount, without telemetry.
- No `tool_mode_changed` event; the frame owns `tool_opened`.

## Icon

`src/app/HomeToolIcon.tsx` maps `percentage-calculator` to a decorative percent
sign in the existing 24-unit stroke style (`aria-hidden`).

## Operand keyboard

Both operand fields are `type="text"` with `inputMode="text"` in every mode.
Decimal and numeric virtual keyboards may have no minus key, so the ordinary
text keyboard is requested instead; there is no custom keypad or sign toggle.
The strict signed-decimal grammar and each mode's operand domain are unchanged.

## Known limitation

Component and browser tests verify the attribute and signed typing. Which keys a
physical phone's virtual keyboard shows has not been verified.
