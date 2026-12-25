import { describe, expect, it } from "vitest";
import {
    addCalendarMonthsClamped,
    daysInMonth,
    formatCalendarDate,
    fromDayOrdinal,
    isLeapYear,
    isValidCalendarDate,
    parseCalendarDate,
    toDayOrdinal,
    type CalendarDate,
} from "./calendarDate";

const date = (year: number, month: number, day: number): CalendarDate => ({ year, month, day });
const SECONDS_PER_DAY = 86400;

/*
 * Independent facts. Ordinals below are published Unix epoch seconds divided by 86400 (for example
 * 2024-01-01T00:00:00Z = 1704067200 s) or derived by hand from month lengths, never from the module.
 */
const KNOWN_ORDINAL: Array<[string, number]> = [
    ["1970-01-01", 0],
    ["1969-12-31", -1],
    ["1970-01-02", 1],
    ["2000-01-01", 946684800 / SECONDS_PER_DAY],
    ["2000-02-29", 946684800 / SECONDS_PER_DAY + 31 + 28],
    ["2000-03-01", 946684800 / SECONDS_PER_DAY + 31 + 29],
    ["1900-01-01", -2208988800 / SECONDS_PER_DAY],
    ["1900-03-01", -2208988800 / SECONDS_PER_DAY + 31 + 28],
    ["2024-01-01", 1704067200 / SECONDS_PER_DAY],
    ["2024-02-29", 1704067200 / SECONDS_PER_DAY + 31 + 28],
    ["2100-01-01", 4102444800 / SECONDS_PER_DAY],
    ["2100-03-01", 4102444800 / SECONDS_PER_DAY + 31 + 28],
    ["0001-01-01", -62135596800 / SECONDS_PER_DAY],
    ["9999-12-31", (253402300800 / SECONDS_PER_DAY) - 1],
];

describe("isLeapYear", () => {
    it.each([
        [1, false], [4, true], [99, false], [100, false], [400, true], [1900, false],
        [2000, true], [2023, false], [2024, true], [2100, false], [9999, false], [9996, true],
    ])("year %i -> %s", (year, expected) => {
        expect(isLeapYear(year)).toBe(expected);
    });
});

describe("daysInMonth", () => {
    it("returns every common-year and leap-year month length", () => {
        const common = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
        const leap = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
        expect(common.map((_, index) => daysInMonth(2023, index + 1))).toEqual(common);
        expect(leap.map((_, index) => daysInMonth(2024, index + 1))).toEqual(leap);
        expect(daysInMonth(1900, 2)).toBe(28);
        expect(daysInMonth(2000, 2)).toBe(29);
        expect(daysInMonth(2100, 2)).toBe(28);
        expect(daysInMonth(400, 2)).toBe(29);
        expect(daysInMonth(100, 2)).toBe(28);
        expect(daysInMonth(4, 2)).toBe(29);
        expect(daysInMonth(1, 2)).toBe(28);
    });

    it.each([[2024, 0], [2024, 13], [2024, 1.5], [2024.5, 2], [Number.NaN, 1]])("rejects precondition %s-%s with a fixed error", (year, month) => {
        expect(() => daysInMonth(year, month)).toThrow("Invalid calendar date precondition");
    });
});

describe("isValidCalendarDate", () => {
    it.each([
        date(1, 1, 1), date(4, 2, 29), date(99, 12, 31), date(100, 1, 1), date(400, 2, 29),
        date(2000, 2, 29), date(2024, 2, 29), date(2023, 4, 30), date(9999, 12, 31),
    ])("accepts %o", (value) => {
        expect(isValidCalendarDate(value)).toBe(true);
    });

    it.each([
        date(0, 1, 1), date(10000, 1, 1), date(-1, 1, 1), date(2024, 0, 1), date(2024, 13, 1),
        date(2024, 1, 0), date(2024, 1, 32), date(2023, 2, 29), date(1900, 2, 29), date(2100, 2, 29),
        date(100, 2, 29), date(2023, 4, 31), date(2024, 1.5, 1), date(2024, 1, 1.5), date(2024.5, 1, 1),
        date(Number.NaN, 1, 1), date(2024, Number.POSITIVE_INFINITY, 1),
    ])("rejects %o", (value) => {
        expect(isValidCalendarDate(value)).toBe(false);
    });
});

