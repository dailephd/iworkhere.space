"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ImageSourcePanel } from "@/component/tool/image/ImageSourcePanel";
import type { ToolComponentProp } from "../type";
import { toolSurfaceClassName, ToolSurface } from "@/component/tool/ToolSurface";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import { DEFAULT_QUALITY, imageCompressorFilename, imageCompressorSavings, validateImageCompressorQuality,
    type ImageCompressorSavings } from "./imageCompressor";
import { IMAGE_FILE_ENCODING as IMAGE_COMPRESSOR_ENCODING, MAX_SOURCE_BYTES, formatImageFileBytes as formatImageCompressorBytes,
    validateImageFileSize as validateImageCompressorSize, type ImageFileDimension as ImageCompressorDimension,
    type ImageFileFormat as ImageCompressorFormat } from "./imageFile";
import { ImageFileError as ImageCompressorError, inspectImageFile as inspectImageCompressor, readImageFileFormat as readImageCompressorFormat } from "./imageFile.client";
import { compressImage } from "./imageCompressor.client";
import { allocateArchiveNames, packageImageArchive } from "./imageArchive.client";
import { readImageArchiveOutput } from "./imageArchiveReadback.client";
import { runImageBatch, type ImageBatchEntry, type ImageBatchItemResult, type ImageBatchItemState } from "./imageBatch.client";
import type { NativeCompressionFormat } from "./imageByteTarget";
import { compressAdvancedImage, type AdvancedCompressionOptions } from "./imageCompressorAdvanced.client";
import type { FailureDetail } from "./imageFormatCapabilities";
import { verifyImageOutput, type VerifiedArtifact } from "./imageOutputVerification.client";

type ImageCompressorState = "idle" | "selected" | "processing" | "success" | "validation failure" | "processing failure";
interface ImageCompressorSource extends ImageCompressorDimension { file: File; format: ImageCompressorFormat; url: string }
interface ImageCompressorOutcome extends ImageCompressorSavings { outputBytes: number; url: string | null; filename: string }
const SURFACE_CLASS = toolSurfaceClassName("work", "space-y-4");
const formats = ["jpeg", "png", "webp"] as const;
type CompressionMode = "quality" | "target" | "compare" | "batch";
interface BatchSource { id: string; file: File }
interface Work { file: File; options: AdvancedCompressionOptions }
interface ResultRow {
    id: string;
    label: string;
    format: NativeCompressionFormat | "avif";
    sourceBytes: number;
    status: "ready" | "no-reduction" | "failed" | "cancelled";
    output?: { byteLength: number; dimensions: ImageCompressorDimension; losses: readonly string[]; losslessPng: boolean };
    download?: { artifact: VerifiedArtifact; filename: string; url: string };
    limit?: FailureDetail;
    error?: string;
}

function failureMessage(code: string): string {
    if (code === "target-not-met") return "No verified output met the target.";
    if (code === "unsupported-representation") return "Choose a still JPEG, PNG or WebP for this mode.";
    if (code === "unsupported-format") return "Choose a supported JPEG, PNG or WebP image.";
    if (code === "resource-limit") return "This image or collection exceeds the processing limit.";
    if (code === "invalid-option") return "Check the format, quality and maximum output bytes.";
    return "Couldn’t process or verify this image. Try a different image or setting.";
}

