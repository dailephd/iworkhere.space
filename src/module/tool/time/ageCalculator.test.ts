import { afterEach, describe, expect, it, vi } from "vitest";
import { AGE_DATE_RAW_LIMIT, calculateAge, type AgeCalculation } from "./ageCalculator";
import { addCalendarMonthsClamped, fromDayOrdinal, formatCalendarDate, parseCalendarDate, type CalendarDate } from "./calendarDate";

/*
 * Expected values are independent calendar facts, derived by hand from month lengths or from published
 * Unix epoch seconds (for example 1990-01-01T00:00:00Z = 631152000 s, ordinal 7305), never by calling
 * the age module. Elapsed-day oracles in the sweep use Date.UTC on years >= 1900, which is unrelated to
 * the shared integer calendar implementation.
 */

const date = (year: number, month: number, day: number): CalendarDate => ({ year, month, day });

function success(birth: string, reference: string): AgeCalculation {
    const result = calculateAge(birth, reference);
    if (!result.ok) {
        throw new Error(`expected success, got ${result.code} at ${result.field}`);
    }
    return result.value;
}

function age(birth: string, reference: string): [number, number, number] {
    const value = success(birth, reference);
    return [value.years, value.months, value.days];
}

afterEach(() => {
    vi.useRealTimers();
});

describe("calculateAge — required calendar ages", () => {
    it("2000-01-01 to 2024-01-01 is 24 years exactly, on the birthday", () => {
        expect(success("2000-01-01", "2024-01-01")).toEqual({
            years: 24, months: 0, days: 0,
            totalMonths: 288,
            // 2024-01-01 ordinal 19723 (1704067200 s) minus 2000-01-01 ordinal 10957 (946684800 s).
            totalDays: 8766,
            totalWeeks: 1252,
            nextBirthday: date(2024, 1, 1),
            daysUntilBirthday: 0,
            birthdayToday: true,
        });
    });

    it("2000-01-01 to 2023-12-31 is 23 years, 11 months, 30 days", () => {
        expect(success("2000-01-01", "2023-12-31")).toEqual({
            years: 23, months: 11, days: 30,
            totalMonths: 287,
            totalDays: 8765,
            totalWeeks: 1252,
            nextBirthday: date(2024, 1, 1),
            daysUntilBirthday: 1,
            birthdayToday: false,
        });
    });

    it("1990-06-15 to 2026-12-03 is 36 years, 5 months, 18 days", () => {
        // 1990-06-15 = 7305 (1990-01-01) + 151 + 14 = 7470; 2026-12-03 = 20454 (2026-01-01) + 334 + 2 = 20790.
        // Next birthday 2027-06-15 = 20819 (2027-01-01) + 151 + 14 = 20984, which is 194 days later.
        expect(success("1990-06-15", "2026-12-03")).toEqual({
            years: 36, months: 5, days: 18,
            totalMonths: 437,
            totalDays: 13320,
            totalWeeks: 1902,
            nextBirthday: date(2027, 6, 15),
            daysUntilBirthday: 194,
            birthdayToday: false,
        });
    });

    it("equal birth and reference dates give zero age and a birthday today", () => {
        expect(success("2024-05-10", "2024-05-10")).toEqual({
            years: 0, months: 0, days: 0,
            totalMonths: 0, totalDays: 0, totalWeeks: 0,
            nextBirthday: date(2024, 5, 10),
            daysUntilBirthday: 0,
            birthdayToday: true,
        });
    });

    it("rejects a reference date before the birth date at the reference field", () => {
        expect(calculateAge("2024-01-02", "2024-01-01")).toEqual({ ok: false, code: "reference-before-birth", field: "reference" });
        expect(calculateAge("2000-01-01", "1999-12-31")).toEqual({ ok: false, code: "reference-before-birth", field: "reference" });
    });
});

