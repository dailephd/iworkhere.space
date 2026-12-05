"use client";

import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { captureError, trackEvent } from "@/module/observability";
import {
    calculatePercentage,
    type AdjustmentDirection,
    type PercentageComparison,
    type PercentageErrorCode,
    type PercentageField,
    type PercentageInput,
    type PercentageMode,
    type PercentageUnit,
} from "./percentageCalculator";

const slug = "percentage-calculator";
const DEFAULT_MODE: PercentageMode = "percent-of";
const DEFAULT_DIRECTION: AdjustmentDirection = "increase";

interface ModeDefinition {
    id: PercentageMode;
    label: string;
    labelA: string;
    labelB: string;
    note: string;
}

const MODE_LIST: readonly ModeDefinition[] = [
    {
        id: "percent-of",
        label: "Percentage of a number",
        labelA: "Percentage (%)",
        labelB: "Number",
        note: "Finds a percentage of a number, such as 15% of 240. Both values may be negative.",
    },
    {
        id: "part-of-whole",
        label: "One number as a percentage of another",
        labelA: "Part",
        labelB: "Whole",
        note: "Shows the part as a percentage of the whole. The whole cannot be zero; negative values keep their sign.",
    },
    {
        id: "percent-change",
        label: "Percentage change",
        labelA: "Original value",
        labelB: "New value",
        note: "Measures the change from the original value to the new value. The original value must be greater than zero; the new value may be negative.",
    },
    {
        id: "adjust-by-percent",
        label: "Increase or decrease by a percentage",
        labelA: "Original value",
        labelB: "Percentage (%)",
        note: "Increases or decreases the original value by a percentage. Both values must be zero or more; a decrease of more than 100% gives a negative result.",
    },
    {
        id: "percent-difference",
        label: "Percentage difference",
        labelA: "First value",
        labelB: "Second value",
        note: "Compares two values without a direction, relative to their average. Both values must be zero or more and not both zero; the result is between 0% and 200%.",
    },
];

function modeDefinition(mode: PercentageMode): ModeDefinition {
    return MODE_LIST.find(item => item.id === mode) ?? MODE_LIST[0];
}

const FIELD_ID: Record<PercentageField, string> = {
    a: "percentage-a",
    b: "percentage-b",
};

const INVALID_MESSAGE = "Enter a plain decimal number, such as 15, -2.5 or .75, without commas, spaces, exponents or a % sign.";
const TOO_LONG_MESSAGE = "Each value allows at most 64 characters.";
const INTEGER_DIGITS_MESSAGE = "Use at most 15 digits before the decimal point.";
const FRACTION_DIGITS_MESSAGE = "Use at most 12 digits after the decimal point.";
const UNSUPPORTED_MESSAGE = "This browser cannot do exact decimal arithmetic, so no result was calculated. Other tools on this site still work.";
const OUT_OF_RANGE_MESSAGE = "The result is too large to show exactly.";
const ROUNDED_NOTICE = "Rounded to 12 decimal places";

const COMPARISON_LABEL: Record<PercentageComparison, string> = {
    "increase": "Increase",
    "decrease": "Decrease",
    "no-change": "No change",
};

interface FieldError {
    field: PercentageField;
    message: string;
}

interface PercentageOutcome {
    mode: PercentageMode;
    direction: AdjustmentDirection;
    value: string;
    unit: PercentageUnit;
    rounded: boolean;
    comparison: PercentageComparison | null;
}

function domainMessage(mode: PercentageMode, field: PercentageField): string {
    if (mode === "percent-change") {
        return "Original value must be greater than zero. Percentage change from a negative value is not supported.";
    }
    if (mode === "adjust-by-percent") {
        return field === "a"
            ? "Original value cannot be negative."
            : "Percentage cannot be negative. Choose Decrease to reduce the value.";
    }
    return field === "a" ? "First value cannot be negative." : "Second value cannot be negative.";
}

