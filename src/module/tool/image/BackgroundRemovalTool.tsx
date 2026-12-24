"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent } from "react";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { BackgroundMaskEditor } from "@/component/tool/image/BackgroundMaskEditor";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import type { ToolComponentProp } from "../type";
import { IMAGE_FILE_ENCODING, formatImageFileBytes, imageFileBasename } from "./imageFile";
import { BACKGROUND_REMOVAL_ENVELOPE } from "./backgroundRemoval";
import {
    getBackgroundRemovalCapacity, getBackgroundRemovalServerCapacity, inspectBackgroundRemovalSource, startBackgroundRemoval,
    subscribeBackgroundRemovalCapacity, type BackgroundRemovalOperation, type BackgroundRemovalSelection,
} from "./backgroundRemoval.client";
import type { BackgroundRemovalErrorCode, BackgroundRemovalPhase } from "./backgroundRemoval.workerType";
import { applyMaskStroke, featherMaskWithSignal, mapMaskPoint, MASK_HISTORY_BYTES, maskPatchBytes, undoMaskPatch,
    type MaskBrush, type MaskPatch, type MaskSession } from "./imageMask";
import type { CutoutSource } from "./backgroundRemovalBatch.client";
import type { CutoutBackground, CutoutExportOptions } from "./imageComposition.client";
import type { ImageBatchOutcome, ImageBatchItemState } from "./imageBatch.client";
import type { VerifiedArtifact } from "./imageOutputVerification.client";
import type { ImageResult } from "./imageFormatCapabilities";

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
    const [advanced, setAdvanced] = useState(false);
    return advanced
        ? <AdvancedBackgroundRemoval toolId={toolId} switchMode={() => setAdvanced(false)} />
        : <BasicBackgroundRemoval toolId={toolId} switchMode={() => setAdvanced(true)} />;
}

interface BackgroundMode { toolId: ToolComponentProp["toolId"]; switchMode: () => void }