describe("parseCalendarDate", () => {
    it.each([
        ["2024-02-29", date(2024, 2, 29)],
        ["2000-02-29", date(2000, 2, 29)],
        ["0001-01-01", date(1, 1, 1)],
        ["0099-01-01", date(99, 1, 1)],
        ["0100-01-01", date(100, 1, 1)],
        ["9999-12-31", date(9999, 12, 31)],
        ["  1970-01-01\t\n", date(1970, 1, 1)],
        [" 2024-01-01﻿", date(2024, 1, 1)],
    ])("parses %j", (text, expected) => {
        expect(parseCalendarDate(text)).toEqual(expected);
    });

    it.each([
        "", "0000-01-01", "1900-02-29", "2100-02-29", "2023-02-29", "2024-04-31", "2024-13-01", "2024-00-10",
        "2024-01-00", "10000-01-01", "+2024-01-01", "-0001-01-01", "2024-1-01", "2024-01-1", "24-01-01",
        "2024/01/01", "2024.01.01", "2024 -01-01", "2024-01-01T00:00", "2024-01-01 00:00", "20240101",
        "01/02/2024", "Jan 1 2024", "２０２４-01-01", "2024‐01‐01", "2024-01-01Z",
    ])("rejects %j", (text) => {
        expect(parseCalendarDate(text)).toBeNull();
    });
});

describe("formatCalendarDate", () => {
    it("uses four-digit years and two-digit months and days", () => {
        expect(formatCalendarDate(date(1, 1, 1))).toBe("0001-01-01");
        expect(formatCalendarDate(date(99, 3, 9))).toBe("0099-03-09");
        expect(formatCalendarDate(date(2024, 12, 31))).toBe("2024-12-31");
    });

    it("refuses to normalize an impossible date", () => {
        expect(() => formatCalendarDate(date(2023, 2, 29))).toThrow("Invalid calendar date precondition");
        expect(() => toDayOrdinal(date(2024, 4, 31))).toThrow("Invalid calendar date precondition");
        expect(() => addCalendarMonthsClamped(date(0, 1, 1), 1)).toThrow("Invalid calendar date precondition");
    });
});

describe("day ordinals", () => {
    it.each(KNOWN_ORDINAL)("%s is ordinal %i and round-trips", (text, ordinal) => {
        const value = parseCalendarDate(text)!;
        expect(toDayOrdinal(value)).toBe(ordinal);
        expect(fromDayOrdinal(ordinal)).toEqual(value);
    });

    it("rejects adjacent out-of-range, fractional and unsafe ordinals", () => {
        expect(fromDayOrdinal(-719163)).toBeNull();
        expect(fromDayOrdinal(2932897)).toBeNull();
        expect(fromDayOrdinal(0.5)).toBeNull();
        expect(fromDayOrdinal(Number.NaN)).toBeNull();
        expect(fromDayOrdinal(Number.MAX_SAFE_INTEGER + 1)).toBeNull();
        expect(fromDayOrdinal(Number.NEGATIVE_INFINITY)).toBeNull();
    });

    it("steps exactly one ordinal per day across century, leap-day and month-end transitions", () => {
        const transitions: Array<[string, string]> = [
            ["0099-12-31", "0100-01-01"], ["0100-02-28", "0100-03-01"], ["0400-02-28", "0400-02-29"],
            ["0400-02-29", "0400-03-01"], ["1899-12-31", "1900-01-01"], ["1900-02-28", "1900-03-01"],
            ["1999-12-31", "2000-01-01"], ["2000-02-28", "2000-02-29"], ["2000-02-29", "2000-03-01"],
            ["2023-02-28", "2023-03-01"], ["2024-02-29", "2024-03-01"], ["2024-04-30", "2024-05-01"],
            ["2099-12-31", "2100-01-01"], ["2100-02-28", "2100-03-01"], ["9999-11-30", "9999-12-01"],
        ];
        for (const [before, after] of transitions) {
            expect(toDayOrdinal(parseCalendarDate(after)!) - toDayOrdinal(parseCalendarDate(before)!), `${before} -> ${after}`).toBe(1);
        }
    });

    it("walks representative years day by day with independent month lengths and year totals", () => {
        const commonLength = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
        for (const year of [1, 4, 99, 100, 400, 1900, 1969, 1970, 2000, 2023, 2024, 2100, 9999]) {
            const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
            const first = toDayOrdinal(date(year, 1, 1));
            let expected = first;
            for (let month = 1; month <= 12; month += 1) {
                const length = month === 2 && leap ? 29 : commonLength[month - 1];
                for (let day = 1; day <= length; day += 1) {
                    const value = date(year, month, day);
                    expect(toDayOrdinal(value)).toBe(expected);
                    expect(fromDayOrdinal(expected)).toEqual(value);
                    expected += 1;
                }
            }
            expect(expected - first, `days in ${year}`).toBe(leap ? 366 : 365);
        }
    });

    it("round-trips a bounded deterministic sweep of the whole supported range", () => {
        let previous: CalendarDate | null = null;
        for (let ordinal = -719162; ordinal <= 2932896; ordinal += 997) {
            const value = fromDayOrdinal(ordinal)!;
            expect(isValidCalendarDate(value)).toBe(true);
            expect(toDayOrdinal(value)).toBe(ordinal);
            expect(parseCalendarDate(formatCalendarDate(value))).toEqual(value);
            if (previous) {
                const later = value.year * 10000 + value.month * 100 + value.day;
                const earlier = previous.year * 10000 + previous.month * 100 + previous.day;
                expect(later).toBeGreaterThan(earlier);
            }
            previous = value;
        }
    });
});

