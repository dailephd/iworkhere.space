# Module: TimestampDateConverter

**Kind:** Module (pure tool logic)

> Added in v0.6.0 B1. Owned by the Timestamp / Date Converter tool
> (`timestamp-date-converter`); built on [CalendarDate](CalendarDate.md).

## Representative File

`src/module/tool/time/timestampDateConverter.ts`

## Member Files

- `src/module/tool/time/timestampDateConverter.ts` [implementation]
- `src/module/tool/time/timestampDateConverter.test.ts` [test-companion]

## Responsibility

Strict, exact conversion between a Unix timestamp and a UTC instant, and
between a calendar date, time and explicit UTC offset and that instant. All
UTC arithmetic is integer millisecond arithmetic through `calendarDate.ts`;
the only runtime-dependent output is the browser-local description.

## Supported range

`MIN_EPOCH_MILLISECONDS = -62135596800000` (0001-01-01T00:00:00.000Z) to
`MAX_EPOCH_MILLISECONDS = 253402300799999` (9999-12-31T23:59:59.999Z).
Anything outside is `out-of-range`; nothing is clamped or rounded.

## Input grammar

Each raw field is limited before parsing (`RAW_LIMIT`: timestamp 64, date 32,
time 32, offset 16 characters) and then trimmed.

| Field | Accepted |
|---|---|
| Seconds | `[+-]?` up to 12 digits, optional `.` and 1–3 decimals (`-0.001`). |
| Milliseconds | `[+-]?` up to 15 digits. |
| Date | `YYYY-MM-DD`, a valid Gregorian date in years 0001–9999. |
| Time | `HH:mm`, `HH:mm:ss` or `HH:mm:ss.S`–`SSS`, hours 00–23; no `24:00`, no leap second `:60`. |
| Offset | `Z`, or `+HH:mm` / `-HH:mm` with minutes 00–59 and magnitude at most 14:00. |

Rejected forms include commas, exponents, `Infinity`, lowercase `z`, named
zones and `-00:00` (which states an unknown offset; RFC 3339 §4.3). The unit
is always the caller's choice and is never inferred from digit count.

## Exports

- `convertTimestampDate(input)` → `{ ok: true, value }` or
  `{ ok: false, code, field }`. Codes: `required`, `too-long`,
  `invalid-format`, `offset-too-large`, `negative-zero-offset`,
  `out-of-range`. Date-mode fields are validated in order date, time, offset;
  a date-mode result outside the range is reported on `date`.
- `TimestampDateConversion`: `epochMilliseconds`, `unixSeconds` (no exponent,
  trailing fractional zeros removed), `unixMilliseconds`, `utcIso`
  (`YYYY-MM-DDTHH:mm:ss.SSSZ`) and `local`.
- `describeLocalTime(epochMilliseconds)` → `{ status: "available", text }` with
  `YYYY-MM-DD HH:mm:ss.SSS UTC±HH:mm[:ss] (Zone)`, or
  `{ status: "unavailable", reason: "Local time unavailable for this instant" }`
  when the runtime's local date falls outside years 1–9999 or its offset is not
  whole seconds. The offset is derived from the runtime's local getters for
  that exact instant, so historical offsets with seconds (Paris 1900,
  +00:09:21) are kept. The zone name comes from
  `Intl.DateTimeFormat().resolvedOptions().timeZone`, or the label
  `browser local; zone name unavailable`.
- `isSupportedEpochMilliseconds`, `toUtcDateTimeText`, `formatUnixSeconds`,
  `MIN_EPOCH_MILLISECONDS`, `MAX_EPOCH_MILLISECONDS`, `RAW_LIMIT`,
  `LOCAL_UNAVAILABLE_REASON`, `ZONE_UNAVAILABLE_LABEL`.

## Not supported

Named-zone wall-clock input, daylight-saving disambiguation without an
explicit offset, leap seconds, non-Gregorian calendars, relative dates and
durations (Time Arithmetic owns HH:MM durations).

## Tests

`timestampDateConverter.test.ts` is host-time-zone independent: browser-local
cases spy on `Date.prototype` local getters and `Intl.DateTimeFormat`. It covers
every grammar rule and limit, both range ends in both directions, offsets that
push a valid local date out of range, negative fractional seconds, formatting
without exponents, and the unavailable local and zone-name paths.
