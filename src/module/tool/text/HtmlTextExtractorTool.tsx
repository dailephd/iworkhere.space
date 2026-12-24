"use client";

import { useEffect, useId, useRef, useState, type ReactElement } from "react";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import type { ToolComponentProp } from "../type";
import {
    DEFAULT_HTML_TO_TEXT_OPTIONS, DEFAULT_TEXT_TO_HTML_OPTIONS, TEXT_HTML_MAX_INPUT_BYTES, validateTextHtmlInput,
    type HtmlToTextOptions, type TextHtmlDirection, type TextHtmlErrorCode, type TextToHtmlOptions,
} from "./textHtml.workerType";
import { startTextHtmlOperation } from "./textHtmlRunner.client";

const SLUG = "html-text-extractor";
const ERROR_MESSAGE: Record<TextHtmlErrorCode, string> = {
    "input-too-large": "Input exceeds the 128 KiB UTF-8 limit.",
    "output-too-large": "The result exceeds the supported output limit.",
    "invalid-unicode": "Input contains an invalid Unicode sequence.",
    "tree-limit": "This HTML has too many or deeply nested elements. Try a smaller section.",
    "processing-failed": "Could not complete the conversion.",
    "worker-unavailable": "Conversion is unavailable in this browser.",
    timeout: "Conversion exceeded the three-second time limit.",
    cancelled: "Conversion cancelled.",
    protocol: "Could not complete the conversion.",
};

const EXTRACTION_OPTIONS = [
    ["preserveLineBreaks", "Preserve line breaks"],
    ["collapseWhitespace", "Collapse spaces and tabs"],
    ["includeMetadata", "Include page title and meta description"],
    ["includeLinkDestinations", "Include hyperlink destinations"],
    ["includeImageAltText", "Include image alternative text"],
] as const;
const GENERATION_OPTIONS = [
    ["paragraphs", "Generate paragraph elements"],
    ["linkify", "Convert HTTP/HTTPS URLs into hyperlinks"],
    ["fullDocument", "Generate a complete HTML document"],
] as const;

