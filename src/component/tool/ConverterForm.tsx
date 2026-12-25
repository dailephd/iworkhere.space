"use client";

import type React from "react";
import { ToolSurface } from "./ToolSurface";

/**
 * Controlled presentation shared by the v0.7.0 converter tools (see docs/components/ConverterForm.md).
 *
 * It renders exactly what it is given: labels, options, values, messages, result text and copy state.
 * It holds no state and knows no units, factors, parsing, conversion, telemetry, clipboard API,
 * persistence or routing. The owning tool keeps all of that and focuses controls by their stable ids.
 *
 * Stable ids, for idPrefix "p": p-value, p-from, p-to (and p-value-error, p-from-error, p-to-error),
 * p-limit, p-general-error, p-convert, p-swap, p-reset, p-result-value, p-rounded-notice, p-copy.
 */

export interface ConverterUnitOption {
    readonly value: string;
    readonly label: string;
}

export interface ConverterFormResult {
    /** The complete displayed result: number, one space and unit symbol. */
    readonly text: string;
    readonly rounded: boolean;
}

export type ConverterCopyState = "idle" | "copied" | "failed";

export interface ConverterFormProp {
    idPrefix: string;
    /** Accessible names of the two surfaces, such as "Volume conversion" and "Volume result". */
    workLabel: string;
    resultLabel: string;
    value: string;
    unitOption: readonly ConverterUnitOption[];
    from: string;
    to: string;
    valueError: string | null;
    fromError: string | null;
    toError: string | null;
    /** An error about the conversion as a whole rather than one field. */
    generalError: string | null;
    /** Always-visible domain note, referenced by the Value field. */
    note: string;
    emptyResultText: string;
    result: ConverterFormResult | null;
    roundedNotice: string;
    /** Closing disclaimer text of the result surface; when omitted the default sentence is shown. */
    resultDisclaimer?: string;
    copyState: ConverterCopyState;
    onValueChange: (value: string) => void;
    onFromChange: (unit: string) => void;
    onToChange: (unit: string) => void;
    onSubmit: () => void;
    onSwap: () => void;
    onReset: () => void;
    onCopy: () => void;
}

const DEFAULT_RESULT_DISCLAIMER = "Exact mathematical conversion of the entered value does not establish measurement accuracy.";

interface UnitFieldProp {
    id: string;
    label: string;
    value: string;
    unitOption: readonly ConverterUnitOption[];
    errorMessage: string | null;
    onChange: (unit: string) => void;
}

/** One labelled unit select and, when present, its field error. */
function UnitField({ id, label, value, unitOption, errorMessage, onChange }: UnitFieldProp): React.ReactElement {
    return (
        <div className="min-w-0 space-y-2">
            <label htmlFor={id} className="text-sm text-[var(--text-muted)]">
                {label}
            </label>
            <select
                id={id}
                value={value}
                onChange={event => onChange(event.target.value)}
                aria-invalid={errorMessage !== null}
                aria-describedby={errorMessage !== null ? `${id}-error` : undefined}
                className="tool-control"
            >
                {unitOption.map(option => (
                    <option key={option.value} value={option.value}>{option.label}</option>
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

export function ConverterForm(prop: ConverterFormProp): React.ReactElement {
    const { idPrefix, result, valueError } = prop;
    const valueId = `${idPrefix}-value`;
    const noteId = `${idPrefix}-limit`;

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        prop.onSubmit();
    };

    return (
        <div className="space-y-4">
            <ToolSurface kind="work" aria-label={prop.workLabel} className="space-y-4">
                <form noValidate onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 sm:items-start">
                        <div className="min-w-0 space-y-2">
                            <label htmlFor={valueId} className="text-sm text-[var(--text-muted)]">
                                Value
                            </label>
                            <input
                                id={valueId}
                                type="text"
                                inputMode="text"
                                autoComplete="off"
                                spellCheck={false}
                                value={prop.value}
                                onChange={event => prop.onValueChange(event.target.value)}
                                aria-invalid={valueError !== null}
                                aria-describedby={valueError !== null ? `${valueId}-error ${noteId}` : noteId}
                                className="tool-control"
                            />
                            {valueError !== null ? (
                                <p id={`${valueId}-error`} role="alert" data-tone="error" className="tool-feedback text-sm">
                                    {valueError}
                                </p>
                            ) : null}
                        </div>
                        <UnitField
                            id={`${idPrefix}-from`}
                            label="From"
                            value={prop.from}
                            unitOption={prop.unitOption}
                            errorMessage={prop.fromError}
                            onChange={prop.onFromChange}
                        />
                        <UnitField
                            id={`${idPrefix}-to`}
                            label="To"
                            value={prop.to}
                            unitOption={prop.unitOption}
                            errorMessage={prop.toError}
                            onChange={prop.onToChange}
                        />
                    </div>
                    <p id={noteId} className="text-sm text-[var(--text-muted)]">
                        {prop.note}
                    </p>
                    {prop.generalError !== null ? (
                        <p id={`${idPrefix}-general-error`} role="alert" data-tone="error" className="tool-feedback text-sm">
                            {prop.generalError}
                        </p>
                    ) : null}
                    <div className="flex flex-wrap gap-3">
                        <button id={`${idPrefix}-convert`} type="submit" className="tool-action-primary">
                            Convert
                        </button>
                        <button id={`${idPrefix}-swap`} type="button" onClick={prop.onSwap} className="tool-action-secondary">
                            Swap units
                        </button>
                        <button id={`${idPrefix}-reset`} type="button" onClick={prop.onReset} className="tool-action-secondary">
                            Reset
                        </button>
                    </div>
                </form>
            </ToolSurface>

            <ToolSurface kind="result" aria-label={prop.resultLabel}>
                <div className="text-sm text-[var(--text-muted)]">Result</div>
                <div role="status" className="min-w-0 space-y-3">
                    {result ? (
                        <>
                            <p className="min-w-0 font-mono text-2xl font-semibold text-[var(--text)] [overflow-wrap:anywhere]">
                                {result.rounded ? (
                                    <>
                                        <span aria-hidden="true">≈ </span>
                                        <span className="sr-only">approximately </span>
                                    </>
                                ) : null}
                                <span id={`${idPrefix}-result-value`}>{result.text}</span>
                            </p>
                            {result.rounded ? (
                                <p id={`${idPrefix}-rounded-notice`} data-tone="warning" className="tool-feedback text-sm font-semibold text-[var(--text)]">
                                    {prop.roundedNotice}
                                </p>
                            ) : null}
                        </>
                    ) : (
                        <p className="text-sm text-[var(--text-muted)]">
                            {prop.emptyResultText}
                        </p>
                    )}
                </div>
                {result ? (
                    <button id={`${idPrefix}-copy`} type="button" onClick={prop.onCopy} className="tool-action-secondary">
                        {prop.copyState === "copied" ? "Copied" : "Copy result"}
                    </button>
                ) : null}
                <div role="status">
                    {prop.copyState === "copied" ? <p className="tool-feedback text-sm">Result copied to the clipboard.</p> : null}
                </div>
                <div role="alert">
                    {prop.copyState === "failed" ? (
                        <p data-tone="error" className="tool-feedback text-sm">
                            Copying failed. Select the result above and copy it manually.
                        </p>
                    ) : null}
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                    {prop.resultDisclaimer ?? DEFAULT_RESULT_DISCLAIMER}
                </p>
            </ToolSurface>
        </div>
    );
}
