"use client";

import { useEffect, useId, useRef, useState, type ReactElement } from "react";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import type { ToolComponentProp } from "../type";
import { isMarkdownDirection, isMarkdownInputTooLarge, type MarkdownDirection, type MarkdownErrorCode } from "./markdown.workerType";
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

const HTML_ERROR_MESSAGE: Record<MarkdownErrorCode, string> = {
    ...MARKDOWN_ERROR_MESSAGE,
    "input-too-large": "HTML input exceeds the 128 KiB UTF-8 limit.",
    "output-too-large": "Generated Markdown exceeds the supported output limit.",
    "worker-unavailable": "HTML processing is unavailable in this browser.",
    timeout: "HTML conversion exceeded the three-second time limit.",
    protocol: "Unable to complete the HTML conversion.",
    "processing-failed": "Unable to convert this HTML.",
};

export function MarkdownToHtmlTool({ toolId }: ToolComponentProp): ReactElement {
    const measurement = useToolMeasurement(toolId, "markdown-to-html");
    const directionId = useId();
    const inputId = useId();
    const outputId = useId();
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const outputRef = useRef<HTMLTextAreaElement>(null);
    const pending = useRef<ReturnType<typeof startMarkdownOperation> | null>(null);
    const [direction, setDirection] = useState<MarkdownDirection>("markdown-to-html");
    const [source, setSource] = useState("");
    const [output, setOutput] = useState("");
    const [running, setRunning] = useState(false);
    const [status, setStatus] = useState("");
    const [error, setError] = useState("");

    const forward = direction === "markdown-to-html";
    const inputFormat = forward ? "Markdown" : "HTML";
    const outputFormat = forward ? "HTML" : "Markdown";
    const errorMessage = forward ? MARKDOWN_ERROR_MESSAGE : HTML_ERROR_MESSAGE;
    const clipboard = useClipboardResult({ toolId, slug: "markdown-to-html", boundary: "MarkdownToHtmlTool.copy" });
    const { invalidate: invalidateCopy, copy: copyText } = clipboard;
    // The copy outcome shares the tool's alert and status regions; every other message invalidates it first.
    const shownError = clipboard.status.kind === "failed" ? "Failed to copy to clipboard." : error;
    const shownStatus = clipboard.status.kind === "copied" ? `${outputFormat} copied.` : status;

    useEffect(() => () => {
        const operation = pending.current;
        pending.current = null;
        operation?.cancel();
    }, []);

    function invalidate() {
        invalidateCopy();
        const operation = pending.current;
        pending.current = null;
        operation?.cancel();
        setRunning(false);
        setOutput("");
        setError("");
        setStatus("");
    }

    async function convert() {
        measurement.interact();
        invalidate();
        if (source === "") {
            setStatus(`Enter ${inputFormat} to convert.`);
            return;
        }
        const admitted = !isMarkdownInputTooLarge(source);
        if (admitted) measurement.attempt();
        const operation = startMarkdownOperation(source, direction);
        pending.current = operation;
        setRunning(true);
        setStatus(`Converting ${inputFormat}…`);

        let result: string;
        try {
            result = await operation.promise;
        } catch (failure) {
            if (pending.current !== operation) return;
            pending.current = null;
            setRunning(false);
            setStatus("");
            if (failure instanceof DOMException && failure.name === "AbortError") {
                setStatus(MARKDOWN_ERROR_MESSAGE.cancelled);
                return;
            }
            if (admitted) measurement.fail();
            const category = failure instanceof Error && "category" in failure ? failure.category : null;
            setError(typeof category === "string" && Object.hasOwn(errorMessage, category)
                ? errorMessage[category as MarkdownErrorCode]
                : errorMessage.protocol);
            return;
        }
        if (pending.current !== operation) return;
        pending.current = null;
        setRunning(false);
        setOutput(result);
        setStatus("Conversion complete.");
        if (admitted) measurement.succeed();
    }

    function copy() {
        if (!output || !outputRef.current) return;
        setError("");
        setStatus("");
        void copyText("result", outputRef.current.value);
    }

    return (
        <ToolSurface kind="work" aria-label="Markdown / HTML Converter">
            <div className="space-y-1">
                <label htmlFor={directionId} className="block text-sm font-medium">Conversion direction</label>
                <select id={directionId} className="tool-control min-w-0 max-w-full" value={direction}
                    onChange={event => {
                        measurement.interact();
                        const next = event.target.value;
                        if (isMarkdownDirection(next) && next !== direction) {
                            invalidate();
                            setDirection(next);
                        }
                    }}>
                    <option value="markdown-to-html">Markdown → HTML</option>
                    <option value="html-to-markdown">HTML → Markdown</option>
                </select>
            </div>
            {forward ? <>
                <p className="text-sm">Supports CommonMark Markdown. GitHub Flavored Markdown extensions are not included.</p>
                <p className="text-sm">HTML is displayed as source text, not as a live preview. Review copied HTML before using it on another website.</p>
            </> : <>
                <p className="text-sm">Converts HTML structure into CommonMark Markdown. CSS styling, complex layouts and unsupported formatting may be lost.</p>
                <p className="text-sm">Output is shown as source text. Review it before rendering or using it in another application.</p>
            </>}
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <div className="min-w-0 space-y-1">
                    <label htmlFor={inputId} className="block text-sm font-medium">{inputFormat} input</label>
                    <textarea id={inputId} ref={inputRef} className="tool-control min-w-0 max-w-full font-mono"
                        rows={8} value={source} onChange={event => { measurement.interact(); setSource(event.target.value); invalidate(); }} />
                </div>
                <div className="min-w-0 space-y-1">
                    <label htmlFor={outputId} className="block text-sm font-medium">{outputFormat} output</label>
                    <textarea id={outputId} ref={outputRef} className="tool-control min-w-0 max-w-full font-mono"
                        rows={8} value={output} readOnly />
                </div>
            </div>
            <div className="flex flex-wrap gap-2">
                <button type="button" className="tool-action-primary" onClick={convert}>Convert to {outputFormat}</button>
                <button type="button" className="tool-action-secondary" disabled={!running} onClick={() => {
                    invalidate();
                    setStatus(MARKDOWN_ERROR_MESSAGE.cancelled);
                }}>Cancel</button>
                <button type="button" className="tool-action-secondary" disabled={!output} onClick={copy}>Copy {outputFormat}</button>
                <button type="button" className="tool-action-secondary" onClick={() => {
                    invalidate();
                    setSource("");
                    inputRef.current?.focus();
                }}>Reset</button>
            </div>
            <div role="alert">
                {shownError && <p className="tool-feedback text-sm" data-tone="error">{shownError}</p>}
            </div>
            <div role="status" className="text-sm">{shownStatus}</div>
        </ToolSurface>
    );
}
