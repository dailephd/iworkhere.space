import { parseConverterDecimal, type Rational } from "./converterArithmetic";

export interface RateSnapshot {
    readonly source: "ECB";
    readonly base: "EUR";
    readonly rateDate: string;
    readonly retrievedAt: string;
    readonly rates: Readonly<Record<string, string>>;
}

export type RateSnapshotErrorCode =
    | "snapshot-shape" | "snapshot-source" | "snapshot-base" | "snapshot-rate-date"
    | "snapshot-retrieved-at" | "snapshot-currency-count" | "snapshot-currency-code"
    | "snapshot-duplicate-currency" | "snapshot-base-rate" | "snapshot-rate-invalid"
    | "snapshot-rate-not-positive";

export type RateSnapshotValidationResult =
    | { readonly ok: true; readonly snapshot: RateSnapshot }
    | { readonly ok: false; readonly code: RateSnapshotErrorCode };

export interface EcbRateEntry {
    readonly currency: string;
    readonly rate: string;
}

export interface EcbRateDocument {
    readonly rateDate: string;
    readonly entry: readonly EcbRateEntry[];
}

export type RateFreshness =
    | { readonly status: "latest-expected"; readonly expectedRateDate: string; readonly missedPublicationCount: 0 }
    | { readonly status: "awaiting-update"; readonly expectedRateDate: string; readonly missedPublicationCount: 1 }
    | { readonly status: "stale"; readonly expectedRateDate: string; readonly missedPublicationCount: 2 | 3 }
    | { readonly status: "unavailable"; readonly reason: "expired"; readonly expectedRateDate: string; readonly missedPublicationCount: 4 }
    | { readonly status: "unavailable"; readonly reason: "invalid-date" | "future"; readonly expectedRateDate: string | null; readonly missedPublicationCount: 0 };
export type UsableRateFreshness = Exclude<RateFreshness, { status: "unavailable" }>;
export type CurrencyRatesResponse =
    | { readonly ok: true; readonly snapshot: RateSnapshot; readonly freshness: UsableRateFreshness }
    | { readonly ok: false; readonly code: "rates-unavailable" };

export const CURRENCY_CODE = [
    "EUR", "USD", "JPY", "CZK", "DKK", "GBP", "HUF", "PLN", "RON", "SEK",
    "CHF", "ISK", "NOK", "TRY", "AUD", "BRL", "CAD", "CNY", "HKD", "IDR",
    "ILS", "INR", "KRW", "MXN", "MYR", "NZD", "PHP", "SGD", "THB", "ZAR",
] as const;
export type CurrencyCode = typeof CURRENCY_CODE[number];

const RATE_PATTERN = /^[0-9]{1,12}(?:\.[0-9]{1,12})?$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const UTC_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{3})?Z$/;
const MAX_QUOTE_COUNT = 64;
const DAY_MS = 86_400_000;
const DAY_GUARD = 14;
const SNAPSHOT_KEYS = ["source", "base", "rateDate", "retrievedAt", "rates"] as const;
const FRESHNESS_KEYS = ["status", "expectedRateDate", "missedPublicationCount"] as const;

