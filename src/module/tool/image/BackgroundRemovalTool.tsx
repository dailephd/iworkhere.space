"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type ChangeEvent } from "react";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import type { ToolComponentProp } from "../type";
import { IMAGE_FILE_ENCODING, formatImageFileBytes, imageFileBasename } from "./imageFile";
import { BACKGROUND_REMOVAL_ENVELOPE } from "./backgroundRemoval";
import {
    getBackgroundRemovalCapacity, getBackgroundRemovalServerCapacity, inspectBackgroundRemovalSource, startBackgroundRemoval,
    subscribeBackgroundRemovalCapacity, type BackgroundRemovalOperation, type BackgroundRemovalSelection,
} from "./backgroundRemoval.client";
import type { BackgroundRemovalErrorCode, BackgroundRemovalPhase } from "./backgroundRemoval.workerType";

const RELOAD_MESSAGE = "Processing was stopped. Reload this page before trying again.";
const PHASE_LABEL: Record<BackgroundRemovalPhase, string> = {
    decode: "Decoding image…", initialize: "Loading background removal…",
    infer: "Removing background…", encode: "Creating PNG…",
};
const LIMIT_ERROR = "Choose a non-empty JPEG, PNG or WebP within the file limit.";
const DIMENSION_ERROR = "This image could not be decoded within the size limits. Try a smaller supported image.";
const RASTER_ERROR = "The image pixels couldn’t be read. Try a smaller image or another supported browser.";
const STARTUP_ERROR = "Background removal couldn’t start in this browser. Reload and try again, or use a supported browser.";
const ASSET_ERROR = "Required processing files couldn’t load. Reload and try again.";
const SESSION_ERROR = "The processing engine couldn’t be initialized. Reload and try again.";
const INFERENCE_ERROR = "This image couldn’t be processed. Try it again or choose another image.";
const PNG_ERROR = "A valid PNG couldn’t be created within the output limit. Try a smaller image.";
const ERROR_MESSAGE: Record<BackgroundRemovalErrorCode, string> = {
    empty: LIMIT_ERROR, "source-limit": LIMIT_ERROR,
    format: "This file couldn’t be read as a still JPEG, PNG or WebP. Choose a supported image.",
    decode: DIMENSION_ERROR, dimension: DIMENSION_ERROR, canvas: RASTER_ERROR, "source-alpha": RASTER_ERROR,
    "worker-startup": STARTUP_ERROR, "unsupported-runtime": STARTUP_ERROR, "runtime-load": STARTUP_ERROR,
    "model-fetch": ASSET_ERROR, "model-integrity": ASSET_ERROR, "model-interface": SESSION_ERROR, initialize: SESSION_ERROR,
    infer: INFERENCE_ERROR, "mask-invalid": INFERENCE_ERROR, encode: PNG_ERROR, "output-limit": PNG_ERROR, "output-invalid": PNG_ERROR,
    "worker-runtime": RELOAD_MESSAGE, cleanup: RELOAD_MESSAGE, protocol: RELOAD_MESSAGE, deadline: RELOAD_MESSAGE,
    "verification-deadline": "The output check timed out. Try again with a smaller image.",
    busy: "Finishing the previous operation…",
};

interface SelectionAttempt { file: File; generation: number }
interface InspectionOwner { controller: AbortController; timer: ReturnType<typeof setTimeout> }
interface SourceView { selection: BackgroundRemovalSelection; url: string }
interface OutputView { name: string; url: string }

