import { afterEach, describe, expect, it, vi } from "vitest";
import {
    convertTimestampDate,
    describeLocalTime,
    formatUnixSeconds,
    LOCAL_UNAVAILABLE_REASON,
    MAX_EPOCH_MILLISECONDS,
    MIN_EPOCH_MILLISECONDS,
    toUtcDateTimeText,
    ZONE_UNAVAILABLE_LABEL,
    type TimestampDateResult,
    type TimestampUnit,
} from "./timestampDateConverter";

const fromTimestamp = (timestamp: string, unit: TimestampUnit = "seconds") =>
    convertTimestampDate({ mode: "timestamp-to-date", unit, timestamp });
const fromDate = (date: string, time = "00:00", offset = "Z") =>
    convertTimestampDate({ mode: "date-to-timestamp", date, time, offset });

function success(result: TimestampDateResult) {
    if (!result.ok) throw new Error(`expected success, got ${result.code} on ${result.field}`);
    return result.value;
}

function failure(result: TimestampDateResult) {
    if (result.ok) throw new Error(`expected failure, got ${result.value.utcIso}`);
    return { code: result.code, field: result.field };
}

interface LocalFields { year: number; month: number; day: number; hours: number; minutes: number; seconds: number; milliseconds: number }

/** Simulates the runtime's local getters for one instant, as a browser with a given zone would report them. */
function stubLocalFields(fields: LocalFields, zone: string | undefined) {
    vi.spyOn(Date.prototype, "getFullYear").mockReturnValue(fields.year);
    vi.spyOn(Date.prototype, "getMonth").mockReturnValue(fields.month - 1);
    vi.spyOn(Date.prototype, "getDate").mockReturnValue(fields.day);
    vi.spyOn(Date.prototype, "getHours").mockReturnValue(fields.hours);
    vi.spyOn(Date.prototype, "getMinutes").mockReturnValue(fields.minutes);
    vi.spyOn(Date.prototype, "getSeconds").mockReturnValue(fields.seconds);
    vi.spyOn(Date.prototype, "getMilliseconds").mockReturnValue(fields.milliseconds);
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(
        () => ({ resolvedOptions: () => ({ timeZone: zone }) }) as unknown as Intl.DateTimeFormat,
    );
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe("timestamp to date with an explicit unit", () => {
    it.each([
        ["0", "seconds", 0, "1970-01-01T00:00:00.000Z", "0"],
        ["+0", "seconds", 0, "1970-01-01T00:00:00.000Z", "0"],
        ["-0", "seconds", 0, "1970-01-01T00:00:00.000Z", "0"],
        ["-0.000", "seconds", 0, "1970-01-01T00:00:00.000Z", "0"],
        ["000000000000", "seconds", 0, "1970-01-01T00:00:00.000Z", "0"],
        ["-1", "seconds", -1000, "1969-12-31T23:59:59.000Z", "-1"],
        ["-0.001", "seconds", -1, "1969-12-31T23:59:59.999Z", "-0.001"],
        ["0.123", "seconds", 123, "1970-01-01T00:00:00.123Z", "0.123"],
        ["0.5", "seconds", 500, "1970-01-01T00:00:00.500Z", "0.5"],
        ["0.05", "seconds", 50, "1970-01-01T00:00:00.050Z", "0.05"],
        ["-1.234", "seconds", -1234, "1969-12-31T23:59:58.766Z", "-1.234"],
        ["1704067200", "seconds", 1704067200000, "2024-01-01T00:00:00.000Z", "1704067200"],
        ["+001704067200.000", "seconds", 1704067200000, "2024-01-01T00:00:00.000Z", "1704067200"],
        ["  1704067200\t", "seconds", 1704067200000, "2024-01-01T00:00:00.000Z", "1704067200"],
        ["1704067200000", "milliseconds", 1704067200000, "2024-01-01T00:00:00.000Z", "1704067200"],
        ["1704067200", "milliseconds", 1704067200, "1970-01-20T17:21:07.200Z", "1704067.2"],
        ["-1", "milliseconds", -1, "1969-12-31T23:59:59.999Z", "-0.001"],
        ["-0", "milliseconds", 0, "1970-01-01T00:00:00.000Z", "0"],
        ["000000000000001", "milliseconds", 1, "1970-01-01T00:00:00.001Z", "0.001"],
    ] as const)("%j %s", (text, unit, epoch, iso, seconds) => {
        const value = success(fromTimestamp(text, unit));
        expect(value.epochMilliseconds).toBe(epoch);
        expect(Object.is(value.epochMilliseconds, -0)).toBe(false);
        expect(value.utcIso).toBe(iso);
        expect(value.unixSeconds).toBe(seconds);
        expect(value.unixMilliseconds).toBe(String(epoch));
    });

    it("never infers the unit from the number of digits", () => {
        expect(success(fromTimestamp("1704067200000", "milliseconds")).utcIso).toBe("2024-01-01T00:00:00.000Z");
        expect(failure(fromTimestamp("1704067200000", "seconds"))).toEqual({ code: "invalid-format", field: "timestamp" });
        expect(failure(fromTimestamp("999999999999", "seconds"))).toEqual({ code: "out-of-range", field: "timestamp" });
        expect(success(fromTimestamp("999999999999", "milliseconds")).utcIso).toBe("2001-09-09T01:46:39.999Z");
    });

    it.each([
        ".5", "1.", "1e9", "1E9", "1,000", "0.0001", "NaN", "Infinity", "-Infinity", "1 000", "--1", "+-1", "0x10",
        "1_000", "−1", "１", "1·5", "1.2.3", "+", "-", "1234567890123",
    ])("rejects seconds %j", (text) => {
        expect(failure(fromTimestamp(text))).toEqual({ code: "invalid-format", field: "timestamp" });
    });

    it.each(["1.5", "1e3", "1234567890123456", "1,000", ".1", "−1", "1 2"])("rejects milliseconds %j", (text) => {
        expect(failure(fromTimestamp(text, "milliseconds"))).toEqual({ code: "invalid-format", field: "timestamp" });
    });

    it("requires a value and checks the raw length before trimming", () => {
        expect(failure(fromTimestamp(""))).toEqual({ code: "required", field: "timestamp" });
        expect(failure(fromTimestamp("   "))).toEqual({ code: "required", field: "timestamp" });
        expect(success(fromTimestamp(`${" ".repeat(60)}1704`)).epochMilliseconds).toBe(1704000);
        expect(failure(fromTimestamp(`${" ".repeat(61)}1704`))).toEqual({ code: "too-long", field: "timestamp" });
        expect(success(fromTimestamp(`${" ".repeat(54)}1704067200`)).epochMilliseconds).toBe(1704067200000);
        expect(failure(fromTimestamp(`${" ".repeat(55)}1704067200`))).toEqual({ code: "too-long", field: "timestamp" });
    });
});

describe("supported UTC range", () => {
    it("accepts both inclusive bounds and rejects one millisecond outside", () => {
        expect(success(fromTimestamp(String(MIN_EPOCH_MILLISECONDS), "milliseconds")).utcIso).toBe("0001-01-01T00:00:00.000Z");
        expect(success(fromTimestamp(String(MAX_EPOCH_MILLISECONDS), "milliseconds")).utcIso).toBe("9999-12-31T23:59:59.999Z");
        expect(success(fromTimestamp("-62135596800")).utcIso).toBe("0001-01-01T00:00:00.000Z");
        expect(success(fromTimestamp("253402300799.999")).unixMilliseconds).toBe("253402300799999");
        expect(failure(fromTimestamp(String(MIN_EPOCH_MILLISECONDS - 1), "milliseconds"))).toEqual({ code: "out-of-range", field: "timestamp" });
        expect(failure(fromTimestamp(String(MAX_EPOCH_MILLISECONDS + 1), "milliseconds"))).toEqual({ code: "out-of-range", field: "timestamp" });
        expect(failure(fromTimestamp("-62135596800.001"))).toEqual({ code: "out-of-range", field: "timestamp" });
        expect(failure(fromTimestamp("253402300800"))).toEqual({ code: "out-of-range", field: "timestamp" });
    });

    it("rejects date inputs whose offset moves the instant outside the range", () => {
        expect(success(fromDate("0001-01-01", "00:00", "Z")).epochMilliseconds).toBe(MIN_EPOCH_MILLISECONDS);
        expect(failure(fromDate("0001-01-01", "00:00", "+00:01"))).toEqual({ code: "out-of-range", field: "date" });
        expect(success(fromDate("0001-01-01", "00:00", "-14:00")).utcIso).toBe("0001-01-01T14:00:00.000Z");
        expect(success(fromDate("9999-12-31", "23:59:59.999", "Z")).epochMilliseconds).toBe(MAX_EPOCH_MILLISECONDS);
        expect(failure(fromDate("9999-12-31", "23:59:59.999", "-00:01"))).toEqual({ code: "out-of-range", field: "date" });
        expect(success(fromDate("9999-12-31", "23:59:59.999", "+14:00")).utcIso).toBe("9999-12-31T09:59:59.999Z");
    });
});

describe("date to timestamp with an explicit UTC offset", () => {
    it.each([
        ["2024-01-01", "08:00", "+08:00", "2024-01-01T00:00:00.000Z", "1704067200"],
        ["2024-01-01", "00:00", "-06:00", "2024-01-01T06:00:00.000Z", "1704088800"],
        ["2024-01-01", "00:00", "+01:00", "2023-12-31T23:00:00.000Z", "1704063600"],
        ["2023-12-31", "23:30", "-01:00", "2024-01-01T00:30:00.000Z", "1704069000"],
        ["2024-01-01", "00:00", "+00:00", "2024-01-01T00:00:00.000Z", "1704067200"],
        ["2024-01-01", "05:45", "+05:45", "2024-01-01T00:00:00.000Z", "1704067200"],
        ["2024-01-01", "14:00", "+14:00", "2024-01-01T00:00:00.000Z", "1704067200"],
        ["2023-12-31", "10:00", "-14:00", "2024-01-01T00:00:00.000Z", "1704067200"],
        ["1969-12-31", "23:59:59.999", "Z", "1969-12-31T23:59:59.999Z", "-0.001"],
        ["1970-01-01", "00:00:00.1", "Z", "1970-01-01T00:00:00.100Z", "0.1"],
        ["1970-01-01", "00:00:00.12", "Z", "1970-01-01T00:00:00.120Z", "0.12"],
        ["2024-02-29", "12:34:56.789", "Z", "2024-02-29T12:34:56.789Z", "1709210096.789"],
        ["2000-02-29", "00:00", "Z", "2000-02-29T00:00:00.000Z", "951782400"],
        // 0001-01-01 is -62135596800 s; 98 years with 24 leap days later is 35794 days later.
        ["0099-01-01", "00:00", "Z", "0099-01-01T00:00:00.000Z", "-59042995200"],
        ["0100-01-01", "00:00", "Z", "0100-01-01T00:00:00.000Z", "-59011459200"],
        [" 2024-01-01 ", " 08:00 ", " +08:00 ", "2024-01-01T00:00:00.000Z", "1704067200"],
    ])("%s %s %s", (date, time, offset, iso, seconds) => {
        const value = success(fromDate(date, time, offset));
        expect(value.utcIso).toBe(iso);
        expect(value.unixSeconds).toBe(seconds);
    });

    it.each([
        "", "1900-02-29", "2100-02-29", "2023-02-29", "0000-01-01", "2024-13-01", "2024-00-01", "2024-04-31",
        "2024-1-1", "2024/01/01", "2024-01-01T00:00", "20240101", "2024-01-01Z",
    ])("rejects date %j", (date) => {
        expect(failure(fromDate(date))).toEqual(date === "" ? { code: "required", field: "date" } : { code: "invalid-format", field: "date" });
    });

    it.each([
        "24:00", "23:59:60", "23:60", "9:05", "12:30.5", "12:30:00.0001", "12:30:00.", "12:30Z", "12:30+08:00",
        "12:30:00 PM", "noon", "12-30", "12:3", "１２:30", "12 :30",
    ])("rejects time %j", (time) => {
        expect(failure(fromDate("2024-01-01", time))).toEqual({ code: "invalid-format", field: "time" });
    });

    it("requires a time", () => {
        expect(failure(fromDate("2024-01-01", ""))).toEqual({ code: "required", field: "time" });
    });

    it.each([
        ["z", "invalid-format"], ["+8:00", "invalid-format"], ["UTC+08:00", "invalid-format"], ["08:00", "invalid-format"],
        ["+0800", "invalid-format"], ["+12:60", "invalid-format"], ["−08:00", "invalid-format"], ["+08", "invalid-format"],
        ["+14:01", "offset-too-large"], ["-14:30", "offset-too-large"], ["+15:00", "offset-too-large"],
        ["-00:00", "negative-zero-offset"], ["", "required"],
    ])("rejects offset %j as %s", (offset, code) => {
        expect(failure(fromDate("2024-01-01", "00:00", offset))).toEqual({ code, field: "offset" });
    });

    it("reports the first invalid field in date, time, offset order and enforces raw limits", () => {
        expect(failure(fromDate("bad", "bad", "bad"))).toEqual({ code: "invalid-format", field: "date" });
        expect(failure(fromDate("2024-01-01", "bad", "bad"))).toEqual({ code: "invalid-format", field: "time" });
        expect(failure(fromDate(" ".repeat(23) + "2024-01-01"))).toEqual({ code: "too-long", field: "date" });
        expect(failure(fromDate("2024-01-01", " ".repeat(28) + "00:00"))).toEqual({ code: "too-long", field: "time" });
        expect(failure(fromDate("2024-01-01", "00:00", " ".repeat(16) + "Z"))).toEqual({ code: "too-long", field: "offset" });
    });
});

describe("exact formatting and round trips", () => {
    it.each([
        [0, "0"], [-0, "0"], [1, "0.001"], [-1, "-0.001"], [10, "0.01"], [100, "0.1"], [-1000, "-1"],
        [1234, "1.234"], [-1230, "-1.23"], [MAX_EPOCH_MILLISECONDS, "253402300799.999"], [MIN_EPOCH_MILLISECONDS, "-62135596800"],
    ])("formats %i ms as %s seconds", (milliseconds, text) => {
        expect(formatUnixSeconds(milliseconds)).toBe(text);
    });

    it("round-trips signed and fractional instants through seconds, milliseconds and UTC date/time/Z", () => {
        const instants = [MIN_EPOCH_MILLISECONDS, MIN_EPOCH_MILLISECONDS + 1, -62135596799999, -1234, -1, 0, 1, 123, 951782400000, 1704067200000, MAX_EPOCH_MILLISECONDS - 1, MAX_EPOCH_MILLISECONDS];
        for (const instant of instants) {
            const viaMilliseconds = success(fromTimestamp(String(instant), "milliseconds"));
            expect(viaMilliseconds.epochMilliseconds).toBe(instant);
            expect(success(fromTimestamp(viaMilliseconds.unixSeconds, "seconds")).epochMilliseconds).toBe(instant);
            const { date, time } = toUtcDateTimeText(instant);
            const viaDate = success(fromDate(date, time, "Z"));
            expect(viaDate.epochMilliseconds).toBe(instant);
            expect(viaDate.utcIso).toBe(`${date}T${time}Z`);
        }
    });

    it("refuses to describe an unsupported instant", () => {
        expect(() => toUtcDateTimeText(MAX_EPOCH_MILLISECONDS + 1)).toThrow("Unsupported epoch precondition");
        expect(() => toUtcDateTimeText(0.5)).toThrow("Unsupported epoch precondition");
    });
});

describe("browser-local representation", () => {
    it("is consistent with the real runtime's own local fields for the same instant", () => {
        for (const instant of [0, 1704067200000, 1719792000000, -2208988800000]) {
            const local = describeLocalTime(instant);
            expect(local.status).toBe("available");
            if (local.status !== "available") continue;
            const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})\.(\d{3}) UTC([+-])(\d{2}):(\d{2})(?::(\d{2}))? \((.+)\)$/.exec(local.text)!;
            expect(match).not.toBeNull();
            const reference = new Date(instant);
            expect(Number(match[1])).toBe(reference.getFullYear());
            expect(Number(match[4])).toBe(reference.getHours());
            const offsetSeconds = (match[8] === "-" ? -1 : 1) * (Number(match[9]) * 3600 + Number(match[10]) * 60 + Number(match[11] ?? "0"));
            const localAsUtc = Date.UTC(2000, Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6]), Number(match[7]));
            const utcAsUtc = Date.UTC(2000, reference.getUTCMonth(), reference.getUTCDate(), reference.getUTCHours(), reference.getUTCMinutes(), reference.getUTCSeconds(), reference.getUTCMilliseconds());
            const dayShift = Number(match[3]) === reference.getUTCDate() ? 0 : null;
            if (dayShift === 0) expect(localAsUtc - utcAsUtc).toBe(offsetSeconds * 1000);
            expect(match[12]).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
        }
    });

    it("formats a negative whole-hour offset and the zone identity", () => {
        stubLocalFields({ year: 2023, month: 12, day: 31, hours: 19, minutes: 0, seconds: 0, milliseconds: 0 }, "America/New_York");
        expect(describeLocalTime(1704067200000)).toEqual({ status: "available", text: "2023-12-31 19:00:00.000 UTC-05:00 (America/New_York)" });
    });

    it("keeps a historical offset with seconds instead of rounding it", () => {
        stubLocalFields({ year: 1900, month: 1, day: 1, hours: 0, minutes: 9, seconds: 21, milliseconds: 0 }, "Europe/Paris");
        expect(describeLocalTime(-2208988800000)).toEqual({ status: "available", text: "1900-01-01 00:09:21.000 UTC+00:09:21 (Europe/Paris)" });
    });

    it("labels a missing zone name explicitly instead of inventing one", () => {
        stubLocalFields({ year: 2024, month: 1, day: 1, hours: 5, minutes: 45, seconds: 0, milliseconds: 0 }, undefined);
        expect(describeLocalTime(1704067200000)).toEqual({ status: "available", text: `2024-01-01 05:45:00.000 UTC+05:45 (${ZONE_UNAVAILABLE_LABEL})` });
    });

    it("is unavailable when local fields leave years 0001-9999 or are not whole seconds of offset, while UTC output stays valid", () => {
        stubLocalFields({ year: 0, month: 12, day: 31, hours: 19, minutes: 0, seconds: 0, milliseconds: 0 }, "America/New_York");
        const value = success(fromTimestamp(String(MIN_EPOCH_MILLISECONDS), "milliseconds"));
        expect(value.local).toEqual({ status: "unavailable", reason: LOCAL_UNAVAILABLE_REASON });
        expect(value.utcIso).toBe("0001-01-01T00:00:00.000Z");
        expect(value.unixMilliseconds).toBe("-62135596800000");
        vi.restoreAllMocks();
        stubLocalFields({ year: 1970, month: 1, day: 1, hours: 0, minutes: 0, seconds: 0, milliseconds: 500 }, "UTC");
        expect(describeLocalTime(0)).toEqual({ status: "unavailable", reason: LOCAL_UNAVAILABLE_REASON });
    });
});
