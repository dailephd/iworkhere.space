import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import {
    buildRateSnapshot, classifyRateFreshness, expectedPublicationDate, fingerprintRates,
    isTargetPublicationDay, nextPublicationDueMs, parseRate, validateRateSnapshot,
} from "./currencyRates";
import { parseEcbDailyXml } from "./currencyRates.ecb.server";

const NOW = Date.parse("2026-12-15T12:11:30Z");
const SNAPSHOT = {
    source: "ECB", base: "EUR", rateDate: "2026-12-14", retrievedAt: "2026-12-15T12:11:30Z",
    rates: { EUR: "1", USD: "1.0754" },
};
const folder = "test/fixtures/currency-rates/";

function fromFixture(filename: string) {
    const parsed = parseEcbDailyXml(readFileSync(folder + filename));
    if (!parsed.ok) throw new Error(parsed.code);
    return buildRateSnapshot(parsed.document, NOW);
}

it("E-T03-01 validates canonical input and rebuilds a frozen own rate record retaining spelling", () => {
    const result = fromFixture("f01-valid-ecb-daily-2026-12-14.xml");
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.code);
    expect(result.snapshot).toMatchObject({
        source: "ECB", base: "EUR", rateDate: "2026-12-14", retrievedAt: "2026-12-15T12:11:30.000Z",
        rates: { EUR: "1", USD: "1.0754", ISK: "136.80" },
    });
    expect(Object.isFrozen(result.snapshot)).toBe(true);
    expect(Object.isFrozen(result.snapshot.rates)).toBe(true);
    expect(Object.getPrototypeOf(result.snapshot.rates)).toBeNull();
    expect(Object.keys(result.snapshot.rates)).toHaveLength(30);
    expect(validateRateSnapshot(result.snapshot, NOW)).toEqual(result);
});

it.each([
    ["E-T03-02", Object.fromEntries(Object.entries(SNAPSHOT).filter(([key]) => key !== "base")), "snapshot-shape"],
    ["E-T03-03", { ...SNAPSHOT, base: "USD" }, "snapshot-base"],
    ["E-T03-04", Object.fromEntries(Object.entries(SNAPSHOT).filter(([key]) => key !== "source")), "snapshot-shape"],
    ["E-T03-05", { ...SNAPSHOT, source: "other" }, "snapshot-source"],
    ["E-T03-06", { ...SNAPSHOT, rateDate: "2026-02-30" }, "snapshot-rate-date"],
    ["E-T03-08", { ...SNAPSHOT, rateDate: "1998-12-31" }, "snapshot-rate-date"],
    ["E-T03-09", { ...SNAPSHOT, retrievedAt: "2026-02-30T12:00:00Z" }, "snapshot-retrieved-at"],
    ["E-T03-10", { ...SNAPSHOT, retrievedAt: "2026-12-15T13:00:00+01:00" }, "snapshot-retrieved-at"],
    ["E-T03-11", { ...SNAPSHOT, rateDate: "2026-12-16", retrievedAt: "2026-12-16T13:00:00Z" }, "snapshot-rate-date"],
    ["E-T03-13", { ...SNAPSHOT, rateDate: "2026-12-15", retrievedAt: "2026-12-14T12:00:00Z" }, "snapshot-rate-date"],
    ["E-T03-17", { ...SNAPSHOT, rates: { ...SNAPSHOT.rates, EUR: "1.0" } }, "snapshot-base-rate"],
    ...["usd", "US4", "__proto__", "constructor", "toString"].map((key, index) => [
        (index < 2 ? "E-T03-18 " : "E-T03-19 ") + key, { ...SNAPSHOT, rates: JSON.parse('{"EUR":"1","' + key + '":"1"}') }, "snapshot-currency-code",
    ] as const),
    ["E-T03-20", { ...SNAPSHOT, rates: Object.assign(Object.create({ USD: "1" }), { EUR: "1" }) }, "snapshot-shape"],
    ["E-T03-21 symbol", { ...SNAPSHOT, [Symbol("extra")]: true }, "snapshot-shape"],
    ["E-T03-22 null", null, "snapshot-shape"],
    ["E-T03-22 array snapshot", [], "snapshot-shape"],
    ["E-T03-22 array rates", { ...SNAPSHOT, rates: ["1", "2"] }, "snapshot-shape"],
    ["E-T03-23", { ...SNAPSHOT, ratesAsOf: SNAPSHOT.rateDate }, "snapshot-shape"],
    ["E-T03-24", { ...SNAPSHOT, rates: { EUR: "1" } }, "snapshot-currency-count"],
] as const)("%s refuses the malformed snapshot with the exact error", (_id, value, code) => {
    expect(validateRateSnapshot(value, NOW)).toEqual({ ok: false, code });
});