function BasicBackgroundRemoval({ toolId, switchMode }: BackgroundMode) {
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
            The PNG keeps the original image dimensions. Fine detail such as hair may be lost, and edges may look soft.
        </p>
        <p className="text-sm text-text-muted"><a className="rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus-ring)]" href="/licenses/u2netp/NOTICE.txt">U2NETP and ONNX Runtime notices</a></p>
        <button type="button" className="tool-action-secondary" disabled={selecting || capacity === "active" || capacity === "draining"}
            onClick={switchMode}>Advanced editor</button>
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

type MaskView = "Original" | "Mask" | "Cutout" | "Overlay";
type AdvancedJob = "infer" | "export" | "batch" | "zip";
const SOURCE_ACCEPT = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";
const DEFAULT_OPTIONS: CutoutExportOptions = { background: { kind: "transparent" }, framing: { kind: "source" } };
interface Download { artifact: VerifiedArtifact; url: string }
interface PausedCutout {
    source: CutoutSource;
    finish: (outcome: ImageResult<VerifiedArtifact>) => void;
    exportCurrent: () => Promise<ImageResult<VerifiedArtifact>>;
}

function makeMaskPreview(session: MaskSession, view: MaskView) {
    const scale = Math.min(1, 1024 / Math.max(session.width, session.height));
    const width = Math.max(1, Math.round(session.width * scale));
    const height = Math.max(1, Math.round(session.height * scale));
    const preview = new ImageData(width, height);
    for (let y = 0; y < height; y++) {
        const sy = Math.floor((y + 0.5) * session.height / height) * session.width;
        for (let x = 0; x < width; x++) {
            const pixel = sy + Math.floor((x + 0.5) * session.width / width);
            const read = pixel * 4;
            const write = (y * width + x) * 4;
            const mask = session.current[pixel];
            const checker = ((x >> 3) + (y >> 3)) % 2 ? 190 : 240;
            const alpha = session.sourceRgba[read + 3] / 255 * (view === "Cutout" ? mask / 255 : 1);
            const overlay = view === "Overlay" ? (1 - mask / 255) * 0.6 : 0;
            for (let channel = 0; channel < 3; channel++) {
                const original = Math.round(session.sourceRgba[read + channel] * alpha + checker * (1 - alpha));
                preview.data[write + channel] = view === "Mask" ? mask : Math.round(original * (1 - overlay) + (channel === 0 ? 255 : 0) * overlay);
            }
            preview.data[write + 3] = 255;
        }
    }
    return preview;
}

function advancedMessage(code: string) {
    if (code === "no-object") return "No clear subject was found. Try a photo with a distinct foreground.";
    if (code === "resource-limit") return "The source, frame, or retained output exceeds a processing limit. Choose fewer or smaller images.";
    if (code === "unsupported-format" || code === "invalid-source") return "Choose a supported, non-empty JPEG, PNG or WebP.";
    if (code === "runtime-unavailable") return "Background processing could not start or finish. Reload and try again.";
    return "This operation could not finish. Check the image and settings, then try again.";
}

function parseBackgroundColor(value: string): [number, number, number] {
    return [Number.parseInt(value.slice(1, 3), 16), Number.parseInt(value.slice(3, 5), 16), Number.parseInt(value.slice(5, 7), 16)];
}

function CutoutOutputPreview({ artifact }: { artifact: VerifiedArtifact }) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const [failed, setFailed] = useState(false);
    const dimensions = artifact.facts.kind === "still-raster" ? artifact.facts.dimensions : undefined;
    useEffect(() => {
        if (!dimensions) return;
        let current = true;
        const scale = Math.min(1, 1024 / Math.max(dimensions.width, dimensions.height));
        const width = Math.max(1, Math.round(dimensions.width * scale));
        const height = Math.max(1, Math.round(dimensions.height * scale));
        void createImageBitmap(artifact.blob, { resizeWidth: width, resizeHeight: height }).then(bitmap => {
            try {
                const node = canvas.current;
                if (!current || !node) return;
                node.width = width;
                node.height = height;
                const context = node.getContext("2d");
                if (context) context.drawImage(bitmap, 0, 0);
                else setFailed(true);
            } finally { bitmap.close(); }
        }).catch(() => { if (current) setFailed(true); });
        return () => { current = false; };
    }, [artifact.blob, dimensions]);
    return failed ? <p role="alert">Could not open the preview. You can still download the verified PNG.</p>
        : <canvas ref={canvas} role="img" aria-label="Verified composition preview" className="block h-auto max-w-full" />;
}

