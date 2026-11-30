"use client";

import { useEffect, useId, useRef, useState, type ReactElement } from "react";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { trackEvent } from "@/module/observability";
import type { ToolComponentProp } from "../type";
import type { MarkdownErrorCode } from "./markdown.workerType";
import { startMarkdownOperation } from "./markdownRunner.client";

const MARKDOWN_ERROR_MESSAGE = {
    "input-too-large": "Markdown input exceeds the 128 KiB UTF-8 limit.",
    "output-too-large": "Generated HTML exceeds the supported output limit.",
    "worker-unavailable": "Markdown processing is unavailable in this browser.",
    timeout: "Markdown conversion exceeded the three-second time limit.",
    cancelled: "Conversion cancelled.",
    protocol: "Unable to complete the Markdown conversion.",
    "processing-failed": "Unable to convert this Markdown.",
} as const satisfies Record<MarkdownErrorCode, string>;

export function MarkdownToHtmlTool({ toolId }: ToolComponentProp): ReactElement {
    const inputId = useId();
    const outputId = useId();
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const outputRef = useRef<HTMLTextAreaElement>(null);
    const pending = useRef<ReturnType<typeof startMarkdownOperation> | null>(null);
    const clipboardAttempt = useRef<symbol | null>(null);
    const [source, setSource] = useState("");
    const [output, setOutput] = useState("");
    const [running, setRunning] = useState(false);
    const [status, setStatus] = useState("");
    const [error, setError] = useState("");

    useEffect(() => () => {
        clipboardAttempt.current = null;
        const operation = pending.current;
        pending.current = null;
        operation?.cancel();
    }, []);

    function invalidate() {
        clipboardAttempt.current = null;
        const operation = pending.current;
        pending.current = null;
        operation?.cancel();
        setRunning(false);
        setOutput("");
        setError("");
        setStatus("");
    }

    async function convert() {
        invalidate();
        if (source === "") {
            setStatus("Enter Markdown to convert.");
            return;
        }
        const operation = startMarkdownOperation(source);
        pending.current = operation;
        setRunning(true);
        setStatus("Converting Markdown…");

        let html: string;
        try {
            html = await operation.promise;
        } catch (failure) {
            if (pending.current !== operation) return;
            pending.current = null;
            setRunning(false);
            setStatus("");
            if (failure instanceof DOMException && failure.name === "AbortError") {
                setStatus(MARKDOWN_ERROR_MESSAGE.cancelled);
                return;
            }
            const category = failure instanceof Error && "category" in failure ? failure.category : null;
            setError(typeof category === "string" && Object.hasOwn(MARKDOWN_ERROR_MESSAGE, category)
                ? MARKDOWN_ERROR_MESSAGE[category as MarkdownErrorCode]
                : MARKDOWN_ERROR_MESSAGE.protocol);
            return;
        }
        if (pending.current !== operation) return;
        pending.current = null;
        setRunning(false);
        setOutput(html);
        setStatus("Conversion complete.");
        trackEvent("tool_executed", { toolId, slug: "markdown-to-html" });
    }

    async function copy() {
        if (!output || !outputRef.current) return;
        const attempt = Symbol();
        clipboardAttempt.current = attempt;
        setError("");
        setStatus("");
        try {
            await navigator.clipboard.writeText(outputRef.current.value);
        } catch {
            if (clipboardAttempt.current === attempt) setError("Failed to copy to clipboard.");
            return;
        }
        if (clipboardAttempt.current !== attempt) return;
        setStatus("HTML copied.");
        trackEvent("tool_result_copied", { toolId, slug: "markdown-to-html" });
    }

    return (
        <ToolSurface kind="work" aria-label="Markdown to HTML">
            <p className="text-sm">Supports CommonMark Markdown. GitHub Flavored Markdown extensions are not included.</p>
            <p className="text-sm">HTML is displayed as source text, not as a live preview. Review copied HTML before using it on another website.</p>
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <div className="min-w-0 space-y-1">
                    <label htmlFor={inputId} className="block text-sm font-medium">Markdown input</label>
                    <textarea id={inputId} ref={inputRef} className="tool-control min-w-0 max-w-full font-mono"
                        rows={8} value={source} onChange={event => { setSource(event.target.value); invalidate(); }} />
                </div>
                <div className="min-w-0 space-y-1">
                    <label htmlFor={outputId} className="block text-sm font-medium">HTML output</label>
                    <textarea id={outputId} ref={outputRef} className="tool-control min-w-0 max-w-full font-mono"
                        rows={8} value={output} readOnly />
                </div>
            </div>
            <div className="flex flex-wrap gap-2">
                <button type="button" className="tool-action-primary" onClick={convert}>Convert to HTML</button>
                <button type="button" className="tool-action-secondary" disabled={!running} onClick={() => {
                    invalidate();
                    setStatus(MARKDOWN_ERROR_MESSAGE.cancelled);
                }}>Cancel</button>
                <button type="button" className="tool-action-secondary" disabled={!output} onClick={copy}>Copy HTML</button>
                <button type="button" className="tool-action-secondary" onClick={() => {
                    invalidate();
                    setSource("");
                    inputRef.current?.focus();
                }}>Reset</button>
            </div>
            <div role="alert">
                {error && <p className="tool-feedback text-sm" data-tone="error">{error}</p>}
            </div>
            <div role="status" className="text-sm">{status}</div>
        </ToolSurface>
    );
}
