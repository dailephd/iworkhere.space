import { formatCalendarDate, fromDayOrdinal, parseCalendarDate, toDayOrdinal } from "./calendarDate";

/*
 * Timestamp / Date Converter domain. Every instant is an integer number of milliseconds since
 * 1970-01-01T00:00:00Z. Parsing is strict and ASCII-only, units and offsets are explicit, and all
 * arithmetic is integer arithmetic: no Date parsing of user text, no floating multiplication of
 * fractional seconds and no implicit local-time interpretation. Browser-local output is a
 * separate, explicitly available or unavailable representation of the same instant.
 */

export type TimestampUnit = "seconds" | "milliseconds";

export type TimestampDateInput =
    | { mode: "timestamp-to-date"; unit: TimestampUnit; timestamp: string }
    | { mode: "date-to-timestamp"; date: string; time: string; offset: string };

export type TimestampDateField = "timestamp" | "date" | "time" | "offset";

export type TimestampDateErrorCode =
    | "required"
    | "too-long"
    | "invalid-format"
    | "offset-too-large"
    | "negative-zero-offset"
    | "out-of-range";

export type LocalTimeRepresentation =
    | { status: "available"; text: string }
    | { status: "unavailable"; reason: string };

export interface TimestampDateConversion {
    epochMilliseconds: number;
    unixSeconds: string;
    unixMilliseconds: string;
    utcIso: string;
    local: LocalTimeRepresentation;
}

export type TimestampDateResult =
    | { ok: true; value: TimestampDateConversion }
    | { ok: false; code: TimestampDateErrorCode; field: TimestampDateField };

/** 0001-01-01T00:00:00.000Z and 9999-12-31T23:59:59.999Z, inclusive. */
export const MIN_EPOCH_MILLISECONDS = -62135596800000;
export const MAX_EPOCH_MILLISECONDS = 253402300799999;

export const RAW_LIMIT: Readonly<Record<TimestampDateField, number>> = { timestamp: 64, date: 32, time: 32, offset: 16 };

export const LOCAL_UNAVAILABLE_REASON = "Local time unavailable for this instant";
export const ZONE_UNAVAILABLE_LABEL = "browser local; zone name unavailable";

const MILLISECONDS_PER_DAY = 86400000;
const SECONDS_PATTERN = /^([+-])?(\d{1,12})(?:\.(\d{1,3}))?$/;
const MILLISECONDS_PATTERN = /^([+-])?(\d{1,15})$/;
const TIME_PATTERN = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/;
const OFFSET_PATTERN = /^([+-])(\d{2}):(\d{2})$/;

type FieldText = { ok: true; text: string } | { ok: false; code: TimestampDateErrorCode; field: TimestampDateField };
type Parsed = { ok: true; value: number } | { ok: false; code: TimestampDateErrorCode; field: TimestampDateField };

function pad(value: number, width: number): string {
    return String(value).padStart(width, "0");
}

/** Raw length is checked before trimming so an oversized value is never shortened into a valid one. */
function readField(raw: string, field: TimestampDateField): FieldText {
    if (raw.length > RAW_LIMIT[field]) {
        return { ok: false, code: "too-long", field };
    }
    const text = raw.trim();
    if (text === "") {
        return { ok: false, code: "required", field };
    }
    return { ok: true, text };
}

function signed(negative: boolean, magnitude: number): number {
    return negative && magnitude !== 0 ? -magnitude : magnitude;
}

function parseTimestamp(raw: string, unit: TimestampUnit): Parsed {
    const field = readField(raw, "timestamp");
    if (!field.ok) {
        return field;
    }
    if (unit === "seconds") {
        const match = SECONDS_PATTERN.exec(field.text);
        if (!match) {
            return { ok: false, code: "invalid-format", field: "timestamp" };
        }
        const fraction = Number((match[3] ?? "").padEnd(3, "0"));
        return { ok: true, value: signed(match[1] === "-", Number(match[2]) * 1000 + fraction) };
    }
    const match = MILLISECONDS_PATTERN.exec(field.text);
    if (!match) {
        return { ok: false, code: "invalid-format", field: "timestamp" };
    }
    return { ok: true, value: signed(match[1] === "-", Number(match[2])) };
}

