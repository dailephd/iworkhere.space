"use client";

import type React from "react";
import { useCallback, useRef, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import {
    transformUrlText,
    type UrlCodecAction,
    type UrlCodecErrorCode,
    type UrlCodecMode,
} from "./urlCodec";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";

const slug = "url-encoder-decoder";

const URL_ERROR_MESSAGE = {
    "input-too-large": "Input exceeds 1,048,576 characters.",
    "invalid-unicode": "Input contains invalid Unicode.",
    "invalid-percent-escape": "Invalid percent-encoded text.",
    "output-too-large": "Result exceeds 3,145,728 characters.",
} as const satisfies Record<UrlCodecErrorCode, string>;

const COPY_FAILED_MESSAGE = "Failed to copy to clipboard.";
const EMPTY_INPUT_MESSAGE = "Enter text to convert.";

export function UrlCodecTool({ toolId }: ToolComponentProp): React.ReactElement {
    const measurement = useToolMeasurement(toolId, slug);
    const [input, setInput] = useState("");
    const [output, setOutput] = useState("");
    const [mode, setMode] = useState<UrlCodecMode>("component");
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const clipboard = useClipboardResult({ toolId, slug, boundary: "UrlCodecTool.handleCopy" });
    const { invalidate: invalidateCopy, copy } = clipboard;
    // Copy failure keeps the existing presentation: the shared alert and the input's aria-invalid.
    const shownError = error ?? (clipboard.status.kind === "failed" ? COPY_FAILED_MESSAGE : null);

    const clearResult = useCallback(() => {
        setOutput("");
        setError(null);
        setNotice(null);
        invalidateCopy();
    }, [invalidateCopy]);

    const handleInputChange = useCallback((value: string) => {
        setInput(value);
        clearResult();
    }, [clearResult]);

    const handleModeChange = useCallback((value: UrlCodecMode) => {
        setMode(value);
        clearResult();
    }, [clearResult]);

    const handleConvert = useCallback((action: UrlCodecAction) => {
        measurement.interact();
        invalidateCopy();
        setNotice(null);
        if (input === "") {
            setOutput("");
            setError(null);
            setNotice(EMPTY_INPUT_MESSAGE);
            return;
        }
        const result = transformUrlText(input, action, mode);
        if (!result.ok) {
            setOutput("");
            setError(URL_ERROR_MESSAGE[result.code]);
            return;
        }
        setError(null);
        measurement.attempt();
        setOutput(result.value);
        measurement.succeed();
    }, [input, mode, measurement, invalidateCopy]);

    const handleCopy = useCallback(() => {
        if (!output) return;
        void copy("result", output);
    }, [output, copy]);

    const handleReset = useCallback(() => {
        setInput("");
        setMode("component");
        clearResult();
        inputRef.current?.focus();
    }, [clearResult]);

    const buttonClass = "tool-action-secondary";
    const primaryClass = "tool-action-primary";

    return (
        <ToolSurface kind="work" aria-label="URL encoder and decoder" className="flex flex-col gap-4 space-y-0">
            <p className="text-sm text-[var(--text)]">
                A plus sign is treated literally, not as a space. Limits count JavaScript UTF-16 code units, so
                some symbols and emoji count as two characters. The result is text only and is never opened or checked.
            </p>

            <div className="flex min-w-0 flex-col gap-2 sm:max-w-xs">
                <label htmlFor="url-mode" className="text-sm font-medium text-[var(--text)]">
                    Mode
                </label>
                <select
                    id="url-mode"
                    value={mode}
                    onChange={(e) => { measurement.interact(); handleModeChange(e.target.value as UrlCodecMode); }}
                    className="tool-control"
                >
                    <option value="component">Component</option>
                    <option value="uri">Whole URI</option>
                </select>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-2">
                    <label htmlFor="url-input" className="text-sm font-medium text-[var(--text)]">
                        Input
                    </label>
                    <textarea
                        id="url-input"
                        ref={inputRef}
                        value={input}
                        onChange={(e) => { measurement.interact(); handleInputChange(e.target.value); }}
                        placeholder="Enter text or percent-encoded text here..."
                        spellCheck={false}
                        autoComplete="off"
                        autoCapitalize="off"
                        aria-invalid={shownError ? true : undefined}
                        className="tool-control h-48 resize-y font-mono text-sm"
                    />
                </div>

                <div className="flex min-w-0 flex-col gap-2">
                    <label htmlFor="url-output" className="text-sm font-medium text-[var(--text)]">
                        Result
                    </label>
                    <textarea
                        id="url-output"
                        value={output}
                        readOnly
                        placeholder="The result will appear here..."
                        spellCheck={false}
                        className="tool-control h-48 resize-y font-mono text-sm"
                    />
                </div>
            </div>

            <div role="alert" className="min-h-0">
                {shownError && <p data-tone="error" className="tool-feedback text-sm">{shownError}</p>}
                {!shownError && notice && <p className="tool-feedback text-sm">{notice}</p>}
            </div>

            <div className="flex flex-wrap gap-3">
                <button type="button" onClick={() => handleConvert("encode")} className={primaryClass}>
                    Encode
                </button>
                <button type="button" onClick={() => handleConvert("decode")} className={primaryClass}>
                    Decode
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
