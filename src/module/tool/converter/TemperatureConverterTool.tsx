"use client";

import type React from "react";
import { useCallback, useEffect, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import { trackEvent } from "@/module/observability";
import {
    convertTemperature,
    TEMPERATURE_UNIT_LIST,
    type TemperatureConversionError,
    type TemperatureField,
    type TemperatureUnit,
} from "./temperatureConverter";

const slug = "temperature-converter";
const DEFAULT_FROM: TemperatureUnit = "c";
const DEFAULT_TO: TemperatureUnit = "f";

const FIELD_ID: Record<Exclude<TemperatureField, "result">, string> = {
    value: "temperature-value",
    from: "temperature-from",
    to: "temperature-to",
};

const ERROR_MESSAGE: Record<TemperatureConversionError, string> = {
    "missing-value": "Enter a temperature.",
    "invalid-value": "Enter a plain decimal number, such as 25, -40 or 98.6.",
    "input-out-of-range": "Use at most 30 digits before the decimal point and 24 after it.",
    "invalid-unit": "Choose a unit from the list.",
    "below-absolute-zero": "That is below absolute zero. Enter a higher temperature.",
    "result-out-of-range": "This result is outside the supported range.",
    "unsupported-arithmetic": "This browser does not support the exact arithmetic this converter needs.",
};

const ABSOLUTE_ZERO_NOTE = "Absolute temperatures cannot be below 0 K, -273.15 °C or -459.67 °F.";
const ROUNDED_NOTICE = "Rounded to 18 significant digits";

interface Outcome {
    text: string;
    symbol: string;
    rounded: boolean;
}

interface FieldError {
    field: TemperatureField;
    message: string;
}

function unitSymbol(unit: TemperatureUnit): string {
    return TEMPERATURE_UNIT_LIST.find(definition => definition.id === unit)?.symbol ?? "";
}

interface UnitFieldProp {
    id: string;
    label: string;
    value: TemperatureUnit;
    errorMessage: string | null;
    onChange: (unit: TemperatureUnit) => void;
}

/** One labelled unit select and, when present, its field error. Presentation only. */
function UnitField({ id, label, value, errorMessage, onChange }: UnitFieldProp): React.ReactElement {
    return (
        <div className="min-w-0 space-y-2">
            <label htmlFor={id} className="text-sm text-[var(--text-muted)]">
                {label}
            </label>
            <select
                id={id}
                value={value}
                onChange={event => onChange(event.target.value as TemperatureUnit)}
                aria-invalid={errorMessage !== null}
                aria-describedby={errorMessage !== null ? `${id}-error` : undefined}
                className="tool-control"
            >
                {TEMPERATURE_UNIT_LIST.map(definition => (
                    <option key={definition.id} value={definition.id}>{definition.label}</option>
                ))}
            </select>
            {errorMessage !== null ? (
                <p id={`${id}-error`} role="alert" data-tone="error" className="tool-feedback text-sm">
                    {errorMessage}
                </p>
            ) : null}
        </div>
    );
}

export function TemperatureConverterTool({ toolId }: ToolComponentProp): React.ReactElement {
    // Query state is deliberately ignored: this tool never reads or writes the page address or storage.
    const [value, setValue] = useState("");
    const [from, setFrom] = useState<TemperatureUnit>(DEFAULT_FROM);
    const [to, setTo] = useState<TemperatureUnit>(DEFAULT_TO);
    const [outcome, setOutcome] = useState<Outcome | null>(null);
    const [error, setError] = useState<FieldError | null>(null);
    const [focusRequest, setFocusRequest] = useState<{ id: string; sequence: number } | null>(null);
    const { status: copyStatus, copy, invalidate: invalidateCopy } = useClipboardResult({
        toolId,
        slug,
        boundary: "TemperatureConverterTool.handleCopy",
    });

    useEffect(() => {
        if (focusRequest) {
            document.getElementById(focusRequest.id)?.focus();
        }
    }, [focusRequest]);

    const requestFocus = useCallback((id: string) => {
        setFocusRequest(current => ({ id, sequence: (current?.sequence ?? 0) + 1 }));
    }, []);

    const clearResult = useCallback(() => {
        setOutcome(null);
        setError(null);
        invalidateCopy();
    }, [invalidateCopy]);

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        clearResult();
        const conversion = convertTemperature(value, from, to);
        if (!conversion.ok) {
            setError({ field: conversion.field, message: ERROR_MESSAGE[conversion.code] });
            if (conversion.field !== "result") requestFocus(FIELD_ID[conversion.field]);
            return;
        }
        setOutcome({ text: conversion.text, symbol: unitSymbol(to), rounded: conversion.rounded });
        trackEvent("tool_executed", { toolId, slug });
    };

    const handleSwap = () => {
        setFrom(to);
        setTo(from);
        clearResult();
    };

    const handleReset = () => {
        setValue("");
        setFrom(DEFAULT_FROM);
        setTo(DEFAULT_TO);
        clearResult();
        requestFocus(FIELD_ID.value);
    };

    const fieldError = (field: TemperatureField) => (error?.field === field ? error.message : null);
    const valueError = fieldError("value");

    return (
        <div className="space-y-4">
            <ToolSurface kind="work" aria-label="Temperature conversion" className="space-y-4">
                <form noValidate onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-start">
                        <div className="min-w-0 space-y-2">
                            <label htmlFor={FIELD_ID.value} className="text-sm text-[var(--text-muted)]">
                                Value
                            </label>
                            <input
                                id={FIELD_ID.value}
                                type="text"
                                inputMode="text"
                                autoComplete="off"
                                spellCheck={false}
                                value={value}
                                onChange={event => {
                                    setValue(event.target.value);
                                    clearResult();
                                }}
                                aria-invalid={valueError !== null}
                                aria-describedby={valueError !== null ? `${FIELD_ID.value}-error temperature-limit` : "temperature-limit"}
                                className="tool-control"
                            />
                            {valueError !== null ? (
                                <p id={`${FIELD_ID.value}-error`} role="alert" data-tone="error" className="tool-feedback text-sm">
                                    {valueError}
                                </p>
                            ) : null}
                        </div>
                        <UnitField
                            id={FIELD_ID.from}
                            label="From"
                            value={from}
                            errorMessage={fieldError("from")}
                            onChange={unit => {
                                setFrom(unit);
                                clearResult();
                            }}
                        />
                        <UnitField
                            id={FIELD_ID.to}
                            label="To"
                            value={to}
                            errorMessage={fieldError("to")}
                            onChange={unit => {
                                setTo(unit);
                                clearResult();
                            }}
                        />
                    </div>
                    <p id="temperature-limit" className="text-sm text-[var(--text-muted)]">
                        {ABSOLUTE_ZERO_NOTE}
                    </p>
                    {fieldError("result") !== null ? (
                        <p id="temperature-general-error" role="alert" data-tone="error" className="tool-feedback text-sm">
                            {fieldError("result")}
                        </p>
                    ) : null}
                    <div className="flex flex-wrap gap-3">
                        <button id="temperature-convert" type="submit" className="tool-action-primary">
                            Convert
                        </button>
                        <button id="temperature-swap" type="button" onClick={handleSwap} className="tool-action-secondary">
                            Swap units
                        </button>
                        <button id="temperature-reset" type="button" onClick={handleReset} className="tool-action-secondary">
                            Reset
                        </button>
                    </div>
                </form>
            </ToolSurface>

            <ToolSurface kind="result" aria-label="Temperature result">
                <div className="text-sm text-[var(--text-muted)]">Result</div>
                <div role="status" className="min-w-0 space-y-3">
                    {outcome ? (
                        <>
                            <p className="min-w-0 font-mono text-2xl font-semibold text-[var(--text)] [overflow-wrap:anywhere]">
                                {outcome.rounded ? (
                                    <>
                                        <span aria-hidden="true">≈ </span>
                                        <span className="sr-only">approximately </span>
                                    </>
                                ) : null}
                                <span id="temperature-result-value">{`${outcome.text} ${outcome.symbol}`}</span>
                            </p>
                            {outcome.rounded ? (
                                <p id="temperature-rounded-notice" data-tone="warning" className="tool-feedback text-sm font-semibold text-[var(--text)]">
                                    {ROUNDED_NOTICE}
                                </p>
                            ) : null}
                        </>
                    ) : (
                        <p className="text-sm text-[var(--text-muted)]">
                            Enter a temperature, choose the units and select Convert.
                        </p>
                    )}
                </div>
                {outcome ? (
                    <button
                        id="temperature-copy"
                        type="button"
                        onClick={() => void copy("result", `${outcome.text} ${outcome.symbol}`)}
                        className="tool-action-secondary"
                    >
                        {copyStatus.kind === "copied" ? "Copied" : "Copy result"}
                    </button>
                ) : null}
                <div role="status">
                    {copyStatus.kind === "copied" ? <p className="tool-feedback text-sm">Result copied to the clipboard.</p> : null}
                </div>
                <div role="alert">
                    {copyStatus.kind === "failed" ? (
                        <p data-tone="error" className="tool-feedback text-sm">
                            Copying failed. Select the result above and copy it manually.
                        </p>
                    ) : null}
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                    Exact mathematical conversion of the entered value does not establish measurement accuracy.
                </p>
            </ToolSurface>
        </div>
    );
}