describe("calculateAge — month-end clamping from the original birth date", () => {
    it.each<[string, string, [number, number, number]]>([
        ["2025-01-31", "2025-02-27", [0, 0, 27]],
        ["2025-01-31", "2025-02-28", [0, 1, 0]],
        ["2025-01-31", "2025-03-30", [0, 1, 30]],
        ["2025-01-31", "2025-03-31", [0, 2, 0]],
        ["2024-01-31", "2024-02-28", [0, 0, 28]],
        ["2024-01-31", "2024-02-29", [0, 1, 0]],
        ["2024-01-31", "2024-03-30", [0, 1, 30]],
        ["2024-01-31", "2024-03-31", [0, 2, 0]],
        ["2024-01-31", "2024-04-30", [0, 3, 0]],
        ["2024-01-31", "2024-05-30", [0, 3, 30]],
        ["2024-01-31", "2024-05-31", [0, 4, 0]],
        ["2023-08-31", "2024-02-29", [0, 6, 0]],
        ["2023-05-31", "2023-06-30", [0, 1, 0]],
    ])("%s to %s is %j", (birth, reference, expected) => {
        expect(age(birth, reference)).toEqual(expected);
    });

    it("has no cumulative drift: a 31st returns to the 31st after short months", () => {
        // Clamping each intervening month (Jan 31 -> Feb 28 -> Mar 28) would wrongly complete March on the 28th.
        expect(age("2025-01-31", "2025-03-28")).toEqual([0, 1, 28]);
        expect(age("2025-01-31", "2025-12-31")).toEqual([0, 11, 0]);
        expect(age("2025-01-31", "2026-01-31")).toEqual([1, 0, 0]);
    });

    it("elapsed days around the clamped anniversaries are exact", () => {
        expect(success("2025-01-31", "2025-02-27").totalDays).toBe(27);
        expect(success("2025-01-31", "2025-02-28").totalDays).toBe(28);
        expect(success("2024-01-31", "2024-02-29").totalDays).toBe(29);
        expect(success("2024-01-31", "2024-03-30").totalDays).toBe(59);
        expect(success("2024-01-31", "2024-03-31").totalDays).toBe(60);
    });
});

describe("calculateAge — February 29 birthdays", () => {
    it("2020-02-29 to 2021-02-28 is one year, the non-leap birthday", () => {
        expect(success("2020-02-29", "2021-02-28")).toEqual({
            years: 1, months: 0, days: 0,
            totalMonths: 12, totalDays: 365, totalWeeks: 52,
            nextBirthday: date(2021, 2, 28),
            daysUntilBirthday: 0,
            birthdayToday: true,
        });
    });

    it("2020-02-29 to 2024-02-29 is four years, back on February 29", () => {
        expect(success("2020-02-29", "2024-02-29")).toEqual({
            years: 4, months: 0, days: 0,
            totalMonths: 48, totalDays: 1461, totalWeeks: 208,
            nextBirthday: date(2024, 2, 29),
            daysUntilBirthday: 0,
            birthdayToday: true,
        });
    });

    it("the day before the non-leap anniversary is 11 months 29 days, with the birthday tomorrow", () => {
        const value = success("2020-02-29", "2021-02-27");
        expect([value.years, value.months, value.days]).toEqual([0, 11, 29]);
        expect(value.nextBirthday).toEqual(date(2021, 2, 28));
        expect(value.daysUntilBirthday).toBe(1);
    });

    it("March 1 after a non-leap anniversary is one year and one day; the next birthday is next year's February 28", () => {
        const value = success("2020-02-29", "2021-03-01");
        expect([value.years, value.months, value.days]).toEqual([1, 0, 1]);
        expect(value.nextBirthday).toEqual(date(2022, 2, 28));
        expect(value.daysUntilBirthday).toBe(364);
    });

    it("returns to February 29 in a later leap year instead of carrying February 28 forward", () => {
        const value = success("2020-02-29", "2023-03-01");
        expect(value.nextBirthday).toEqual(date(2024, 2, 29));
        expect(value.daysUntilBirthday).toBe(365);

        const dayBefore = success("2020-02-29", "2024-02-28");
        expect([dayBefore.years, dayBefore.months, dayBefore.days]).toEqual([3, 11, 30]);
        expect(dayBefore.nextBirthday).toEqual(date(2024, 2, 29));
        expect(dayBefore.daysUntilBirthday).toBe(1);
        expect(dayBefore.birthdayToday).toBe(false);
    });

    it("follows the Gregorian century rules for 1900 (not leap) and 2000 (leap)", () => {
        const in1900 = success("1896-02-29", "1900-02-28");
        expect([in1900.years, in1900.months, in1900.days]).toEqual([4, 0, 0]);
        expect(in1900.birthdayToday).toBe(true);
        expect(success("1896-02-29", "1900-03-01").nextBirthday).toEqual(date(1901, 2, 28));
        expect(success("1903-03-01", "1903-03-01").totalDays).toBe(0);
        expect(success("1896-02-29", "1903-03-01").nextBirthday).toEqual(date(1904, 2, 29));
        expect(calculateAge("1900-02-29", "1900-03-01")).toEqual({ ok: false, code: "invalid-date", field: "birth" });

        const before2000 = success("1996-02-29", "2000-02-28");
        expect([before2000.years, before2000.months, before2000.days]).toEqual([3, 11, 30]);
        expect(before2000.nextBirthday).toEqual(date(2000, 2, 29));
        const on2000 = success("1996-02-29", "2000-02-29");
        expect([on2000.years, on2000.months, on2000.days]).toEqual([4, 0, 0]);
        expect(on2000.birthdayToday).toBe(true);
    });
});