export function HtmlTextExtractorTool({ toolId }: ToolComponentProp): ReactElement {
    const measurement = useToolMeasurement(toolId, SLUG);
    const inputId = "html-input";
    const outputId = "text-output";
    const directionId = useId();
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const outputRef = useRef<HTMLTextAreaElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const revision = useRef(0);
    const active = useRef<ReturnType<typeof startTextHtmlOperation> | null>(null);
    const [direction, setDirection] = useState<TextHtmlDirection>("html-to-text");
    const [extract, setExtract] = useState<HtmlToTextOptions>(DEFAULT_HTML_TO_TEXT_OPTIONS);
    const [generate, setGenerate] = useState<TextToHtmlOptions>(DEFAULT_TEXT_TO_HTML_OPTIONS);
    const [input, setInput] = useState("");
    const [output, setOutput] = useState("");
    const [running, setRunning] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const clipboard = useClipboardResult({ toolId, slug: SLUG, boundary: "HtmlTextExtractorTool.copy" });
    const { invalidate: invalidateCopy, copy: copyText } = clipboard;
    // The copy outcome shares the tool's alert and status regions; any later message invalidates it first.
    const shownError = clipboard.status.kind === "failed" ? "Failed to copy to clipboard." : error;
    const shownNotice = clipboard.status.kind === "copied" ? "Result copied." : notice;
    const extracting = direction === "html-to-text";

    useEffect(() => () => {
        revision.current++;
        active.current?.cancel();
        active.current = null;
    }, []);

    function invalidate() {
        revision.current++;
        invalidateCopy();
        active.current?.cancel();
        active.current = null;
        setRunning(false);
        setOutput("");
        setError("");
        setNotice("");
        return revision.current;
    }

    async function convert() {
        measurement.interact();
        const current = invalidate();
        if (!input.trim()) {
            setError(extracting ? "Enter HTML to extract text." : "Enter plain text to convert.");
            return;
        }
        const admitted = !validateTextHtmlInput(input);
        if (admitted) measurement.attempt();
        const operation = startTextHtmlOperation(extracting
            ? { direction, source: input, options: extract }
            : { direction, source: input, options: generate });
        active.current = operation;
        setRunning(true);
        setNotice("Converting…");
        try {
            const result = await operation.promise;
            if (current !== revision.current) return;
            setOutput(result);
            setNotice(extracting && result.length === 0 ? "No readable text was found in this HTML." : "Conversion complete.");
            if (admitted) measurement.succeed();
        } catch (failure) {
            if (current !== revision.current) return;
            if (admitted && !(failure instanceof DOMException && failure.name === "AbortError")) measurement.fail();
            const code = failure instanceof Error && "category" in failure ? failure.category : null;
            setError(typeof code === "string" && Object.hasOwn(ERROR_MESSAGE, code)
                ? ERROR_MESSAGE[code as TextHtmlErrorCode] : ERROR_MESSAGE.protocol);
            setNotice("");
        } finally {
            if (current === revision.current) {
                active.current = null;
                setRunning(false);
            }
        }
    }

    async function importFile(file: File | undefined) {
        if (!file) return;
        const current = invalidate();
        const extension = extracting ? /\.html?$/i : /\.txt$/i;
        if (!extension.test(file.name)) {
            setError(extracting ? "Choose an .html or .htm file." : "Choose a .txt file.");
            return;
        }
        if (file.size > TEXT_HTML_MAX_INPUT_BYTES) {
            setError("The selected file exceeds the 128 KiB limit.");
            return;
        }
        let bytes: ArrayBuffer;
        try {
            bytes = await file.arrayBuffer();
        } catch {
            if (current === revision.current) setError("Could not read the selected file.");
            return;
        }
        if (current !== revision.current) return;
        if (bytes.byteLength > TEXT_HTML_MAX_INPUT_BYTES) {
            setError("The selected file exceeds the 128 KiB limit.");
            return;
        }
        try {
            setInput(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes));
            setNotice("File imported.");
        } catch {
            setError("The selected file is not valid UTF-8.");
        }
    }

    function copy() {
        if (!output || !outputRef.current) return;
        setError("");
        setNotice("");
        void copyText("result", outputRef.current.value);
    }

    function download() {
        if (!output || !outputRef.current) return;
        invalidateCopy();
        setError("");
        setNotice("");
        let url: string | undefined;
        const anchor = document.createElement("a");
        try {
            const blob = new Blob([outputRef.current.value], { type: extracting ? "text/plain;charset=utf-8" : "text/html;charset=utf-8" });
            url = URL.createObjectURL(blob);
            anchor.href = url;
            anchor.download = extracting ? "extracted-text.txt" : "converted.html";
            document.body.append(anchor);
            anchor.click();
            measurement.download();
            setNotice("Download requested.");
        } catch {
            setError("Could not download the result.");
        } finally {
            anchor.remove();
            // Allow the browser to start the explicit download before releasing its URL.
            const created = url;
            if (created) setTimeout(() => URL.revokeObjectURL(created), 1_000);
        }
    }

    return (
        <ToolSurface kind="work" aria-label="Text / HTML Converter">
            <div className="space-y-1">
                <label className="block text-sm font-medium" htmlFor={directionId}>Conversion direction</label>
                <select id={directionId} className="tool-control" value={direction} onChange={event => {
                    measurement.interact();
                    invalidate();
                    setDirection(event.target.value === "text-to-html" ? "text-to-html" : "html-to-text");
                }}>
                    <option value="html-to-text">HTML → Text</option>
                    <option value="text-to-html">Text → HTML</option>
                </select>
            </div>
            <p className="text-sm">{extracting
                ? "Extracts readable text from HTML structure. CSS-based visibility and exact browser-rendered formatting are not reproduced."
                : "Converts plain text into escaped HTML source. Original HTML formatting cannot be reconstructed from extracted plain text."}</p>
            <p className="text-sm">Processing and file handling happen locally in your browser. Results are displayed as source text, not as a live preview.</p>
            <fieldset className="min-w-0">
                <legend className="text-sm font-medium">Conversion options</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                    {extracting ? EXTRACTION_OPTIONS.map(([key, label]) => (
                        <label key={key} className="flex items-start gap-2 text-sm">
                            <input type="checkbox" checked={extract[key]} onChange={event => {
                                measurement.interact();
                                invalidate();
                                setExtract({ ...extract, [key]: event.target.checked });
                            }} />
                            {label}
                        </label>
                    )) : GENERATION_OPTIONS.map(([key, label]) => (
                        <label key={key} className="flex items-start gap-2 text-sm">
                            <input type="checkbox" checked={generate[key]} onChange={event => {
                                measurement.interact();
                                invalidate();
                                setGenerate({ ...generate, [key]: event.target.checked });
                            }} />
                            {label}
                        </label>
                    ))}
                </div>
            </fieldset>
            <div className="grid min-w-0 gap-4 md:grid-cols-2">
                <div className="min-w-0 space-y-1">
                    <label htmlFor={inputId} className="block text-sm font-medium">{extracting ? "HTML input" : "Plain text input"}</label>
                    <textarea id={inputId} ref={inputRef} rows={8} value={input} className="tool-control min-w-0 max-w-full font-mono"
                        onChange={event => { measurement.interact(); invalidate(); setInput(event.target.value); }} />
                </div>
                <div className="min-w-0 space-y-1">
                    <label htmlFor={outputId} className="block text-sm font-medium">{extracting ? "Plain text output" : "HTML output"}</label>
                    <textarea id={outputId} ref={outputRef} rows={8} value={output} readOnly className="tool-control min-w-0 max-w-full font-mono" />
                </div>
            </div>
            <input ref={fileRef} aria-label="Source file" type="file" hidden accept={extracting ? ".html,.htm" : ".txt"}
                onChange={event => {
                    measurement.interact();
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    void importFile(file);
                }} />
            <div className="flex flex-wrap gap-2">
                <button type="button" className="tool-action-primary" onClick={convert}>{extracting ? "Extract text" : "Convert to HTML"}</button>
                <button type="button" className="tool-action-secondary" onClick={() => fileRef.current?.click()}>Import file</button>
                <button type="button" className="tool-action-secondary" disabled={!output} onClick={copy}>Copy result</button>
                <button type="button" className="tool-action-secondary" disabled={!output} onClick={download}>Download result</button>
                <button type="button" className="tool-action-secondary" disabled={!running} onClick={() => {
                    invalidate();
                    setNotice(ERROR_MESSAGE.cancelled);
                }}>Cancel</button>
                <button type="button" className="tool-action-secondary" onClick={() => {
                    invalidate();
                    setInput("");
                    setExtract(DEFAULT_HTML_TO_TEXT_OPTIONS);
                    setGenerate(DEFAULT_TEXT_TO_HTML_OPTIONS);
                    inputRef.current?.focus();
                }}>Reset</button>
            </div>
            <div role="alert" className={shownError ? "tool-feedback text-sm" : undefined} data-tone={shownError ? "error" : undefined}>{shownError}</div>
            <div role="status" className="text-sm">{shownNotice}</div>
        </ToolSurface>
    );
}
