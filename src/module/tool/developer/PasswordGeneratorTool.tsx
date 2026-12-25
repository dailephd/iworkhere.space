"use client";

import type React from "react";
import { useCallback, useRef, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import {
    PASSWORD_DEFAULT_LENGTH,
    PASSWORD_MAX_LENGTH,
    PASSWORD_MIN_LENGTH,
    generatePassword,
    type PasswordCharacterClass,
    type PasswordErrorCode,
} from "./passwordGenerator";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";

const slug = "password-generator";

const PASSWORD_ERROR_MESSAGE = {
    "invalid-length":
        "Choose a whole-number password length from 8 to 128.",
    "no-character-class":
        "Select at least one character class.",
    "secure-random-unavailable":
        "Secure password generation is unavailable in this browser."
} as const satisfies Record<PasswordErrorCode, string>;

const COPY_FAILED_MESSAGE = "Failed to copy to clipboard.";

interface ClassOption {
    value: PasswordCharacterClass;
    label: string;
}

const CLASS_OPTION: readonly ClassOption[] = [
    { value: "lower", label: "Lowercase letters (a-z)" },
    { value: "upper", label: "Uppercase letters (A-Z)" },
    { value: "digit", label: "Digits (0-9)" },
    { value: "symbol", label: "Symbols (!@#$%^&*()-_=+[]{}:,.?)" },
];

type EnabledState = Record<PasswordCharacterClass, boolean>;

const DEFAULT_ENABLED: EnabledState = { lower: true, upper: true, digit: true, symbol: true };

/** Strictly a run of ASCII digits; fractions, signs, exponents and blanks become NaN. */
function parseWholeNumber(text: string): number {
    return /^[0-9]+$/.test(text) ? Number(text) : Number.NaN;
}

export function PasswordGeneratorTool({ toolId }: ToolComponentProp): React.ReactElement {
    const measurement = useToolMeasurement(toolId, slug);
    const [lengthText, setLengthText] = useState(String(PASSWORD_DEFAULT_LENGTH));
    const [enabled, setEnabled] = useState<EnabledState>(DEFAULT_ENABLED);
    const [password, setPassword] = useState("");
    const [revealed, setRevealed] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const lengthRef = useRef<HTMLInputElement>(null);
    const clipboard = useClipboardResult({ toolId, slug, boundary: "PasswordGeneratorTool.handleCopy" });
    const { invalidate: invalidateCopy, copy } = clipboard;
    const copied = clipboard.status.kind === "copied";
    const shownError = error ?? (clipboard.status.kind === "failed" ? COPY_FAILED_MESSAGE : null);

    const clearResult = useCallback(() => {
        setPassword("");
        setRevealed(false);
        setError(null);
        setNotice(null);
        invalidateCopy();
    }, [invalidateCopy]);

    const handleLengthChange = useCallback((value: string) => {
        setLengthText(value);
        clearResult();
    }, [clearResult]);

    const handleClassChange = useCallback((value: PasswordCharacterClass, checked: boolean) => {
        setEnabled(current => ({ ...current, [value]: checked }));
        clearResult();
    }, [clearResult]);

    const handleGenerate = useCallback(() => {
        measurement.interact();
        clearResult();
        const selected = CLASS_OPTION.filter(option => enabled[option.value]).map(option => option.value);
        const result = generatePassword({ length: parseWholeNumber(lengthText), enabled: selected });
        if (!result.ok) {
            if (result.code === "secure-random-unavailable") {
                measurement.attempt();
                measurement.fail();
            }
            setError(PASSWORD_ERROR_MESSAGE[result.code]);
            return;
        }
        measurement.attempt();
        setPassword(result.value);
        setNotice("Password generated and hidden. Use Show to reveal it.");
        measurement.succeed();
    }, [clearResult, enabled, lengthText, measurement]);

    const handleCopy = useCallback(() => {
        if (!password) return;
        void copy("result", password);
    }, [password, copy]);

    const handleReset = useCallback(() => {
        setLengthText(String(PASSWORD_DEFAULT_LENGTH));
        setEnabled(DEFAULT_ENABLED);
        clearResult();
        lengthRef.current?.focus();
    }, [clearResult]);

    const buttonClass = "tool-action-secondary";
    const primaryClass = "tool-action-primary";

    return (
        <ToolSurface kind="work" aria-label="Password generator" className="flex flex-col gap-4 space-y-0">
            <p className="text-sm text-[var(--text)]">
                Passwords are generated in your browser with its secure random source and are not sent or saved by this tool.
            </p>

            <div className="flex min-w-0 flex-col gap-2 sm:max-w-xs">
                <label htmlFor="password-length" className="text-sm font-medium text-[var(--text)]">
                    Password length
                </label>
                <input
                    id="password-length"
                    ref={lengthRef}
                    type="number"
                    inputMode="numeric"
                    min={PASSWORD_MIN_LENGTH}
                    max={PASSWORD_MAX_LENGTH}
                    step={1}
                    value={lengthText}
                    onChange={(e) => { measurement.interact(); handleLengthChange(e.target.value); }}
                    autoComplete="off"
                    aria-invalid={error === PASSWORD_ERROR_MESSAGE["invalid-length"] ? true : undefined}
                    className="tool-control"
                />
            </div>

            <fieldset className="flex min-w-0 flex-col gap-2">
                <legend className="text-sm font-medium text-[var(--text)]">Character classes</legend>
                {CLASS_OPTION.map(option => (
                    <label key={option.value} htmlFor={`password-class-${option.value}`} className="flex items-center gap-2 text-sm text-[var(--text)]">
                        <input
                            id={`password-class-${option.value}`}
                            type="checkbox"
                            checked={enabled[option.value]}
                            onChange={(e) => { measurement.interact(); handleClassChange(option.value, e.target.checked); }}
                        />
                        {option.label}
                    </label>
                ))}
            </fieldset>

            <div className="flex min-w-0 flex-col gap-2">
                <label htmlFor="password-output" className="text-sm font-medium text-[var(--text)]">
                    Generated password
                </label>
                <input
                    id="password-output"
                    type={revealed ? "text" : "password"}
                    value={password}
                    readOnly
                    placeholder="The password will appear here..."
                    spellCheck={false}
                    autoComplete="off"
                    className="tool-control font-mono text-sm"
                />
            </div>

            <div role="alert" className="min-h-0">
                {shownError && <p data-tone="error" className="tool-feedback text-sm">{shownError}</p>}
            </div>
            <div role="status" className="min-h-0">
                {!shownError && copied && <p className="tool-feedback text-sm">Password copied to the clipboard.</p>}
                {!shownError && !copied && notice && <p className="tool-feedback text-sm">{notice}</p>}
            </div>

            <div className="flex flex-wrap gap-3">
                <button type="button" onClick={handleGenerate} className={primaryClass}>
                    Generate password
                </button>
                <button
                    type="button"
                    onClick={() => { measurement.interact(); setRevealed(current => !current); }}
                    disabled={!password}
                    aria-pressed={revealed}
                    className={buttonClass}
                >
                    {revealed ? "Hide" : "Show"}
                </button>
                <button type="button" onClick={handleCopy} disabled={!password} className={buttonClass}>
                    {copied ? "Copied!" : "Copy password"}
                </button>
                <button type="button" onClick={handleReset} className={buttonClass}>
                    Reset
                </button>
            </div>
        </ToolSurface>
    );
}