describe("calculateAge — exact elapsed periods", () => {
    it.each<[string, string, number, number]>([
        ["2024-02-28", "2024-03-01", 2, 0],
        ["2023-02-28", "2023-03-01", 1, 0],
        ["2024-01-01", "2024-01-08", 7, 1],
        ["2024-01-01", "2024-01-07", 6, 0],
        ["2024-01-01", "2024-01-14", 13, 1],
        ["2024-01-01", "2024-01-15", 14, 2],
        ["0003-03-01", "0004-03-01", 366, 52],
        ["0099-03-01", "0100-03-01", 365, 52],
    ])("%s to %s is %i elapsed days and %i completed weeks", (birth, reference, days, weeks) => {
        const value = success(birth, reference);
        expect(value.totalDays).toBe(days);
        expect(value.totalWeeks).toBe(weeks);
    });

    it("counts intervals across daylight-saving transitions as whole calendar days", () => {
        // US 2024: spring forward 2024-03-10, fall back 2024-11-03. EU 2024: 2024-03-31 and 2024-10-27.
        expect(success("2024-03-09", "2024-03-11").totalDays).toBe(2);
        expect(success("2024-11-02", "2024-11-04").totalDays).toBe(2);
        expect(success("2024-03-30", "2024-04-01").totalDays).toBe(2);
        expect(success("2024-10-26", "2024-10-28").totalDays).toBe(2);
        expect(age("2024-03-10", "2024-11-03")).toEqual([0, 7, 24]);
    });

    it("never reads the clock: results are identical at different system times", () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date("2026-12-03T02:00:00.000Z"));
        const first = calculateAge("1990-06-15", "2026-12-03");
        vi.setSystemTime(new Date("1999-01-01T23:59:59.999Z"));
        const second = calculateAge("1990-06-15", "2026-12-03");
        expect(second).toEqual(first);
    });
});