function zeroDenominatorMessage(mode: PercentageMode): string {
    if (mode === "part-of-whole") {
        return "Whole cannot be zero, because the part is divided by it.";
    }
    if (mode === "percent-change") {
        return "Original value cannot be zero. Percentage change needs an original value greater than zero.";
    }
    return "First value and Second value cannot both be zero.";
}

function fieldMessage(code: PercentageErrorCode, mode: PercentageMode, field: PercentageField): string {
    if (code === "missing-operand") {
        const definition = modeDefinition(mode);
        return `Enter a value for ${field === "a" ? definition.labelA : definition.labelB}.`;
    }
    if (code === "operand-too-long") return TOO_LONG_MESSAGE;
    if (code === "too-many-integer-digits") return INTEGER_DIGITS_MESSAGE;
    if (code === "too-many-fraction-digits") return FRACTION_DIGITS_MESSAGE;
    if (code === "zero-denominator") return zeroDenominatorMessage(mode);
    if (code === "domain-violation") return domainMessage(mode, field);
    return INVALID_MESSAGE;
}

function formulaText(mode: PercentageMode, direction: AdjustmentDirection): string {
    if (mode === "percent-of") return "Result = Percentage × Number ÷ 100";
    if (mode === "part-of-whole") return "Result (%) = 100 × Part ÷ Whole";
    if (mode === "percent-change") return "Result (%) = 100 × (New value - Original value) ÷ Original value";
    if (mode === "adjust-by-percent") {
        return direction === "increase"
            ? "Result = Original value × (1 + Percentage ÷ 100)"
            : "Result = Original value × (1 - Percentage ÷ 100)";
    }
    return "Result (%) = 200 × |First value - Second value| ÷ (First value + Second value)";
}

function buildInput(mode: PercentageMode, a: string, b: string, direction: AdjustmentDirection): PercentageInput {
    if (mode === "adjust-by-percent") {
        return { mode, a, b, direction };
    }
    return { mode, a, b };
}

/** The exact displayed value: canonical decimal text plus % for percentage-unit results. */
function displayedValue(outcome: PercentageOutcome): string {
    return outcome.unit === "percent" ? `${outcome.value}%` : outcome.value;
}

interface OperandFieldProp {
    field: PercentageField;
    label: string;
    value: string;
    errorMessage: string | null;
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
}

/** One labelled operand input with its format hint and, when present, its field error. Presentation only. */
function OperandField({ field, label, value, errorMessage, onChange }: OperandFieldProp): React.ReactElement {
    const id = FIELD_ID[field];
    return (
        <div className="min-w-0 space-y-2">
            <label htmlFor={id} className="text-sm text-[var(--text-muted)]">
                {label}
            </label>
            <input
                id={id}
                type="text"
                inputMode="text"
                value={value}
                onChange={onChange}
                autoComplete="off"
                spellCheck={false}
                aria-describedby={errorMessage !== null ? `${id}-error ${id}-hint` : `${id}-hint`}
                aria-invalid={errorMessage !== null}
                className="tool-control"
            />
            {errorMessage !== null ? (
                <p id={`${id}-error`} role="alert" data-tone="error" className="tool-feedback text-sm [overflow-wrap:anywhere]">
                    {errorMessage}
                </p>
            ) : null}
            <p id={`${id}-hint`} className="text-xs text-[var(--text-muted)]">
                A decimal number with an optional + or - sign, up to 15 digits before and 12 after the point.
            </p>
        </div>
    );
}

