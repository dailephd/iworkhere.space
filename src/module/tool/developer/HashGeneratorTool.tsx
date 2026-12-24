"use client";

import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import { hashText, type HashAlgorithm, type HashErrorCode } from "./hashText";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";

const slug = "hash-generator";

const HASH_ERROR_MESSAGE = {
    "input-too-large":
        "Input exceeds the 1 MiB UTF-8 limit.",
    "invalid-unicode":
        "Input contains invalid Unicode.",
    "crypto-unavailable":
        "Secure hashing is unavailable in this browser.",
    "digest-failed":
        "Unable to generate a hash for this input."
} as const satisfies Record<HashErrorCode, string>;

const ALGORITHM_OPTION: readonly HashAlgorithm[] = ["SHA-256", "SHA-384", "SHA-512"];
const DEFAULT_ALGORITHM: HashAlgorithm = "SHA-256";
const EMPTY_INPUT_MESSAGE = "Enter text to hash.";
const COPY_FAILED_MESSAGE = "Failed to copy to clipboard.";
const DISCLOSURE = "A cryptographic hash is not encryption and an ordinary SHA digest is not suitable for password storage.";

function isHashAlgorithm(value: string): value is HashAlgorithm {
    return (ALGORITHM_OPTION as readonly string[]).includes(value);
}

export function HashGeneratorTool({ toolId }: ToolComponentProp): React.ReactElement {
    const measurement = useToolMeasurement(toolId, slug);
    const [input, setInput] = useState("");
    const [algorithm, setAlgorithm] = useState<HashAlgorithm>(DEFAULT_ALGORITHM);
    const [output, setOutput] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    // Identifies the latest request or invalidation; a digest that finishes under an older value is discarded.
    const requestIdRef = useRef(0);
    const clipboard = useClipboardResult({ toolId, slug, boundary: "HashGeneratorTool.handleCopy" });
    const { invalidate: invalidateCopy, copy } = clipboard;
    const copied = clipboard.status.kind === "copied";
    // Copy failure keeps the existing presentation: the shared alert and the input's aria-invalid.
    const shownError = error ?? (clipboard.status.kind === "failed" ? COPY_FAILED_MESSAGE : null);

    useEffect(() => {
        return () => {
            requestIdRef.current += 1;
        };
    }, []);

    const clearResult = useCallback(() => {
        requestIdRef.current += 1;
        setOutput("");
        setError(null);
        setNotice(null);
        invalidateCopy();
    }, [invalidateCopy]);

    const handleInputChange = useCallback((value: string) => {
        setInput(value);
        clearResult();
    }, [clearResult]);

    const handleAlgorithmChange = useCallback((value: string) => {
        if (!isHashAlgorithm(value)) {
            return;
        }
        setAlgorithm(value);
        clearResult();
    }, [clearResult]);

    const handleGenerate = useCallback(async () => {
        measurement.interact();
        clearResult();
        if (input === "") {
            setNotice(EMPTY_INPUT_MESSAGE);
            return;
        }
        const requestId = requestIdRef.current;
        setNotice("Generating hash...");
        const result = await hashText(input, algorithm, undefined, measurement.attempt);
        if (requestId !== requestIdRef.current) {
            return;
        }
        if (!result.ok) {
            if (result.code === "digest-failed" || result.code === "crypto-unavailable") {
                measurement.fail();
            }
            setNotice(null);
            setError(HASH_ERROR_MESSAGE[result.code]);
            return;
        }
        setNotice(null);
        setOutput(result.value);
        measurement.succeed();
    }, [algorithm, clearResult, input, measurement]);

    const handleCopy = useCallback(() => {
        if (!output) return;
        void copy("result", output);
    }, [output, copy]);

    const handleReset = useCallback(() => {
        setInput("");
        setAlgorithm(DEFAULT_ALGORITHM);
        clearResult();
        inputRef.current?.focus();
    }, [clearResult]);

    const buttonClass = "tool-action-secondary";
    const primaryClass = "tool-action-primary";

    return (
        <ToolSurface kind="work" aria-label="Hash generator" className="flex flex-col gap-4 space-y-0">
            <p className="text-sm text-[var(--text)]">{DISCLOSURE}</p>

            <div className="flex min-w-0 flex-col gap-2 sm:max-w-xs">
                <label htmlFor="hash-algorithm" className="text-sm font-medium text-[var(--text)]">
                    Hash algorithm
                </label>
                <select
                    id="hash-algorithm"
                    value={algorithm}
                    onChange={(e) => { measurement.interact(); handleAlgorithmChange(e.target.value); }}
                    className="tool-control"
                >
                    {ALGORITHM_OPTION.map(option => (
                        <option key={option} value={option}>{option}</option>
                    ))}
                </select>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-2">
                    <label htmlFor="hash-input" className="text-sm font-medium text-[var(--text)]">
                        Input text
                    </label>
                    <textarea
                        id="hash-input"
                        ref={inputRef}
                        value={input}
                        onChange={(e) => { measurement.interact(); handleInputChange(e.target.value); }}
                        placeholder="Enter text to hash..."
                        spellCheck={false}
                        autoComplete="off"
                        autoCapitalize="off"
                        aria-invalid={shownError ? true : undefined}
                        className="tool-control h-48 resize-y font-mono text-sm"
                    />
                </div>

                <div className="flex min-w-0 flex-col gap-2">
                    <label htmlFor="hash-output" className="text-sm font-medium text-[var(--text)]">
                        Digest (hexadecimal)
                    </label>
                    <textarea
                        id="hash-output"
                        value={output}
                        readOnly
                        placeholder="The digest will appear here..."
                        spellCheck={false}
                        className="tool-control h-48 resize-y break-all font-mono text-sm"
                    />
                </div>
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
                    Generate hash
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
