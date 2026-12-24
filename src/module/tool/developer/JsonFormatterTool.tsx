"use client";

import { useCallback, useRef, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import { transformJson, type JsonFormatError, type JsonFormatMode } from "./jsonFormat";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";

const slug = "json-formatter";
const COPY_FAILED_MESSAGE = "Failed to copy to clipboard.";

function describeError(error: JsonFormatError): string {
    if (error.code === "input-too-large" || error.code === "output-too-large") {
        return error.message;
    }
    return `${error.message} Line ${error.line}, column ${error.column}.`;
}

export function JsonFormatterTool({ toolId }: ToolComponentProp) {
    const measurement = useToolMeasurement(toolId, slug);
    const [input, setInput] = useState("");
    const [output, setOutput] = useState("");
    const [error, setError] = useState<string | null>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const clipboard = useClipboardResult({ toolId, slug, boundary: "JsonFormatterTool.handleCopy" });
    const { invalidate: invalidateCopy, copy } = clipboard;
    // Copy failure keeps the existing presentation: the shared alert and the input's aria-invalid.
    const shownError = error ?? (clipboard.status.kind === "failed" ? COPY_FAILED_MESSAGE : null);

    const handleInputChange = useCallback((value: string) => {
        setInput(value);
        setOutput("");
        setError(null);
        invalidateCopy();
    }, [invalidateCopy]);

    const handleTransform = useCallback((mode: JsonFormatMode) => {
        measurement.interact();
        invalidateCopy();
        const result = transformJson(input, mode);
        if (!result.ok) {
            setOutput("");
            setError(describeError(result.error));
            return;
        }
        setError(null);
        measurement.attempt();
        setOutput(result.output);
        measurement.succeed();
    }, [input, measurement, invalidateCopy]);

    const handleCopy = useCallback(() => {
        if (!output) return;
        void copy("result", output);
    }, [output, copy]);

    const handleReset = useCallback(() => {
        setInput("");
        setOutput("");
        setError(null);
        invalidateCopy();
        inputRef.current?.focus();
    }, [invalidateCopy]);

    const buttonClass = "tool-action-secondary";
    const primaryClass = "tool-action-primary";

    return (
        <ToolSurface kind="work" aria-label="JSON formatter" className="flex flex-col gap-4 space-y-0">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-2">
                    <label htmlFor="json-input" className="text-sm font-medium text-[var(--text)]">
                        JSON input
                    </label>
                    <textarea
                        id="json-input"
                        ref={inputRef}
                        value={input}
                        onChange={(e) => { measurement.interact(); handleInputChange(e.target.value); }}
                        placeholder="Paste strict JSON here..."
                        spellCheck={false}
                        autoComplete="off"
                        autoCapitalize="off"
                        aria-invalid={shownError ? true : undefined}
                        className="tool-control h-64 resize-y font-mono text-sm"
                    />
                </div>

                <div className="flex min-w-0 flex-col gap-2">
                    <label htmlFor="json-output" className="text-sm font-medium text-[var(--text)]">
                        JSON output
                    </label>
                    <textarea
                        id="json-output"
                        value={output}
                        readOnly
                        placeholder="Formatted or minified JSON will appear here..."
                        spellCheck={false}
                        className="tool-control h-64 resize-y font-mono text-sm"
                    />
                </div>
            </div>

            <div role="alert" className="min-h-0">
                {shownError && <p data-tone="error" className="tool-feedback text-sm">{shownError}</p>}
            </div>

            <div className="flex flex-wrap gap-3">
                <button type="button" onClick={() => handleTransform("format")} className={primaryClass}>
                    Format JSON
                </button>
                <button type="button" onClick={() => handleTransform("minify")} className={buttonClass}>
                    Minify JSON
                </button>
                <button type="button" onClick={handleCopy} disabled={!output} className={buttonClass}>
                    {clipboard.status.kind === "copied" ? "Copied!" : "Copy result"}
                </button>
                <button type="button" onClick={handleReset} className={buttonClass}>
                    Reset
                </button>
            </div>
        </ToolSurface>
    );
}
