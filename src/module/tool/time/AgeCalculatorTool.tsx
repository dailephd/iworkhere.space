"use client";

import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { captureError, trackEvent } from "@/module/observability";
import { formatCalendarDate, isValidCalendarDate } from "./calendarDate";
import { calculateAge, type AgeCalculation, type AgeErrorCode, type AgeField } from "./ageCalculator";

const slug = "age-calculator";

interface FieldError {
    field: AgeField;
    message: string;
}

interface AgeResult {
    referenceText: string;
    value: AgeCalculation;
}

const FIELD_ID: Record<AgeField, string> = {
    birth: "age-birth-date",
    reference: "age-reference-date",
};

const REQUIRED_MESSAGE: Record<AgeField, string> = {
    birth: "Enter a date of birth as YYYY-MM-DD.",
    reference: "Enter the Age on date as YYYY-MM-DD, or select Use today.",
};

const INVALID_MESSAGE = "Enter a real calendar date as YYYY-MM-DD, from 0001-01-01 to 9999-12-31.";
const TOO_LONG_MESSAGE = "Date fields allow at most 32 characters.";
const ORDER_MESSAGE = "The Age on date must be the same as or later than the date of birth.";
const OUT_OF_RANGE_BIRTHDAY = "Next birthday is outside the supported date range.";

function errorMessage(code: AgeErrorCode, field: AgeField): string {
    if (code === "required") return REQUIRED_MESSAGE[field];
    if (code === "too-long") return TOO_LONG_MESSAGE;
    if (code === "reference-before-birth") return ORDER_MESSAGE;
    return INVALID_MESSAGE;
}

