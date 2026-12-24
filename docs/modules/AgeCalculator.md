# Module: AgeCalculator

**Kind:** Module (pure tool logic)

> Added in v0.6.0 B2. Owned by the Age Calculator tool (`age-calculator`);
> built on [CalendarDate](CalendarDate.md), which B2 did not change.

## Representative File

`src/module/tool/time/ageCalculator.ts`

## Member Files

- `src/module/tool/time/ageCalculator.ts` [implementation]
- `src/module/tool/time/ageCalculator.test.ts` [test-companion]

## Responsibility

Strict, exact Gregorian calendar age between a date of birth and a reference
("Age on") date. All calendar arithmetic goes through `calendarDate.ts`
(`parseCalendarDate`, `toDayOrdinal`, `addCalendarMonthsClamped`); the module
has no clock, time-zone, storage or React dependency.

## Input grammar

Each raw field is checked against `AGE_DATE_RAW_LIMIT = 32` characters
**before** trimming, then trimmed. An empty field is `required`. A field must
then be strict `YYYY-MM-DD` and a valid Gregorian date in years 0001–9999,
otherwise `invalid-date`. The date of birth is validated before the Age on
date. An Age on date earlier than the date of birth is
`reference-before-birth`, reported on the reference field. The same date for
both is valid (age 0, a birthday).

## Algorithm

- **Completed months** `totalMonths`: `M = Δyear·12 + Δmonth`. The M-th
  monthly anniversary is computed directly from the date of birth with
  `addCalendarMonthsClamped(birth, M)` (clamped once to the target month's
  last day, never chained from an earlier clamped month). If that anniversary
  is after the reference date, M is decremented once.
- **Years, months, days**: `years = floor(M / 12)`, `months = M mod 12`,
  `days` = day ordinal of the reference minus that of the M-th anniversary.
- **Elapsed days** `totalDays`: difference of day ordinals;
  **completed weeks** `totalWeeks = floor(totalDays / 7)`.
- **Next birthday**: the clamped anniversary at `Δyear·12` months, or at
  `(Δyear + 1)·12` months if that one is before the reference date. A
  February 29 birth date therefore has its birthday on February 28 in years
  without February 29, and on February 29 in leap years. `birthdayToday` is
  true when the next birthday equals the reference date (countdown 0).
  If the next birthday would fall after 9999-12-31, `nextBirthday` and
  `daysUntilBirthday` are both `null`.

Worked examples (each verified in tests): 1990-06-15 → 2026-12-03 is 36 years,
5 months, 18 days, 437 completed months, 13320 elapsed days and 1902 completed
weeks, with the next birthday 2027-06-15, 194 days later; 2025-01-31 →
2025-02-28 is 1 month; 2025-01-31 → 2025-03-31 is 2 months; 2020-02-29 →
2021-02-28 is 1 year, 0 months, 0 days and a birthday; 0001-01-01 →
9999-12-31 is 9998 years, 11 months, 30 days (3652058 days) with no
representable next birthday.

## Exports

- `calculateAge(birthText, referenceText)` → `{ ok: true, value }` or
  `{ ok: false, code, field }`.
- `AgeCalculation`: `years`, `months`, `days`, `totalMonths`, `totalWeeks`,
  `totalDays`, `nextBirthday` (`CalendarDate | null`), `daysUntilBirthday`
  (`number | null`), `birthdayToday`.
- `AgeField` (`"birth" | "reference"`), `AgeErrorCode` (`required`,
  `too-long`, `invalid-date`, `reference-before-birth`),
  `AgeCalculationResult`, `AGE_DATE_RAW_LIMIT`.

No raw input is ever placed in a thrown error; the one internal invariant
error has a fixed message.

## Not supported

Times of day, time zones, legal age or eligibility decisions, non-Gregorian
calendars, alternative leap-day conventions (March 1), relative dates and
dates outside 0001-01-01 to 9999-12-31.

## Tests

`ageCalculator.test.ts` covers the worked examples, month-end clamping without
chaining, every February 29 case, same-day and full-range spans, the year-9999
null birthday, every validation code and ordering rule, the pre-trim length
limit, and an invariant sweep against an independent `Date.UTC` oracle.
