"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent, type ReactElement } from "react";
import { ImageSourcePanel } from "@/component/tool/image/ImageSourcePanel";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { useClipboardResult } from "@/component/tool/useClipboardResult";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import type { ToolComponentProp } from "../type";
import { IMAGE_FILE_ENCODING, formatImageFileBytes } from "./imageFile";
import type { OcrFailureCode, OcrPhase, OcrPreparation, OcrProgress, OcrResult } from "./imageOcr";
import { inspectOcrSource, startOcrOperation, type OcrExecution, type OcrSource } from "./imageOcr.client";

const PHASE_LABEL: Readonly<Record<OcrPhase, string>> = {
    "loading tesseract core": "Loading text engine",
    "initializing tesseract": "Preparing text engine",
    "loading language traineddata": "Loading English language data",
    "initializing api": "Initializing English text engine",
    "recognizing text": "Recognizing text",
};

const ERROR: Readonly<Record<OcrFailureCode, string>> = {
    empty: "Choose a nonempty image up to 25 MiB.",
    "byte-limit": "Choose a nonempty image up to 25 MiB.",
    signature: "Choose a JPEG, PNG or WebP the browser can open.",
    decode: "Choose a JPEG, PNG or WebP the browser can open.",
    "invalid-dimensions": "Choose an image up to 30 megapixels.",
    "pixel-limit": "Choose an image up to 30 megapixels.",
    preprocess: "The image could not be prepared. Try a smaller image.",
    "unsupported-environment": "OCR could not start in this browser. Reload or try a supported browser.",
    "asset-config": "OCR could not start in this browser. Reload or try a supported browser.",
    "worker-startup": "OCR could not start in this browser. Reload or try a supported browser.",
    "core-asset": "The text engine could not load. Check your connection and retry.",
    "language-asset": "English language data could not load. Check your connection and retry.",
    initialization: "The English text engine could not initialize. Reload and retry.",
    engine: "Text recognition failed. Try a different image or retry.",
    protocol: "The text engine returned an invalid reply. Reload and retry.",
    "result-invalid": "The text engine returned an invalid reply. Reload and retry.",
    "initialization-timeout": "OCR setup did not finish. Reload or try again.",
    "recognition-timeout": "Text recognition took too long. Try a smaller image.",
};

interface OcrSelection {
    file: File;
    generation: number;
}

interface ActiveOcrAttempt {
    generation: number;
    execution?: OcrExecution;
}

interface OcrActivity {
    label: string;
    phase?: OcrPhase;
    fraction?: number;
}

const SLUG = "image-to-text";