function AdvancedBackgroundRemoval({ toolId, switchMode }: BackgroundMode) {
    const measurement = useToolMeasurement(toolId, "background-remover");
    const capacity = useSyncExternalStore(subscribeBackgroundRemovalCapacity, getBackgroundRemovalCapacity, getBackgroundRemovalServerCapacity);
    const [batch, setBatch] = useState(false);
    const [pause, setPause] = useState(false);
    const [sources, setSources] = useState<CutoutSource[]>([]);
    const [session, setSession] = useState<MaskSession>();
    const [revision, setRevision] = useState(0);
    const [canUndo, setCanUndo] = useState(false);
    const [view, setView] = useState<MaskView>("Cutout");
    const [zoom, setZoom] = useState(1);
    const [brush, setBrush] = useState<MaskBrush>({ mode: "erase", radius: 20, softness: 0 });
    const [feather, setFeather] = useState(1);
    const [options, setOptions] = useState<CutoutExportOptions>(DEFAULT_OPTIONS);
    const [backgroundKind, setBackgroundKind] = useState<CutoutBackground["kind"]>("transparent");
    const [job, setJob] = useState<AdvancedJob>();
    const [draining, setDraining] = useState(false);
    const [refining, setRefining] = useState(false);
    const [pausedExport, setPausedExport] = useState(false);
    const [paused, setPaused] = useState<PausedCutout>();
    const [phase, setPhase] = useState("");
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");
    const [downloads, setDownloads] = useState<Download[]>([]);
    const [previewUrl, setPreviewUrl] = useState<string>();
    const [zip, setZip] = useState<Download>();
    const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
    const [batchOutcome, setBatchOutcome] = useState<ImageBatchOutcome>();
    const [statuses, setStatuses] = useState<Record<string, ImageBatchItemState>>({});
    const [skipped, setSkipped] = useState<string[]>([]);
    const active = useRef<AbortController | undefined>(undefined);
    const running = useRef<AbortController | undefined>(undefined);
    const refinement = useRef<AbortController | undefined>(undefined);
    const urls = useRef(new Set<string>());
    const history = useRef<MaskPatch[]>([]);
    const historyBytes = useRef(0);
    const sourceInput = useRef<HTMLInputElement>(null);
    const backgroundInput = useRef<HTMLInputElement>(null);
    const sequence = useRef(0);
    const preview = useMemo(() => {
        if (!session || session.revision !== revision) return null;
        try { return makeMaskPreview(session, view); } catch { return null; }
    }, [session, revision, view]);

    useEffect(() => {
        const owned = urls.current;
        return () => {
            const stopping = active.current;
            active.current = running.current = undefined;
            refinement.current?.abort();
            refinement.current = undefined;
            stopping?.abort();
            history.current = [];
            owned.forEach(url => URL.revokeObjectURL(url));
            owned.clear();
        };
    }, []);

    function release(download: Download | undefined) {
        if (download && urls.current.delete(download.url)) URL.revokeObjectURL(download.url);
    }

    function clearDownloads() {
        downloads.forEach(release);
        release(zip);
        setDownloads([]);
        setPreviewUrl(undefined);
        setSelectedMembers([]);
        setZip(undefined);
    }

    function setEditor(next?: MaskSession) {
        history.current = [];
        historyBytes.current = 0;
        setCanUndo(false);
        setRevision(next?.revision ?? 0);
        setSession(next);
        setNotice("");
    }

    function clearRun() {
        refinement.current?.abort();
        active.current?.abort();
        active.current = refinement.current = undefined;
        setDraining(!!running.current);
        setPaused(undefined);
        setPausedExport(false);
        setRefining(false);
        setPhase("");
        setJob(undefined);
        setEditor();
        clearDownloads();
        setStatuses({});
        setSkipped([]);
        setBatchOutcome(undefined);
        setError("");
    }

    function reset() {
        clearRun();
        setSources([]);
        setOptions(DEFAULT_OPTIONS);
        setBackgroundKind("transparent");
        setView("Cutout");
        setZoom(1);
        if (sourceInput.current) sourceInput.current.value = "";
        if (backgroundInput.current) backgroundInput.current.value = "";
    }

    function adopt(artifact: VerifiedArtifact): Download {
        const url = URL.createObjectURL(artifact.blob);
        urls.current.add(url);
        return { artifact, url };
    }

    function record(result: ImageResult<MaskPatch | null>) {
        if (!result.ok) {
            if (result.code !== "cancelled") setError(advancedMessage(result.code));
            return;
        }
        if (!result.value || !session) return;
        if (!batch) clearDownloads();
        const patch = result.value;
        const bytes = maskPatchBytes(patch);
        let discarded = false;
        while (historyBytes.current + bytes > MASK_HISTORY_BYTES && history.current.length) {
            const oldest = history.current.shift();
            if (oldest) historyBytes.current -= maskPatchBytes(oldest);
            discarded = true;
        }
        history.current.push(patch);
        historyBytes.current += bytes;
        setCanUndo(true);
        setRevision(session.revision);
        setNotice(discarded ? "Earlier undo steps were discarded to stay within the undo limit." : "");
    }

    function undo() {
        const patch = history.current.at(-1);
        if (!patch || !session) return;
        const result = undoMaskPatch(session, patch);
        if (!result.ok) { setError(advancedMessage(result.code)); return; }
        history.current.pop();
        historyBytes.current -= maskPatchBytes(patch);
        setCanUndo(history.current.length > 0);
        if (!batch) clearDownloads();
        setRevision(session.revision);
    }

    async function refine() {
        if (!session || refinement.current) return;
        const controller = new AbortController();
        refinement.current = controller;
        setRefining(true);
        const result = await featherMaskWithSignal(session, feather, controller.signal);
        if (refinement.current !== controller) return;
        refinement.current = undefined;
        setRefining(false);
        record(result);
    }

    function updateOptions(next: CutoutExportOptions) {
        if (!batch) clearDownloads();
        setOptions(next);
        setError("");
    }

    function begin(kind: AdvancedJob) {
        const controller = new AbortController();
        active.current = running.current = controller;
        setJob(kind);
        setError("");
        return controller;
    }

    function end(controller: AbortController) {
        if (running.current === controller) {
            running.current = undefined;
            if (active.current !== controller) setDraining(false);
        }
        if (active.current !== controller) return;
        active.current = undefined;
        setJob(undefined);
        setPhase("");
    }

    function isCurrent(controller: AbortController) {
        return active.current === controller;
    }

    function owns(controller: AbortController) {
        return isCurrent(controller) && !controller.signal.aborted;
    }

    async function infer() {
        if (running.current || !sources[0] || session || capacity !== "available") return;
        const source = sources[0];
        const controller = begin("infer");
        setPhase("Checking image");
        try {
            const { inferCutoutMask } = await import("./backgroundRemovalBatch.client");
            const result = await inferCutoutMask(source, controller.signal, phase => {
                if (active.current === controller) setPhase({ ...PHASE_LABEL, mask: "Preparing mask" }[phase]);
            });
            if (!owns(controller)) return;
            if (result.ok) setEditor(result.value);
            else setError(advancedMessage(result.code));
        } catch {
            if (owns(controller)) setError(advancedMessage("runtime-unavailable"));
        } finally { end(controller); }
    }

    async function exportSingle() {
        if (running.current || refinement.current || !session || !sources[0]) return;
        const controller = begin("export");
        const source = sources[0];
        measurement.attempt();
        try {
            const { composeCutout } = await import("./imageComposition.client");
            const result = await composeCutout(session, options, controller.signal, { artifactId: source.sourceId, filename: source.file.name });
            if (!owns(controller)) return;
            if (result.ok) {
                clearDownloads();
                setDownloads([adopt(result.value)]);
                measurement.succeed();
            } else {
                if (result.code !== "no-object") measurement.fail();
                setError(advancedMessage(result.code));
            }
        } catch {
            if (owns(controller)) setError(advancedMessage("encode-failed"));
        } finally { end(controller); }
    }

    function pauseForEditing(next: MaskSession, source: CutoutSource, signal: AbortSignal, exportCurrent: PausedCutout["exportCurrent"]) {
        return new Promise<ImageResult<VerifiedArtifact>>(resolve => {
            let exporting: Promise<ImageResult<VerifiedArtifact>> | undefined;
            const cancel = () => {
                const cancelled = { ok: false, code: "cancelled" } as const;
                if (exporting) void exporting.then(() => finish(cancelled), () => finish(cancelled));
                else finish(cancelled);
            };
            function finish(result: ImageResult<VerifiedArtifact>) {
                signal.removeEventListener("abort", cancel);
                if (active.current?.signal === signal) {
                    refinement.current?.abort();
                    refinement.current = undefined;
                    setRefining(false);
                    setPausedExport(false);
                    setEditor();
                    setPaused(undefined);
                }
                resolve(result);
            }
            if (signal.aborted) { cancel(); return; }
            signal.addEventListener("abort", cancel, { once: true });
            setEditor(next);
            setPaused({ source, finish, exportCurrent: () => {
                exporting = exportCurrent();
                return exporting;
            } });
        });
    }

    async function exportPaused() {
        const controller = active.current;
        if (!paused || !controller || pausedExport || refinement.current) return;
        setPausedExport(true);
        setError("");
        const result = await paused.exportCurrent();
        if (!owns(controller)) return;
        setPausedExport(false);
        if (result.ok) paused.finish(result);
        else setError(advancedMessage(result.code));
    }

    async function processBatch() {
        if (running.current || !sources.length || capacity !== "available") return;
        clearDownloads();
        setBatchOutcome(undefined);
        setStatuses({});
        setSkipped([]);
        const controller = begin("batch");
        measurement.attempt();
        try {
            const { runCutoutBatch } = await import("./backgroundRemovalBatch.client");
            const outcome = await runCutoutBatch({
                sources, options, signal: controller.signal, onEdit: pause ? pauseForEditing : undefined,
                onProgress: event => {
                    if (active.current === controller) setStatuses(previous => ({ ...previous, [event.id]: event.state }));
                },
            });
            if (!isCurrent(controller)) return;
            if (!outcome.ok) {
                if (!controller.signal.aborted) setError(advancedMessage(outcome.code));
                return;
            }
            const completed = outcome.value.items.flatMap(item => item.outcome.ok ? [adopt(item.outcome.value)] : []);
            setBatchOutcome(outcome.value);
            setDownloads(completed);
            setSelectedMembers(outcome.value.status === "completed" ? completed.map(item => item.artifact.artifactId) : []);
            if (owns(controller) && completed.length) measurement.succeed();
            else if (owns(controller) && outcome.value.items.some(item => !item.outcome.ok && item.outcome.code !== "no-object")) measurement.fail();
        } catch {
            if (owns(controller)) setError(advancedMessage("encode-failed"));
        } finally { end(controller); }
    }

    async function createZip() {
        if (running.current || !selectedMembers.length) return;
        const controller = begin("zip");
        const { signal } = controller;
        try {
            const [{ allocateArchiveNames, packageImageArchive }, { readImageArchiveOutput }, { verifyImageOutput }] = await Promise.all([
                import("./imageArchive.client"), import("./imageArchiveReadback.client"), import("./imageOutputVerification.client"),
            ]);
            if (signal.aborted) return;
            const artifacts = downloads.filter(item => selectedMembers.includes(item.artifact.artifactId)).map(item => item.artifact);
            const names = allocateArchiveNames(artifacts.map(item => item.filename));
            if (!names.ok) throw new Error("archive-names");
            const result = await packageImageArchive(artifacts.map((item, i) => ({ name: names.value[i], blob: item.blob })), signal);
            if (signal.aborted) return;
            if (!result.ok) throw new Error("archive-package");
            const verified = await verifyImageOutput({ artifactId: "cutout-zip", sourceId: "cutout-batch", blob: result.value.blob,
                filename: "background-removed.zip", expected: { kind: "archive", format: "zip", entries: result.value.entries },
                losses: [], signal }, readImageArchiveOutput);
            if (!owns(controller)) return;
            if (!verified.ok) throw new Error("archive-verification");
            setZip(adopt(verified.value));
        } catch {
            if (owns(controller)) setError("Could not create a verified ZIP. Individual downloads are still available.");
        } finally { end(controller); }
    }

    const editorLocked = refining || pausedExport || (!!job && !paused);
    const configurationLocked = !!job || refining || draining;
    const canRun = capacity === "available" && !configurationLocked && !!sources.length;
    const backgroundReady = backgroundKind !== "image" || options.background.kind === "image";
    const maximumRadius = session ? Math.min(512, Math.max(session.width, session.height)) : 1;
    const editorBrush = { ...brush, radius: Math.min(maximumRadius, brush.radius) };
    const color = options.background.kind === "solid" ? options.background.rgb : options.background.kind === "image" ? options.background.fillRgb : [255, 255, 255];
    const rgb = "#" + color.map(channel => channel.toString(16).padStart(2, "0")).join("");
    return <div onChangeCapture={measurement.interact} className="min-w-0 space-y-4">
        <button type="button" className="tool-action-secondary" disabled={configurationLocked} onClick={switchMode}>Basic background removal</button>
        <ToolSurface kind="work" title="Advanced editor" className="space-y-3">
            <label className="block"><input type="checkbox" checked={batch} disabled={configurationLocked} onChange={event => {
                reset();
                setBatch(event.target.checked);
            }} /> Batch framing</label>
            {batch && <label className="block"><input type="checkbox" checked={pause} disabled={configurationLocked}
                onChange={event => setPause(event.target.checked)} /> Pause to edit each mask</label>}
            <label className="block space-y-2"><span className="block">Source images</span>
                <input className="tool-file-input" type="file" accept={SOURCE_ACCEPT} multiple={batch} ref={sourceInput}
                    onChange={event => {
                        clearRun();
                        setBackgroundKind("transparent");
                        setOptions(previous => ({ ...previous, background: { kind: "transparent" } }));
                        if (backgroundInput.current) backgroundInput.current.value = "";
                        setSources(Array.from(event.target.files ?? [], file => ({ file, sourceId: `cutout-${++sequence.current}` })));
                    }} />
            </label>
            {!!sources.length && <ol className="space-y-1" aria-live="polite">
                {sources.map((source, index) => {
                    const outcome = batchOutcome?.items[index]?.outcome;
                    return <li key={source.sourceId} className="break-all">
                        {index + 1}. {source.file.name} · {formatImageFileBytes(source.file.size)}
                        {skipped.includes(source.sourceId) ? " · Skipped" : statuses[source.sourceId] && ` · ${statuses[source.sourceId]}`}
                        {outcome && !outcome.ok && outcome.code !== "cancelled" && !skipped.includes(source.sourceId) &&
                            ` · ${advancedMessage(outcome.code)}`}
                    </li>;
                })}
            </ol>}
            <p className="text-sm text-text-muted">JPEG, PNG or WebP. Batch runs allow 20 sources and 25 MiB each of total input and retained output.</p>
            <div className="flex flex-wrap gap-2">
                {batch
                    ? <button type="button" className="tool-action-primary" disabled={!canRun || !backgroundReady} onClick={processBatch}>Process selected images</button>
                    : <button type="button" className="tool-action-primary" disabled={!canRun || !!session} onClick={infer}>Remove background / Edit mask</button>}
                {(job || refining) && <button type="button" className="tool-action-secondary" onClick={() => {
                    refinement.current?.abort();
                    active.current?.abort();
                }}>Cancel</button>}
                <button type="button" className="tool-action-secondary" onClick={reset}>Reset</button>
            </div>
            {phase && <p role="status">{phase}</p>}
            {(draining || capacity === "draining") && <p role="status">Finishing the previous operation…</p>}
        </ToolSurface>
        {session && <ToolSurface kind="work" title="Edit mask" className="space-y-3">
            {paused && <p className="break-all">Editing {paused.source.file.name}</p>}
            <div className="flex flex-wrap gap-2">{(["Original", "Mask", "Cutout", "Overlay"] as const).map(value =>
                <button key={value} type="button" aria-pressed={value === view} className="tool-action-secondary" onClick={() => setView(value)}>{value}</button>)}</div>
            <fieldset disabled={editorLocked} className="flex flex-wrap items-end gap-3">
                <label className="block">Brush <select aria-label="Brush" className="tool-control" value={brush.mode}
                    onChange={event => setBrush({ ...brush, mode: event.target.value as MaskBrush["mode"] })}>
                    <option value="erase">Erase</option><option value="restore-auto">Restore automatic mask</option><option value="restore-foreground">Restore foreground</option>
                </select></label>
                <label className="block">Brush radius <input type="number" className="tool-control w-24" min="1" max={maximumRadius}
                    value={editorBrush.radius} onChange={event => setBrush({ ...brush, radius: Math.max(1, event.target.valueAsNumber || 1) })} /></label>
                <label className="block">Softness <input type="range" min="0" max="1" step=".05" value={brush.softness}
                    onChange={event => setBrush({ ...brush, softness: event.target.valueAsNumber })} /></label>
                <label className="block">Feather radius <input type="number" className="tool-control w-24" min="0" max="8" value={feather}
                    onChange={event => setFeather(event.target.valueAsNumber || 0)} /></label>
                <button type="button" className="tool-action-secondary" onClick={refine}>Feather</button>
                <button type="button" className="tool-action-secondary" disabled={!canUndo} onClick={undo}>Undo</button>
            </fieldset>
            <label className="block">Zoom <input type="range" min="1" max="3" step=".25" value={zoom} onChange={event => setZoom(event.target.valueAsNumber)} /></label>
            {preview ? <BackgroundMaskEditor key={session.sourceId} preview={preview} width={session.width} height={session.height} radius={editorBrush.radius}
                zoom={zoom} disabled={editorLocked} mapPoint={(point, rect) => mapMaskPoint(point, rect, session)}
                onStroke={points => { if (!editorLocked) record(applyMaskStroke(session, points, editorBrush)); }} />
                : <p role="alert">The preview could not be allocated.</p>}
            {notice && <p role="status">{notice}</p>}
            {paused && <div className="flex flex-wrap gap-2">
                <button type="button" className="tool-action-primary" disabled={editorLocked} onClick={exportPaused}>Export PNG and next</button>
                <button type="button" className="tool-action-secondary" disabled={editorLocked}
                    onClick={() => {
                        setSkipped(previous => [...previous, paused.source.sourceId]);
                        paused.finish({ ok: false, code: "invalid-option" });
                    }}>Skip</button>
            </div>}
        </ToolSurface>}
        <ToolSurface kind="work" title="Composition and framing" className="space-y-3">
            <fieldset disabled={configurationLocked} className="flex flex-wrap items-end gap-3">
                <label className="block">Background <select aria-label="Background" className="tool-control" value={backgroundKind} onChange={event => {
                    const kind = event.target.value as CutoutBackground["kind"];
                    setBackgroundKind(kind);
                    updateOptions({ ...options, background: kind === "solid" ? { kind, rgb: [255, 255, 255] } : { kind: "transparent" } });
                }}>
                    <option value="transparent">Transparent</option><option value="solid">Solid color</option><option value="image">Local image</option>
                </select></label>
                {backgroundKind === "image" && <label className="block">Background image
                    <input className="tool-file-input" ref={backgroundInput} type="file" accept={SOURCE_ACCEPT} onChange={event => {
                        const file = event.target.files?.[0];
                        updateOptions({ ...options, background: file ? { kind: "image", file, fit: "cover", fillRgb: [255, 255, 255] } : { kind: "transparent" } });
                    }} />
                </label>}
                {options.background.kind !== "transparent" && <label className="block">Background color <input type="color" value={rgb}
                    onChange={event => {
                        const next = parseBackgroundColor(event.target.value);
                        const background = options.background;
                        if (background.kind !== "transparent") updateOptions({ ...options, background: background.kind === "solid"
                            ? { ...background, rgb: next } : { ...background, fillRgb: next } });
                    }} /></label>}
                {options.background.kind === "image" && <label className="block">Fit background <select aria-label="Fit background" className="tool-control" value={options.background.fit}
                    onChange={event => {
                        if (options.background.kind === "image") updateOptions({ ...options, background: {
                            ...options.background, fit: event.target.value === "contain" ? "contain" : "cover",
                        } });
                    }}><option value="cover">Cover</option><option value="contain">Contain</option></select></label>}
                <label className="block">Frame size <select aria-label="Frame size" className="tool-control" value={options.framing.kind}
                    onChange={event => updateOptions({ ...options, framing: event.target.value === "source" ? { kind: "source" }
                        : { kind: "box", width: 1000, height: 1000, margin: 0.1, allowUpscale: false } })}>
                    <option value="source">Source size</option><option value="box">Set dimensions</option>
                </select></label>
                {options.framing.kind === "box" && <>
                    {(["width", "height", "margin"] as const).map(field => <label key={field} className="block">
                        {{ width: "Width", height: "Height", margin: "Margin" }[field]} <input className="tool-control w-24"
                            type="number" min={field === "margin" ? 0 : 1} max={field === "margin" ? 0.45 : 8192}
                            step={field === "margin" ? 0.01 : 1} value={options.framing.kind === "box" ? options.framing[field] : 0}
                            onChange={event => {
                                if (options.framing.kind === "box") updateOptions({ ...options, framing: { ...options.framing, [field]: event.target.valueAsNumber || 0 } });
                            }} />
                    </label>)}
                    <label className="block"><input type="checkbox" checked={options.framing.allowUpscale} onChange={event => {
                        if (options.framing.kind === "box") updateOptions({ ...options, framing: { ...options.framing, allowUpscale: event.target.checked } });
                    }} /> Allow upscale</label>
                </>}
            </fieldset>
            <p className="text-sm text-text-muted">Framing may resample edges. Processing and files stay in this browser.</p>
            {!batch && <button type="button" className="tool-action-primary" disabled={!session || !backgroundReady || configurationLocked}
                onClick={exportSingle}>Export PNG</button>}
        </ToolSurface>
        {(error || capacity === "reload-required") && <ToolSurface kind="feedback" tone="error" role="alert">{capacity === "reload-required" ? RELOAD_MESSAGE : error}</ToolSurface>}
        {batchOutcome && <p role="status">{downloads.length} of {batchOutcome.items.length} verified · {batchOutcome.status}</p>}
        {!!downloads.length && <ToolSurface kind="result" title="Verified PNG downloads" className="space-y-3">
            {downloads.map(({ artifact, url }, index) => <div key={artifact.artifactId} className="space-y-2">
                <p className="break-all">{artifact.filename} · {artifact.facts.kind === "still-raster" &&
                    `${artifact.facts.dimensions.width} × ${artifact.facts.dimensions.height} px · `}{formatImageFileBytes(artifact.byteLength)}</p>
                {batch && <label className="block"><input type="checkbox" disabled={!!job} checked={selectedMembers.includes(artifact.artifactId)}
                    onChange={event => {
                        release(zip);
                        setZip(undefined);
                        setSelectedMembers(current => event.target.checked ? [...current, artifact.artifactId] : current.filter(id => id !== artifact.artifactId));
                    }} /> Include result {index + 1} in ZIP</label>}
                <a className="tool-action-secondary" href={url} download={artifact.filename}
                    onClick={event => { if (!event.defaultPrevented && urls.current.has(url)) measurement.download(); }}>
                    {batch ? `Download PNG ${index + 1}` : "Download PNG"}
                </a>
                <button type="button" className="tool-action-secondary" aria-expanded={previewUrl === url}
                    onClick={() => setPreviewUrl(current => current === url ? undefined : url)}>Preview output {index + 1}</button>
                {previewUrl === url && <CutoutOutputPreview key={url} artifact={artifact} />}
            </div>)}
            {batch && !zip && <button type="button" className="tool-action-primary" disabled={!!job || !selectedMembers.length} onClick={createZip}>Create ZIP</button>}
            {zip && <a className="tool-action-primary" href={zip.url} download={zip.artifact.filename}
                onClick={event => { if (!event.defaultPrevented && urls.current.has(zip.url)) measurement.download(); }}>Download ZIP</a>}
        </ToolSurface>}
    </div>;
}