export function ImageCompressorTool({ toolId }: ToolComponentProp) {
    const measurement = useToolMeasurement(toolId, "image-compressor");
    const [state, setState] = useState<ImageCompressorState>("idle");
    const [source, setSource] = useState<ImageCompressorSource | null>(null);
    const [outcome, setOutcome] = useState<ImageCompressorOutcome | null>(null);
    const [quality, setQuality] = useState(DEFAULT_QUALITY);
    const [error, setError] = useState("");
    const [selecting, setSelecting] = useState(false);
    const generation = useRef(0);
    const compressing = useRef(false);
    const sourceUrl = useRef<string | null>(null);
    const resultUrl = useRef<string | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);
    const [mode, setMode] = useState<CompressionMode>("quality");
    const [batchMode, setBatchMode] = useState<"quality" | "target">("quality");
    const [targetFormat, setTargetFormat] = useState<NativeCompressionFormat>("jpeg");
    const [batchFormat, setBatchFormat] = useState<NativeCompressionFormat | "">("");
    const [nominalQuality, setNominalQuality] = useState(DEFAULT_QUALITY);
    const [minimumQuality, setMinimumQuality] = useState(DEFAULT_QUALITY);
    const [maximum, setMaximum] = useState("");
    const [allowResize, setAllowResize] = useState(false);
    const [losslessPngFallback, setLosslessPngFallback] = useState(true);
    const [files, setFiles] = useState<BatchSource[]>([]);
    const [avifNotice, setAvifNotice] = useState("");
    const [rows, setRows] = useState<ResultRow[]>([]);
    const [progress, setProgress] = useState<Record<string, ImageBatchItemState>>({});
    const [advancedActive, setAdvancedActive] = useState(false);
    const [archiveActive, setArchiveActive] = useState(false);
    const [legacyWork, setLegacyWork] = useState(0);
    const [cancelled, setCancelled] = useState(false);
    const [confirmed, setConfirmed] = useState(false);
    const [archiveUrl, setArchiveUrl] = useState<string | null>(null);
    const mounted = useRef(false);
    const sequence = useRef(0);
    const advancedToken = useRef(0);
    const advancedJob = useRef<AbortController | null>(null);
    const archiveJob = useRef<AbortController | null>(null);
    const advancedDrain = useRef<Promise<void> | null>(null);
    const advancedUrls = useRef<string[]>([]);
    const ownedZip = useRef<string | null>(null);
    const batchInput = useRef<HTMLInputElement>(null);

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            generation.current += 1;
            advancedToken.current += 1;
            advancedJob.current?.abort();
            archiveJob.current?.abort();
            if (sourceUrl.current) URL.revokeObjectURL(sourceUrl.current);
            if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
            for (const url of advancedUrls.current) URL.revokeObjectURL(url);
            if (ownedZip.current) URL.revokeObjectURL(ownedZip.current);
            sourceUrl.current = null;
            resultUrl.current = null;
            advancedUrls.current = [];
            ownedZip.current = null;
        };
    }, []);

    function clearAdvanced() {
        advancedToken.current += 1;
        advancedJob.current?.abort();
        archiveJob.current?.abort();
        for (const url of advancedUrls.current) URL.revokeObjectURL(url);
        advancedUrls.current = [];
        if (ownedZip.current) URL.revokeObjectURL(ownedZip.current);
        ownedZip.current = null;
        setArchiveUrl(null);
        setConfirmed(false);
        setCancelled(false);
        setRows([]);
        setAvifNotice("");
        setProgress({});
        setError("");
    }

    function changeSetting(update: () => void) {
        clearAdvanced();
        update();
    }

    function clearOutcome() {
        if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
        resultUrl.current = null;
        setOutcome(null);
    }

    function clearSelection() {
        generation.current += 1;
        compressing.current = false;
        clearOutcome();
        clearAdvanced();
        if (sourceUrl.current) URL.revokeObjectURL(sourceUrl.current);
        sourceUrl.current = null;
        setSource(null);
        setQuality(DEFAULT_QUALITY);
        setError("");
        setSelecting(false);
        setState("idle");
    }

    function reset() {
        clearSelection();
        if (fileInput.current) fileInput.current.value = "";
        if (batchInput.current) batchInput.current.value = "";
        setFiles([]);
        setMaximum("");
        setAllowResize(false);
        setLosslessPngFallback(true);
        setNominalQuality(DEFAULT_QUALITY);
        setMinimumQuality(DEFAULT_QUALITY);
    }

    function changeMode(next: CompressionMode) {
        if (next === "batch" || mode === "batch" || selecting || compressing.current) reset();
        else {
            clearOutcome();
            clearAdvanced();
            setState(source ? "selected" : "idle");
        }
        setMode(next);
    }

    async function selectFile(event: ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0];
        clearSelection();
        if (!file) return;
        const token = generation.current;
        const sizeError = validateImageCompressorSize(file.size);
        if (sizeError) { setError(sizeError); setState("validation failure"); return; }
        setSelecting(true);
        setState("processing");
        try {
            const pending = advancedDrain.current;
            if (pending) await pending;
            if (token !== generation.current) return;
            const format = await readImageCompressorFormat(file);
            if (token !== generation.current) return;
            const dimension = await inspectImageCompressor(file);
            if (token !== generation.current) return;
            const url = URL.createObjectURL(file);
            sourceUrl.current = url;
            setTargetFormat(format);
            setSource({ file, format, url, ...dimension });
            setState("selected");
        } catch (failure) {
            if (token !== generation.current) return;
            setError(failure instanceof ImageCompressorError ? failure.message : "Couldn't open this image. Choose it again or try a different file.");
            setState("validation failure");
        } finally { if (token === generation.current) setSelecting(false); }
    }

    function changeQuality(value: number) {
        clearOutcome();
        setQuality(value);
        setError("");
        setState(source ? "selected" : "idle");
    }

    async function compress(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        measurement.interact();
        if (!source || selecting || compressing.current || advancedJob.current || archiveJob.current) return;
        clearOutcome();
        setError("");
        const qualityError = source.format === "png" ? null : validateImageCompressorQuality(quality);
        if (qualityError) { setError(qualityError); setState("validation failure"); return; }
        const token = ++generation.current;
        compressing.current = true;
        setLegacyWork(count => count + 1);
        setState("processing");
        measurement.attempt();
        try {
            const blob = await compressImage(source.file, source.format, quality);
            if (token !== generation.current) return;
            const savings = imageCompressorSavings(source.file.size, blob.size);
            const url = savings.reduced ? URL.createObjectURL(blob) : null;
            resultUrl.current = url;
            setOutcome({ ...savings, outputBytes: blob.size, url, filename: imageCompressorFilename(source.file.name, source.format) });
            setState("success");
            measurement.succeed();
        } catch (failure) {
            if (token !== generation.current) return;
            measurement.fail();
            setError(failure instanceof ImageCompressorError ? failure.message : "Couldn't compress this image. Reset the tool and try again.");
            setState("processing failure");
        } finally {
            if (token === generation.current) compressing.current = false;
            if (mounted.current) setLegacyWork(count => count - 1);
        }
    }

    function selectBatch(event: ChangeEvent<HTMLInputElement>) {
        clearAdvanced();
        const selection = Array.from(event.target.files ?? []);
        const bytes = selection.reduce((total, file) => total + file.size, 0);
        if (selection.length > 20 || bytes > MAX_SOURCE_BYTES) {
            setFiles([]);
            event.target.value = "";
            setError("Choose at most 20 images totaling no more than 25 MiB.");
            return;
        }
        setFiles(selection.map(file => ({ id: "source-" + ++sequence.current, file })));
    }

    async function runAdvanced(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (advancedJob.current || archiveJob.current || legacyWork || selecting || (mode === "batch" ? !files.length : !source)) return;
        clearAdvanced();
        const targetMode = mode === "target" || (mode === "batch" && batchMode === "target");
        const maxBytes = Number(maximum);
        const selected = mode === "batch" ? batchFormat : targetFormat;
        if (!selected || (targetMode && (!/^\d+$/.test(maximum) || !Number.isSafeInteger(maxBytes) || maxBytes <= 0))) {
            setError("Choose an output format and enter a positive whole-number byte target when using Target size.");
            return;
        }
        const options = (format: NativeCompressionFormat): AdvancedCompressionOptions => targetMode
            ? { mode: "target", format, maxBytes, qualityFloor: format === "png" ? null : minimumQuality, allowResize,
                ...(format === "png" && { losslessPngFallback }) }
            : { mode: "quality", format, quality: format === "png" ? null : nominalQuality };
        const sourceId = "selection-" + generation.current;
        const queue: ImageBatchEntry<Work>[] = mode === "batch"
            ? files.map(({ id, file }, ordinal) => ({ id, sourceId: id, ordinal, request: { file, options: options(selected) } }))
            : (mode === "compare" ? ["jpeg", "webp"] as const : [selected]).map((format, ordinal) => ({
                id: format, sourceId, variantId: mode === "compare" ? format : undefined, ordinal,
                request: { file: source!.file, options: options(format) },
            }));
        if (mode === "compare" && source) queue.push({ id: "avif", sourceId, variantId: "avif", ordinal: queue.length,
            request: { file: source.file, options: { mode: "compare", format: "avif", quality: nominalQuality } } });
        const controller = new AbortController();
        const drain = Promise.withResolvers<void>();
        advancedJob.current = controller;
        advancedDrain.current = drain.promise;
        const token = advancedToken.current;
        setAdvancedActive(true);
        setProgress(Object.fromEntries(queue.map(entry => [entry.id, "queued"])));
        measurement.attempt();
        const targetDetails = new Map<string, FailureDetail>();
        async function execute(entry: ImageBatchEntry<Work>, signal: AbortSignal) {
            const result = await compressAdvancedImage({ sourceId: entry.sourceId, variantId: entry.variantId,
                ...entry.request, signal });
            if (!result.ok && result.detail && (result.code === "target-not-met" || result.detail.reason === "lossless-png")) {
                targetDetails.set(entry.id, result.detail);
            }
            return result;
        }
        try {
            let items: readonly ImageBatchItemResult[];
            let wasCancelled = false;
            if (mode === "target") {
                const entry = queue[0];
                setProgress({ [entry.id]: "running" });
                const outcome = await execute(entry, controller.signal);
                wasCancelled = controller.signal.aborted || (!outcome.ok && outcome.code === "cancelled");
                items = [{ id: entry.id, ordinal: 0, outcome: wasCancelled ? { ok: false, code: "cancelled" } : outcome }];
            } else {
                const batch = await runImageBatch(queue, { maxItems: 20, maxRetainedBytes: MAX_SOURCE_BYTES,
                    signal: controller.signal, run: execute, onProgress: event => {
                        if (token === advancedToken.current) setProgress(current => ({ ...current, [event.id]: event.state }));
                    } });
                if (token !== advancedToken.current) return;
                if (!batch.ok) {
                    if (!controller.signal.aborted) { measurement.fail(); setError(failureMessage(batch.code)); }
                    return;
                }
                items = batch.value.items;
                wasCancelled = batch.value.status === "cancelled";
            }
            if (token !== advancedToken.current) return;
            const avif = items.find(item => item.id === "avif");
            if (avif && !avif.outcome.ok && avif.outcome.code !== "cancelled") {
                setAvifNotice(avif.outcome.code === "resource-limit" ? "AVIF is unavailable at this image size." :
                    avif.outcome.code === "runtime-unavailable" ? "AVIF is unavailable in this browser." :
                    "An AVIF output could not be created and verified.");
            }
            const eligible = items.filter(item => item.outcome.ok && item.outcome.value.facts.kind === "still-raster" &&
                (mode !== "batch" || batchMode !== "quality" || item.outcome.value.byteLength < queue[item.ordinal].request.file.size));
            let names = allocateArchiveNames(eligible.map(item => item.outcome.ok ? item.outcome.value.filename : ""));
            if (!names.ok) {
                names = allocateArchiveNames(eligible.map(item => {
                    const { format } = queue[item.ordinal].request.options;
                    const name = "image-" + (item.ordinal + 1);
                    return format === "avif" ? name + "-compressed.avif" : imageCompressorFilename(name, format);
                }));
            }
            const assigned = new Map(eligible.map((item, index) => [item.id, names.ok ? names.value[index] : ""]));
            const display = items.filter(item => item.id !== "avif" || item.outcome.ok).map((item): ResultRow => {
                const entry = queue[item.ordinal];
                const { options, file } = entry.request;
                const row = { id: item.id, label: mode === "compare" ? (options.format === "avif" ? "AVIF" : IMAGE_COMPRESSOR_ENCODING[options.format].label) : file.name,
                    sourceBytes: file.size, format: options.format };
                if (!item.outcome.ok) {
                    const limit = targetDetails.get(item.id);
                    const error = limit?.reason === "lossless-png"
                        ? item.outcome.code === "resource-limit"
                            ? "Lossless PNG optimization exceeded the processing limit. Turn it off to retry with native PNG."
                            : "Couldn’t create or verify the lossless PNG. Turn optimization off to retry with native PNG."
                        : failureMessage(item.outcome.code);
                    return { ...row, status: item.outcome.code === "cancelled" ? "cancelled" : "failed", error, limit };
                }
                const artifact = item.outcome.value;
                if (artifact.facts.kind !== "still-raster") return { ...row, status: "failed", error: failureMessage("protocol-failed") };
                const output = { byteLength: artifact.byteLength, dimensions: artifact.facts.dimensions, losses: artifact.losses,
                    losslessPng: "losslessPng" in artifact && artifact.losslessPng === true };
                const filename = assigned.get(item.id);
                if (!filename) return { ...row, output, status: "no-reduction" };
                const url = URL.createObjectURL(artifact.blob);
                advancedUrls.current.push(url);
                return { ...row, output, status: "ready", download: { artifact, filename, url } };
            });
            setCancelled(wasCancelled);
            setRows(display);
            if (!wasCancelled) {
                if (display.some(row => row.download)) measurement.succeed();
                else measurement.fail();
            }
        } catch {
            if (token !== advancedToken.current || controller.signal.aborted) return;
            clearAdvanced();
            measurement.fail();
            setError("Couldn’t finish compression. Reset the tool and try again.");
        } finally {
            if (advancedDrain.current === drain.promise) advancedDrain.current = null;
            drain.resolve();
            if (advancedJob.current === controller) {
                advancedJob.current = null;
                if (mounted.current) setAdvancedActive(false);
            }
        }
    }

    async function makeZip() {
        if (archiveJob.current || advancedJob.current || !ready.length ||
            ((cancelled || ready.length !== rows.length) && !confirmed)) return;
        const controller = new AbortController();
        const drain = Promise.withResolvers<void>();
        const token = advancedToken.current;
        archiveJob.current = controller;
        advancedDrain.current = drain.promise;
        setArchiveActive(true);
        setError("");
        try {
            const archive = await packageImageArchive(ready.map(row => ({ name: row.filename, blob: row.artifact.blob })), controller.signal);
            if (token !== advancedToken.current || controller.signal.aborted) return;
            if (!archive.ok) { setError("Couldn’t package the results. Download the files individually or try again."); return; }
            const verified = await verifyImageOutput({ artifactId: "compression-zip", sourceId: "compression-batch",
                filename: "compressed-images.zip", blob: archive.value.blob, expected: { kind: "archive", format: "zip", entries: archive.value.entries },
                losses: [], signal: controller.signal }, readImageArchiveOutput);
            if (token !== advancedToken.current || controller.signal.aborted) return;
            if (!verified.ok) { setError("Couldn’t verify the ZIP. Download the files individually or try again."); return; }
            const url = URL.createObjectURL(verified.value.blob);
            ownedZip.current = url;
            setArchiveUrl(url);
            const link = document.createElement("a");
            link.href = url;
            link.download = "compressed-images.zip";
            measurement.download();
            link.click();
        } catch {
            if (token === advancedToken.current && !controller.signal.aborted) setError("Couldn’t prepare the ZIP.");
        } finally {
            if (advancedDrain.current === drain.promise) advancedDrain.current = null;
            drain.resolve();
            if (archiveJob.current === controller) {
                archiveJob.current = null;
                if (mounted.current) setArchiveActive(false);
            }
        }
    }

    const busy = state === "processing";
    const ready = rows.flatMap(row => row.download ? [row.download] : []);
    const targetsBytes = mode === "target" || (mode === "batch" && batchMode === "target");
    const configuredFormat = mode === "batch" ? batchFormat : targetFormat;
    const requireConfirmation = cancelled || ready.length !== rows.length;
    return <div onChangeCapture={measurement.interact} className="min-w-0 space-y-4">
        <p className="text-sm text-text-muted">Processed locally in your browser. Your image is not uploaded.</p>
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(280px,320px)_minmax(0,1fr)] lg:items-start">
        <div className="contents order-1 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:order-none lg:flex lg:flex-col lg:gap-4">
        {mode === "batch" ? <ToolSurface kind="work" className="order-1 space-y-2 lg:order-none">
            <label className="block font-medium">Choose batch images
                <input type="file" multiple accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    ref={batchInput} onChange={selectBatch} className="tool-control" />
            </label>
            <p className="text-sm text-text-muted">{files.length} files · {formatImageCompressorBytes(files.reduce((bytes, entry) => bytes + entry.file.size, 0))}</p>
            {files.length > 0 && <ol className="list-inside list-decimal break-words text-sm">
                {files.map(({ id, file }) => <li key={id}>{file.name}</li>)}
            </ol>}
        </ToolSurface> : <div className="order-1 min-w-0 lg:order-none">
        <ImageSourcePanel titleId="compressor-source-title" inputRef={fileInput} onChange={selectFile} selecting={selecting} showPreview={false}
            source={source ? { name: source.file.name, width: source.width, height: source.height,
                formattedBytes: formatImageCompressorBytes(source.file.size), formatLabel: IMAGE_COMPRESSOR_ENCODING[source.format].label, previewUrl: source.url } : null} />
        </div>}
        <label className={`order-3 block ${SURFACE_CLASS} lg:order-none`}>Compression mode
            <select aria-label="Compression mode" className="tool-control" value={mode}
                onChange={event => changeMode(event.target.value as CompressionMode)}>
                <option value="quality">Quality</option><option value="target">Target size</option>
                <option value="compare">Compare formats</option><option value="batch">Batch</option>
            </select>
        </label>
        {mode === "quality" ? <form onSubmit={compress} className={`order-3 ${SURFACE_CLASS} lg:order-none`} aria-labelledby="compressor-controls-title" noValidate>
            <h2 id="compressor-controls-title" className="tool-heading">Compression settings</h2>
            {source && source.format !== "png" && <>
                <label className="block space-y-2"><span className="block font-medium">Quality</span>
                    <input type="range" min="10" max="100" step="5" value={quality} onChange={event => changeQuality(Number(event.target.value))} disabled={busy} className="block w-full accent-accent" />
                </label>
                <p className="text-sm">Current quality: {quality}</p>
                <p className="text-sm text-text-muted">Lower quality usually reduces file size, but may reduce visual fidelity.</p>
            </>}
            {source?.format === "png" && <p className="text-sm text-text-muted">PNG uses lossless browser re-encoding. Some PNG files may not become smaller.</p>}
            <div className="flex flex-wrap gap-3">
                <button type="submit" disabled={!source || busy || advancedActive || archiveActive} className="tool-action-primary">{busy && !selecting ? "Compressing…" : "Compress image"}</button>
                <button type="button" onClick={reset} className="tool-action-secondary">Reset</button>
            </div>
            <p className="text-sm text-text-muted">The output keeps the original image format and dimensions. Metadata preservation is not guaranteed.</p>
        </form> : <form onSubmit={runAdvanced} className={`order-3 ${SURFACE_CLASS} lg:order-none`} aria-labelledby="compressor-advanced-title" noValidate>
            <h2 id="compressor-advanced-title" className="tool-heading">
                {mode === "compare" ? "Compare formats" : mode === "batch" ? "Batch compression" : "Target size"}
            </h2>
            {mode === "batch" && <label className="block">Batch operation
                <select aria-label="Batch operation" className="tool-control" value={batchMode}
                    onChange={event => changeSetting(() => setBatchMode(event.target.value as "quality" | "target"))}>
                    <option value="quality">Quality</option><option value="target">Target size</option>
                </select>
            </label>}
            {mode !== "compare" && <label className="block">Output format
                <select aria-label="Output format" className="tool-control" value={configuredFormat} onChange={event => {
                    const value = event.target.value as NativeCompressionFormat;
                    changeSetting(() => { if (mode === "batch") setBatchFormat(value); else setTargetFormat(value); });
                }}>
                    {mode === "batch" && <option value="">Choose an output format</option>}
                    {formats.map(format => <option value={format} key={format}>{IMAGE_COMPRESSOR_ENCODING[format].label}</option>)}
                </select>
            </label>}
            {targetsBytes && <>
                <label className="block">Maximum output bytes
                    <input className="tool-control" type="number" min="1" step="1" value={maximum}
                        onChange={event => changeSetting(() => setMaximum(event.target.value))} />
                </label>
                {configuredFormat && configuredFormat !== "png" && <label className="block">Minimum quality
                    <input className="tool-control" type="number" min="10" max="100" step="5" value={minimumQuality}
                        onChange={event => changeSetting(() => setMinimumQuality(Number(event.target.value)))} />
                </label>}
                <label className="flex items-center gap-2"><input type="checkbox" className="accent-accent" checked={allowResize}
                    onChange={event => changeSetting(() => setAllowResize(event.target.checked))} />Allow smaller dimensions</label>
                {configuredFormat === "png" && <label className="flex items-center gap-2">
                    <input type="checkbox" className="accent-accent" checked={losslessPngFallback}
                        onChange={event => changeSetting(() => setLosslessPngFallback(event.target.checked))} />
                    Try lossless PNG optimization
                </label>}
                <p className="text-sm text-text-muted">{configuredFormat === "png" ? "Tries native PNG first at each size." :
                    "Tries quality 100 down to the minimum, in steps of five."}
                    {allowResize ? " Tries the original dimensions, then 75%, 50%, 35% and 25%." : " Dimensions stay locked."}</p>
            </>}
            {!targetsBytes && (mode === "compare" || (configuredFormat && configuredFormat !== "png")) && <label className="block">Nominal quality
                <input type="number" min="10" max="100" step="5" className="tool-control" value={nominalQuality}
                    onChange={event => changeSetting(() => setNominalQuality(Number(event.target.value)))} />
            </label>}
            {mode === "compare" && <p className="text-sm text-text-muted">JPEG uses a white background. WebP and AVIF support transparency. Quality settings differ by encoder.</p>}
            {mode === "compare" && <a className="text-sm underline underline-offset-4" href="/licenses/jsquash-avif-2.1.1/NOTICE.html">AVIF encoder licenses</a>}
            <div className="flex flex-wrap gap-2">
                <button type="submit" className="tool-action-primary"
                    disabled={advancedActive || archiveActive || legacyWork > 0 || selecting || (mode === "batch" ? !files.length : !source)}>
                    {mode === "compare" ? "Compare JPEG, WebP and AVIF" : mode === "batch" ? "Compress batch" : "Find target size"}
                </button>
                {advancedActive && <button type="button" className="tool-action-secondary" onClick={() => advancedJob.current?.abort()}>Cancel</button>}
                <button type="button" onClick={reset} className="tool-action-secondary">Reset</button>
            </div>
        </form>}
        </div>
        <div className="contents order-2 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:order-none lg:flex lg:flex-col lg:gap-4">
        {mode !== "batch" && <ToolSurface kind={outcome?.url || ready.length ? "result" : "preview"} aria-label="Image preview and result" className="order-2 flex min-h-[300px] items-center justify-center overflow-hidden p-3 sm:min-h-[380px] lg:min-h-[440px] lg:order-none lg:p-6">
            {mode !== "quality" && ready.length ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={ready[0].url} alt="Verified compression preview" className="block max-h-[min(50vh,480px)] w-full object-contain" />
            ) : outcome?.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={outcome.url} alt="Compressed image preview" className="block max-h-[min(50vh,480px)] w-full object-contain" />
            ) : source ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={source.url} alt="Selected source image preview" className="block max-h-[min(50vh,480px)] w-full object-contain" />
            ) : <p className="max-w-xs text-center text-sm text-text-muted">Choose an image to see its preview here. Your image stays in this browser.</p>}
        </ToolSurface>}

        {error && <div role="alert" data-tone="error" className="tool-feedback order-5 lg:order-none">{error}</div>}
        {outcome && source && <ToolSurface kind="result" className="order-4 space-y-4 lg:order-none" aria-labelledby="compressor-result-title" aria-live="polite">
            <h2 id="compressor-result-title" className="tool-heading">{outcome.reduced ? "Compressed image ready" : "No smaller file produced"}</h2>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div><dt className="text-text-muted">Source size</dt><dd>{formatImageCompressorBytes(source.file.size)} ({source.file.size} bytes)</dd></div>
                <div><dt className="text-text-muted">{outcome.reduced ? "Compressed size" : "Candidate encoded size"}</dt><dd>{formatImageCompressorBytes(outcome.outputBytes)} ({outcome.outputBytes} bytes)</dd></div>
                <div><dt className="text-text-muted">Source and output dimensions</dt><dd>{source.width} × {source.height} px</dd></div>
                <div><dt className="text-text-muted">Format</dt><dd>{IMAGE_COMPRESSOR_ENCODING[source.format].label}</dd></div>
                {outcome.reduced && <div><dt className="text-text-muted">Savings</dt><dd>{outcome.bytesSaved} bytes saved ({outcome.percentSaved.toFixed(1)}% reduction)</dd></div>}
            </dl>
            {!outcome.reduced && <p>This browser and these settings did not produce a smaller file. {source.format === "png" ? "Native lossless PNG re-encoding cannot reduce every PNG." : "Try lowering Quality."}</p>}
            {outcome.reduced && outcome.url && <>
                <a href={outcome.url} download={outcome.filename} onClick={event => { if (!event.defaultPrevented && resultUrl.current === outcome.url) measurement.download(); }} className="tool-action-primary">Download compressed image</a>
            </>}
        </ToolSurface>}
        {mode !== "quality" && (advancedActive || rows.length > 0) &&
            <ToolSurface kind="result" aria-labelledby="advanced-compression-results" className="order-4 space-y-4 lg:order-none">
                <h2 className="tool-heading" id="advanced-compression-results">Compression results</h2>
                <p role="status">{advancedActive ? "Processing images…" :
                    (cancelled ? "Cancelled. " : "") + ready.length + " of " + rows.length + " outputs ready for download."}</p>
                {avifNotice && <p role="status">{avifNotice}</p>}
                {targetsBytes && rows.length > 0 && <p>Requested target: {maximum} bytes.</p>}
                {advancedActive && <ol className="list-inside list-decimal text-sm">
                    {Object.entries(progress).map(([id, state]) => <li key={id}>{state}</li>)}
                </ol>}
                <ul className="space-y-3">
                    {rows.map((row, index) => <li key={row.id} className="min-w-0 space-y-2 break-words rounded border border-panel-border p-3">
                        <p className="font-medium">{row.label}</p>
                        {row.output && <>
                            <p>{row.format === "avif" ? "AVIF" : IMAGE_COMPRESSOR_ENCODING[row.format].label} · {row.output.dimensions.width} × {row.output.dimensions.height} px · {row.output.byteLength} bytes</p>
                            <p>{row.output.losslessPng && row.output.byteLength >= row.sourceBytes
                                ? "No reduction from the source. "
                                : `Savings: ${row.sourceBytes - row.output.byteLength} bytes. `}
                                Source: {row.sourceBytes} bytes.</p>
                            {row.output.losslessPng && <p>Lossless PNG optimization preserved the normalized pixels.</p>}
                            <p className="text-sm text-text-muted">Metadata may be removed; color is normalized to 8-bit sRGB.
                                {row.output.losses.includes("lossy-encoding") && " Lossy encoding."}
                                {row.output.losses.includes("alpha-flattened") && " Transparency flattened onto white."}</p>
                        </>}
                        {row.status === "no-reduction" && <p>No smaller file produced.</p>}
                        {row.status === "cancelled" && <p>Cancelled</p>}
                        {row.status === "failed" && <p role="alert">{row.error}
                            {row.limit?.observedBytes !== undefined && row.limit.dimensions &&
                                ` Smallest verified attempt: ${row.limit.observedBytes} bytes at ${row.limit.dimensions.width} × ${row.limit.dimensions.height} px.`}</p>}
                        {row.download && <a href={row.download.url} download={row.download.filename} className="tool-action-secondary"
                            onClick={event => { if (!event.defaultPrevented) measurement.download(); }}>
                            {mode === "compare" ? `Download ${row.label}` : mode === "batch" ? `Download result ${index + 1}` : "Download target result"}
                        </a>}
                    </li>)}
                </ul>
                {mode === "batch" && ready.length > 0 && <>
                    {requireConfirmation && <label className="flex items-center gap-2">
                        <input type="checkbox" className="accent-accent" checked={confirmed} disabled={archiveActive}
                            onChange={event => setConfirmed(event.target.checked)} />
                        Download successful outputs only ({ready.length} of {rows.length})
                    </label>}
                    {archiveUrl && (!requireConfirmation || confirmed)
                        ? <a href={archiveUrl} download="compressed-images.zip" className="tool-action-primary"
                            onClick={event => { if (!event.defaultPrevented) measurement.download(); }}>Download ZIP</a>
                        : <button type="button" disabled={archiveActive || (requireConfirmation && !confirmed)}
                            className="tool-action-primary" onClick={makeZip}>{archiveActive ? "Preparing ZIP…" : "Download ZIP"}</button>}
                    {archiveActive && <button type="button" className="tool-action-secondary"
                        onClick={() => archiveJob.current?.abort()}>Cancel ZIP</button>}
                </>}
            </ToolSurface>}
        </div>
        </div>
    </div>;
}
