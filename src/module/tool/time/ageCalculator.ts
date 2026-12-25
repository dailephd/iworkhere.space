import { addCalendarMonthsClamped, parseCalendarDate, toDayOrdinal, type CalendarDate } from "./calendarDate";

/*
 * Age Calculator domain. A calendar interval calculator between a birth date and a reference date,
 * both strict Gregorian YYYY-MM-DD civil dates in years 0001-9999. All arithmetic is date-only day
 * ordinal and whole-month arithmetic from the shared calendar owner: no clock, no Date, no local
 * midnight subtraction and no average month or year lengths. It is not a legal-age eligibility service.
 *
 * Month-end and February 29 convention: every monthly or annual anniversary is computed directly
 * from the original birth date and clamped once to the destination month's length, so a 31st becomes
 * the last day of a shorter month and February 29 becomes February 28 in a non-leap year, without
 * carrying an earlier clamp forward.
 */

export type AgeField = "birth" | "reference";

export type AgeErrorCode = "required" | "too-long" | "invalid-date" | "reference-before-birth";

export interface AgeCalculation {
    years: number;
    months: number;
    days: number;
    totalMonths: number;
    totalWeeks: number;
    totalDays: number;
    nextBirthday: CalendarDate | null;
    daysUntilBirthday: number | null;
    birthdayToday: boolean;
}

export type AgeCalculationResult =
    | { ok: true; value: AgeCalculation }
    | { ok: false; code: AgeErrorCode; field: AgeField };

/** Raw characters allowed in each date field, checked before trimming. */
export const AGE_DATE_RAW_LIMIT = 32;

type ParsedField = { ok: true; date: CalendarDate } | { ok: false; code: AgeErrorCode; field: AgeField };

function readDate(raw: string, field: AgeField): ParsedField {
    // Raw length is checked first so an oversized value is never trimmed into a valid one.
    if (raw.length > AGE_DATE_RAW_LIMIT) {
        return { ok: false, code: "too-long", field };
    }
    const text = raw.trim();
    if (text === "") {
        return { ok: false, code: "required", field };
    }
    const date = parseCalendarDate(text);
    if (!date) {
        return { ok: false, code: "invalid-date", field };
    }
    return { ok: true, date };
}

/** The birth date plus whole months, clamped once; always representable for offsets up to the reference date. */
function monthlyAnniversary(birth: CalendarDate, months: number): CalendarDate {
    const anniversary = addCalendarMonthsClamped(birth, months);
    if (!anniversary) {
        throw new Error("Age anniversary outside the supported range");
    }
    return anniversary;
}

export function calculateAge(birthText: string, referenceText: string): AgeCalculationResult {
    const birthField = readDate(birthText, "birth");
    if (!birthField.ok) {
        return birthField;
    }
    const referenceField = readDate(referenceText, "reference");
    if (!referenceField.ok) {
        return referenceField;
    }
    const birth = birthField.date;
    const reference = referenceField.date;
    const birthOrdinal = toDayOrdinal(birth);
    const referenceOrdinal = toDayOrdinal(reference);
    if (referenceOrdinal < birthOrdinal) {
        return { ok: false, code: "reference-before-birth", field: "reference" };
    }

    // Completed calendar months: the candidate from year and month fields, decremented once if the
    // clamped anniversary for it falls after the reference date.
    let totalMonths = (reference.year - birth.year) * 12 + reference.month - birth.month;
    let anniversary = monthlyAnniversary(birth, totalMonths);
    if (toDayOrdinal(anniversary) > referenceOrdinal) {
        totalMonths -= 1;
        anniversary = monthlyAnniversary(birth, totalMonths);
    }

    const totalDays = referenceOrdinal - birthOrdinal;

    // Annual anniversary on or after the reference date; null when it would fall after 9999-12-31.
    const yearsToReferenceYear = reference.year - birth.year;
    let nextBirthday = addCalendarMonthsClamped(birth, yearsToReferenceYear * 12);
    if (nextBirthday && toDayOrdinal(nextBirthday) < referenceOrdinal) {
        nextBirthday = addCalendarMonthsClamped(birth, (yearsToReferenceYear + 1) * 12);
    }
    const daysUntilBirthday = nextBirthday ? toDayOrdinal(nextBirthday) - referenceOrdinal : null;

    return {
        ok: true,
        value: {
            years: Math.floor(totalMonths / 12),
            months: totalMonths % 12,
            days: referenceOrdinal - toDayOrdinal(anniversary),
            totalMonths,
            totalWeeks: Math.floor(totalDays / 7),
            totalDays,
            nextBirthday,
            daysUntilBirthday,
            birthdayToday: daysUntilBirthday === 0,
        },
    };
}