describe("calculateAge — next birthday and countdown", () => {
    it("the birthday on the reference date counts down zero days", () => {
        const value = success("1990-06-15", "2026-06-15");
        expect(value.birthdayToday).toBe(true);
        expect(value.nextBirthday).toEqual(date(2026, 6, 15));
        expect(value.daysUntilBirthday).toBe(0);
        expect([value.years, value.months, value.days]).toEqual([36, 0, 0]);
    });

    it("the birthday one day after the reference date counts down one day", () => {
        const value = success("1990-06-15", "2026-06-14");
        expect(value.birthdayToday).toBe(false);
        expect(value.nextBirthday).toEqual(date(2026, 6, 15));
        expect(value.daysUntilBirthday).toBe(1);
        expect([value.years, value.months, value.days]).toEqual([35, 11, 30]);
    });

    it("a birthday already passed in the reference year moves to the following year", () => {
        // 2027-03-10 = 20819 + 31 + 28 + 9 = 20887; 2026-12-03 = 20790.
        const value = success("1990-03-10", "2026-12-03");
        expect(value.nextBirthday).toEqual(date(2027, 3, 10));
        expect(value.daysUntilBirthday).toBe(97);
    });

    it("rolls over the year end", () => {
        const value = success("1990-01-05", "2026-12-31");
        expect(value.nextBirthday).toEqual(date(2027, 1, 5));
        expect(value.daysUntilBirthday).toBe(5);
    });

    it("keeps the age when the next birthday would fall after 9999-12-31", () => {
        expect(success("2000-06-01", "9999-07-01")).toEqual({
            years: 7999, months: 1, days: 0,
            totalMonths: 95989,
            // 9999-07-01 ordinal 2932896 - 183 = 2932713; 2000-06-01 ordinal 10957 + 152 = 11109.
            totalDays: 2921604,
            totalWeeks: 417372,
            nextBirthday: null,
            daysUntilBirthday: null,
            birthdayToday: false,
        });
    });

    it("a birthday in 9999 itself is still representable", () => {
        const value = success("2000-12-31", "9999-12-31");
        expect(value.nextBirthday).toEqual(date(9999, 12, 31));
        expect(value.birthdayToday).toBe(true);
        expect(success("2000-06-01", "9999-05-31").nextBirthday).toEqual(date(9999, 6, 1));
    });
});

describe("calculateAge — range", () => {
    it("handles the full supported interval 0001-01-01 to 9999-12-31", () => {
        // Ordinals -719162 (-62135596800 s) and 2932896 (253402300800 s - 1 day).
        expect(success("0001-01-01", "9999-12-31")).toEqual({
            years: 9998, months: 11, days: 30,
            totalMonths: 119987,
            totalDays: 3652058,
            totalWeeks: 521722,
            nextBirthday: null,
            daysUntilBirthday: null,
            birthdayToday: false,
        });
    });

    it.each<[string, string, [number, number, number]]>([
        ["0001-01-01", "0001-12-31", [0, 11, 30]],
        ["0001-01-01", "0099-01-01", [98, 0, 0]],
        ["0099-12-31", "0100-01-01", [0, 0, 1]],
        ["0100-02-28", "0104-02-29", [4, 0, 1]],
        ["9998-12-31", "9999-12-31", [1, 0, 0]],
    ])("accepts early and late years: %s to %s is %j", (birth, reference, expected) => {
        expect(age(birth, reference)).toEqual(expected);
    });

    it("accepts a valid future birth and reference pair", () => {
        const value = success("3000-01-01", "3010-06-15");
        expect([value.years, value.months, value.days]).toEqual([10, 5, 14]);
        expect(value.nextBirthday).toEqual(date(3011, 1, 1));
    });
});