/** Browser-local calendar date from local getters (never the UTC date from toISOString). Empty if unrepresentable. */
function localTodayText(): string {
    const now = new Date();
    const today = { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
    return isValidCalendarDate(today) ? formatCalendarDate(today) : "";
}

/** Newline-delimited plain-text summary; ungrouped base-10 integers and no date of birth. */
function ageSummaryText(referenceText: string, value: AgeCalculation): string {
    return [
        `Age on ${referenceText}: ${value.years} years, ${value.months} months, ${value.days} days`,
        `Completed months: ${value.totalMonths}`,
        `Completed weeks: ${value.totalWeeks}`,
        `Elapsed days: ${value.totalDays}`,
        `Next birthday: ${value.nextBirthday ? formatCalendarDate(value.nextBirthday) : "Outside supported range"}`,
        `Days until birthday: ${value.daysUntilBirthday === null ? "Unavailable" : value.daysUntilBirthday}`,
    ].join("\n");
}

export function AgeCalculatorTool({ toolId }: ToolComponentProp): React.ReactElement {
    // Query state is deliberately ignored: this tool never reads or writes the page address or storage.
    const [birth, setBirth] = useState("");
    // Empty on the server and the first client render; browser-local today is filled in after mount.
    const [reference, setReference] = useState("");
    const [result, setResult] = useState<AgeResult | null>(null);
    const [error, setError] = useState<FieldError | null>(null);
    const [copied, setCopied] = useState(false);
    const [copyFailed, setCopyFailed] = useState(false);
    const [focusRequest, setFocusRequest] = useState<{ field: AgeField; sequence: number } | null>(null);
    const resultVersionRef = useRef(0);
    const referenceEditedRef = useRef(false);

    useEffect(() => {
        // One snapshot of today; it never follows the clock, so a page left open across midnight keeps its date.
        const today = localTodayText();
        setReference(current => (referenceEditedRef.current || current !== "" ? current : today));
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

    const requestFocus = useCallback((field: AgeField) => {
        setFocusRequest(current => ({ field, sequence: (current?.sequence ?? 0) + 1 }));
    }, []);

    const clearResult = useCallback(() => {
        resultVersionRef.current += 1;
        setResult(null);
        setError(null);
        setCopied(false);
        setCopyFailed(false);
    }, []);

    const handleSubmit = useCallback((event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        clearResult();
        const calculation = calculateAge(birth, reference);
        if (!calculation.ok) {
            setError({ field: calculation.field, message: errorMessage(calculation.code, calculation.field) });
            requestFocus(calculation.field);
            return;
        }
        setResult({ referenceText: reference.trim(), value: calculation.value });
        trackEvent("tool_executed", { toolId, slug });
    }, [birth, clearResult, reference, requestFocus, toolId]);

    const handleUseToday = useCallback(() => {
        // Samples the device clock once and only sets the date; the user selects Calculate age afterwards.
        referenceEditedRef.current = true;
        setReference(localTodayText());
        clearResult();
    }, [clearResult]);

    const handleReset = useCallback(() => {
        referenceEditedRef.current = true;
        setBirth("");
        setReference(localTodayText());
        clearResult();
        requestFocus("birth");
    }, [clearResult, requestFocus]);

    const handleBirthChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        setBirth(event.target.value);
        clearResult();
    }, [clearResult]);

    const handleReferenceChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        referenceEditedRef.current = true;
        setReference(event.target.value);
        clearResult();
    }, [clearResult]);

    const handleCopy = useCallback(async () => {
        if (!result) {
            return;
        }
        const version = resultVersionRef.current;
        try {
            await navigator.clipboard.writeText(ageSummaryText(result.referenceText, result.value));
            if (version !== resultVersionRef.current) {
                return;
            }
            setCopyFailed(false);
            setCopied(true);
            trackEvent("tool_result_copied", { toolId, slug });
        } catch {
            if (version !== resultVersionRef.current) {
                return;
            }
            // The raw exception is deliberately dropped; only a fixed, content-free failure is captured.
            captureError(new Error("Clipboard write failed"), { toolId, boundary: "AgeCalculatorTool.handleCopy" });
            setCopied(false);
            setCopyFailed(true);
        }
    }, [result, toolId]);

    const describedBy = (field: AgeField) =>
        error?.field === field ? `${FIELD_ID[field]}-error ${FIELD_ID[field]}-hint` : `${FIELD_ID[field]}-hint`;
    const fieldError = (field: AgeField) => error?.field === field ? (
        <p id={`${FIELD_ID[field]}-error`} role="alert" data-tone="error" className="tool-feedback text-sm [overflow-wrap:anywhere]">
            {error.message}
        </p>
    ) : null;

    const value = result?.value ?? null;
    const primary: Array<{ id: string; label: string; amount: number }> = value ? [
        { id: "years", label: "Years", amount: value.years },
        { id: "months", label: "Months", amount: value.months },
        { id: "days", label: "Days", amount: value.days },
    ] : [];
    const secondary: Array<{ id: string; label: string; text: string }> = value ? [
        { id: "total-months", label: "Completed calendar months", text: String(value.totalMonths) },
        { id: "total-weeks", label: "Completed weeks", text: String(value.totalWeeks) },
        { id: "total-days", label: "Elapsed days", text: String(value.totalDays) },
        { id: "next-birthday", label: "Next birthday", text: value.nextBirthday ? formatCalendarDate(value.nextBirthday) : OUT_OF_RANGE_BIRTHDAY },
        { id: "days-until-birthday", label: "Days until birthday", text: value.daysUntilBirthday === null ? "Unavailable" : String(value.daysUntilBirthday) },
    ] : [];

    return (
        <div className="space-y-4">
            <ToolSurface kind="work" aria-label="Age calculator" className="space-y-4">
                <p className="text-sm text-[var(--text)]">
                    Enter a date of birth and the date to measure the age on. Nothing is calculated until you select
                    Calculate age.
                </p>
                <form noValidate onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="min-w-0 space-y-2">
                            <label htmlFor="age-birth-date" className="text-sm text-[var(--text-muted)]">
                                Date of birth
                            </label>
                            <input
                                id="age-birth-date"
                                type="text"
                                value={birth}
                                onChange={handleBirthChange}
                                placeholder="YYYY-MM-DD"
                                autoComplete="off"
                                spellCheck={false}
                                aria-describedby={describedBy("birth")}
                                aria-invalid={error?.field === "birth"}
                                className="tool-control"
                            />
                            {fieldError("birth")}
                            <p id="age-birth-date-hint" className="text-xs text-[var(--text-muted)]">YYYY-MM-DD, such as 1990-06-15.</p>
                        </div>
                        <div className="min-w-0 space-y-2">
                            <label htmlFor="age-reference-date" className="text-sm text-[var(--text-muted)]">
                                Age on
                            </label>
                            <input
                                id="age-reference-date"
                                type="text"
                                value={reference}
                                onChange={handleReferenceChange}
                                placeholder="YYYY-MM-DD"
                                autoComplete="off"
                                spellCheck={false}
                                aria-describedby={describedBy("reference")}
                                aria-invalid={error?.field === "reference"}
                                className="tool-control"
                            />
                            {fieldError("reference")}
                            <p id="age-reference-date-hint" className="text-xs text-[var(--text-muted)]">
                                YYYY-MM-DD. Starts as today&apos;s date on this device; it can be any date on or after the date of birth.
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-3">
                        <button id="age-calculate" type="submit" className="tool-action-primary">
                            Calculate age
                        </button>
                        <button id="age-use-today" type="button" onClick={handleUseToday} className="tool-action-secondary">
                            Use today
                        </button>
                        <button id="age-reset" type="button" onClick={handleReset} className="tool-action-secondary">
                            Reset
                        </button>
                    </div>
                </form>
            </ToolSurface>

            <ToolSurface kind="result" aria-label="Age result">
                {result && value ? (
                    <div className="space-y-4">
                        <p id="age-result-heading" className="text-sm text-[var(--text-muted)]">
                            Age on <span className="font-mono text-[var(--text)]">{result.referenceText}</span>
                        </p>
                        <dl className="grid grid-cols-3 gap-3">
                            {primary.map(item => (
                                <div key={item.id} className="min-w-0 space-y-1">
                                    <dt className="text-sm text-[var(--text-muted)]">{item.label}</dt>
                                    <dd id={`age-result-${item.id}`} className="text-2xl font-semibold text-[var(--text)] [overflow-wrap:anywhere]">
                                        {item.amount}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                        {value.birthdayToday ? (
                            <p id="age-birthday-today" className="text-sm font-semibold text-[var(--text)] [overflow-wrap:anywhere]">
                                Birthday today: the selected Age on date, {result.referenceText}, is a birthday. It may differ from
                                today&apos;s actual date.
                            </p>
                        ) : null}
                        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            {secondary.map(item => (
                                <div key={item.id} className="min-w-0 space-y-1">
                                    <dt className="text-sm text-[var(--text-muted)]">{item.label}</dt>
                                    <dd id={`age-result-${item.id}`} className="text-base font-semibold text-[var(--text)] [overflow-wrap:anywhere]">
                                        {item.text}
                                    </dd>
                                </div>
                            ))}
                        </dl>
                        <button id="age-copy-summary" type="button" onClick={handleCopy} className="tool-action-secondary">
                            {copied ? "Copied" : "Copy summary"}
                        </button>
                    </div>
                ) : (
                    <p className="text-sm text-[var(--text-muted)]">
                        Enter a date of birth and an Age on date, then select Calculate age. Years, months and days, completed
                        periods and the next birthday appear here.
                    </p>
                )}
                <p className="text-xs text-[var(--text-muted)]">
                    Calendar age between two Gregorian dates, not a legal age or eligibility decision. A February 29 birthday falls
                    on February 28 in years without February 29.
                </p>
                <div role="status" className="min-h-0">
                    {copied && !copyFailed ? <p className="tool-feedback text-sm">Summary copied to the clipboard.</p> : null}
                </div>
                <div role="alert" className="min-h-0">
                    {copyFailed ? (
                        <p data-tone="error" className="tool-feedback text-sm">
                            Copying failed. Select the results above and copy them manually.
                        </p>
                    ) : null}
                </div>
            </ToolSurface>
        </div>
    );
}