export function ImageOcrTool({ toolId }: ToolComponentProp): ReactElement {
    const measurement = useToolMeasurement(toolId, "image-to-text");
    const sourceTitle = useId();
    const progressLabel = useId();
    const input = useRef<HTMLInputElement>(null);
    const mounted = useRef(false);
    const selectionGeneration = useRef({ value: 0 });
    const attemptGeneration = useRef({ value: 0 });
    const inspection = useRef<AbortController | null>(null);
    const queued = useRef<OcrSelection | null>(null);
    const active = useRef<ActiveOcrAttempt | null>(null);
    const physicalGate = useRef<object | null>(null);
    const resultUrl = useRef<string | null>(null);
    const [source, setSource] = useState<OcrSource | null>(null);
    const [selecting, setSelecting] = useState(false);
    const [waiting, setWaiting] = useState(false);
    const [activity, setActivity] = useState<OcrActivity | null>(null);
    const [preparation, setPreparation] = useState<OcrPreparation | null>(null);
    const [result, setResult] = useState<OcrResult | null>(null);
    const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
    const [error, setError] = useState<OcrFailureCode | null>(null);
    const clipboard = useClipboardResult({ toolId, slug: SLUG, boundary: "ImageOcrTool.handleCopy" });

    useEffect(() => {
        mounted.current = true;
        const selection = selectionGeneration.current;
        const attempt = attemptGeneration.current;
        return () => {
            mounted.current = false;
            selection.value++;
            attempt.value++;
            inspection.current?.abort();
            queued.current = null;
            const execution = active.current?.execution;
            active.current = null;
            execution?.cancel();
            const url = resultUrl.current;
            resultUrl.current = null;
            if (url) URL.revokeObjectURL(url);
        };
    }, []);

    function clearResult() {
        clipboard.invalidate();
        const url = resultUrl.current;
        resultUrl.current = null;
        if (url) URL.revokeObjectURL(url);
        setDownloadUrl(null);
        setResult(null);
    }

    function stopAttempt() {
        attemptGeneration.current.value++;
        const execution = active.current?.execution;
        active.current = null;
        execution?.cancel();
        setActivity(null);
        setPreparation(null);
    }

    function releaseGate(owner: object) {
        if (physicalGate.current !== owner) return;
        physicalGate.current = null;
        if (!mounted.current) return;
        setWaiting(false);
        const next = queued.current;
        queued.current = null;
        if (next) void readSelection(next);
    }

    async function readSelection(selection: OcrSelection) {
        const controller = new AbortController();
        inspection.current = controller;
        physicalGate.current = controller;
        try {
            const outcome = await inspectOcrSource(selection.file, controller.signal);
            if (!mounted.current || selectionGeneration.current.value !== selection.generation) return;
            if (outcome.kind === "ready") setSource(outcome.source);
            if (outcome.kind === "failed") setError(outcome.code);
        } catch {
            if (mounted.current && selectionGeneration.current.value === selection.generation) setError("decode");
        } finally {
            if (mounted.current && selectionGeneration.current.value === selection.generation) setSelecting(false);
            if (inspection.current === controller) inspection.current = null;
            releaseGate(controller);
        }
    }

    function choose(event: ChangeEvent<HTMLInputElement>) {
        const file = event.currentTarget.files?.[0];
        if (!file) return;
        event.currentTarget.value = "";
        const generation = ++selectionGeneration.current.value;
        stopAttempt();
        inspection.current?.abort();
        clearResult();
        setSource(null);
        setError(null);
        setSelecting(true);
        const selection = { file, generation };
        if (physicalGate.current) {
            queued.current = selection;
            setWaiting(true);
        } else {
            void readSelection(selection);
        }
    }

    function reset() {
        selectionGeneration.current.value++;
        inspection.current?.abort();
        queued.current = null;
        stopAttempt();
        clearResult();
        setSource(null);
        setError(null);
        setSelecting(false);
        setWaiting(physicalGate.current !== null);
        if (input.current) input.current.value = "";
    }

    function cancel() {
        stopAttempt();
        clearResult();
        setError(null);
        setWaiting(physicalGate.current !== null);
    }

    async function recognize() {
        if (!mounted.current || !source || active.current || physicalGate.current) return;
        measurement.attempt();
        const attempt: ActiveOcrAttempt = { generation: ++attemptGeneration.current.value };
        active.current = attempt;
        physicalGate.current = attempt;
        clearResult();
        setError(null);
        setPreparation(null);
        setActivity({ label: "Preparing image" });
        const current = () => mounted.current && attemptGeneration.current.value === attempt.generation && active.current === attempt;

        function showProgress({ phase, fraction }: OcrProgress) {
            if (!current() || !Object.hasOwn(PHASE_LABEL, phase) || !Number.isFinite(fraction) || fraction < 0 || fraction > 1) return;
            setActivity({ label: PHASE_LABEL[phase], phase, fraction });
        }

        try {
            const execution = startOcrOperation({
                source,
                onPreparation: value => { if (current()) setPreparation(value); },
                onPhase: phase => {
                    if (current() && Object.hasOwn(PHASE_LABEL, phase)) setActivity({ label: PHASE_LABEL[phase], phase });
                },
                onProgress: showProgress,
            });
            attempt.execution = execution;
            void execution.released.then(() => releaseGate(attempt));
            const outcome = await execution.promise;
            if (!current()) return;
            if (outcome.kind === "failed") {
                measurement.fail();
                setError(outcome.code);
                setWaiting(physicalGate.current === attempt);
            }
            if (outcome.kind !== "success") return;

            setPreparation(outcome.preparation);
            clipboard.invalidate();
            setResult(outcome.result);
            if (outcome.result.kind === "text") {
                try {
                    const blob = new Blob([outcome.result.text], { type: "text/plain;charset=utf-8" });
                    const url = URL.createObjectURL(blob);
                    resultUrl.current = url;
                    setDownloadUrl(url);
                } catch {
                    setDownloadUrl(null);
                }
            }
            measurement.succeed();
        } catch {
            if (current()) {
                measurement.fail();
                setError("engine");
            }
            if (!attempt.execution) releaseGate(attempt);
        } finally {
            if (current()) {
                active.current = null;
                setActivity(null);
            }
        }
    }

    const sourceDetails = source && {
        name: source.file.name,
        width: source.width,
        height: source.height,
        formattedBytes: formatImageFileBytes(source.file.size),
        formatLabel: IMAGE_FILE_ENCODING[source.format].label,
        previewUrl: "",
    };
    const text = result?.kind === "text" ? result.text : null;
    const errorText = error && Object.hasOwn(ERROR, error) ? ERROR[error] : ERROR.engine;

    return <div onChangeCapture={measurement.interact} className="min-w-0 space-y-4">
        <p className="text-sm text-text-muted">Recognize printed English text with automatic rotation. Your image stays in your browser.</p>
        <ImageSourcePanel titleId={sourceTitle} inputRef={input} onChange={choose} selecting={selecting && !waiting}
            source={sourceDetails} showPreview={false} />
        <ToolSurface kind="work" title="Text recognition">
            <div className="flex flex-wrap gap-2">
                <button type="button" className="tool-action-primary" disabled={!source || activity !== null || waiting}
                    onClick={() => void recognize()}>Recognize text</button>
                {activity && <button type="button" className="tool-action-secondary" onClick={cancel}>Cancel</button>}
                <button type="button" className="tool-action-secondary" onClick={reset}>Reset</button>
            </div>
            {waiting && <p role="status">Waiting for image cleanup. You can reset or reload if cleanup stalls.</p>}
            {activity && <div className="space-y-1">
                <p id={progressLabel} role="status">{activity.label}…</p>
                <progress aria-labelledby={progressLabel} max={1} value={activity.fraction} />
            </div>}
            {preparation?.reduced && <p className="text-sm text-text-muted">
                Reduced from {preparation.source.width} × {preparation.source.height} px to {preparation.target.width} × {preparation.target.height} px for recognition.
            </p>}
        </ToolSurface>
        {error && <ToolSurface kind="feedback" tone="error" role="alert">{errorText}</ToolSurface>}
        {result?.kind === "no-text" && <ToolSurface kind="feedback" role="status">
            No text found. Try a clearer image with printed English text.
        </ToolSurface>}
        {text !== null && <ToolSurface kind="result" title="Recognized text">
            <pre className="whitespace-pre-wrap break-words font-mono text-sm">{text}</pre>
            <div className="flex flex-wrap gap-2">
                <button type="button" className="tool-action-primary" onClick={() => void clipboard.copy("result", text)}>Copy</button>
                {downloadUrl && <a className="tool-action-secondary" href={downloadUrl} download="recognized-text.txt" onClick={event => { if (!event.defaultPrevented && resultUrl.current === downloadUrl) measurement.download(); }}>Download TXT</a>}
            </div>
            {!downloadUrl && <p role="status">Download unavailable. Use Copy to keep your text.</p>}
            {clipboard.status.kind === "copied" && <p role="status">Copied.</p>}
            {clipboard.status.kind === "failed" && <p role="status">Copy did not work. Download the text or select it manually.</p>}
        </ToolSurface>}
    </div>;
}