describe("calculateAge — validation", () => {
    it("reports a missing birth date first, then a missing reference date", () => {
        expect(calculateAge("", "")).toEqual({ ok: false, code: "required", field: "birth" });
        expect(calculateAge("   ", "2024-01-01")).toEqual({ ok: false, code: "required", field: "birth" });
        expect(calculateAge("2024-01-01", "")).toEqual({ ok: false, code: "required", field: "reference" });
        expect(calculateAge("2024-01-01", "\t\n ")).toEqual({ ok: false, code: "required", field: "reference" });
    });

    it("trims outer ECMAScript whitespace", () => {
        const nbsp = String.fromCharCode(0xa0);
        const lineSeparator = String.fromCharCode(0x2028);
        expect(age(` ${nbsp}2000-01-01\t`, `${lineSeparator}2024-01-01\n`)).toEqual([24, 0, 0]);
    });

    it("checks the raw length before trimming", () => {
        expect(AGE_DATE_RAW_LIMIT).toBe(32);
        const exactlyAtLimit = `${" ".repeat(10)}2024-01-01${" ".repeat(12)}`;
        expect(exactlyAtLimit.length).toBe(32);
        expect(age(exactlyAtLimit, "2024-01-01")).toEqual([0, 0, 0]);
        const overLimit = `${" ".repeat(23)}2024-01-01`;
        expect(overLimit.length).toBe(33);
        expect(calculateAge(overLimit, "2024-01-01")).toEqual({ ok: false, code: "too-long", field: "birth" });
        expect(calculateAge("2024-01-01", "2".repeat(33))).toEqual({ ok: false, code: "too-long", field: "reference" });
        expect(calculateAge(" ".repeat(33), "2024-01-01")).toEqual({ ok: false, code: "too-long", field: "birth" });
    });

    const fullwidthTwo = String.fromCharCode(0xff12);
    const enDash = String.fromCharCode(0x2013);
    it.each([
        "2024-1-01", "2024-01-1", "24-01-01", "2024/01/01", "2024.01.01", `2024${enDash}01${enDash}01`,
        "2024-01-01T00:00", "2024-01-01Z", "2024-01-01+00:00", "2024-01-01 00:00", "Jan 1 2024", "1 January 2024",
        "2024-02-30", "2023-02-29", "1900-02-29", "2100-02-29", "2024-04-31", "2024-13-01", "2024-00-10", "2024-01-00",
        "0000-01-01", "+2024-01-01", "-2024-01-01", "10000-01-01", "2024 -01-01", "2024- 01-01", "20240101",
        `${fullwidthTwo}024-01-01`, "abcd-ef-gh",
    ])("rejects %j as an invalid date at the field it was entered in", (text) => {
        expect(calculateAge(text, "2024-01-01")).toEqual({ ok: false, code: "invalid-date", field: "birth" });
        expect(calculateAge("0001-01-01", text)).toEqual({ ok: false, code: "invalid-date", field: "reference" });
    });

    it("reports the birth field when both fields are invalid", () => {
        expect(calculateAge("2024-02-30", "not a date")).toEqual({ ok: false, code: "invalid-date", field: "birth" });
    });

    it("never echoes raw input in a failure", () => {
        const sentinel = "1987-11-23-SENTINEL";
        const failure = calculateAge(sentinel, "2024-01-01");
        expect(JSON.stringify(failure)).not.toContain("SENTINEL");
        expect(Object.keys(failure).sort()).toEqual(["code", "field", "ok"]);
    });
});

