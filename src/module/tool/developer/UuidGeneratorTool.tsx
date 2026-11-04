"use client";

import type React from "react";
import { useCallback, useRef, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { UUID_DEFAULT_COUNT, UUID_MAX_COUNT, generateUuids } from "./uuidGenerator";
import { trackEvent, captureError } from "@/module/observability";

const slug = "uuid-generator";

const UUID_ERROR_MESSAGE = {
    "invalid-count":
        "Enter a whole number from 1 to 100.",
    "secure-random-unavailable":
        "Secure UUID generation is unavailable in this browser."
} as const;

/** Strictly a run of ASCII digits; fractions, signs, exponents and blanks become NaN. */
function parseWholeNumber(text: string): number {
    return /^[0-9]+$/.test(text) ? Number(text) : Number.NaN;
}

export function UuidGeneratorTool({ toolId }: ToolComponentProp): React.ReactElement {
    const [countText, setCountText] = useState(String(UUID_DEFAULT_COUNT));
    const [output, setOutput] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const countRef = useRef<HTMLInputElement>(null);
    const resultVersionRef = useRef(0);

    const clearResult = useCallback(() => {
        resultVersionRef.current += 1;
        setOutput("");
        setError(null);
        setNotice(null);
        setCopied(false);
    }, []);

    const handleCountChange = useCallback((value: string) => {
        setCountText(value);
        clearResult();
    }, [clearResult]);

    const handleGenerate = useCallback(() => {
        clearResult();
        const result = generateUuids(parseWholeNumber(countText));
        if (!result.ok) {
            setError(UUID_ERROR_MESSAGE[result.code]);
            return;
        }
        setOutput(result.value.join("\n"));
        setNotice(result.value.length === 1 ? "Generated 1 UUID." : `Generated ${result.value.length} UUIDs.`);
        trackEvent("tool_executed", { toolId, slug });
    }, [clearResult, countText, toolId]);

    const handleCopy = useCallback(async () => {
        const version = resultVersionRef.current;
        try {
            await navigator.clipboard.writeText(output);
            if (version !== resultVersionRef.current) {
                return;
            }
            setError(null);
            setCopied(true);
            trackEvent("tool_result_copied", { toolId, slug });
        } catch {
            // The raw exception is deliberately dropped; only a fixed, content-free failure is captured.
            captureError(new Error("Clipboard write failed"), { toolId, boundary: "UuidGeneratorTool.handleCopy" });
            if (version === resultVersionRef.current) {
                setCopied(false);
                setError("Failed to copy to clipboard.");
            }
        }
    }, [output, toolId]);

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
                Generates random version 4 UUIDs in your browser.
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
                    onChange={(e) => handleCountChange(e.target.value)}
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
                {error && <p data-tone="error" className="tool-feedback text-sm">{error}</p>}
            </div>
            <div role="status" className="min-h-0">
                {!error && copied && <p className="tool-feedback text-sm">Copied to the clipboard.</p>}
                {!error && !copied && notice && <p className="tool-feedback text-sm">{notice}</p>}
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