function parseTime(raw: string): Parsed {
    const field = readField(raw, "time");
    if (!field.ok) {
        return field;
    }
    const match = TIME_PATTERN.exec(field.text);
    if (!match) {
        return { ok: false, code: "invalid-format", field: "time" };
    }
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Number(match[3] ?? "0");
    if (hours > 23 || minutes > 59 || seconds > 59) {
        return { ok: false, code: "invalid-format", field: "time" };
    }
    const fraction = Number((match[4] ?? "").padEnd(3, "0"));
    return { ok: true, value: ((hours * 60 + minutes) * 60 + seconds) * 1000 + fraction };
}

/** Returns the offset in minutes east of UTC. */
function parseOffset(raw: string): Parsed {
    const field = readField(raw, "offset");
    if (!field.ok) {
        return field;
    }
    if (field.text === "Z") {
        return { ok: true, value: 0 };
    }
    const match = OFFSET_PATTERN.exec(field.text);
    if (!match) {
        return { ok: false, code: "invalid-format", field: "offset" };
    }
    const hours = Number(match[2]);
    const minutes = Number(match[3]);
    if (minutes > 59) {
        return { ok: false, code: "invalid-format", field: "offset" };
    }
    if (hours > 14 || (hours === 14 && minutes !== 0)) {
        return { ok: false, code: "offset-too-large", field: "offset" };
    }
    if (match[1] === "-" && hours === 0 && minutes === 0) {
        return { ok: false, code: "negative-zero-offset", field: "offset" };
    }
    return { ok: true, value: signed(match[1] === "-", hours * 60 + minutes) };
}

function splitEpoch(epochMilliseconds: number): { day: number; millisecondOfDay: number } {
    const day = Math.floor(epochMilliseconds / MILLISECONDS_PER_DAY);
    return { day, millisecondOfDay: epochMilliseconds - day * MILLISECONDS_PER_DAY };
}