describe("calculateAge — invariants", () => {
    /*
     * The sweep evaluates 8 birth dates against every reference offset 0..1600 (12,808 cases). Each case is
     * checked with plain comparisons rather than one Vitest matcher per condition: about 180,000 matcher
     * calls made this one test take 2.3-6.3 s, against the 5 s timeout, while the calculations themselves
     * take about 20 ms (DEF-07). A violated condition throws AgeInvariantViolation naming the invariant, the
     * birth and reference dates, and the expected and actual values; the sweep stops at the first one.
     *
     * Reference dates and anniversaries come from Date.UTC and Date's own month-end rollover, independent
     * of the shared integer calendar; the production calendar helpers are cross-checked against them.
     */
    const BIRTHS = ["2019-01-31", "2020-02-29", "2019-12-31", "2023-03-31", "2021-07-15", "1999-02-28", "1900-01-31", "2000-02-29"];
    const LAST_REFERENCE_OFFSET = 1600;
    const REFERENCES_PER_BIRTH = LAST_REFERENCE_OFFSET + 1;
    const DAY_MS = 86400000;

    type AgeCalculate = (birth: string, reference: string) => AgeCalculation;
    type ReferenceGenerator = (birth: CalendarDate) => CalendarDate[];

    class AgeInvariantViolation extends Error {
        constructor(readonly invariant: string, birth: string, reference: string, expected: string, actual: unknown) {
            super(`age invariant ${invariant} violated for birth ${birth} and reference ${reference}: expected ${expected}, actual ${String(actual)}`);
            this.name = "AgeInvariantViolation";
        }
    }

    // Valid for the years >= 1900 used here, where Date.UTC does not remap two-digit years.
    const utcTime = (value: CalendarDate): number => Date.UTC(value.year, value.month - 1, value.day);

    function isoText(value: CalendarDate): string {
        return `${String(value.year).padStart(4, "0")}-${String(value.month).padStart(2, "0")}-${String(value.day).padStart(2, "0")}`;
    }

    function utcReferences(birth: CalendarDate): CalendarDate[] {
        const references: CalendarDate[] = [];
        for (let offset = 0; offset <= LAST_REFERENCE_OFFSET; offset += 1) {
            const instant = new Date(utcTime(birth) + offset * DAY_MS);
            references.push(date(instant.getUTCFullYear(), instant.getUTCMonth() + 1, instant.getUTCDate()));
        }
        return references;
    }

    // The birth day clamped to the length of the target month; day 0 of the next month is its last day.
    function anniversaryTime(birth: CalendarDate, months: number): number | null {
        const monthIndex = birth.year * 12 + (birth.month - 1) + months;
        const year = Math.floor(monthIndex / 12);
        const month = monthIndex - year * 12 + 1;
        if (year > 9999) {
            return null;
        }
        const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
        return Date.UTC(year, month - 1, Math.min(birth.day, lastDay));
    }

    function nextBirthdayTime(birth: CalendarDate, referenceTime: number, referenceYear: number): number | null {
        const sameYear = anniversaryTime(birth, (referenceYear - birth.year) * 12);
        if (sameYear !== null && sameYear >= referenceTime) {
            return sameYear;
        }
        return anniversaryTime(birth, (referenceYear - birth.year + 1) * 12);
    }

    function sweepAgeInvariants(calculate: AgeCalculate = success, references: ReferenceGenerator = utcReferences): number {
        let evaluated = 0;
        for (const birthText of BIRTHS) {
            const birth = parseCalendarDate(birthText)!;
            const birthTime = utcTime(birth);
            const birthOrdinal = birthTime / DAY_MS;
            const birthReferences = references(birth);
            if (birthReferences.length !== REFERENCES_PER_BIRTH) {
                throw new AgeInvariantViolation("case-coverage", birthText, "(all)", `${REFERENCES_PER_BIRTH} references`, birthReferences.length);
            }
            let previousMonths = -1;
            for (let offset = 0; offset < birthReferences.length; offset += 1) {
                const reference = birthReferences[offset];
                const referenceText = isoText(reference);
                const referenceTime = utcTime(reference);
                const fail = (invariant: string, expected: string, actual: unknown): never => {
                    throw new AgeInvariantViolation(invariant, birthText, referenceText, expected, actual);
                };

                const shared = fromDayOrdinal(birthOrdinal + offset);
                const sharedText = shared ? formatCalendarDate(shared) : null;
                if (sharedText !== referenceText) fail("reference-generation-agreement", referenceText, sharedText);

                const value = calculate(birthText, referenceText);
                const completedTime = anniversaryTime(birth, value.totalMonths);
                const followingTime = anniversaryTime(birth, value.totalMonths + 1);
                if (completedTime === null) fail("completed-anniversary-representable", "a date before 10000", value.totalMonths);
                const completed = new Date(completedTime!);
                const sharedCompleted = addCalendarMonthsClamped(birth, value.totalMonths);
                const sharedCompletedText = sharedCompleted ? formatCalendarDate(sharedCompleted) : null;
                const completedText = completed.toISOString().slice(0, 10);
                if (sharedCompletedText !== completedText) fail("anniversary-clamp-agreement", completedText, sharedCompletedText);

                // Checked first so a lowered totalMonths reports monotonicity, not a bracketing failure.
                if (!(value.totalMonths >= previousMonths)) fail("total-months-monotonic", `>= ${previousMonths}`, value.totalMonths);
                if (!(completedTime! <= referenceTime)) fail("completed-not-after-reference", `<= ${referenceText}`, completedText);
                if (followingTime !== null && !(followingTime > referenceTime)) {
                    fail("following-after-reference", `> ${referenceText}`, new Date(followingTime).toISOString().slice(0, 10));
                }
                if (!(value.days >= 0)) fail("remaining-days-nonnegative", ">= 0", value.days);
                const remainingDays = (referenceTime - completedTime!) / DAY_MS;
                if (value.days !== remainingDays) fail("remaining-days-exact", String(remainingDays), value.days);
                if (value.years * 12 + value.months !== value.totalMonths) {
                    fail("year-month-decomposition", `years * 12 + months = ${value.totalMonths}`, `${value.years} * 12 + ${value.months}`);
                }
                if (!(value.months >= 0)) fail("months-nonnegative", ">= 0", value.months);
                if (!(value.months < 12)) fail("months-below-twelve", "< 12", value.months);
                const elapsedDays = (referenceTime - birthTime) / DAY_MS;
                if (value.totalDays !== elapsedDays) fail("total-days-elapsed", String(elapsedDays), value.totalDays);
                const weeks = Math.floor(value.totalDays / 7);
                if (value.totalWeeks !== weeks) fail("total-weeks", String(weeks), value.totalWeeks);
                if (value.daysUntilBirthday === null) fail("birthday-countdown-present", "a number", null);
                const countdown = value.daysUntilBirthday!;
                if (!(countdown >= 0)) fail("birthday-countdown-nonnegative", ">= 0", countdown);
                if (!(countdown <= 366)) fail("birthday-countdown-at-most-366", "<= 366", countdown);
                const birthday = nextBirthdayTime(birth, referenceTime, reference.year);
                const expectedCountdown = birthday === null ? null : (birthday - referenceTime) / DAY_MS;
                if (countdown !== expectedCountdown) fail("birthday-countdown-exact", String(expectedCountdown), countdown);
                if (value.birthdayToday !== (countdown === 0)) fail("birthday-today-flag", String(countdown === 0), value.birthdayToday);

                previousMonths = value.totalMonths;
                evaluated += 1;
            }
        }
        return evaluated;
    }

    function corruptAt(birthText: string, referenceText: string, change: (value: AgeCalculation) => Partial<AgeCalculation>): AgeCalculate {
        return (birth, reference) => {
            const value = success(birth, reference);
            return birth === birthText && reference === referenceText ? { ...value, ...change(value) } : value;
        };
    }

    // Keeps years and months consistent with a changed totalMonths so only the intended invariant breaks.
    const withTotalMonths = (totalMonths: number): Partial<AgeCalculation> => ({ totalMonths, years: Math.floor(totalMonths / 12), months: totalMonths % 12 });

    function violationOf(action: () => unknown): AgeInvariantViolation {
        try {
            action();
        } catch (error) {
            if (error instanceof AgeInvariantViolation) {
                return error;
            }
            throw error;
        }
        throw new Error("expected an AgeInvariantViolation");
    }

    it("completed-month anniversaries bracket the reference date and the counts are coherent", () => {
        expect(sweepAgeInvariants()).toBe(BIRTHS.length * REFERENCES_PER_BIRTH);
        expect(BIRTHS.length * REFERENCES_PER_BIRTH).toBe(12808);
    });

    // 2021-07-15 + 50 days = 2021-09-03 (1 month 19 days); 2021-08-15 is the day a month completes.
    it.each<[string, string, (value: AgeCalculation) => Partial<AgeCalculation>, string]>([
        ["a completed month counted early", "2021-09-03", (value) => withTotalMonths(value.totalMonths + 1), "completed-not-after-reference"],
        ["a completed month missed on its anniversary", "2021-08-15", (value) => withTotalMonths(value.totalMonths - 1), "following-after-reference"],
        ["negative remaining days", "2021-09-03", () => ({ days: -1 }), "remaining-days-nonnegative"],
        ["off-by-one remaining days", "2021-09-03", (value) => ({ days: value.days + 1 }), "remaining-days-exact"],
        ["months not matching totalMonths", "2021-09-03", (value) => ({ months: value.months + 1 }), "year-month-decomposition"],
        ["negative months with a compensating year", "2021-09-03", (value) => ({ years: value.years + 1, months: value.months - 12 }), "months-nonnegative"],
        ["twelve or more months with a compensating year", "2021-09-03", (value) => ({ years: value.years - 1, months: value.months + 12 }), "months-below-twelve"],
        ["an off-by-one elapsed-day total", "2021-09-03", (value) => ({ totalDays: value.totalDays + 1 }), "total-days-elapsed"],
        ["an off-by-one completed-week total", "2021-09-03", (value) => ({ totalWeeks: value.totalWeeks + 1 }), "total-weeks"],
        ["totalMonths decreasing as the reference advances", "2021-09-03", (value) => withTotalMonths(value.totalMonths - 1), "total-months-monotonic"],
        ["a missing birthday countdown", "2021-09-03", () => ({ daysUntilBirthday: null }), "birthday-countdown-present"],
        ["a negative birthday countdown", "2021-09-03", () => ({ daysUntilBirthday: -1 }), "birthday-countdown-nonnegative"],
        ["a birthday countdown above 366", "2021-09-03", () => ({ daysUntilBirthday: 367 }), "birthday-countdown-at-most-366"],
        ["an off-by-one birthday countdown", "2021-09-03", (value) => ({ daysUntilBirthday: value.daysUntilBirthday! + 1 }), "birthday-countdown-exact"],
        ["a birthday flag set on an ordinary day", "2021-09-03", () => ({ birthdayToday: true }), "birthday-today-flag"],
        ["a birthday flag cleared on the birthday", "2022-07-15", () => ({ birthdayToday: false }), "birthday-today-flag"],
    ])("the sweep rejects %s", (_label, referenceText, change, invariant) => {
        const violation = violationOf(() => sweepAgeInvariants(corruptAt("2021-07-15", referenceText, change)));
        expect(violation.invariant).toBe(invariant);
        expect(violation.message).toContain("birth 2021-07-15");
        expect(violation.message).toContain(`reference ${referenceText}`);
        expect(violation.message).toMatch(/expected .+, actual .+/);
    });

    it("the sweep rejects a reference generator that drops or adds a case", () => {
        const dropsLast: ReferenceGenerator = (birth) => utcReferences(birth).slice(0, -1);
        const addsOne: ReferenceGenerator = (birth) => [...utcReferences(birth), date(2030, 1, 1)];
        expect(violationOf(() => sweepAgeInvariants(success, dropsLast)).invariant).toBe("case-coverage");
        expect(violationOf(() => sweepAgeInvariants(success, addsOne)).invariant).toBe("case-coverage");
    });

    it("the sweep rejects a reference that disagrees with the shared calendar", () => {
        const shifted: ReferenceGenerator = (birth) => utcReferences(birth).map((reference, offset) => (offset === 10 ? date(reference.year, reference.month, reference.day === 1 ? 2 : 1) : reference));
        expect(violationOf(() => sweepAgeInvariants(success, shifted)).invariant).toBe("reference-generation-agreement");
    });
});
