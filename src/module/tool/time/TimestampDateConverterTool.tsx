"use client";

import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { captureError, trackEvent } from "@/module/observability";
import {
    convertTimestampDate,
    formatUnixSeconds,
    isSupportedEpochMilliseconds,
    toUtcDateTimeText,
    type TimestampDateConversion,
    type TimestampDateErrorCode,
    type TimestampDateField,
    type TimestampDateInput,
    type TimestampUnit,
} from "./timestampDateConverter";

const slug = "timestamp-date-converter";

type Mode = TimestampDateInput["mode"];
type ResultField = "utc" | "local" | "seconds" | "milliseconds";

interface FieldError {
    field: TimestampDateField;
    message: string;
}

const DEFAULT_TIME = "00:00";
const DEFAULT_OFFSET = "Z";
const RANGE_MESSAGE = "The resulting UTC date must be between 0001-01-01 and 9999-12-31.";

const FIELD_ID: Record<TimestampDateField, string> = {
    timestamp: "timestamp-input",
    date: "timestamp-date",
    time: "timestamp-time",
    offset: "timestamp-offset",
};

const FORMAT_MESSAGE: Record<TimestampDateField, string> = {
    timestamp: "Enter digits with an optional + or - sign. Seconds allow up to 12 digits and up to 3 decimal places; milliseconds allow up to 15 digits and no decimal point.",
    date: "Enter a real calendar date as YYYY-MM-DD, from 0001-01-01 to 9999-12-31.",
    time: "Enter a 24-hour time as HH:mm, HH:mm:ss or HH:mm:ss.SSS, such as 08:00 or 23:59:59.999.",
    offset: "Enter Z for UTC, or a sign with hours and minutes such as +08:00 or -06:00.",
};

const REQUIRED_MESSAGE: Record<TimestampDateField, string> = {
    timestamp: "Enter a Unix timestamp to convert.",
    date: "Enter a date to convert.",
    time: "Enter a time, such as 00:00.",
    offset: "Enter a UTC offset, such as Z or +08:00.",
};

const TOO_LONG_MESSAGE: Record<TimestampDateField, string> = {
    timestamp: "The timestamp field allows at most 64 characters.",
    date: "The date field allows at most 32 characters.",
    time: "The time field allows at most 32 characters.",
    offset: "The UTC offset field allows at most 16 characters.",
};

function errorMessage(code: TimestampDateErrorCode, field: TimestampDateField): string {
    if (code === "required") return REQUIRED_MESSAGE[field];
    if (code === "too-long") return TOO_LONG_MESSAGE[field];
    if (code === "offset-too-large") return "UTC offsets range from -14:00 to +14:00.";
    if (code === "negative-zero-offset") return "-00:00 does not state a known offset. Select Z for UTC.";
    if (code === "out-of-range") return RANGE_MESSAGE;
    return FORMAT_MESSAGE[field];
}

const RESULT_LABEL: Record<ResultField, string> = {
    utc: "UTC / ISO 8601",
    local: "Browser-local time",
    seconds: "Unix seconds",
    milliseconds: "Unix milliseconds",
};