function formatClock(millisecondOfDay: number): string {
    const hours = Math.floor(millisecondOfDay / 3600000);
    const minutes = Math.floor(millisecondOfDay / 60000) % 60;
    const seconds = Math.floor(millisecondOfDay / 1000) % 60;
    return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)}.${pad(millisecondOfDay % 1000, 3)}`;
}

export function isSupportedEpochMilliseconds(epochMilliseconds: number): boolean {
    return Number.isSafeInteger(epochMilliseconds)
        && epochMilliseconds >= MIN_EPOCH_MILLISECONDS
        && epochMilliseconds <= MAX_EPOCH_MILLISECONDS;
}

/** UTC calendar date (YYYY-MM-DD) and time (HH:mm:ss.SSS) of a supported instant. */
export function toUtcDateTimeText(epochMilliseconds: number): { date: string; time: string } {
    if (!isSupportedEpochMilliseconds(epochMilliseconds)) {
        throw new Error("Unsupported epoch precondition");
    }
    const { day, millisecondOfDay } = splitEpoch(epochMilliseconds);
    return { date: formatCalendarDate(fromDayOrdinal(day)!), time: formatClock(millisecondOfDay) };
}

/** Canonical signed decimal seconds from integer quotient and remainder: 0, -1, -0.001, 0.123, 1704067200. */
export function formatUnixSeconds(epochMilliseconds: number): string {
    const magnitude = Math.abs(epochMilliseconds);
    const whole = Math.floor(magnitude / 1000);
    const remainder = magnitude % 1000;
    const fraction = remainder === 0 ? "" : `.${pad(remainder, 3).replace(/0+$/, "")}`;
    const sign = epochMilliseconds < 0 ? "-" : "";
    return `${sign}${whole}${fraction}`;
}

function readZoneName(): string | null {
    try {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        return typeof zone === "string" && zone !== "" ? zone : null;
    } catch {
        return null;
    }
}

/**
 * Browser-local representation of the instant, from the runtime's local getters for that exact
 * instant. The offset is (local civil fields as epoch-like milliseconds) - (UTC instant), so
 * historical offsets with seconds are preserved rather than rounded to whole minutes.
 */
export function describeLocalTime(epochMilliseconds: number): LocalTimeRepresentation {
    const unavailable: LocalTimeRepresentation = { status: "unavailable", reason: LOCAL_UNAVAILABLE_REASON };
    const instant = new Date(epochMilliseconds);
    const date = { year: instant.getFullYear(), month: instant.getMonth() + 1, day: instant.getDate() };
    const fields = [date.year, date.month, date.day, instant.getHours(), instant.getMinutes(), instant.getSeconds(), instant.getMilliseconds()];
    if (!fields.every(Number.isInteger) || date.year < 1 || date.year > 9999) {
        return unavailable;
    }
    const [, , , hours, minutes, seconds, milliseconds] = fields;
    const localMillisecondOfDay = ((hours * 60 + minutes) * 60 + seconds) * 1000 + milliseconds;
    const localEpochLike = toDayOrdinal(date) * MILLISECONDS_PER_DAY + localMillisecondOfDay;
    const offsetMilliseconds = localEpochLike - epochMilliseconds;
    if (!Number.isSafeInteger(offsetMilliseconds) || offsetMilliseconds % 1000 !== 0) {
        return unavailable;
    }
    const offsetSeconds = Math.abs(offsetMilliseconds / 1000);
    const offsetSign = offsetMilliseconds < 0 ? "-" : "+";
    const offsetText = `UTC${offsetSign}${pad(Math.floor(offsetSeconds / 3600), 2)}:${pad(Math.floor(offsetSeconds / 60) % 60, 2)}`
        + (offsetSeconds % 60 === 0 ? "" : `:${pad(offsetSeconds % 60, 2)}`);
    const zone = readZoneName() ?? ZONE_UNAVAILABLE_LABEL;
    return { status: "available", text: `${formatCalendarDate(date)} ${formatClock(localMillisecondOfDay)} ${offsetText} (${zone})` };
}

function toConversion(epochMilliseconds: number): TimestampDateConversion {
    const { date, time } = toUtcDateTimeText(epochMilliseconds);
    return {
        epochMilliseconds,
        unixSeconds: formatUnixSeconds(epochMilliseconds),
        unixMilliseconds: String(epochMilliseconds),
        utcIso: `${date}T${time}Z`,
        local: describeLocalTime(epochMilliseconds),
    };
}

export function convertTimestampDate(input: TimestampDateInput): TimestampDateResult {
    if (input.mode === "timestamp-to-date") {
        const timestamp = parseTimestamp(input.timestamp, input.unit);
        if (!timestamp.ok) {
            return timestamp;
        }
        if (!isSupportedEpochMilliseconds(timestamp.value)) {
            return { ok: false, code: "out-of-range", field: "timestamp" };
        }
        return { ok: true, value: toConversion(timestamp.value) };
    }

    const dateField = readField(input.date, "date");
    if (!dateField.ok) {
        return dateField;
    }
    const date = parseCalendarDate(dateField.text);
    if (!date) {
        return { ok: false, code: "invalid-format", field: "date" };
    }
    const time = parseTime(input.time);
    if (!time.ok) {
        return time;
    }
    const offset = parseOffset(input.offset);
    if (!offset.ok) {
        return offset;
    }
    const epochMilliseconds = toDayOrdinal(date) * MILLISECONDS_PER_DAY + time.value - offset.value * 60000;
    if (!isSupportedEpochMilliseconds(epochMilliseconds)) {
        return { ok: false, code: "out-of-range", field: "date" };
    }
    return { ok: true, value: toConversion(epochMilliseconds === 0 ? 0 : epochMilliseconds) };
}
