"use client";

import type React from "react";
import { useCallback, useRef, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import {
    decodeBase64Utf8,
    encodeBase64Utf8,
    type Base64Alphabet,
    type Base64ErrorCode,
} from "./base64Codec";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";

const slug = "base64-encoder-decoder";

const BASE64_ERROR_MESSAGE = {
    "input-too-large": "Input exceeds the supported size limit.",
    "invalid-base64": "Invalid Base64 for the selected format.",
    "invalid-utf8": "Decoded bytes are not valid UTF-8 text.",
    "invalid-unicode": "Input contains invalid Unicode.",
} as const satisfies Record<Base64ErrorCode, string>;

const EMPTY_INPUT_MESSAGE = "Enter text to convert.";
const COPY_FAILED_MESSAGE = "Failed to copy to clipboard.";

export function Base64Tool({ toolId }: ToolComponentProp): React.ReactElement {
    const measurement = useToolMeasurement(toolId, slug);
    const [input, setInput] = useState("");
    const [output, setOutput] = useState("");
    const [alphabet, setAlphabet] = useState<Base64Alphabet>("standard");
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const clipboard = useClipboardResult({ toolId, slug, boundary: "Base64Tool.handleCopy" });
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

    const handleAlphabetChange = useCallback((value: Base64Alphabet) => {
        setAlphabet(value);
        clearResult();
    }, [clearResult]);

    const handleConvert = useCallback((action: "encode" | "decode") => {
        measurement.interact();
        invalidateCopy();
        setNotice(null);
        if (input === "") {
            setOutput("");
            setError(null);
            setNotice(EMPTY_INPUT_MESSAGE);
            return;
        }
        const result = action === "encode"
            ? encodeBase64Utf8(input, alphabet)
            : decodeBase64Utf8(input, alphabet);
        if (!result.ok) {
            setOutput("");
            setError(BASE64_ERROR_MESSAGE[result.code]);
            return;
        }
        setError(null);
        measurement.attempt();
        setOutput(result.value);
        measurement.succeed();
    }, [input, alphabet, measurement, invalidateCopy]);

    const handleCopy = useCallback(() => {
        if (!output) return;
        void copy("result", output);
    }, [output, copy]);

    const handleReset = useCallback(() => {
        setInput("");
        setAlphabet("standard");
        clearResult();
        inputRef.current?.focus();
    }, [clearResult]);

    const buttonClass = "tool-action-secondary";
    const primaryClass = "tool-action-primary";

    return (
        <ToolSurface kind="work" aria-label="Base64 encoder and decoder" className="flex flex-col gap-4 space-y-0">
            <p className="text-sm text-[var(--text)]">Base64 is encoding, not encryption.</p>

            <div className="flex min-w-0 flex-col gap-2 sm:max-w-xs">
                <label htmlFor="base64-alphabet" className="text-sm font-medium text-[var(--text)]">
                    Base64 format
                </label>
                <select
                    id="base64-alphabet"
                    value={alphabet}
                    onChange={(e) => { measurement.interact(); handleAlphabetChange(e.target.value as Base64Alphabet); }}
                    className="tool-control"
                >
                    <option value="standard">Standard</option>
                    <option value="url">URL-safe</option>
                </select>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-2">
                    <label htmlFor="base64-input" className="text-sm font-medium text-[var(--text)]">
                        Input
                    </label>
                    <textarea
                        id="base64-input"
                        ref={inputRef}
                        value={input}
                        onChange={(e) => { measurement.interact(); handleInputChange(e.target.value); }}
                        placeholder="Enter text or Base64 here..."
                        spellCheck={false}
                        autoComplete="off"
                        autoCapitalize="off"
                        aria-invalid={shownError ? true : undefined}
                        className="tool-control h-48 resize-y font-mono text-sm"
                    />
                </div>

                <div className="flex min-w-0 flex-col gap-2">
                    <label htmlFor="base64-output" className="text-sm font-medium text-[var(--text)]">
                        Result
                    </label>
                    <textarea
                        id="base64-output"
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
