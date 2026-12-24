"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type FormEvent } from "react";
import { ImageSourcePanel } from "@/component/tool/image/ImageSourcePanel";
import type { ToolComponentProp } from "../type";
import { toolSurfaceClassName, ToolSurface } from "@/component/tool/ToolSurface";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import { heightFromWidth, widthFromHeight, imageResizerFilename, validateImageResizerDimension } from "./imageResizer";
import { formatImageFileBytes as formatImageResizerBytes, IMAGE_FILE_ENCODING as IMAGE_RESIZER_ENCODING,
    validateImageFileSize as validateImageResizerSize, type ImageFileDimension as ImageResizerDimension,
    type ImageFileFormat as ImageResizerFormat } from "./imageFile";
import { ImageFileError as ImageResizerError, inspectImageFile as inspectImageResizer, readImageFileFormat as readImageResizerFormat } from "./imageFile.client";
import { resizeImage } from "./imageResizer.client";
import { packageImageArchive } from "./imageArchive.client";
import { readImageArchiveOutput } from "./imageArchiveReadback.client";
import type { ImageBatchItemState, ImageBatchOutcome } from "./imageBatch.client";
import type { FailureCode, ImageResult } from "./imageFormatCapabilities";
import { physicalSizeToPixels, planGeometry, type GeometryRequest } from "./imageGeometry";
import { verifyImageOutput, type VerifiedArtifact } from "./imageOutputVerification.client";
import { resizeImageVariants, type ResizerVariant } from "./imageResizerVariants.client";

type ImageResizerState = "idle" | "selected" | "processing" | "success" | "validation failure" | "processing failure";

interface ImageResizerSource extends ImageResizerDimension {
    id: string;
    file: File;
    format: ImageResizerFormat;
    url: string;
}

interface VariantDraft {
    id: string;
    mode: GeometryRequest["mode"];
    width: string;
    height: string;
    unit: "px" | "in" | "cm";
    dpi: string;
    noUpscale: boolean;
    focalX: string;
    focalY: string;
    fill: "transparent" | "solid";
    color: string;
}

interface VariantDownload {
    artifact: VerifiedArtifact;
    url: string;
}

function toVariant(draft: VariantDraft): ImageResult<ResizerVariant> {
    const dimensions = { width: Number(draft.width), height: Number(draft.height) };
    const pixels = draft.unit === "px" ? { ok: true as const, value: dimensions }
        : physicalSizeToPixels({ ...dimensions, unit: draft.unit, dpi: Number(draft.dpi) });
    if (!pixels.ok) return pixels;
    const geometry: GeometryRequest = { mode: draft.mode, target: pixels.value, noUpscale: draft.noUpscale,
        ...(draft.mode === "crop" && { focal: { x: Number(draft.focalX) / 100, y: Number(draft.focalY) / 100 } }) };
    const color = Number.parseInt(draft.color.slice(1), 16);
    return { ok: true, value: { id: draft.id, geometry, fill: draft.mode === "pad" && draft.fill === "solid"
        ? { kind: "solid", color: { r: color >> 16, g: (color >> 8) & 255, b: color & 255 } } : { kind: "transparent" } } };
}

function variantError(code: FailureCode, reason?: string): string {
    if (reason === "upscale-disabled") return "This size would enlarge the source. Choose a smaller target or allow upscaling.";
    if (code === "unsupported-representation") return "Advanced resize needs a verified still image. Choose a still JPEG, PNG or WebP, or use Basic resize.";
    if (code === "resource-limit") return "This size exceeds the processing or collection limit. Choose smaller dimensions or fewer variants.";
    if (code === "invalid-option") return "Check the variant dimensions, units, DPI and focal point.";
    return "Couldn’t verify this output. Try again or choose a different image.";
}

interface ImageResizerResult extends ImageResizerDimension {
    blob: Blob;
    url: string;
    filename: string;
}

const SURFACE_CLASS = toolSurfaceClassName("work", "space-y-4");
const INPUT_CLASS = "tool-control";
const subscribeToHydration = () => () => {};
const browserSnapshot = () => true;
const serverSnapshot = () => false;