function isCalendarDate(value: unknown): value is string {
    if (typeof value !== "string" || !DATE_PATTERN.test(value) || value < "1999-01-01") return false;
    const date = new Date(value + "T00:00:00.000Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function utcTimestampMs(value: unknown): number | null {
    if (typeof value !== "string" || !UTC_PATTERN.test(value)) return null;
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return null;
    const canonical = date.toISOString();
    return value === canonical || value === canonical.replace(/\.000Z$/, "Z") ? date.getTime() : null;
}

interface BerlinClock {
    date: string;
    hour: string;
    minute: string;
    second: string;
}

let berlinFormatter: Intl.DateTimeFormat | undefined;

function berlinClock(nowMs: number): BerlinClock | null {
    if (!Number.isFinite(nowMs)) return null;
    try {
        berlinFormatter ??= new Intl.DateTimeFormat("en-CA", {
            timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
            hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
        });
        const parts = berlinFormatter.formatToParts(nowMs);
        const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value ?? "";
        const date = [part("year"), part("month"), part("day")].join("-");
        const hour = part("hour");
        const minute = part("minute");
        const second = part("second");
        if (!isCalendarDate(date) || !/^(?:[01][0-9]|2[0-3])$/.test(hour) ||
            !/^[0-5][0-9]$/.test(minute) || !/^[0-5][0-9]$/.test(second)) return null;
        return { date, hour, minute, second };
    } catch {
        return null;
    }
}

function shiftDate(date: string, days: number): string | null {
    const value = new Date(Date.parse(date + "T00:00:00.000Z") + days * DAY_MS).toISOString();
    const shifted = value.slice(0, 10);
    return isCalendarDate(shifted) ? shifted : null;
}

function easterSunday(year: number): string {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const n = h + l - 7 * m + 114;
    return new Date(Date.UTC(year, Math.floor(n / 31) - 1, 1 + n % 31)).toISOString().slice(0, 10);
}

export function isTargetPublicationDay(date: string): boolean {
    if (!isCalendarDate(date)) return false;
    const weekday = new Date(date + "T00:00:00.000Z").getUTCDay();
    if (weekday === 0 || weekday === 6 || ["01-01", "05-01", "12-25", "12-26"].includes(date.slice(5))) return false;
    const easter = easterSunday(Number(date.slice(0, 4)));
    return date !== shiftDate(easter, -2) && date !== shiftDate(easter, 1);
}

function dueMs(date: string): number | null {
    const candidate = ["15", "16"].map(hour => Date.parse(date + "T" + hour + ":00:00.000Z"));
    const matching = candidate.filter(value => {
        const clock = berlinClock(value);
        return clock?.date === date && clock.hour === "17" && clock.minute === "00" && clock.second === "00";
    });
    return matching.length === 1 ? matching[0] : null;
}

export function expectedPublicationDate(nowMs: number): string | null {
    const clock = berlinClock(nowMs);
    if (!clock) return null;
    let day: string | null = clock.date;
    for (let index = 0; index < DAY_GUARD && day !== null; index += 1) {
        if (isTargetPublicationDay(day)) {
            const due = dueMs(day);
            if (due === null) return null;
            if (due <= nowMs) return day;
        }
        day = shiftDate(day, -1);
    }
    return null;
}

export function nextPublicationDueMs(nowMs: number): number | null {
    const clock = berlinClock(nowMs);
    if (!clock) return null;
    let day: string | null = clock.date;
    for (let index = 0; index < DAY_GUARD && day !== null; index += 1) {
        if (isTargetPublicationDay(day)) {
            const due = dueMs(day);
            if (due === null || due > nowMs) return due;
        }
        day = shiftDate(day, 1);
    }
    return null;
}

function countMissedPublications(rateDate: string, expected: string): number | null {
    let day: string | null = expected;
    let missed = 0;
    for (let index = 0; index < DAY_GUARD && day !== null; index += 1) {
        if (day <= rateDate) return missed;
        if (isTargetPublicationDay(day)) missed += 1;
        if (missed === 4) return missed;
        day = shiftDate(day, -1);
    }
    return null;
}

export function classifyRateFreshness(date: string, nowMs: number): RateFreshness {
    const today = berlinClock(nowMs)?.date;
    const expectedRateDate = expectedPublicationDate(nowMs);
    const invalid = { status: "unavailable", reason: "invalid-date", expectedRateDate, missedPublicationCount: 0 } as const;
    if (!today || !expectedRateDate || !isCalendarDate(date)) return invalid;
    if (date > today) return { ...invalid, reason: "future" };
    const missed = countMissedPublications(date, expectedRateDate);
    if (missed === 0) return { status: "latest-expected", expectedRateDate, missedPublicationCount: missed };
    if (missed === 1) return { status: "awaiting-update", expectedRateDate, missedPublicationCount: missed };
    if (missed === 2 || missed === 3) return { status: "stale", expectedRateDate, missedPublicationCount: missed };
    if (missed === 4) return { status: "unavailable", reason: "expired", expectedRateDate, missedPublicationCount: missed };
    return invalid;
}

export function parseRate(value: unknown): Rational | null {
    if (typeof value !== "string" || !RATE_PATTERN.test(value)) return null;
    const parsed = parseConverterDecimal(value);
    return parsed.ok && parsed.value.numerator > BigInt(0) ? parsed.value : null;
}

function snapshotFailure(code: RateSnapshotErrorCode): RateSnapshotValidationResult {
    return { ok: false, code };
}

function ownData(value: unknown, keys?: readonly string[]): Map<string, unknown> | null {
    if (value === null || typeof value !== "object") return null;
    try {
        const prototype = Object.getPrototypeOf(value);
        if (prototype !== null && prototype !== Object.prototype) return null;
        const ownKeys = Reflect.ownKeys(value);
        if (keys && ownKeys.length !== keys.length) return null;
        const result = new Map<string, unknown>();
        for (const key of ownKeys) {
            if (typeof key !== "string" || (keys && !keys.includes(key))) return null;
            const descriptor = Object.getOwnPropertyDescriptor(value, key);
            if (!descriptor || !Object.hasOwn(descriptor, "value")) return null;
            result.set(key, descriptor.value);
        }
        return result;
    } catch {
        return null;
    }
}

function addRate(rates: Record<string, string>, currency: unknown, rate: unknown): RateSnapshotErrorCode | null {
    if (typeof currency !== "string" || !CURRENCY_PATTERN.test(currency)) return "snapshot-currency-code";
    if (currency === "EUR") return "snapshot-base-rate";
    if (Object.hasOwn(rates, currency)) return "snapshot-duplicate-currency";
    if (typeof rate !== "string" || !RATE_PATTERN.test(rate)) return "snapshot-rate-invalid";
    if (!parseRate(rate)) return "snapshot-rate-not-positive";
    rates[currency] = rate;
    return null;
}

function frozenSnapshot(rateDate: string, retrievedAt: string, rates: Record<string, string>): RateSnapshotValidationResult {
    return { ok: true, snapshot: Object.freeze({ source: "ECB", base: "EUR", rateDate, retrievedAt, rates: Object.freeze(rates) }) };
}

export function buildRateSnapshot(document: EcbRateDocument, retrievedAtMs: number): RateSnapshotValidationResult {
    const day = berlinClock(retrievedAtMs)?.date;
    if (!day) return snapshotFailure("snapshot-retrieved-at");
    if (!isCalendarDate(document.rateDate) || document.rateDate > day) return snapshotFailure("snapshot-rate-date");
    if (document.entry.length < 1 || document.entry.length > MAX_QUOTE_COUNT) return snapshotFailure("snapshot-currency-count");
    const rates = Object.create(null) as Record<string, string>;
    rates.EUR = "1";
    for (const { currency, rate } of document.entry) {
        const error = addRate(rates, currency, rate);
        if (error) return snapshotFailure(error);
    }
    return frozenSnapshot(document.rateDate, new Date(retrievedAtMs).toISOString(), rates);
}

export function validateRateSnapshot(value: unknown, nowMs: number): RateSnapshotValidationResult {
    const data = ownData(value, SNAPSHOT_KEYS);
    if (!data) return snapshotFailure("snapshot-shape");
    if (data.get("source") !== "ECB") return snapshotFailure("snapshot-source");
    if (data.get("base") !== "EUR") return snapshotFailure("snapshot-base");
    const rateDate = data.get("rateDate");
    if (!isCalendarDate(rateDate)) return snapshotFailure("snapshot-rate-date");
    const retrievedAt = data.get("retrievedAt");
    const acquisitionMs = utcTimestampMs(retrievedAt);
    if (acquisitionMs === null || typeof retrievedAt !== "string") return snapshotFailure("snapshot-retrieved-at");
    const today = berlinClock(nowMs)?.date;
    const acquisitionDay = berlinClock(acquisitionMs)?.date;
    if (!today || !acquisitionDay || rateDate > today || rateDate > acquisitionDay) return snapshotFailure("snapshot-rate-date");
    const entries = ownData(data.get("rates"));
    if (!entries) return snapshotFailure("snapshot-shape");
    if (entries.size < 2 || entries.size > MAX_QUOTE_COUNT + 1) return snapshotFailure("snapshot-currency-count");
    if (entries.get("EUR") !== "1") return snapshotFailure("snapshot-base-rate");
    const rates = Object.create(null) as Record<string, string>;
    rates.EUR = "1";
    for (const [currency, rate] of entries) {
        if (currency === "EUR") continue;
        const error = addRate(rates, currency, rate);
        if (error) return snapshotFailure(error);
    }
    return frozenSnapshot(rateDate, retrievedAt, rates);
}

export function fingerprintRates(snapshot: RateSnapshot): string {
    return Object.keys(snapshot.rates).sort().map(currency => {
        const rate = parseRate(snapshot.rates[currency]);
        if (!rate) throw new RangeError("Invalid rate snapshot");
        return currency + "=" + rate.numerator.toString() + "/" + rate.denominator.toString();
    }).join(";");
}

function validWireFreshness(value: unknown, rateDate: string, nowMs: number): boolean {
    const data = ownData(value, FRESHNESS_KEYS);
    const expected = data?.get("expectedRateDate");
    const today = berlinClock(nowMs)?.date;
    if (!data || !isCalendarDate(expected) || !today || expected > today || !isTargetPublicationDay(expected)) return false;
    if (rateDate > expected) {
        // A publication may already exist before the product due time that day.
        const morning = Date.parse(rateDate + "T10:00:00.000Z");
        if (expectedPublicationDate(morning) !== expected) return false;
    }
    const count = countMissedPublications(rateDate, expected);
    if (data.get("missedPublicationCount") !== count) return false;
    const status = data.get("status");
    return (count === 0 && status === "latest-expected") ||
        (count === 1 && status === "awaiting-update") ||
        ((count === 2 || count === 3) && status === "stale");
}

export function validateCurrencyRatesResponse(value: unknown, nowMs: number): CurrencyRatesResponse | null {
    const data = ownData(value);
    if (data?.get("ok") === false && data.size === 2 && data.get("code") === "rates-unavailable") {
        return { ok: false, code: "rates-unavailable" };
    }
    if (data?.get("ok") !== true || data.size !== 3) return null;
    const validated = validateRateSnapshot(data.get("snapshot"), nowMs);
    if (!validated.ok || !validWireFreshness(data.get("freshness"), validated.snapshot.rateDate, nowMs)) return null;
    const { snapshot } = validated;
    const freshness = classifyRateFreshness(snapshot.rateDate, nowMs);
    if (freshness.status === "unavailable") return { ok: false, code: "rates-unavailable" };
    return { ok: true, snapshot, freshness };
}