describe("addCalendarMonthsClamped", () => {
    it.each([
        ["2025-01-31", 1, "2025-02-28"],
        ["2025-01-31", 2, "2025-03-31"],
        ["2024-01-31", 1, "2024-02-29"],
        ["2024-02-29", 12, "2025-02-28"],
        ["2024-02-29", 48, "2028-02-29"],
        ["2025-03-31", -1, "2025-02-28"],
        ["2025-03-31", -13, "2024-02-29"],
        ["2025-05-15", -5, "2024-12-15"],
        ["2024-11-30", 3, "2025-02-28"],
        ["2024-12-31", 1, "2025-01-31"],
        ["2024-06-15", 0, "2024-06-15"],
        ["1999-12-31", 2, "2000-02-29"],
        ["0001-01-01", 0, "0001-01-01"],
        ["9999-11-30", 1, "9999-12-30"],
        ["0001-02-28", -1, "0001-01-28"],
    ])("%s + %i months = %s", (start, months, expected) => {
        expect(formatCalendarDate(addCalendarMonthsClamped(parseCalendarDate(start)!, months)!)).toBe(expected);
    });

    it("clamps once from the original day rather than through intermediate months", () => {
        const start = parseCalendarDate("2025-01-31")!;
        const stepwise = addCalendarMonthsClamped(addCalendarMonthsClamped(start, 1)!, 1)!;
        expect(formatCalendarDate(stepwise)).toBe("2025-03-28");
        expect(formatCalendarDate(addCalendarMonthsClamped(start, 2)!)).toBe("2025-03-31");
    });

    it("returns null outside the supported years or for invalid offsets", () => {
        expect(addCalendarMonthsClamped(date(9999, 12, 1), 1)).toBeNull();
        expect(addCalendarMonthsClamped(date(1, 1, 1), -1)).toBeNull();
        expect(addCalendarMonthsClamped(date(2024, 1, 1), 12 * 8000)).toBeNull();
        expect(addCalendarMonthsClamped(date(2024, 1, 1), 1.5)).toBeNull();
        expect(addCalendarMonthsClamped(date(2024, 1, 1), Number.NaN)).toBeNull();
        expect(addCalendarMonthsClamped(date(2024, 1, 1), Number.MAX_SAFE_INTEGER)).toBeNull();
        expect(addCalendarMonthsClamped(date(2024, 1, 1), -Number.MAX_SAFE_INTEGER)).toBeNull();
        expect(addCalendarMonthsClamped(date(2024, 1, 1), Number.POSITIVE_INFINITY)).toBeNull();
    });
});
