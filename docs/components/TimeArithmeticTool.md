# Component: TimeArithmeticTool

**Kind:** Component

> Added 2026-08-07 reconciliation: no spec existed for this component prior to
> this pass, even though it is registered in `tool_definition_list`
> (`src/module/tool/registry.ts`, tool id `time-arithmetic`). This is a
> hand-authored addition, not output of the Milestone 12 ingestion pass that
> produced the other files in this directory.

<!-- section-id: representative-file -->
## Representative File

`src/module/tool/time/TimeArithmeticTool.tsx`

<!-- section-id: member-files -->
## Member Files

- `src/module/tool/time/TimeArithmeticTool.tsx` [implementation]
- `src/module/tool/time/timeArithmetic.ts` [pure logic — `calculateTime`, `addTime`, `subtractTime`, `parseTime`]
- `src/module/tool/time/timeArithmetic.test.ts` [test-companion, 50 tests]

<!-- section-id: responsibility -->
## Responsibility

Client Component implementing `ToolComponentProp` (`toolId`; `query`/
`setQuery` accepted but unused — registered with `statePolicy: { persist:
"none", shareableQuery: false }`, so URL state sharing is intentionally off
for this tool). Renders two `HH:MM` time inputs, an add/subtract operation
selector, and a result panel.

## Behavior

- Delegates all arithmetic to the pure `calculateTime(left, operation, right)`
  function in `timeArithmetic.ts`, which parses `HH:MM` (unbounded hours,
  two-digit minutes 00–59) via a regex, converts to total minutes, applies
  add/subtract, and re-formats. Returns a discriminated result:
  `{ ok: true, value }` or `{ ok: false, error }` where `error` is one of
  `"invalid-left" | "invalid-right" | "negative-result" | "result-out-of-range"`.
  Parsed hours, each operand's total minutes and the computed result are
  checked with `Number.isSafeInteger`: an operand over the limit
  (`150119987579016:31` is the largest) is `invalid-left`/`invalid-right`,
  and an addition whose result is unsafe is `result-out-of-range`, shown as
  the alert `The result is too large to calculate exactly.` (nothing is
  rounded silently).
- Local component state only (`useState` for both inputs and the operation);
  nothing is persisted or synced to the URL.
- Fires `trackEvent("tool_opened", { toolId, slug: "time-arithmetic" })` once
  on mount (guarded by a `useRef` flag) and `trackEvent("tool_executed", ...)`
  whenever a new non-empty result is produced (deduplicated against the
  previous tracked result via `useRef`), both via
  `@/module/observability` — consistent with the observability contract in
  `docs/API.md` §7.
- Does not call `logEvent` directly (unlike `ToolClientFrame`, which already
  logs tool-open/execute at the frame level).

## Contract notes

- Errors are surfaced as inline field-level text, not thrown — matches
  `docs/TESTING.md` "no silent fallback" principle for validation but does not
  throw, since this is UI-facing input validation rather than a module
  boundary contract violation.

## Result presentation

- The result value is rendered exactly as `calculateTime` formats it
  (`HH:MM`, unbounded hours): never truncated, abbreviated, rounded,
  ellipsized, scrolled or hidden. The empty state is `--:--`.
- Long results, up to the largest accepted value `150119987579016:31`, must
  stay inside the result panel's content box at every supported width,
  including 320 px, in every appearance. The result line keeps the ordinary
  `text-2xl font-semibold` typography and carries the tool-local
  `[overflow-wrap:anywhere]` utility, so an unbreakable digit run wraps onto
  a second line instead of overflowing the panel. The fix belongs to this
  component only; `ToolSurface` and global styles are unchanged.
- Regression ownership: `test/e2e/calculator-time-guides.spec.ts` (v0.6.0
  B1-F1) produces `150000000000000:00` and `150119987579016:31` through the
  real inputs. It selects Original Light, Original Dark and One Dark through
  the real Themes picker and checks the rendered text range against the
  panel's content box at 320x844, 390x844, 1280x720 and 1440x900. The same
  spec covers panel and document overflow, the absence of clipping and
  ellipsis, input usability, header and footer reachability, limits, errors,
  recovery, and that inputs and results survive theme changes.
- Slug (`"time-arithmetic"`) is hardcoded in two `trackEvent` call sites
  inside the component rather than derived from `toolId`/routing — a minor,
  low-risk duplication versus deriving it from `pathname` the way
  `ToolClientFrame` does; noted here for future consolidation, not fixed in
  this documentation-only pass.

## Usage guide coverage

`/tool/time-arithmetic` has a server-rendered usage guide owned by
`src/module/tool/guide.ts` (`getToolGuide("time-arithmetic")`). It documents
adding durations, subtracting durations, input format and validation,
durations versus clock times, and local input and limitations, and links to
Calculator and Length Converter.

Verified behavior the guide relies on (see `guideExample.test.tsx`):

- `01:50 + 00:20` is `02:10`; `50:00 + 50:00` is `100:00`;
  `02:00 - 00:45` is `01:15`; `01:30 - 01:30` is `00:00`.
- `9:05` and `120:05` are valid; `01:5`, `01:60` and negative operands are
  invalid; a negative subtraction result is an error.
- The tool handles durations only: no clock times, dates, time zones, seconds
  or negative output. Inputs stay in local component state and are not placed
  in the URL.