it("E-T03-07 E-T03-12 accepts Gregorian leap day and actual Berlin midnight across UTC midnight", () => {
    const date = Date.parse("2024-02-29T12:00:00Z");
    expect(validateRateSnapshot({ ...SNAPSHOT, rateDate: "2024-02-29", retrievedAt: "2024-02-29T12:00:00Z" }, date)).toMatchObject({ ok: true });
    const midnight = "2026-12-20T23:30:00Z";
    expect(validateRateSnapshot({ ...SNAPSHOT, rateDate: "2026-12-21", retrievedAt: midnight }, Date.parse(midnight))).toMatchObject({ ok: true });
});

it("E-T03-14 E-T03-15 E-T03-16 E-T03-28 refuses duplicates and upstream base before JSON erases duplicates", () => {
    expect(fromFixture("f08-duplicate-usd.xml")).toEqual({ ok: false, code: "snapshot-duplicate-currency" });
    expect(fromFixture("f08-eur-listed.xml")).toEqual({ ok: false, code: "snapshot-base-rate" });
    const entry = [1, 2].map(() => ({ currency: "EUR", rate: "1" }));
    expect(buildRateSnapshot({ rateDate: "2026-12-14", entry }, NOW)).toEqual({ ok: false, code: "snapshot-base-rate" });
    const rates = JSON.parse('{"EUR":"1","USD":"1.0754","USD":"9.9999"}');
    expect(validateRateSnapshot({ ...SNAPSHOT, rates }, NOW)).toMatchObject({ ok: true, snapshot: { rates: { EUR: "1", USD: "9.9999" } } });
});

it("E-T03-21 E-S02 refuses accessors and failing reflection without activating a getter", () => {
    const getter = vi.fn(() => SNAPSHOT.rates);
    const accessor = Object.defineProperty({ ...SNAPSHOT }, "rates", { get: getter });
    expect(validateRateSnapshot(accessor, NOW)).toEqual({ ok: false, code: "snapshot-shape" });
    expect(getter).not.toHaveBeenCalled();
    const proxy = new Proxy(SNAPSHOT, { ownKeys: () => { throw new Error("private trap"); } });
    expect(validateRateSnapshot(proxy, NOW)).toEqual({ ok: false, code: "snapshot-shape" });
});

it("E-T03-25 E-T03-26 E-T03-27 enforces both quote count edges without opening the inventory", () => {
    const one = validateRateSnapshot(SNAPSHOT, NOW);
    expect(one).toMatchObject({ ok: true, snapshot: { rates: { EUR: "1", USD: "1.0754" } } });
    const entries = Array.from({ length: 65 }, (_, index) => ({
        currency: "X" + String.fromCharCode(65 + Math.floor(index / 26), 65 + index % 26), rate: "2",
    }));
    const bounded = buildRateSnapshot({ rateDate: SNAPSHOT.rateDate, entry: entries.slice(0, 64) }, NOW);
    expect(bounded.ok && Object.keys(bounded.snapshot.rates)).toHaveLength(65);
    expect(buildRateSnapshot({ rateDate: SNAPSHOT.rateDate, entry: entries }, NOW)).toEqual({ ok: false, code: "snapshot-currency-count" });
});

it.each([
    ["E-T04-01", "174", "174", "1"],
    ["E-T04-02", "0.9306", "4653", "5000"],
    ["E-T04-03", "123456789012.123456789012", "30864197253030864197253", "250000000000"],
    ["E-T04-18 zero padded", "0001.20", "6", "5"],
])("%s parses exact positive decimal rates", (_id, rate, numerator, denominator) => {
    expect(parseRate(rate)).toEqual({ numerator: BigInt(numerator), denominator: BigInt(denominator) });
    const built = buildRateSnapshot({ rateDate: SNAPSHOT.rateDate, entry: [{ currency: "USD", rate }] }, NOW);
    expect(built).toMatchObject({ ok: true, snapshot: { rates: { USD: rate } } });
});

