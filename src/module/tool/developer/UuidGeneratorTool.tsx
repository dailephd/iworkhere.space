"use client";

import type React from "react";
import { useCallback, useRef, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import { UUID_DEFAULT_COUNT, UUID_MAX_COUNT, generateUuids } from "./uuidGenerator";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";

const slug = "uuid-generator";

const UUID_ERROR_MESSAGE = {
    "invalid-count":
        "Enter a whole number from 1 to 100.",
    "secure-random-unavailable":
        "Secure UUID generation is unavailable in this browser."
} as const;

const COPY_FAILED_MESSAGE = "Failed to copy to clipboard.";

/** Strictly a run of ASCII digits; fractions, signs, exponents and blanks become NaN. */
function parseWholeNumber(text: string): number {
    return /^[0-9]+$/.test(text) ? Number(text) : Number.NaN;
}

export function UuidGeneratorTool({ toolId }: ToolComponentProp): React.ReactElement {
    const measurement = useToolMeasurement(toolId, slug);
    const [countText, setCountText] = useState(String(UUID_DEFAULT_COUNT));
    const [output, setOutput] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const countRef = useRef<HTMLInputElement>(null);
    const clipboard = useClipboardResult({ toolId, slug, boundary: "UuidGeneratorTool.handleCopy" });
    const { invalidate: invalidateCopy, copy } = clipboard;
    const copied = clipboard.status.kind === "copied";
    const shownError = error ?? (clipboard.status.kind === "failed" ? COPY_FAILED_MESSAGE : null);

    const clearResult = useCallback(() => {
        setOutput("");
        setError(null);
        setNotice(null);
        invalidateCopy();
    }, [invalidateCopy]);

    const handleCountChange = useCallback((value: string) => {
        setCountText(value);
        clearResult();
    }, [clearResult]);

    const handleGenerate = useCallback(() => {
        measurement.interact();
        clearResult();
        const result = generateUuids(parseWholeNumber(countText));
        if (!result.ok) {
            if (result.code === "secure-random-unavailable") {
                measurement.attempt();
                measurement.fail();
            }
            setError(UUID_ERROR_MESSAGE[result.code]);
            return;
        }
        measurement.attempt();
        setOutput(result.value.join("\n"));
        setNotice(result.value.length === 1 ? "Generated 1 UUID." : `Generated ${result.value.length} UUIDs.`);
        measurement.succeed();
    }, [clearResult, countText, measurement]);

    const handleCopy = useCallback(() => {
        if (!output) return;
        void copy("result", output);
    }, [output, copy]);

    const handleReset = useCallback(() => {
        setCountText(String(UUID_DEFAULT_COUNT));
        clearResult();
        countRef.current?.focus();
    }, [clearResult]);

    const buttonClass = "tool-action-secondary";
    const primaryClass = "tool-action-primary";

    return (
        <ToolSurface kind="work" aria-label="UUID generator" className="flex flex-col gap-4 space-y-0">
            <p className="text-sm text-[var(--text)]">
                Choose a quantity from 1 to 100. Each UUID appears on a separate line.
            </p>

            <div className="flex min-w-0 flex-col gap-2 sm:max-w-xs">
                <label htmlFor="uuid-count" className="text-sm font-medium text-[var(--text)]">
                    Number of UUIDs
                </label>
                <input
                    id="uuid-count"
                    ref={countRef}
                    type="number"
                    inputMode="numeric"
                    min={UUID_DEFAULT_COUNT}
                    max={UUID_MAX_COUNT}
                    step={1}
                    value={countText}
                    onChange={(e) => { measurement.interact(); handleCountChange(e.target.value); }}
                    autoComplete="off"
                    aria-invalid={error === UUID_ERROR_MESSAGE["invalid-count"] ? true : undefined}
                    className="tool-control"
                />
            </div>

            <div className="flex min-w-0 flex-col gap-2">
                <label htmlFor="uuid-output" className="text-sm font-medium text-[var(--text)]">
                    Generated UUIDs
                </label>
                <textarea
                    id="uuid-output"
                    value={output}
                    readOnly
                    placeholder="Generated UUIDs will appear here, one per line..."
                    spellCheck={false}
                    className="tool-control h-48 resize-y font-mono text-sm"
                />
            </div>

            <div role="alert" className="min-h-0">
                {shownError && <p data-tone="error" className="tool-feedback text-sm">{shownError}</p>}
            </div>
            <div role="status" className="min-h-0">
                {!shownError && copied && <p className="tool-feedback text-sm">Copied to the clipboard.</p>}
                {!shownError && !copied && notice && <p className="tool-feedback text-sm">{notice}</p>}
            </div>

            <div className="flex flex-wrap gap-3">
                <button type="button" onClick={handleGenerate} className={primaryClass}>
                    Generate UUIDs
                </button>
                <button type="button" onClick={handleCopy} disabled={!output} className={buttonClass}>
                    {copied ? "Copied!" : "Copy all"}
                </button>
                <button type="button" onClick={handleReset} className={buttonClass}>
                    Reset
                </button>
            </div>
        </ToolSurface>
    );
}
