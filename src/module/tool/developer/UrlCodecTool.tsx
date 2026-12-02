"use client";

import type React from "react";
import { useCallback, useRef, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ToolSurface } from "@/component/tool/ToolSurface";
import {
    transformUrlText,
    type UrlCodecAction,
    type UrlCodecErrorCode,
    type UrlCodecMode,
} from "./urlCodec";
import { trackEvent, captureError } from "@/module/observability";

const slug = "url-encoder-decoder";

const URL_ERROR_MESSAGE = {
    "input-too-large": "Input exceeds 1,048,576 characters.",
    "invalid-unicode": "Input contains invalid Unicode.",
    "invalid-percent-escape": "Invalid percent-encoded text.",
    "output-too-large": "Result exceeds 3,145,728 characters.",
} as const satisfies Record<UrlCodecErrorCode, string>;

const EMPTY_INPUT_MESSAGE = "Enter text to convert.";

export function UrlCodecTool({ toolId }: ToolComponentProp): React.ReactElement {
    const [input, setInput] = useState("");
    const [output, setOutput] = useState("");
    const [mode, setMode] = useState<UrlCodecMode>("component");
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const inputRef = useRef<HTMLTextAreaElement>(null);

    const clearResult = useCallback(() => {
        setOutput("");
        setError(null);
        setNotice(null);
        setCopied(false);
    }, []);

    const handleInputChange = useCallback((value: string) => {
        setInput(value);
        clearResult();
    }, [clearResult]);

    const handleModeChange = useCallback((value: UrlCodecMode) => {
        setMode(value);
        clearResult();
    }, [clearResult]);

    const handleConvert = useCallback((action: UrlCodecAction) => {
        setCopied(false);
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
        setOutput(result.value);
        trackEvent("tool_executed", { toolId, slug });
    }, [input, mode, toolId]);

    const handleCopy = useCallback(async () => {
        try {
            await navigator.clipboard.writeText(output);
            setError(null);
            setCopied(true);
            trackEvent("tool_result_copied", { toolId, slug });
        } catch {
            // The raw exception is deliberately dropped; only a fixed, content-free failure is captured.
            captureError(new Error("Clipboard write failed"), { toolId, boundary: "UrlCodecTool.handleCopy" });
            setCopied(false);
            setError("Failed to copy to clipboard.");
        }
    }, [output, toolId]);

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
                    onChange={(e) => handleModeChange(e.target.value as UrlCodecMode)}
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
                        onChange={(e) => handleInputChange(e.target.value)}
                        placeholder="Enter text or percent-encoded text here..."
                        spellCheck={false}
                        autoComplete="off"
                        autoCapitalize="off"
                        aria-invalid={error ? true : undefined}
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
                {error && <p data-tone="error" className="tool-feedback text-sm">{error}</p>}
                {!error && notice && <p className="tool-feedback text-sm">{notice}</p>}
            </div>

            <div className="flex flex-wrap gap-3">
                <button type="button" onClick={() => handleConvert("encode")} className={primaryClass}>
                    Encode
                </button>
                <button type="button" onClick={() => handleConvert("decode")} className={primaryClass}>
                    Decode
                </button>
                <button type="button" onClick={handleCopy} disabled={!output} className={buttonClass}>
                    {copied ? "Copied!" : "Copy result"}
                </button>
                <button type="button" onClick={handleReset} className={buttonClass}>
                    Reset
                </button>
            </div>
        </ToolSurface>
    );
}
