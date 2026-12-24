# Module: CalendarDate

**Kind:** Module (private Time-tool primitive)

> Added in v0.6.0 B1 with Timestamp / Date Converter. Not a public library:
> it has no barrel export and no `src/lib` wrapper, and only sibling tools in
> `src/module/tool/time/` may import it.

## Representative File

`src/module/tool/time/calendarDate.ts`

## Member Files

- `src/module/tool/time/calendarDate.ts` [implementation]
- `src/module/tool/time/calendarDate.test.ts` [test-companion]

## Responsibility

Exact proleptic Gregorian civil-date arithmetic in integers, for years
0001–9999. It never reads a clock, a time zone, `Date` or `Intl`, so its
results are the same in every browser and test host.

## Exports

| Export | Contract |
|---|---|
| `CalendarDate` | `{ year, month, day }`, integers, month 1–12. |
| `isLeapYear(year)` | Gregorian rule: divisible by 4, except centuries not divisible by 400. |
| `daysInMonth(year, month)` | 28–31. Throws `Invalid calendar date precondition` for a year outside 1–9999 or a month outside 1–12 (a programming error, not user input). |
| `isValidCalendarDate(date)` | Integer fields, year 1–9999, month 1–12, day within the month. |
| `parseCalendarDate(text)` | Trims, then accepts exactly `YYYY-MM-DD` that is a valid date; otherwise `null`. |
| `formatCalendarDate(date)` | Zero-padded `YYYY-MM-DD`. |
| `toDayOrdinal(date)` | Days since 1970-01-01 (ordinal 0). 0001-01-01 is −719162; 9999-12-31 is 2932896. |
| `fromDayOrdinal(ordinal)` | Inverse of `toDayOrdinal` for safe integers in [−719162, 2932896]; otherwise `null`. |
| `addCalendarMonthsClamped(date, months)` | Moves by whole months and clamps the day to the target month's length once, from the original day (2025-01-31 + 1 month = 2025-02-28; + 2 months = 2025-03-31). `null` when the result leaves years 1–9999 or `months` is not a safe integer; throws the precondition error for an invalid starting date. |

## Boundaries

- No time-of-day, offset or zone handling; Timestamp / Date Converter owns those.
- No second date framework: future Time tools extend this module rather than
  adding another calendar implementation.
- Leap seconds do not exist in this model.

## Tests

`calendarDate.test.ts` checks known epoch-derived ordinals, every month length,
leap and century years, a day-by-day round trip through year boundaries, a
strided sweep across the whole supported range, parse/format rejection cases
and month addition with clamping at both range ends.
