"use client";

import type React from "react";
import { useCallback, useRef, useState } from "react";
import type { ToolComponentProp } from "../type";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import { decodeJwt, type JwtDecoded, type JwtErrorCode } from "./jwtDecode";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";

const slug = "jwt-decoder";

const JWT_ERROR_MESSAGE = {
    "token-too-large": "Token exceeds 65,536 characters.",
    "invalid-structure": "Enter a compact JWT with exactly three dot-separated segments and no Bearer prefix.",
    "encrypted-token-unsupported": "Encrypted five-part tokens (JWE) are not supported.",
    "invalid-base64url": "Header or payload is not valid Base64URL.",
    "invalid-utf8": "Header or payload contains invalid UTF-8.",
    "invalid-json": "Header or payload is not valid JSON.",
    "non-object-json": "Header and payload must each be JSON objects.",
    "part-too-large": "Header or payload exceeds 32,768 bytes.",
} as const satisfies Record<JwtErrorCode, string>;

const EMPTY_INPUT_MESSAGE = "Paste a token to decode.";
const COPY_FAILED_MESSAGE = "Failed to copy to clipboard.";
const VERIFICATION_WARNING = "Decoded only. Signature, issuer, expiration and claims have NOT been verified.";

type CopiedPart = "header" | "payload";

export function JwtDecoderTool({ toolId }: ToolComponentProp): React.ReactElement {
    const measurement = useToolMeasurement(toolId, slug);
    const [input, setInput] = useState("");
    const [decoded, setDecoded] = useState<JwtDecoded | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const clipboard = useClipboardResult<CopiedPart>({ toolId, slug, boundary: "JwtDecoderTool.handleCopy" });
    const { invalidate: invalidateCopy, copy } = clipboard;
    const copied = clipboard.status.kind === "copied" ? clipboard.status.target : null;
    // Copy failure keeps the existing presentation: the shared alert and the input's aria-invalid.
    const shownError = error ?? (clipboard.status.kind === "failed" ? COPY_FAILED_MESSAGE : null);

    const clearResult = useCallback(() => {
        setDecoded(null);
        setError(null);
        setNotice(null);
        invalidateCopy();
    }, [invalidateCopy]);

    const handleInputChange = useCallback((value: string) => {
        setInput(value);
        clearResult();
    }, [clearResult]);

    const handleDecode = useCallback(() => {
        measurement.interact();
        clearResult();
        if (input === "") {
            setNotice(EMPTY_INPUT_MESSAGE);
            return;
        }
        const result = decodeJwt(input);
        if (!result.ok) {
            setError(JWT_ERROR_MESSAGE[result.code]);
            return;
        }
        measurement.attempt();
        setDecoded(result.value);
        measurement.succeed();
    }, [input, measurement, clearResult]);

    const handleCopy = useCallback((part: CopiedPart) => {
        if (!decoded) {
            return;
        }
        void copy(part, part === "header" ? decoded.headerJson : decoded.payloadJson);
    }, [decoded, copy]);

    const handleReset = useCallback(() => {
        setInput("");
        clearResult();
        inputRef.current?.focus();
    }, [clearResult]);

    const buttonClass = "tool-action-secondary";
    const primaryClass = "tool-action-primary";

    return (
        <ToolSurface kind="work" aria-label="JWT decoder" className="flex flex-col gap-4 space-y-0">
            <p data-testid="jwt-verification-warning" className="text-sm font-medium text-[var(--text)]">
                {VERIFICATION_WARNING}
            </p>

            <div className="flex min-w-0 flex-col gap-2">
                <label htmlFor="jwt-input" className="text-sm font-medium text-[var(--text)]">
                    JWT token
                </label>
                <textarea
                    id="jwt-input"
                    ref={inputRef}
                    value={input}
                    onChange={(e) => { measurement.interact(); handleInputChange(e.target.value); }}
                    placeholder="Paste a compact JWT here..."
                    spellCheck={false}
                    autoComplete="off"
                    autoCapitalize="off"
                    aria-invalid={shownError ? true : undefined}
                    className="tool-control h-32 resize-y break-all font-mono text-sm"
                />
            </div>

            <div role="alert" className="min-h-0">
                {shownError && <p data-tone="error" className="tool-feedback text-sm">{shownError}</p>}
                {!shownError && notice && <p className="tool-feedback text-sm">{notice}</p>}
            </div>

            <div className="flex flex-wrap gap-3">
                <button type="button" onClick={handleDecode} className={primaryClass}>
                    Decode token
                </button>
                <button type="button" onClick={handleReset} className={buttonClass}>
                    Reset
                </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-2">
                    <label htmlFor="jwt-header" className="text-sm font-medium text-[var(--text)]">
                        Header
                    </label>
                    <textarea
                        id="jwt-header"
                        value={decoded?.headerJson ?? ""}
                        readOnly
                        placeholder="The decoded header will appear here..."
                        spellCheck={false}
                        className="tool-control h-48 resize-y font-mono text-sm"
                    />
                    <div>
                        <button
                            type="button"
                            onClick={() => handleCopy("header")}
                            disabled={!decoded}
                            className={buttonClass}
                        >
                            {copied === "header" ? "Copied!" : "Copy header"}
                        </button>
                    </div>
                </div>

                <div className="flex min-w-0 flex-col gap-2">
                    <label htmlFor="jwt-payload" className="text-sm font-medium text-[var(--text)]">
                        Payload
                    </label>
                    <textarea
                        id="jwt-payload"
                        value={decoded?.payloadJson ?? ""}
                        readOnly
                        placeholder="The decoded payload will appear here..."
                        spellCheck={false}
                        className="tool-control h-48 resize-y font-mono text-sm"
                    />
                    <div>
                        <button
                            type="button"
                            onClick={() => handleCopy("payload")}
                            disabled={!decoded}
                            className={buttonClass}
                        >
                            {copied === "payload" ? "Copied!" : "Copy payload"}
                        </button>
                    </div>
                </div>
            </div>

            {decoded && (
                <dl className="grid grid-cols-1 gap-1 text-sm text-[var(--text)] sm:grid-cols-[auto_1fr] sm:gap-x-4">
                    <dt className="font-medium">Signature</dt>
                    <dd data-testid="jwt-signature-status">
                        {decoded.hasSignature ? "Signature segment present" : "No signature segment"}
                    </dd>
                    <dt className="font-medium">Verification</dt>
                    <dd data-testid="jwt-verification-status">Not verified</dd>
                </dl>
            )}
        </ToolSurface>
    );
}