export function TimestampDateConverterTool({ toolId }: ToolComponentProp): React.ReactElement {
    // Query state is deliberately ignored: this tool never reads or writes the page address.
    const [mode, setMode] = useState<Mode>("timestamp-to-date");
    const [unit, setUnit] = useState<TimestampUnit>("seconds");
    const [timestamp, setTimestamp] = useState("");
    const [date, setDate] = useState("");
    const [time, setTime] = useState(DEFAULT_TIME);
    const [offset, setOffset] = useState(DEFAULT_OFFSET);
    const [result, setResult] = useState<TimestampDateConversion | null>(null);
    const [error, setError] = useState<FieldError | null>(null);
    const [copied, setCopied] = useState<ResultField | null>(null);
    const [copyFailed, setCopyFailed] = useState(false);
    const [focusRequest, setFocusRequest] = useState<{ field: TimestampDateField; sequence: number } | null>(null);
    const resultVersionRef = useRef(0);

    useEffect(() => {
        return () => {
            // A clipboard promise that settles after unmount must not update anything.
            resultVersionRef.current += 1;
        };
    }, []);

    useEffect(() => {
        if (focusRequest) {
            document.getElementById(FIELD_ID[focusRequest.field])?.focus();
        }
    }, [focusRequest]);

    const requestFocus = useCallback((field: TimestampDateField) => {
        setFocusRequest(current => ({ field, sequence: (current?.sequence ?? 0) + 1 }));
    }, []);

    const clearResult = useCallback(() => {
        resultVersionRef.current += 1;
        setResult(null);
        setError(null);
        setCopied(null);
        setCopyFailed(false);
    }, []);

    const applyConversion = useCallback((input: TimestampDateInput) => {
        clearResult();
        const conversion = convertTimestampDate(input);
        if (!conversion.ok) {
            setError({ field: conversion.field, message: errorMessage(conversion.code, conversion.field) });
            requestFocus(conversion.field);
            return;
        }
        setResult(conversion.value);
        trackEvent("tool_executed", { toolId, slug });
    }, [clearResult, requestFocus, toolId]);

    const handleSubmit = useCallback((event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        applyConversion(mode === "timestamp-to-date"
            ? { mode, unit, timestamp }
            : { mode, date, time, offset });
    }, [applyConversion, date, mode, offset, time, timestamp, unit]);

    const handleUseNow = useCallback(() => {
        // The device clock is sampled exactly once; both the populated input and the result come from this instant.
        const now = Date.now();
        if (!isSupportedEpochMilliseconds(now)) {
            const field: TimestampDateField = mode === "timestamp-to-date" ? "timestamp" : "date";
            clearResult();
            setError({ field, message: RANGE_MESSAGE });
            requestFocus(field);
            return;
        }
        if (mode === "timestamp-to-date") {
            const text = unit === "seconds" ? formatUnixSeconds(now) : String(now);
            setTimestamp(text);
            applyConversion({ mode, unit, timestamp: text });
            return;
        }
        const utc = toUtcDateTimeText(now);
        setDate(utc.date);
        setTime(utc.time);
        setOffset(DEFAULT_OFFSET);
        applyConversion({ mode, date: utc.date, time: utc.time, offset: DEFAULT_OFFSET });
    }, [applyConversion, clearResult, mode, requestFocus, unit]);

    const handleModeChange = useCallback((value: Mode) => {
        setMode(value);
        setUnit("seconds");
        setTimestamp("");
        setDate("");
        setTime(DEFAULT_TIME);
        setOffset(DEFAULT_OFFSET);
        clearResult();
    }, [clearResult]);

    const handleReset = useCallback(() => {
        handleModeChange("timestamp-to-date");
        requestFocus("timestamp");
    }, [handleModeChange, requestFocus]);

    const edit = useCallback((setter: (value: string) => void) => (event: React.ChangeEvent<HTMLInputElement>) => {
        setter(event.target.value);
        clearResult();
    }, [clearResult]);

    const handleCopy = useCallback(async (field: ResultField, value: string) => {
        const version = resultVersionRef.current;
        try {
            await navigator.clipboard.writeText(value);
            if (version !== resultVersionRef.current) {
                return;
            }
            setCopyFailed(false);
            setCopied(field);
            trackEvent("tool_result_copied", { toolId, slug });
        } catch {
            if (version !== resultVersionRef.current) {
                return;
            }
            // The raw exception is deliberately dropped; only a fixed, content-free failure is captured.
            captureError(new Error("Clipboard write failed"), { toolId, boundary: "TimestampDateConverterTool.handleCopy" });
            setCopied(null);
            setCopyFailed(true);
        }
    }, [toolId]);

    const describedBy = (field: TimestampDateField, hintId: string) =>
        error?.field === field ? `${FIELD_ID[field]}-error ${hintId}` : hintId;
    const fieldError = (field: TimestampDateField) => error?.field === field ? (
        <p id={`${FIELD_ID[field]}-error`} role="alert" data-tone="error" className="tool-feedback text-sm [overflow-wrap:anywhere]">
            {error.message}
        </p>
    ) : null;

    const resultRow: Array<{ field: ResultField; value: string | null }> = result ? [
        { field: "utc", value: result.utcIso },
        { field: "local", value: result.local.status === "available" ? result.local.text : null },
        { field: "seconds", value: result.unixSeconds },
        { field: "milliseconds", value: result.unixMilliseconds },
    ] : [];

    return (
        <div className="space-y-4">
            <ToolSurface kind="work" aria-label="Timestamp and date converter" className="space-y-4">
                <p className="text-sm text-[var(--text)]">
                    Convert a Unix timestamp in explicitly chosen seconds or milliseconds to a date, or convert a calendar
                    date and time with an explicit UTC offset to a Unix timestamp. Nothing is converted until you select
                    Convert or Use now.
                </p>
                <form noValidate onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-2 sm:max-w-xs">
                        <label htmlFor="timestamp-mode" className="text-sm text-[var(--text-muted)]">
                            Conversion mode
                        </label>
                        <select
                            id="timestamp-mode"
                            value={mode}
                            onChange={(event) => handleModeChange(event.target.value as Mode)}
                            className="tool-control"
                        >
                            <option value="timestamp-to-date">Timestamp to date</option>
                            <option value="date-to-timestamp">Date to timestamp</option>
                        </select>
                    </div>

                    {mode === "timestamp-to-date" ? (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <div className="min-w-0 space-y-2 sm:col-span-2">
                                <label htmlFor="timestamp-input" className="text-sm text-[var(--text-muted)]">
                                    Unix timestamp
                                </label>
                                <input
                                    id="timestamp-input"
                                    type="text"
                                    value={timestamp}
                                    onChange={edit(setTimestamp)}
                                    placeholder={unit === "seconds" ? "1704067200" : "1704067200000"}
                                    autoComplete="off"
                                    spellCheck={false}
                                    aria-describedby={describedBy("timestamp", "timestamp-input-hint")}
                                    aria-invalid={error?.field === "timestamp"}
                                    className="tool-control"
                                />
                                {fieldError("timestamp")}
                            </div>
                            <div className="min-w-0 space-y-2">
                                <label htmlFor="timestamp-unit" className="text-sm text-[var(--text-muted)]">
                                    Timestamp unit
                                </label>
                                <select
                                    id="timestamp-unit"
                                    value={unit}
                                    onChange={(event) => { setUnit(event.target.value as TimestampUnit); clearResult(); }}
                                    className="tool-control"
                                >
                                    <option value="seconds">Seconds</option>
                                    <option value="milliseconds">Milliseconds</option>
                                </select>
                            </div>
                            <p id="timestamp-input-hint" className="text-xs text-[var(--text-muted)] sm:col-span-3">
                                Seconds: optional + or - sign, up to 12 digits and up to 3 decimal places, such as 1704067200
                                or -0.001. Milliseconds: optional sign and up to 15 digits, such as 1704067200000. The unit
                                is never guessed from the number of digits.
                            </p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                            <div className="min-w-0 space-y-2">
                                <label htmlFor="timestamp-date" className="text-sm text-[var(--text-muted)]">
                                    Date
                                </label>
                                <input
                                    id="timestamp-date"
                                    type="text"
                                    value={date}
                                    onChange={edit(setDate)}
                                    placeholder="YYYY-MM-DD"
                                    autoComplete="off"
                                    spellCheck={false}
                                    aria-describedby={describedBy("date", "timestamp-date-hint")}
                                    aria-invalid={error?.field === "date"}
                                    className="tool-control"
                                />
                                {fieldError("date")}
                                <p id="timestamp-date-hint" className="text-xs text-[var(--text-muted)]">YYYY-MM-DD, years 0001 to 9999.</p>
                            </div>
                            <div className="min-w-0 space-y-2">
                                <label htmlFor="timestamp-time" className="text-sm text-[var(--text-muted)]">
                                    Time
                                </label>
                                <input
                                    id="timestamp-time"
                                    type="text"
                                    value={time}
                                    onChange={edit(setTime)}
                                    placeholder="HH:mm"
                                    autoComplete="off"
                                    spellCheck={false}
                                    aria-describedby={describedBy("time", "timestamp-time-hint")}
                                    aria-invalid={error?.field === "time"}
                                    className="tool-control"
                                />
                                {fieldError("time")}
                                <p id="timestamp-time-hint" className="text-xs text-[var(--text-muted)]">24-hour HH:mm, HH:mm:ss or HH:mm:ss.SSS.</p>
                            </div>
                            <div className="min-w-0 space-y-2">
                                <label htmlFor="timestamp-offset" className="text-sm text-[var(--text-muted)]">
                                    UTC offset
                                </label>
                                <input
                                    id="timestamp-offset"
                                    type="text"
                                    value={offset}
                                    onChange={edit(setOffset)}
                                    placeholder="Z"
                                    autoComplete="off"
                                    spellCheck={false}
                                    aria-describedby={describedBy("offset", "timestamp-offset-hint")}
                                    aria-invalid={error?.field === "offset"}
                                    className="tool-control"
                                />
                                {fieldError("offset")}
                                <p id="timestamp-offset-hint" className="text-xs text-[var(--text-muted)]">Z for UTC, or +HH:mm / -HH:mm up to 14:00.</p>
                            </div>
                        </div>
                    )}

                    <div className="flex flex-wrap gap-3">
                        <button id="timestamp-convert" type="submit" className="tool-action-primary">
                            Convert
                        </button>
                        <button id="timestamp-use-now" type="button" onClick={handleUseNow} className="tool-action-secondary">
                            Use now
                        </button>
                        <button id="timestamp-reset" type="button" onClick={handleReset} className="tool-action-secondary">
                            Reset
                        </button>
                    </div>
                </form>
            </ToolSurface>

            <ToolSurface kind="result" aria-label="Conversion result">
                {result ? (
                    <dl className="space-y-3">
                        {resultRow.map(row => (
                            <div key={row.field} className="min-w-0 space-y-1">
                                <dt className="text-sm text-[var(--text-muted)]">{RESULT_LABEL[row.field]}</dt>
                                <dd className="flex min-w-0 flex-wrap items-center gap-3">
                                    {row.value === null ? (
                                        <span id={`timestamp-result-${row.field}`} className="text-sm text-[var(--text)]">
                                            {result.local.status === "unavailable" ? result.local.reason : null}
                                        </span>
                                    ) : (
                                        <>
                                            <span id={`timestamp-result-${row.field}`} className="min-w-0 select-all font-mono text-base font-semibold text-[var(--text)] [overflow-wrap:anywhere]">
                                                {row.value}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => handleCopy(row.field, row.value!)}
                                                aria-label={`Copy ${RESULT_LABEL[row.field]}`}
                                                className="tool-action-secondary"
                                            >
                                                {copied === row.field ? "Copied" : "Copy"}
                                            </button>
                                        </>
                                    )}
                                </dd>
                            </div>
                        ))}
                    </dl>
                ) : (
                    <p className="text-sm text-[var(--text-muted)]">
                        Enter a timestamp or a date, then select Convert. UTC, browser-local time, Unix seconds and Unix
                        milliseconds appear here.
                    </p>
                )}
                <p className="text-xs text-[var(--text-muted)]">
                    Browser-local time uses this browser&apos;s time zone and its time zone data for the converted instant.
                </p>
                <div role="status" className="min-h-0">
                    {copied && !copyFailed ? <p className="tool-feedback text-sm">{RESULT_LABEL[copied]} copied to the clipboard.</p> : null}
                </div>
                <div role="alert" className="min-h-0">
                    {copyFailed ? (
                        <p data-tone="error" className="tool-feedback text-sm">
                            Copying failed. Select the value above and copy it manually.
                        </p>
                    ) : null}
                </div>
            </ToolSurface>
        </div>
    );
}
