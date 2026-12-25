/*
 * Private Gregorian calendar primitives shared by sibling Time tools.
 *
 * Proleptic Gregorian civil dates only, years 0001-9999. All arithmetic is pure integer
 * civil-day arithmetic: no Date construction, no local time, no clock access. Day ordinals
 * count days from 1970-01-01 (ordinal 0).
 *
 * formatCalendarDate, toDayOrdinal and addCalendarMonthsClamped require a valid date; callers
 * validate user input first and return typed failures. A violated precondition throws a fixed,
 * content-free error.
 */

export interface CalendarDate {
    readonly year: number;
    readonly month: number;
    readonly day: number;
}

const MIN_YEAR = 1;
const MAX_YEAR = 9999;
const DAYS_PER_400_YEARS = 146097;
/** Days from 0000-03-01 to 1970-01-01 in the proleptic Gregorian calendar. */
const EPOCH_SHIFT = 719468;
/** toDayOrdinal(0001-01-01) and toDayOrdinal(9999-12-31). */
const MIN_ORDINAL = -719162;
const MAX_ORDINAL = 2932896;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_LENGTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function invalidPrecondition(): never {
    throw new Error("Invalid calendar date precondition");
}

function pad(value: number, width: number): string {
    return String(value).padStart(width, "0");
}

export function isLeapYear(year: number): boolean {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
    if (!Number.isSafeInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
        invalidPrecondition();
    }
    if (month === 2 && isLeapYear(year)) {
        return 29;
    }
    return MONTH_LENGTH[month - 1];
}

export function isValidCalendarDate(date: CalendarDate): boolean {
    const { year, month, day } = date;
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
        return false;
    }
    if (year < MIN_YEAR || year > MAX_YEAR || month < 1 || month > 12 || day < 1) {
        return false;
    }
    return day <= daysInMonth(year, month);
}

/** Strict YYYY-MM-DD after ECMAScript outer-whitespace trimming; impossible dates are rejected, never normalized. */
export function parseCalendarDate(text: string): CalendarDate | null {
    const match = DATE_PATTERN.exec(text.trim());
    if (!match) {
        return null;
    }
    const date: CalendarDate = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
    return isValidCalendarDate(date) ? date : null;
}

export function formatCalendarDate(date: CalendarDate): string {
    if (!isValidCalendarDate(date)) {
        invalidPrecondition();
    }
    return `${pad(date.year, 4)}-${pad(date.month, 2)}-${pad(date.day, 2)}`;
}

export function toDayOrdinal(date: CalendarDate): number {
    if (!isValidCalendarDate(date)) {
        invalidPrecondition();
    }
    // March-based year so that the leap day is the last day of the computational year.
    const year = date.month <= 2 ? date.year - 1 : date.year;
    const era = Math.floor(year / 400);
    const yearOfEra = year - era * 400;
    const monthFromMarch = date.month > 2 ? date.month - 3 : date.month + 9;
    const dayOfYear = Math.floor((153 * monthFromMarch + 2) / 5) + date.day - 1;
    const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
    return era * DAYS_PER_400_YEARS + dayOfEra - EPOCH_SHIFT;
}

export function fromDayOrdinal(ordinal: number): CalendarDate | null {
    if (!Number.isSafeInteger(ordinal) || ordinal < MIN_ORDINAL || ordinal > MAX_ORDINAL) {
        return null;
    }
    const shifted = ordinal + EPOCH_SHIFT;
    const era = Math.floor(shifted / DAYS_PER_400_YEARS);
    const dayOfEra = shifted - era * DAYS_PER_400_YEARS;
    const yearOfEra = Math.floor(
        (dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) / 365,
    );
    const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
    const monthFromMarch = Math.floor((5 * dayOfYear + 2) / 153);
    const day = dayOfYear - Math.floor((153 * monthFromMarch + 2) / 5) + 1;
    const month = monthFromMarch < 10 ? monthFromMarch + 3 : monthFromMarch - 9;
    const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0);
    return { year, month, day };
}

/**
 * Adds whole months directly to the original date and clamps its day once to the destination
 * month's length (2025-01-31 + 1 = 2025-02-28; + 2 = 2025-03-31). Returns null for an unsafe or
 * fractional offset, or a destination outside years 0001-9999.
 */
export function addCalendarMonthsClamped(date: CalendarDate, months: number): CalendarDate | null {
    if (!isValidCalendarDate(date)) {
        invalidPrecondition();
    }
    if (!Number.isSafeInteger(months)) {
        return null;
    }
    const monthIndex = date.year * 12 + (date.month - 1) + months;
    if (!Number.isSafeInteger(monthIndex)) {
        return null;
    }
    const year = Math.floor(monthIndex / 12);
    const month = monthIndex - year * 12 + 1;
    if (year < MIN_YEAR || year > MAX_YEAR) {
        return null;
    }
    return { year, month, day: Math.min(date.day, daysInMonth(year, month)) };
}