it.each([
    ["E-T04-04", "f06-zero-rate.xml", "snapshot-rate-not-positive"],
    ["E-T04-05", "f06-negative-rate.xml", "snapshot-rate-invalid"],
    ["E-T04-06", "f07-exponent.xml", "snapshot-rate-invalid"],
    ["E-T04-07", "f07-comma-decimal.xml", "snapshot-rate-invalid"],
    ["E-T04-08", "f07-leading-point.xml", "snapshot-rate-invalid"],
    ["E-T04-09", "f07-trailing-point.xml", "snapshot-rate-invalid"],
    ["E-T04-10", "f07-padded.xml", "snapshot-rate-invalid"],
    ["E-T04-11", "f07-nan.xml", "snapshot-rate-invalid"],
    ["E-T04-13", "f07-fullwidth-digit.xml", "snapshot-rate-invalid"],
    ["E-T04-15", "f07-too-many-digits.xml", "snapshot-rate-invalid"],
    ["E-T04-16", "f07-empty.xml", "snapshot-rate-invalid"],
    ["E-T04-17", "f07-lowercase-code.xml", "snapshot-currency-code"],
])("%s rejects the respective frozen upstream quote", (_id, name, code) => {
    expect(fromFixture(name)).toEqual({ ok: false, code });
});

it("E-T04-04 E-T04-11 E-T04-12 E-T04-14 E-T04-15 E-T04-18 rejects direct rate grammar and type variants", () => {
    for (const raw of ["0", NaN, Infinity, "Infinity", "1234567890123", "1.1234567890123", "+1", "2\n"]) {
        expect(parseRate(raw), String(raw)).toBeNull();
    }
});

it("E-T13-02 compares reduced numerical rates independently of key order or rate spelling", () => {
    const left = validateRateSnapshot({ ...SNAPSHOT, rates: { EUR: "1", USD: "4.00", GBP: "0.50" } }, NOW);
    const right = validateRateSnapshot({ ...SNAPSHOT, rates: { GBP: "00.500", USD: "4", EUR: "1" } }, NOW);
    expect(left.ok && fingerprintRates(left.snapshot)).toBe("EUR=1/1;GBP=1/2;USD=4/1");
    expect(right.ok && fingerprintRates(right.snapshot)).toBe("EUR=1/1;GBP=1/2;USD=4/1");
});

it.each([
    ["E-T09-01", "2026-12-14T17:00:00Z", "2026-12-14", "2026-12-15T16:00:00Z"],
    ["E-T09-02", "2026-12-15T16:00:00Z", "2026-12-15", "2026-12-16T16:00:00Z"],
    ["E-T09-03", "2026-12-16T17:00:00Z", "2026-12-16", "2026-12-17T16:00:00Z"],
    ["E-T09-04", "2026-12-17T17:00:00Z", "2026-12-17", "2026-12-18T16:00:00Z"],
    ["E-T09-05", "2026-12-18T17:00:00Z", "2026-12-18", "2026-12-21T16:00:00Z"],
    ["E-T09-06", "2026-12-19T17:00:00Z", "2026-12-18", "2026-12-21T16:00:00Z"],
    ["E-T09-07", "2026-12-20T17:00:00Z", "2026-12-18", "2026-12-21T16:00:00Z"],
    ["E-T09-08", "2026-12-21T08:00:00Z", "2026-12-18", "2026-12-21T16:00:00Z"],
    ["E-T09-10", "2027-03-26T18:00:00Z", "2027-03-25", "2027-03-30T15:00:00Z"],
    ["E-T09-11", "2027-03-29T18:00:00Z", "2027-03-25", "2027-03-30T15:00:00Z"],
    ["E-T09-12", "2027-01-01T20:00:00Z", "2026-12-31", "2027-01-04T16:00:00Z"],
    ["E-T09-13", "2024-02-29T16:00:00Z", "2024-02-29", "2024-03-01T16:00:00Z"],
    ["E-T09-14", "2026-12-15T15:59:59.999Z", "2026-12-14", "2026-12-15T16:00:00Z"],
    ["E-T09-15", "2026-12-15T16:00:00Z", "2026-12-15", "2026-12-16T16:00:00Z"],
    ["E-T09-16", "2026-07-01T14:59:59.999Z", "2026-06-30", "2026-07-01T15:00:00Z"],
    ["E-T09-17", "2026-07-01T15:00:00Z", "2026-07-01", "2026-07-02T15:00:00Z"],
    ["E-T09-18 before", "2026-03-28T12:00:00Z", "2026-03-27", "2026-03-30T15:00:00Z"],
    ["E-T09-18 after", "2026-03-29T12:00:00Z", "2026-03-27", "2026-03-30T15:00:00Z"],
    ["E-T09-19 before", "2026-10-24T12:00:00Z", "2026-10-23", "2026-10-26T16:00:00Z"],
    ["E-T09-19 after", "2026-10-25T12:00:00Z", "2026-10-23", "2026-10-26T16:00:00Z"],
    ["E-T09-20", "2026-12-20T23:30:00Z", "2026-12-18", "2026-12-21T16:00:00Z"],
])("%s finds the known UTC equivalent of TARGET's Berlin due time", (_id, clock, expected, next) => {
    expect(expectedPublicationDate(Date.parse(clock))).toBe(expected);
    expect(nextPublicationDueMs(Date.parse(clock))).toBe(Date.parse(next));
});