export function ImageResizerTool({ toolId }: ToolComponentProp) {
    const inputReady = useSyncExternalStore(subscribeToHydration, browserSnapshot, serverSnapshot);
    const measurement = useToolMeasurement(toolId, "image-resizer");
    const [state, setState] = useState<ImageResizerState>("idle");
    const [source, setSource] = useState<ImageResizerSource | null>(null);
    const [result, setResult] = useState<ImageResizerResult | null>(null);
    const [width, setWidth] = useState("");
    const [height, setHeight] = useState("");
    const [locked, setLocked] = useState(true);
    const [error, setError] = useState("");
    const [selecting, setSelecting] = useState(false);
    const generation = useRef(0);
    const resizing = useRef(false);
    const sourceUrl = useRef<string | null>(null);
    const resultUrl = useRef<string | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);
    const [advanced, setAdvanced] = useState(false);
    const [drafts, setDrafts] = useState<VariantDraft[]>([]);
    const [activeId, setActiveId] = useState("");
    const [batch, setBatch] = useState<ImageBatchOutcome | null>(null);
    const [progress, setProgress] = useState<Record<string, ImageBatchItemState>>({});
    const [downloads, setDownloads] = useState<ReadonlyMap<string, VariantDownload>>(new Map());
    const [zipSelection, setZipSelection] = useState<ReadonlySet<string>>(new Set());
    const [partialAcknowledged, setPartialAcknowledged] = useState(false);
    const [creating, setCreating] = useState(false);
    const [packaging, setPackaging] = useState(false);
    const advancedGeneration = useRef(0);
    const variantNumber = useRef(0);
    const collection = useRef<AbortController | null>(null);
    const packagingJob = useRef<AbortController | null>(null);
    const variantUrls = useRef<string[]>([]);
    const zipUrl = useRef<string | null>(null);

    useEffect(() => () => {
        generation.current += 1;
        if (sourceUrl.current) URL.revokeObjectURL(sourceUrl.current);
        if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
        advancedGeneration.current += 1;
        collection.current?.abort();
        packagingJob.current?.abort();
        for (const url of variantUrls.current) URL.revokeObjectURL(url);
        if (zipUrl.current) URL.revokeObjectURL(zipUrl.current);
        sourceUrl.current = null;
        resultUrl.current = null;
    }, []);

    function clearZip() {
        packagingJob.current?.abort();
        packagingJob.current = null;
        if (zipUrl.current) URL.revokeObjectURL(zipUrl.current);
        zipUrl.current = null;
        setPackaging(false);
    }

    function clearAdvanced() {
        advancedGeneration.current += 1;
        collection.current?.abort();
        collection.current = null;
        clearZip();
        for (const url of variantUrls.current) URL.revokeObjectURL(url);
        variantUrls.current = [];
        setCreating(false);
        setDownloads(new Map());
        setZipSelection(new Set());
        setPartialAcknowledged(false);
        setBatch(null);
        setProgress({});
    }

    function newDraft(dimensions: ImageResizerDimension): VariantDraft {
        return { id: "variant-" + ++variantNumber.current, mode: "resize", width: String(dimensions.width),
            height: String(dimensions.height), unit: "px", dpi: "300", noUpscale: false, focalX: "50", focalY: "50",
            fill: "transparent", color: "#ffffff" };
    }

    function switchMode(next: boolean) {
        clearResult();
        clearAdvanced();
        setError("");
        setAdvanced(next);
        if (next && source && !drafts.length) {
            const draft = newDraft(source);
            setDrafts([draft]);
            setActiveId(draft.id);
        }
    }

    function editDraft(id: string, change: Partial<VariantDraft>) {
        clearAdvanced();
        setError("");
        setDrafts(current => current.map(draft => draft.id === id ? { ...draft, ...change } : draft));
    }

    function clearResult() {
        if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
        resultUrl.current = null;
        setResult(null);
    }

    function clearSelection() {
        generation.current += 1;
        resizing.current = false;
        clearResult();
        clearAdvanced();
        setDrafts([]);
        setActiveId("");
        if (sourceUrl.current) URL.revokeObjectURL(sourceUrl.current);
        sourceUrl.current = null;
        setSource(null);
        setWidth("");
        setHeight("");
        setLocked(true);
        setError("");
        setSelecting(false);
        setState("idle");
    }

    function reset() {
        clearSelection();
        if (fileInput.current) fileInput.current.value = "";
    }

    async function selectFile(event: ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0];
        clearSelection();
        if (!file) return;
        const token = generation.current;
        const sizeError = validateImageResizerSize(file.size);
        if (sizeError) { setError(sizeError); setState("validation failure"); return; }
        setSelecting(true);
        setState("processing");
        try {
            const format = await readImageResizerFormat(file);
            if (token !== generation.current) return;
            const dimension = await inspectImageResizer(file);
            if (token !== generation.current) return;
            const url = URL.createObjectURL(file);
            sourceUrl.current = url;
            setSource({ id: "source-" + token, file, format, url, ...dimension });
            const draft = newDraft(dimension);
            setDrafts([draft]);
            setActiveId(draft.id);
            setWidth(String(dimension.width));
            setHeight(String(dimension.height));
            setState("selected");
        } catch (failure) {
            if (token !== generation.current) return;
            setError(failure instanceof ImageResizerError ? failure.message : "Couldn't open this image. Choose it again or try a different file.");
            setState("validation failure");
        } finally {
            if (token === generation.current) setSelecting(false);
        }
    }

    async function createVariants(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!source || selecting || collection.current || !drafts.length) return;
        clearAdvanced();
        setError("");
        const variants: ResizerVariant[] = [];
        for (const draft of drafts) {
            const variant = toVariant(draft);
            if (!variant.ok) { setError(variantError(variant.code, variant.detail?.reason)); return; }
            const planned = planGeometry(source, variant.value.geometry);
            if (!planned.ok) { setError(variantError(planned.code, planned.detail?.reason)); return; }
            variants.push(variant.value);
        }
        const token = advancedGeneration.current;
        const controller = new AbortController();
        collection.current = controller;
        setCreating(true);
        measurement.attempt();
        try {
            const output = await resizeImageVariants({ sourceId: source.id, file: source.file, format: source.format,
                variants, signal: controller.signal, onProgress: event => {
                    if (advancedGeneration.current === token) setProgress(current => ({ ...current, [event.id]: event.state }));
                } });
            if (advancedGeneration.current !== token) return;
            if (!output.ok) {
                if (output.code !== "cancelled") { measurement.fail(); setError(variantError(output.code)); }
                else setProgress(Object.fromEntries(variants.map(variant => [variant.id, "cancelled"])));
                return;
            }
            const accepted = new Map<string, VariantDownload>();
            for (const item of output.value.items) {
                if (!item.outcome.ok) continue;
                const artifact = item.outcome.value;
                const url = URL.createObjectURL(artifact.blob);
                variantUrls.current.push(url);
                accepted.set(item.id, { artifact, url });
            }
            setDownloads(accepted);
            setZipSelection(new Set(accepted.keys()));
            setBatch(output.value);
            if (output.value.status === "completed") measurement.succeed();
            if (output.value.status === "partial" || output.value.status === "failed") measurement.fail();
        } catch {
            if (advancedGeneration.current !== token || controller.signal.aborted) return;
            measurement.fail();
            clearAdvanced();
            setError("Couldn’t prepare the resized variants. Reset the tool and try again.");
        } finally {
            if (advancedGeneration.current === token) { collection.current = null; setCreating(false); }
        }
    }

    function deliverZip(url: string) {
        if (!source) return;
        const link = document.createElement("a");
        link.href = url;
        const sample = imageResizerFilename(source.file.name, { width: 1, height: 1 }, source.format);
        link.download = sample.replace(/-1x1\.[^.]+$/, "-variants.zip");
        measurement.download();
        link.click();
    }

    async function downloadZip() {
        if (!source || !batch || !zipSelection.size || packagingJob.current ||
            (batch.status !== "completed" && !partialAcknowledged)) return;
        if (zipUrl.current) { deliverZip(zipUrl.current); return; }
        setError("");
        const entries = [...downloads].filter(([id]) => zipSelection.has(id))
            .map(([, { artifact }]) => ({ name: artifact.filename, blob: artifact.blob }));
        const controller = new AbortController();
        const token = advancedGeneration.current;
        packagingJob.current = controller;
        setPackaging(true);
        try {
            const archive = await packageImageArchive(entries, controller.signal);
            if (advancedGeneration.current !== token || controller.signal.aborted) return;
            if (!archive.ok) { setError("Couldn’t package these variants. Try again or download them individually."); return; }
            const verified = await verifyImageOutput({ artifactId: "variants-zip", sourceId: source.id,
                blob: archive.value.blob, filename: "variants.zip", expected: { kind: "archive", format: "zip", entries: archive.value.entries },
                losses: [], signal: controller.signal }, readImageArchiveOutput);
            if (advancedGeneration.current !== token || controller.signal.aborted) return;
            if (!verified.ok) { setError("Couldn’t verify the ZIP. Download the variants individually or try again."); return; }
            zipUrl.current = URL.createObjectURL(verified.value.blob);
            deliverZip(zipUrl.current);
        } catch {
            if (advancedGeneration.current === token && !controller.signal.aborted) setError("Couldn’t prepare the ZIP. Try again.");
        } finally {
            if (packagingJob.current === controller) { packagingJob.current = null; setPackaging(false); }
        }
    }

    function changeWidth(value: string) {
        setWidth(value);
        const number = Number(value);
        if (locked && source && Number.isFinite(number) && number > 0) setHeight(String(heightFromWidth(number, source)));
    }

    function changeHeight(value: string) {
        setHeight(value);
        const number = Number(value);
        if (locked && source && Number.isFinite(number) && number > 0) setWidth(String(widthFromHeight(number, source)));
    }

    async function resize(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        measurement.interact();
        if (!source || selecting || resizing.current) return;
        clearResult();
        setError("");
        const dimension = { width: Number(width), height: Number(height) };
        const dimensionError = validateImageResizerDimension(dimension);
        if (dimensionError) { setError(dimensionError); setState("validation failure"); return; }
        const token = ++generation.current;
        resizing.current = true;
        setState("processing");
        measurement.attempt();
        try {
            const blob = await resizeImage(source.file, source.format, dimension);
            if (token !== generation.current) return;
            const url = URL.createObjectURL(blob);
            resultUrl.current = url;
            setResult({ blob, url, ...dimension, filename: imageResizerFilename(source.file.name, dimension, source.format) });
            setState("success");
            measurement.succeed();
        } catch (failure) {
            if (token !== generation.current) return;
            measurement.fail();
            setError(failure instanceof ImageResizerError ? failure.message : "Couldn't resize this image. Reset the tool and try again.");
            setState("processing failure");
        } finally {
            if (token === generation.current) resizing.current = false;
        }
    }

    const busy = state === "processing";
    const activeDraft = drafts.find(draft => draft.id === activeId);
    const activeVariant = activeDraft && toVariant(activeDraft);
    const activePlan = source && activeVariant?.ok ? planGeometry(source, activeVariant.value.geometry) : null;
    const preview = advanced ? downloads.get(activeId) : undefined;
    const incomplete = !!batch && batch.status !== "completed";
    return (
        <div onChangeCapture={measurement.interact} className="min-w-0 space-y-4">
            <p className="text-sm text-text-muted">Processed locally in your browser. Your image is not uploaded.</p>
            <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(280px,320px)_minmax(0,1fr)] lg:items-start">
                <div className="contents order-1 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:order-none lg:flex lg:flex-col lg:gap-4">
                <div className="order-1 min-w-0 lg:order-none">
                    <ImageSourcePanel titleId="resizer-source-title" inputRef={fileInput} onChange={selectFile} selecting={selecting} inputReady={inputReady} showPreview={false}
                    source={source ? { name: source.file.name, width: source.width, height: source.height,
                        formattedBytes: formatImageResizerBytes(source.file.size), formatLabel: IMAGE_RESIZER_ENCODING[source.format].label, previewUrl: source.url } : null} />
                </div>
                {!advanced ? <form onSubmit={resize} noValidate className={`order-3 ${SURFACE_CLASS} lg:order-none`} aria-labelledby="resizer-dimension-title">
                    <h2 id="resizer-dimension-title" className="tool-heading">Resize dimensions</h2>
                    <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-1">
                        <label className="space-y-2"><span className="block font-medium">Width</span>
                            <input type="number" min="1" step="1" value={width} onChange={event => changeWidth(event.target.value)} disabled={!source || busy} className={INPUT_CLASS} />
                        </label>
                        <label className="space-y-2"><span className="block font-medium">Height</span>
                            <input type="number" min="1" step="1" value={height} onChange={event => changeHeight(event.target.value)} disabled={!source || busy} className={INPUT_CLASS} />
                        </label>
                    </div>
                    <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" checked={locked} onChange={event => setLocked(event.target.checked)} disabled={!source || busy} />Preserve aspect ratio</label>
                    <div className="flex flex-wrap gap-3">
                        <button type="submit" disabled={!source || busy} className="tool-action-primary">{busy && !selecting ? "Resizing…" : "Resize image"}</button>
                        <button type="button" onClick={reset} className="tool-action-secondary">Reset</button>
                        <button type="button" onClick={() => switchMode(true)} disabled={busy} className="tool-action-secondary">Advanced resize</button>
                    </div>
                    <p className="text-sm text-text-muted">The output keeps the original image format. Metadata preservation is not guaranteed.</p>
                    {source && <p className="text-sm text-text-muted">{source.format === "png" ? "PNG output is lossless, so no quality setting applies." : `${IMAGE_RESIZER_ENCODING[source.format].label} output is re-encoded at a fixed quality of 92; this tool has no quality setting.`}</p>}
                </form> : <form onSubmit={createVariants} noValidate className={`order-3 ${SURFACE_CLASS} lg:order-none`} aria-labelledby="resizer-advanced-title">
                    <h2 id="resizer-advanced-title" className="tool-heading">Resize variants</h2>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => switchMode(false)} className="tool-action-secondary">Basic resize</button>
                        <button type="button" onClick={reset} className="tool-action-secondary">Reset</button>
                    </div>
                    {source && activeDraft && <div className="space-y-3">
                        <label className="block">Active variant
                            <select className={INPUT_CLASS} value={activeId} onChange={event => setActiveId(event.target.value)}>
                                {drafts.map((draft, index) => <option key={draft.id} value={draft.id}>Variant {index + 1}</option>)}
                            </select>
                        </label>
                        <div className="flex flex-wrap gap-2">
                            <button type="button" className="tool-action-secondary" disabled={drafts.length >= 20}
                                onClick={() => {
                                    clearAdvanced();
                                    setError("");
                                    const draft = newDraft(source);
                                    setDrafts([...drafts, draft]);
                                    setActiveId(draft.id);
                                }}>Add variant</button>
                            <button type="button" className="tool-action-secondary" disabled={drafts.length <= 1}
                                onClick={() => {
                                    clearAdvanced();
                                    setError("");
                                    const remaining = drafts.filter(draft => draft.id !== activeId);
                                    setDrafts(remaining);
                                    setActiveId(remaining[0].id);
                                }}>Remove variant</button>
                        </div>
                        <label className="block">Resize mode
                            <select className={INPUT_CLASS} value={activeDraft.mode}
                                onChange={event => editDraft(activeDraft.id, { mode: event.target.value as GeometryRequest["mode"] })}>
                                <option value="resize">Resize</option><option value="fit">Fit</option>
                                <option value="crop">Crop</option><option value="pad">Pad</option>
                            </select>
                        </label>
                        <label className="block">Unit
                            <select className={INPUT_CLASS} value={activeDraft.unit}
                                onChange={event => editDraft(activeDraft.id, { unit: event.target.value as VariantDraft["unit"] })}>
                                <option value="px">Pixels</option><option value="in">Inches</option><option value="cm">Centimeters</option>
                            </select>
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                            {(["width", "height"] as const).map(axis => <label key={axis} className="min-w-0">
                                {axis === "width" ? "Width" : "Height"}
                                <input type="number" step={activeDraft.unit === "px" ? "1" : "any"} className={INPUT_CLASS}
                                    value={activeDraft[axis]} onChange={event => editDraft(activeDraft.id, { [axis]: event.target.value })} />
                            </label>)}
                        </div>
                        {activeDraft.unit !== "px" && <label className="block">DPI
                            <input type="number" min="1" step="any" value={activeDraft.dpi} className={INPUT_CLASS}
                                onChange={event => editDraft(activeDraft.id, { dpi: event.target.value })} />
                            <span className="block text-sm text-text-muted">DPI calculates pixels only. The output does not store a print DPI setting.</span>
                        </label>}
                        <label className="flex items-center gap-2">
                            <input type="checkbox" checked={activeDraft.noUpscale} className="accent-accent"
                                onChange={event => editDraft(activeDraft.id, { noUpscale: event.target.checked })} />Prevent upscaling
                        </label>
                        {activeDraft.mode === "crop" && <div className="grid grid-cols-2 gap-2">
                            {(["focalX", "focalY"] as const).map(axis => <label key={axis} className="min-w-0">
                                {axis === "focalX" ? "Focal X (%)" : "Focal Y (%)"}
                                <input type="number" min="0" max="100" step="any" className={INPUT_CLASS} value={activeDraft[axis]}
                                    onChange={event => editDraft(activeDraft.id, { [axis]: event.target.value })} />
                            </label>)}
                        </div>}
                        {activeDraft.mode === "pad" && <>
                            <label className="block">Padding fill
                                <select className={INPUT_CLASS} value={activeDraft.fill}
                                    onChange={event => editDraft(activeDraft.id, { fill: event.target.value as VariantDraft["fill"] })}>
                                    <option value="transparent">Transparent</option><option value="solid">Solid color</option>
                                </select>
                            </label>
                            {activeDraft.fill === "solid" && <label className="flex items-center gap-2">Padding color
                                <input type="color" value={activeDraft.color} onChange={event => editDraft(activeDraft.id, { color: event.target.value })} />
                            </label>}
                        </>}
                        <div className="flex flex-wrap gap-2">
                            <button type="submit" className="tool-action-primary" disabled={creating || selecting || packaging}>Create variants</button>
                            {(creating || packaging) && <button type="button" className="tool-action-secondary"
                                onClick={() => { collection.current?.abort(); packagingJob.current?.abort(); }}>Cancel</button>}
                        </div>
                        <p className="text-sm text-text-muted">Metadata preservation is not guaranteed.
                            {source.format === "jpeg" && " JPEG flattens transparency onto white."}</p>
                    </div>}
                </form>}
                </div>
                <div className="contents order-2 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:order-none lg:flex lg:flex-col lg:gap-4">
                <ToolSurface kind={result || preview ? "result" : "preview"} aria-label="Image preview and result" className="order-2 flex min-h-[300px] flex-col items-center justify-center gap-3 overflow-hidden p-3 sm:min-h-[380px] lg:min-h-[440px] lg:order-none lg:p-6">
                    {preview ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={preview.url} alt="Selected resized variant preview" className="block max-h-[min(50vh,480px)] w-full object-contain" />
                    ) : result ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={result.url} alt="Resized image preview" className="block max-h-[min(50vh,480px)] w-full object-contain" />
                    ) : source ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={source.url} alt="Selected source image preview" className="block max-h-[min(50vh,480px)] w-full object-contain" />
                    ) : (
                        <p className="max-w-xs text-center text-sm text-text-muted">Choose an image to see its preview here. Your image stays in this browser.</p>
                    )}
                    {advanced && source && activeDraft && !preview && <div className="text-sm text-text-muted">
                        {activePlan?.ok ? <>
                            <p>Planned output: {activePlan.value.outputDims.width} × {activePlan.value.outputDims.height} px</p>
                            {activeDraft.mode === "fit" && <p>Fit within the target box.</p>}
                            {activeDraft.mode === "crop" && <p>Source crop: {activePlan.value.sourceRect.width} × {activePlan.value.sourceRect.height} px
                                at ({activePlan.value.sourceRect.x}, {activePlan.value.sourceRect.y}). Focal: {activeDraft.focalX}%, {activeDraft.focalY}%.</p>}
                            {activeDraft.mode === "pad" && <p>Exact box. Padding (left, top, right, bottom): {activePlan.value.padding.left}, {activePlan.value.padding.top}, {activePlan.value.padding.right}, {activePlan.value.padding.bottom} px.</p>}
                        </> : <p>{activePlan && !activePlan.ok ? variantError(activePlan.code, activePlan.detail?.reason) : "Enter valid dimensions to see the plan."}</p>}
                    </div>}
                    {busy && <p role="status" className="sr-only">{selecting ? "Reading image…" : "Resizing image…"}</p>}
                </ToolSurface>
                {result && source && <ToolSurface kind="result" className="order-5 space-y-4 lg:order-none" aria-labelledby="resizer-result-title" aria-live="polite">
                    <h2 id="resizer-result-title" className="tool-heading">Resized image ready</h2>
                    <p className="text-sm">Output: {result.width} × {result.height} px · {formatImageResizerBytes(result.blob.size)} · {IMAGE_RESIZER_ENCODING[source.format].label}</p>
                    <a href={result.url} download={result.filename} onClick={event => { if (!event.defaultPrevented && resultUrl.current === result.url) measurement.download(); }} className="tool-action-primary">Download resized image</a>
                </ToolSurface>}
                {advanced && (creating || batch || Object.keys(progress).length > 0) &&
                    <ToolSurface kind="result" className="order-5 space-y-4 lg:order-none" aria-labelledby="resizer-variants-title">
                        <h2 id="resizer-variants-title" className="tool-heading">Variant results</h2>
                        <p role="status">{creating ? "Creating variants…" : `${downloads.size} of ${drafts.length} variants ready${batch?.status === "cancelled" ? " (cancelled)" : ""}.`}
                            {batch && ` Total: ${formatImageResizerBytes(batch.retainedBytes)}.`}</p>
                        <ul className="space-y-3">
                            {drafts.map((draft, index) => {
                                const download = downloads.get(draft.id);
                                const item = batch?.items[index];
                                const facts = download?.artifact.facts;
                                return <li key={draft.id} className="min-w-0 space-y-1">
                                    <p>Variant {index + 1}: {progress[draft.id] ?? "queued"}
                                        {download && facts?.kind === "still-raster" && ` · ${facts.dimensions.width} × ${facts.dimensions.height} px · ${formatImageResizerBytes(download.artifact.byteLength)}`}</p>
                                    {item && !item.outcome.ok && item.outcome.code !== "cancelled" && <p role="alert">{variantError(item.outcome.code)}</p>}
                                    {download && <div className="flex flex-wrap items-center gap-2">
                                        <a href={download.url} download={download.artifact.filename} className="tool-action-secondary"
                                            onClick={event => { if (!event.defaultPrevented) measurement.download(); }}>Download variant {index + 1}</a>
                                        <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent"
                                            checked={zipSelection.has(draft.id)} disabled={packaging}
                                            onChange={event => {
                                                clearZip();
                                                const selected = new Set(zipSelection);
                                                if (event.target.checked) selected.add(draft.id); else selected.delete(draft.id);
                                                setZipSelection(selected);
                                            }} />Include variant {index + 1} in ZIP</label>
                                    </div>}
                                </li>;
                            })}
                        </ul>
                        {downloads.size > 0 && <>
                            {incomplete && <label className="flex items-center gap-2">
                                <input type="checkbox" className="accent-accent" checked={partialAcknowledged} disabled={packaging}
                                    onChange={event => setPartialAcknowledged(event.target.checked)} />Download successful variants only
                            </label>}
                            <button type="button" className="tool-action-primary" onClick={downloadZip}
                                disabled={packaging || !zipSelection.size || (incomplete && !partialAcknowledged)}>
                                {packaging ? "Preparing ZIP…" : "Download ZIP"}
                            </button>
                        </>}
                    </ToolSurface>}
                </div>
                {error && <div role="alert" data-tone="error" className="tool-feedback order-4 lg:col-span-2">{error}</div>}
            </div>
        </div>
    );
}