export function PercentageCalculatorTool({ toolId }: ToolComponentProp): React.ReactElement {
    // Query state is deliberately ignored: this tool never reads or writes the page address or storage.
    const [mode, setMode] = useState<PercentageMode>(DEFAULT_MODE);
    const [direction, setDirection] = useState<AdjustmentDirection>(DEFAULT_DIRECTION);
    const [a, setA] = useState("");
    const [b, setB] = useState("");
    const [outcome, setOutcome] = useState<PercentageOutcome | null>(null);
    const [error, setError] = useState<FieldError | null>(null);
    const [generalError, setGeneralError] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const [copyFailed, setCopyFailed] = useState(false);
    const [focusRequest, setFocusRequest] = useState<{ field: PercentageField; sequence: number } | null>(null);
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

    const requestFocus = useCallback((field: PercentageField) => {
        setFocusRequest(current => ({ field, sequence: (current?.sequence ?? 0) + 1 }));
    }, []);

    const clearResult = useCallback(() => {
        resultVersionRef.current += 1;
        setOutcome(null);
        setError(null);
        setGeneralError(null);
        setCopied(false);
        setCopyFailed(false);
    }, []);

    const handleSubmit = useCallback((event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        clearResult();
        const calculation = calculatePercentage(buildInput(mode, a, b, direction));
        if (!calculation.ok) {
            if (calculation.field) {
                setError({ field: calculation.field, message: fieldMessage(calculation.code, mode, calculation.field) });
                requestFocus(calculation.field);
            } else {
                setGeneralError(calculation.code === "unsupported-arithmetic" ? UNSUPPORTED_MESSAGE : OUT_OF_RANGE_MESSAGE);
            }
            return;
        }
        setOutcome({
            mode,
            direction,
            value: calculation.value,
            unit: calculation.unit,
            rounded: calculation.rounded,
            comparison: calculation.comparison,
        });
        trackEvent("tool_executed", { toolId, slug });
    }, [a, b, clearResult, direction, mode, requestFocus, toolId]);

    const handleModeChange = useCallback((event: React.ChangeEvent<HTMLSelectElement>) => {
        const next = MODE_LIST.find(item => item.id === event.target.value);
        if (!next) {
            return;
        }
        setMode(next.id);
        setA("");
        setB("");
        setDirection(DEFAULT_DIRECTION);
        clearResult();
    }, [clearResult]);

    const handleDirectionChange = useCallback((event: React.ChangeEvent<HTMLSelectElement>) => {
        setDirection(event.target.value === "decrease" ? "decrease" : "increase");
        clearResult();
    }, [clearResult]);

    const handleAChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        setA(event.target.value);
        clearResult();
    }, [clearResult]);

    const handleBChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
        setB(event.target.value);
        clearResult();
    }, [clearResult]);

    const handleReset = useCallback(() => {
        setMode(DEFAULT_MODE);
        setDirection(DEFAULT_DIRECTION);
        setA("");
        setB("");
        clearResult();
        requestFocus("a");
    }, [clearResult, requestFocus]);

    const handleCopy = useCallback(async () => {
        if (!outcome) {
            return;
        }
        const version = resultVersionRef.current;
        try {
            await navigator.clipboard.writeText(displayedValue(outcome));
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
            captureError(new Error("Clipboard write failed"), { toolId, boundary: "PercentageCalculatorTool.handleCopy" });
            setCopied(false);
            setCopyFailed(true);
        }
    }, [outcome, toolId]);

    const definition = modeDefinition(mode);

    return (
        <div className="space-y-4">
            <ToolSurface kind="work" aria-label="Percentage calculator" className="space-y-4">
                <p className="text-sm text-[var(--text)]">
                    Choose a calculation type and enter two values. Results use exact decimal arithmetic and are rounded only
                    for display. Nothing is calculated until you select Calculate.
                </p>
                <form noValidate onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="min-w-0 space-y-2">
                            <label htmlFor="percentage-mode" className="text-sm text-[var(--text-muted)]">
                                Calculation type
                            </label>
                            <select id="percentage-mode" value={mode} onChange={handleModeChange} aria-describedby="percentage-mode-note" className="tool-control">
                                {MODE_LIST.map(item => (
                                    <option key={item.id} value={item.id}>{item.label}</option>
                                ))}
                            </select>
                        </div>
                        {mode === "adjust-by-percent" ? (
                            <div className="min-w-0 space-y-2">
                                <label htmlFor="percentage-direction" className="text-sm text-[var(--text-muted)]">
                                    Adjustment direction
                                </label>
                                <select id="percentage-direction" value={direction} onChange={handleDirectionChange} className="tool-control">
                                    <option value="increase">Increase</option>
                                    <option value="decrease">Decrease</option>
                                </select>
                            </div>
                        ) : null}
                    </div>
                    <p id="percentage-mode-note" className="text-sm text-[var(--text-muted)] [overflow-wrap:anywhere]">
                        {definition.note}
                    </p>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <OperandField
                            field="a"
                            label={definition.labelA}
                            value={a}
                            errorMessage={error?.field === "a" ? error.message : null}
                            onChange={handleAChange}
                        />
                        <OperandField
                            field="b"
                            label={definition.labelB}
                            value={b}
                            errorMessage={error?.field === "b" ? error.message : null}
                            onChange={handleBChange}
                        />
                    </div>
                    <p className="text-xs text-[var(--text-muted)]">
                        Enter digits with an optional decimal point, such as 15, -2.5, .75 or 1. Commas, spaces, exponents and
                        the % sign are not accepted; the labels say which value is a percentage.
                    </p>
                    {generalError ? (
                        <p id="percentage-general-error" role="alert" data-tone="error" className="tool-feedback text-sm [overflow-wrap:anywhere]">
                            {generalError}
                        </p>
                    ) : null}

                    <div className="flex flex-wrap gap-3">
                        <button id="percentage-calculate" type="submit" className="tool-action-primary">
                            Calculate
                        </button>
                        <button id="percentage-reset" type="button" onClick={handleReset} className="tool-action-secondary">
                            Reset
                        </button>
                    </div>
                </form>
            </ToolSurface>

            <ToolSurface kind="result" aria-label="Percentage result">
                {outcome ? (
                    <div className="min-w-0 space-y-3">
                        <p className="text-sm text-[var(--text-muted)]">{modeDefinition(outcome.mode).label}</p>
                        <p id="percentage-result-value" className="min-w-0 font-mono text-2xl font-semibold text-[var(--text)] [overflow-wrap:anywhere]">
                            {displayedValue(outcome)}
                        </p>
                        {outcome.comparison ? (
                            <p id="percentage-result-comparison" className="text-base font-semibold text-[var(--text)]">
                                {COMPARISON_LABEL[outcome.comparison]}
                            </p>
                        ) : null}
                        {outcome.rounded ? (
                            <p id="percentage-rounded-notice" data-tone="warning" className="tool-feedback text-sm font-semibold text-[var(--text)]">
                                {ROUNDED_NOTICE}
                            </p>
                        ) : null}
                        <p className="text-sm text-[var(--text-muted)]">
                            Formula: <span id="percentage-formula" className="text-[var(--text)] [overflow-wrap:anywhere]">{formulaText(outcome.mode, outcome.direction)}</span>
                        </p>
                        <button id="percentage-copy" type="button" onClick={handleCopy} className="tool-action-secondary">
                            {copied ? "Copied" : "Copy result"}
                        </button>
                    </div>
                ) : (
                    <p className="text-sm text-[var(--text-muted)]">
                        Choose a calculation type, enter both values and select Calculate. The result and its formula appear here.
                    </p>
                )}
                <p className="text-xs text-[var(--text-muted)]">
                    General percentage arithmetic, not financial, tax or legal advice.
                </p>
                <div role="status" className="min-h-0">
                    {copied && !copyFailed ? <p className="tool-feedback text-sm">Result copied to the clipboard.</p> : null}
                </div>
                <div role="alert" className="min-h-0">
                    {copyFailed ? (
                        <p data-tone="error" className="tool-feedback text-sm">
                            Copying failed. Select the result above and copy it manually.
                        </p>
                    ) : null}
                </div>
            </ToolSurface>
        </div>
    );
}