it("E-T09-09 E-T09-22 excludes exactly the three fixed published schedules and weekend days", () => {
    const schedule = JSON.parse(readFileSync(folder + "target-calendar-2026-2028.json", "utf8")) as Record<string, string[]>;
    for (const [year, holidays] of Object.entries(schedule)) {
        for (const date of holidays) expect(isTargetPublicationDay(date), date).toBe(false);
        let stamp = Date.parse(year + "-01-01T00:00:00Z");
        while (new Date(stamp).getUTCFullYear() === Number(year)) {
            const date = new Date(stamp);
            const iso = date.toISOString().slice(0, 10);
            expect(isTargetPublicationDay(iso), iso).toBe(![0, 6].includes(date.getUTCDay()) && !holidays.includes(iso));
            stamp += 86_400_000;
        }
    }
});

it("E-T09-21 fails closed for a nonfinite clock or a missing unique Berlin projection", () => {
    expect(expectedPublicationDate(NaN)).toBeNull();
    expect(nextPublicationDueMs(Infinity)).toBeNull();
    const native = Intl.DateTimeFormat.prototype.formatToParts;
    const mock = vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts").mockImplementation(function (this: Intl.DateTimeFormat, instant) {
        return native.call(this, instant).map(part => part.type === "hour" ? { ...part, value: "12" } : part);
    });
    try {
        expect(expectedPublicationDate(NOW)).toBeNull();
        expect(nextPublicationDueMs(NOW)).toBeNull();
    } finally {
        mock.mockRestore();
    }
});

it.each([
    ["E-T10-01", "2026-12-15T16:00Z", "2026-12-15", "latest-expected", 0, "2026-12-15"],
    ["E-T10-02", "2026-12-15T16:00Z", "2026-12-14", "awaiting-update", 1, "2026-12-15"],
    ["E-T10-03", "2026-12-15T16:00Z", "2026-12-11", "stale", 2, "2026-12-15"],
    ["E-T10-04", "2026-12-15T16:00Z", "2026-12-10", "stale", 3, "2026-12-15"],
    ["E-T10-05", "2026-12-15T16:00Z", "2026-12-09", "unavailable", 4, "2026-12-15"],
    ["E-T10-06", "2026-12-15T16:00Z", "2021-01-04", "unavailable", 4, "2026-12-15"],
    ["E-T10-07", "2026-12-15T16:00Z", "2026-12-16", "unavailable", 0, "2026-12-15"],
    ["E-T10-08", "2026-12-15T12:00Z", "2026-12-15", "latest-expected", 0, "2026-12-14"],
    ["E-T10-09", "2026-12-20T12:00Z", "2026-12-18", "latest-expected", 0, "2026-12-18"],
    ["E-T10-10", "2026-12-25T18:00Z", "2026-12-24", "latest-expected", 0, "2026-12-24"],
    ["E-T10-11", "2026-12-28T16:00Z", "2026-12-24", "awaiting-update", 1, "2026-12-28"],
    ["E-T10-12 date", "2026-12-15T16:00Z", "2026-02-30", "unavailable", 0, "2026-12-15"],
    ["E-T10-12 clock", "invalid", "2026-12-15", "unavailable", 0, null],
])("%s derives freshness from the frozen publication schedule", (_id, time, date, status, count, expectedRateDate) => {
    const result = classifyRateFreshness(date, Date.parse(time));
    expect(result).toMatchObject({ status, missedPublicationCount: count, expectedRateDate });
    if (result.status === "unavailable") {
        expect(result.reason).toBe(count === 4 ? "expired" : date === "2026-12-16" ? "future" : "invalid-date");
    }
});