export function BackgroundRemovalTool({ toolId }: ToolComponentProp) {
    const measurement = useToolMeasurement(toolId, "background-remover");
    const fieldId = useId();
    const hintId = useId();
    const progressId = useId();
    const input = useRef<HTMLInputElement>(null);
    const mounted = useRef(false);
    const generation = useRef(0);
    const inspection = useRef<InspectionOwner | null>(null);
    const pending = useRef<SelectionAttempt | null>(null);
    const attempt = useRef<BackgroundRemovalOperation | null>(null);
    const supervised = useRef<BackgroundRemovalOperation | null>(null);
    const sourceUrl = useRef<string | null>(null);
    const outputUrl = useRef<string | null>(null);
    const [source, setSource] = useState<SourceView | null>(null);
    const [output, setOutput] = useState<OutputView | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [selecting, setSelecting] = useState(false);
    const [noObject, setNoObject] = useState(false);
    const [progress, setProgress] = useState<string | null>(null);
    const capacity = useSyncExternalStore(subscribeBackgroundRemovalCapacity, getBackgroundRemovalCapacity, getBackgroundRemovalServerCapacity);

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            pending.current = null;
            if (inspection.current) {
                clearTimeout(inspection.current.timer);
                inspection.current.controller.abort();
            }
            supervised.current?.dispose();
            supervised.current = null;
            attempt.current = null;
            if (sourceUrl.current !== null) URL.revokeObjectURL(sourceUrl.current);
            if (outputUrl.current !== null) URL.revokeObjectURL(outputUrl.current);
            sourceUrl.current = null;
            outputUrl.current = null;
        };
    }, []);

    function clearOutput() {
        if (outputUrl.current !== null) URL.revokeObjectURL(outputUrl.current);
        outputUrl.current = null;
        setOutput(null);
        setNoObject(false);
    }

    function cancel() {
        const old = attempt.current;
        attempt.current = null;
        old?.cancel();
        setProgress(null);
        clearOutput();
    }

    function invalidateSelection() {
        generation.current++;
        if (inspection.current) {
            clearTimeout(inspection.current.timer);
            inspection.current.controller.abort();
        }
        pending.current = null;
        cancel();
        if (sourceUrl.current !== null) URL.revokeObjectURL(sourceUrl.current);
        sourceUrl.current = null;
        setSource(null);
        setError(null);
        setSelecting(false);
    }

    async function inspect(next: SelectionAttempt) {
        const controller = new AbortController();
        const current = () => mounted.current && generation.current === next.generation;
        const timer = setTimeout(() => {
            controller.abort();
            if (current()) {
                setSelecting(false);
                setError(DIMENSION_ERROR);
            }
        }, BACKGROUND_REMOVAL_ENVELOPE.deadlineMs);
        const owner = { controller, timer };
        inspection.current = owner;
        try {
            const outcome = await inspectBackgroundRemovalSource(next.file, BACKGROUND_REMOVAL_ENVELOPE, controller.signal);
            if (!current() || controller.signal.aborted || outcome.kind === "cancelled") return;
            if (outcome.kind === "failure") {
                setError(ERROR_MESSAGE[outcome.code]);
                return;
            }
            try {
                const url = URL.createObjectURL(outcome.source.file);
                sourceUrl.current = url;
                setSource({ selection: outcome.source, url });
            } catch {
                setError("The preview couldn’t be opened. Reload and try again.");
            }
        } catch {
            if (current() && !controller.signal.aborted) setError(DIMENSION_ERROR);
        } finally {
            clearTimeout(timer);
            if (inspection.current === owner) inspection.current = null;
            if (current()) setSelecting(false);
            const replacement = pending.current;
            pending.current = null;
            if (replacement && mounted.current && replacement.generation === generation.current) void inspect(replacement);
        }
    }

    function choose(event: ChangeEvent<HTMLInputElement>) {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        invalidateSelection();
        if (!file) return;
        setSelecting(true);
        const next = { file, generation: generation.current };
        if (inspection.current) pending.current = next;
        else void inspect(next);
    }

    function reset() {
        invalidateSelection();
        if (input.current) input.current.value = "";
    }

    async function removeBackground() {
        if (!source || !mounted.current || attempt.current || getBackgroundRemovalCapacity() !== "available") return;
        clearOutput();
        setError(null);
        setProgress("Starting background removal…");
        const currentGeneration = generation.current;
        measurement.attempt();
        const operation = startBackgroundRemoval(source.selection, phase => {
            if (mounted.current && generation.current === currentGeneration && attempt.current === operation) setProgress(PHASE_LABEL[phase]);
        });
        attempt.current = operation;
        supervised.current = operation;
        void operation.capacity.then(() => {
            if (supervised.current === operation) supervised.current = null;
        });
        const result = await operation.result;
        if (!mounted.current || generation.current !== currentGeneration || attempt.current !== operation) return;
        attempt.current = null;
        setProgress(null);
        if (result.kind === "cancelled") return;
        if (result.kind === "failure") {
            measurement.fail();
            setError(ERROR_MESSAGE[result.code]);
            return;
        }
        if (result.kind === "no-object") {
            setNoObject(true);
            return;
        }
        try {
            const url = URL.createObjectURL(result.png);
            outputUrl.current = url;
            setOutput({ name: imageFileBasename(source.selection.file.name) + "-background-removed.png", url });
        } catch {
            measurement.fail();
            setError("The preview couldn’t be opened. Reload and try again.");
            return;
        }
        measurement.succeed();
    }

    const visibleError = capacity === "reload-required" ? RELOAD_MESSAGE : error;
    return <div onChangeCapture={measurement.interact} className="min-w-0 space-y-4">
        <p className="text-sm text-text-muted">
            Isolate the main subject and download a transparent PNG at the source dimensions. Fine detail such as hair may be lost, and edges may look soft.
        </p>
        <p className="text-sm text-text-muted"><a className="rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus-ring)]" href="/licenses/u2netp/NOTICE.txt">U2NETP and ONNX Runtime notices</a></p>
        <ToolSurface kind="work" title="Source image">
            <label htmlFor={fieldId} className="block">Choose image</label>
            <input id={fieldId} ref={input} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                aria-describedby={hintId} onChange={choose} className="tool-file-input text-sm" />
            <p id={hintId} className="text-sm text-text-muted">Still JPEG, PNG or WebP. Up to 25 MiB, 12 megapixels, and 8,192 pixels per side.</p>
            {selecting && <p role="status">Checking image…</p>}
            {source && <ToolSurface kind="preview" title="Source preview">
                <p className="break-words">{source.selection.file.name}</p>
                <p className="text-sm text-text-muted">
                    {IMAGE_FILE_ENCODING[source.selection.format].label} · {formatImageFileBytes(source.selection.file.size)}
                    {" · "}{source.selection.dimension.width} × {source.selection.dimension.height} px
                </p>
                {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
                <img src={source.url} alt="Source image preview" className="max-h-80 max-w-full object-contain" />
            </ToolSurface>}
        </ToolSurface>
        <ToolSurface kind="work" title="Background removal">
            <div className="flex flex-wrap gap-2">
                <button type="button" className="tool-action-primary" disabled={!source || capacity !== "available" || progress !== null}
                    onClick={() => void removeBackground()}>Remove background</button>
                {progress !== null && <button type="button" className="tool-action-secondary" onClick={cancel}>Cancel</button>}
                <button type="button" className="tool-action-secondary" onClick={reset}>Reset</button>
            </div>
            {progress !== null && <div>
                <p id={progressId} role="status">{progress}</p>
                <progress aria-labelledby={progressId} />
            </div>}
            {capacity === "draining" && <p role="status">Finishing the previous operation…</p>}
        </ToolSurface>
        {visibleError && <ToolSurface kind="feedback" tone="error" role="alert">{visibleError}</ToolSurface>}
        {noObject && <ToolSurface kind="feedback" role="status">
            No clear subject was found. Try a photo with a distinct foreground.
        </ToolSurface>}
        {output && <ToolSurface kind="result" title="Transparent PNG">
            {/* eslint-disable-next-line @next/next/no-img-element -- local object URL */}
            <img src={output.url} alt="Image with background removed" className="max-h-80 max-w-full object-contain" />
            <a className="tool-action-secondary" href={output.url} download={output.name} onClick={event => { if (!event.defaultPrevented && outputUrl.current === output.url) measurement.download(); }}>Download PNG</a>
        </ToolSurface>}
    </div>;
}
