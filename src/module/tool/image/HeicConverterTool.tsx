"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type { ToolComponentProp } from "../type";
import { toolSurfaceClassName, ToolSurface } from "@/component/tool/ToolSurface";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import { formatImageFileBytes, MAX_SOURCE_BYTES, validateImageFileSize } from "./imageFile";
import { HEIC_DEFAULT_OUTPUT, HEIC_DEFAULT_QUALITY, HEIC_OUTPUT, heicFilename, type HeicConverterTarget, type HeicPhotoOptions, type HeicPhotoTarget } from "./heicConverter";
import { startHeicItemOperation, startHeicOperation, type HeicOperation } from "./heicConverter.client";
import { HeicProcessingError, type HeicContainerFacts } from "./heicConverter.workerType";
import type { HeicBatchSource, HeicSelectedJob } from "./heicConverterBatch.client";
import type { ImageBatchItemState, ImageBatchOutcome } from "./imageBatch.client";
import type { VerifiedArtifact } from "./imageOutputVerification.client";

type HeicConverterState = "idle" | "selected" | "processing" | "success" | "validation failure" | "processing failure";
interface HeicSource { file: File; width: number; height: number; url: string }
interface HeicOutcome { bytes: number; target: HeicConverterTarget; url: string; filename: string; width: number; height: number }
const SURFACE_CLASS = toolSurfaceClassName("work", "space-y-4");

export function HeicConverterTool({ toolId }: ToolComponentProp) {
    const measurement = useToolMeasurement(toolId, "heic-converter");
    const [batch, setBatch] = useState(false);
    const [state, setState] = useState<HeicConverterState>("idle");
    const [source, setSource] = useState<HeicSource | null>(null);
    const [outcome, setOutcome] = useState<HeicOutcome | null>(null);
    const [output, setOutput] = useState<HeicConverterTarget>(HEIC_DEFAULT_OUTPUT);
    const [quality, setQuality] = useState(HEIC_DEFAULT_QUALITY);
    const [reading, setReading] = useState(false);
    const [error, setError] = useState("");
    const generation = useRef(0);
    const active = useRef<HeicOperation | null>(null);
    const sourceUrl = useRef<string | null>(null);
    const resultUrl = useRef<string | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);

    useEffect(() => () => {
        generation.current += 1;
        active.current?.cancel();
        active.current = null;
        if (sourceUrl.current) URL.revokeObjectURL(sourceUrl.current);
        if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
        sourceUrl.current = null;
        resultUrl.current = null;
    }, []);

    function invalidate() {
        generation.current += 1;
        active.current?.cancel();
        active.current = null;
    }

    function clearOutcome() {
        if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
        resultUrl.current = null;
        setOutcome(null);
    }

    function clearSelection() {
        invalidate();
        clearOutcome();
        if (sourceUrl.current) URL.revokeObjectURL(sourceUrl.current);
        sourceUrl.current = null;
        setSource(null);
        setOutput(HEIC_DEFAULT_OUTPUT);
        setQuality(HEIC_DEFAULT_QUALITY);
        setReading(false);
        setError("");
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
        const sizeError = validateImageFileSize(file.size);
        if (sizeError) { setError(sizeError); setState("validation failure"); return; }
        const token = generation.current;
        setReading(true);
        setState("processing");
        try {
            const operation = startHeicOperation({ id: token, operation: "inspect", file });
            active.current = operation;
            const response = await operation.promise;
            if (token !== generation.current) return;
            if (response.status !== "inspected") throw new HeicProcessingError("worker-response-invalid");
            const url = URL.createObjectURL(response.previewBlob);
            sourceUrl.current = url;
            setSource({ file, width: response.sourceWidth, height: response.sourceHeight, url });
            setState("selected");
        } catch (failure) {
            if (token !== generation.current) return;
            setError(failure instanceof HeicProcessingError ? failure.message : "Couldn't open this HEIC image. Choose it again or try a different file.");
            setState("validation failure");
        } finally {
            if (token === generation.current) { active.current = null; setReading(false); }
        }
    }

    function clearConfiguredResult() {
        invalidate();
        clearOutcome();
        setError("");
        setState(source ? "selected" : "idle");
    }

    async function convert(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        measurement.interact();
        if (!source || reading || active.current) return;
        clearOutcome();
        setError("");
        const token = ++generation.current;
        setState("processing");
        measurement.attempt();
        try {
            const operation = startHeicOperation({ id: token, operation: "convert", file: source.file, target: output,
                ...(output === "jpeg" ? { quality } : {}) });
            active.current = operation;
            const response = await operation.promise;
            if (token !== generation.current) return;
            if (response.status !== "converted" || response.sourceWidth !== source.width || response.sourceHeight !== source.height) {
                throw new HeicProcessingError("worker-response-invalid");
            }
            const url = URL.createObjectURL(response.blob);
            resultUrl.current = url;
            setOutcome({ bytes: response.blob.size, target: output, url, filename: heicFilename(source.file.name, output), width: response.sourceWidth, height: response.sourceHeight });
            setState("success");
            measurement.succeed();
        } catch (failure) {
            if (token !== generation.current) return;
            measurement.fail();
            setError(failure instanceof HeicProcessingError ? failure.message : "Couldn't convert this HEIC image. Reset the tool and try again.");
            setState("processing failure");
        } finally { if (token === generation.current) active.current = null; }
    }

    const busy = state === "processing";
    return <div onChangeCapture={measurement.interact} className="min-w-0 space-y-4">
        <p className="text-sm text-text-muted">Processed locally in your browser. Your image is not uploaded.</p>
        <p className="text-sm text-text-muted">
            <a className="underline" href="/licenses/heic-to-1.5.2-rebuild.2/NOTICE.txt">HEIC decoder licenses</a> · <a className="underline" href="/licenses/heic-to-1.5.2-rebuild.2/corresponding-source.tar.gz">Corresponding source</a> · <a className="underline" href="/licenses/heic-to-1.5.2-rebuild.2/recipient-materials.tar.gz">Recipient materials</a> · <a className="underline" href="/licenses/heic-to-1.5.2-rebuild.2/application-integration.tar.gz">Corresponding application update</a> · <a className="underline" href="/licenses/heic-to-1.5.2-rebuild.2/production-application-v0.12.0.tar.gz">Production application source</a> · <a className="underline" href="/licenses/heic-to-1.5.2-rebuild.2/REBUILD.txt">Rebuild instructions</a>
        </p>
        <button type="button" className="tool-action-secondary" disabled={!batch && busy} onClick={() => {
            if (!batch) clearConfiguredResult();
            setBatch(!batch);
        }}>{batch ? "Single image" : "Batch conversion"}</button>
        {batch && <HeicBatchPanel measurement={measurement} />}
        {!batch && <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(280px,320px)_minmax(0,1fr)] lg:items-start">
        <div className="contents order-1 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:order-none lg:flex lg:flex-col lg:gap-4">
        <div className="order-1 min-w-0 lg:order-none">
        <section className={SURFACE_CLASS} aria-labelledby="heic-source-title">
            <h2 id="heic-source-title" className="tool-heading">Source HEIC image</h2>
            <label className="block space-y-2"><span className="block font-medium">Choose HEIC image</span>
                <input ref={fileInput} type="file" accept=".heic,.heif,image/heic,image/heif" onChange={selectFile}
                    className="tool-file-input text-sm" />
            </label>
            <p className="text-sm text-text-muted">Accepts supported HEIC and HEIF images. Maximum 25 MiB and 30 megapixels.</p>
            {reading && <p role="status" className="text-sm">Reading HEIC…</p>}
            {source && <div className="space-y-3">
                <p className="break-all text-sm">{source.file.name}</p>
                <p className="text-sm">Source: {source.width} × {source.height} px · {formatImageFileBytes(source.file.size)} ({source.file.size} bytes) · HEIC / HEIF</p>
            </div>}
        </section>
        </div>
        <form onSubmit={convert} className={`order-3 ${SURFACE_CLASS} lg:order-none`} aria-labelledby="heic-controls-title" noValidate>
            <h2 id="heic-controls-title" className="tool-heading">Conversion settings</h2>
            <div className="space-y-2"><label htmlFor="heic-output-format" className="block font-medium">Output format</label>
                <select id="heic-output-format" value={output} disabled={!source || busy} onChange={event => { clearConfiguredResult(); setOutput(event.target.value as HeicConverterTarget); }}
                    className="tool-control">
                    {HEIC_OUTPUT.map(target => <option key={target} value={target}>{target === "jpeg" ? "JPEG" : "PNG"}</option>)}
                </select>
            </div>
            {output === "png" && <p className="text-sm text-text-muted">PNG output is lossless, so no quality setting applies.</p>}
            {output === "jpeg" && <>
                <label className="block space-y-2"><span className="block font-medium">Quality</span>
                    <input type="range" min="10" max="100" step="5" value={quality} disabled={!source || busy}
                        onChange={event => { clearConfiguredResult(); setQuality(Number(event.target.value)); }} className="block w-full accent-accent" />
                </label>
                <p className="text-sm">Current quality: {quality}</p>
                <p className="text-sm text-text-muted">Lower quality may reduce visual fidelity. Transparent pixels are placed on a white background for JPEG.</p>
            </>}
            <div className="flex flex-wrap gap-3">
                <button type="submit" disabled={!source || busy} className="tool-action-primary">{busy && !reading ? "Converting…" : "Convert image"}</button>
                <button type="button" onClick={reset} className="tool-action-secondary">Reset</button>
            </div>
            <p className="text-sm text-text-muted">The output keeps the original dimensions. Metadata preservation is not guaranteed.</p>
        </form>
        </div>
        <div className="contents order-2 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:order-none lg:flex lg:flex-col lg:gap-4">
        <ToolSurface kind={outcome?.url ? "result" : "preview"} aria-label="Image preview and result" className="order-2 flex min-h-[300px] items-center justify-center overflow-hidden p-3 sm:min-h-[380px] lg:min-h-[440px] lg:order-none lg:p-6">
            {outcome?.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={outcome.url} alt="Converted image preview" className="block max-h-[min(50vh,480px)] w-full object-contain" />
            ) : source ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={source.url} alt="Selected HEIC source preview" className="block max-h-[min(50vh,480px)] w-full object-contain" />
            ) : <p className="max-w-xs text-center text-sm text-text-muted">Choose an image to see its preview here. Your image stays in this browser.</p>}
        </ToolSurface>

        {error && <div role="alert" data-tone="error" className="tool-feedback order-5 lg:order-none">{error}</div>}
        {outcome && source && <ToolSurface kind="result" className="order-4 space-y-4 lg:order-none" aria-labelledby="heic-result-title" aria-live="polite">
            <h2 id="heic-result-title" className="tool-heading">Converted image ready</h2>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div><dt className="text-text-muted">Source format</dt><dd>HEIC / HEIF</dd></div>
                <div><dt className="text-text-muted">Output format</dt><dd>{outcome.target === "jpeg" ? "JPEG" : "PNG"}</dd></div>
                <div><dt className="text-text-muted">Source dimensions</dt><dd>{source.width} × {source.height} px</dd></div>
                <div><dt className="text-text-muted">Output dimensions</dt><dd>{outcome.width} × {outcome.height} px</dd></div>
                <div><dt className="text-text-muted">Source size</dt><dd>{formatImageFileBytes(source.file.size)} ({source.file.size} bytes)</dd></div>
                <div><dt className="text-text-muted">Output size</dt><dd>{formatImageFileBytes(outcome.bytes)} ({outcome.bytes} bytes)</dd></div>
            </dl>
            <a href={outcome.url} download={outcome.filename} onClick={event => { if (!event.defaultPrevented && resultUrl.current === outcome.url) measurement.download(); }} className="tool-action-primary">Download converted image</a>
        </ToolSurface>}
        </div>
        </div>}
    </div>;
}

interface HeicDownload { artifact: VerifiedArtifact; url: string }
type HeicInspection = { facts: HeicContainerFacts } | { error: string };

function itemKey(sourceId: string, itemId: string) {
    return JSON.stringify([sourceId, itemId]);
}

const BATCH_STATE: Record<ImageBatchItemState, string> = {
    queued: "Queued", running: "Processing", verifying: "Verifying",
    completed: "Completed", failed: "Failed", cancelled: "Cancelled",
};

const BATCH_FAILURE: Record<string, string> = {
    "invalid-source": "Choose a non-empty HEIC or HEIF file.",
    "unsupported-format": "The file does not contain supported HEIC or HEIF content.",
    "resource-limit": "The source or retained result exceeds a processing limit.",
    "decode-failed": "The decoder could not open this photo. Try a different file.",
    "encode-failed": "The browser could not encode this photo. Try another output format.",
    "verification-failed": "The output failed verification. Try another format.",
};

function HeicBatchPanel({ measurement }: { measurement: ReturnType<typeof useToolMeasurement> }) {
    const [sources, setSources] = useState<HeicBatchSource[]>([]);
    const [target, setTarget] = useState<HeicPhotoTarget>("jpeg");
    const [quality, setQuality] = useState(HEIC_DEFAULT_QUALITY);
    const [statuses, setStatuses] = useState<Record<string, ImageBatchItemState>>({});
    const [outcome, setOutcome] = useState<ImageBatchOutcome>();
    const [downloads, setDownloads] = useState<HeicDownload[]>([]);
    const [archive, setArchive] = useState<HeicDownload>();
    const [preview, setPreview] = useState<string>();
    const [busy, setBusy] = useState<"inspect" | "convert" | "archive">();
    const [error, setError] = useState("");
    const [selectItems, setSelectItems] = useState(false);
    const [inspections, setInspections] = useState<Record<string, HeicInspection>>({});
    const [selection, setSelection] = useState<ReadonlySet<string>>(() => new Set());
    const active = useRef<AbortController | undefined>(undefined);
    const [inspectionStatus, setInspectionStatus] = useState<"idle" | "ready" | "cancelled">("idle");
    const inspectionGeneration = useRef<AbortController | undefined>(undefined);
    const urls = useRef(new Set<string>());
    const input = useRef<HTMLInputElement>(null);
    const sequence = useRef(0);

    useEffect(() => {
        const owned = urls.current;
        return () => {
            active.current?.abort();
            active.current = undefined;
            inspectionGeneration.current?.abort();
            inspectionGeneration.current = undefined;
            owned.forEach(url => URL.revokeObjectURL(url));
            owned.clear();
        };
    }, []);

    function clearResults() {
        active.current?.abort();
        active.current = undefined;
        urls.current.forEach(url => URL.revokeObjectURL(url));
        urls.current.clear();
        setBusy(undefined);
        setOutcome(undefined);
        setStatuses({});
        setDownloads([]);
        setArchive(undefined);
        setPreview(undefined);
        setError("");
    }

    function own(artifact: VerifiedArtifact): HeicDownload {
        const url = URL.createObjectURL(artifact.blob);
        urls.current.add(url);
        return { artifact, url };
    }

    function clearInspection() {
        inspectionGeneration.current?.abort();
        inspectionGeneration.current = undefined;
        setInspectionStatus("idle");
        setInspections({});
        setSelection(new Set());
    }

    async function inspectItems() {
        if (!selectItems || active.current || !sources.length) return;
        clearResults();
        clearInspection();
        if (sources.length > 20 || sources.reduce((bytes, source) => bytes + source.file.size, 0) > MAX_SOURCE_BYTES) {
            setError("Choose up to 20 files with a combined size of 25 MiB or less.");
            return;
        }
        const controller = new AbortController();
        const { signal } = controller;
        inspectionGeneration.current = controller;
        active.current = controller;
        setBusy("inspect");
        const inspected: Record<string, HeicInspection> = {};
        try {
            for (const [ordinal, { sourceId, file }] of sources.entries()) {
                try {
                    const reply = await startHeicItemOperation({ protocol: "heic-items-r9", operation: "inspect-items",
                        id: ordinal + 1, sourceId, file }, signal);
                    if (reply.status === "inspected") inspected[sourceId] = { facts: reply.facts };
                    else if (reply.status === "error") inspected[sourceId] = { error: new HeicProcessingError(reply.category).message };
                    else inspected[sourceId] = { error: "Could not verify the image list." };
                } catch (failure) {
                    if (signal.aborted) return;
                    inspected[sourceId] = { error: failure instanceof HeicProcessingError ? failure.message : "Could not inspect this container." };
                }
            }
            if (active.current === controller && !signal.aborted) {
                setInspections(inspected);
                setInspectionStatus("ready");
            }
        } finally {
            if (active.current === controller) {
                active.current = undefined;
                setBusy(undefined);
            }
        }
    }

    async function convert(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (active.current || !sources.length) return;
        const controller = selectItems ? inspectionGeneration.current : new AbortController();
        if (!controller || controller.signal.aborted || (selectItems && !selection.size)) return;
        if (selectItems && selection.size > 20) {
            setError("Choose up to 20 images to convert.");
            return;
        }
        clearResults();
        active.current = controller;
        setBusy("convert");
        try {
            const { convertHeicBatch, convertHeicSelectedBatch } = await import("./heicConverterBatch.client");
            if (active.current !== controller || controller.signal.aborted) return;
            measurement.attempt();
            const options: HeicPhotoOptions = target === "png" ? { target } : { target, quality };
            const jobs = sources.flatMap((source): HeicSelectedJob[] => {
                const inspected = inspections[source.sourceId];
                if (!inspected || !("facts" in inspected)) return [];
                return inspected.facts.items.filter(item => selection.has(itemKey(source.sourceId, item.itemId)))
                    .map(item => ({ ...source, facts: inspected.facts, itemId: item.itemId }));
            });
            const result = selectItems
                ? await convertHeicSelectedBatch({ jobs, signal: controller.signal, options })
                : await convertHeicBatch({ sources, signal: controller.signal, options,
                onProgress: ({ id, state }) => {
                    if (active.current === controller) setStatuses(current => ({ ...current, [id]: state }));
                },
            });
            if (active.current !== controller) return;
            if (!result.ok) {
                if (!controller.signal.aborted) setError(result.code === "resource-limit"
                    ? "Choose up to 20 files with a combined size of 25 MiB or less."
                    : "Choose valid HEIC or HEIF sources and conversion settings.");
                return;
            }
            const completed = result.value.items.flatMap(item => item.outcome.ok ? [own(item.outcome.value)] : []);
            setOutcome(result.value);
            setDownloads(completed);
            if (!controller.signal.aborted && completed.length) measurement.succeed();
            if (!controller.signal.aborted && !completed.length) measurement.fail();
        } catch {
            if (active.current === controller && !controller.signal.aborted) setError("Conversion could not finish. Reset or try another photo.");
        } finally {
            if (active.current === controller) {
                active.current = undefined;
                setBusy(undefined);
            }
        }
    }

    async function createArchive() {
        if (active.current || !downloads.length || archive) return;
        const controller = new AbortController();
        const { signal } = controller;
        active.current = controller;
        setBusy("archive");
        setError("");
        try {
            const [{ allocateArchiveNames, packageImageArchive }, { readImageArchiveOutput }, { verifyImageOutput }] = await Promise.all([
                import("./imageArchive.client"), import("./imageArchiveReadback.client"), import("./imageOutputVerification.client"),
            ]);
            if (signal.aborted) return;
            const names = allocateArchiveNames(downloads.map(({ artifact }) => artifact.filename));
            if (!names.ok) throw new Error("archive-names");
            const packaged = await packageImageArchive(downloads.map(({ artifact }, index) => ({
                name: names.value[index], blob: artifact.blob,
            })), signal);
            if (signal.aborted) return;
            if (!packaged.ok) throw new Error("archive-package");
            const verified = await verifyImageOutput({
                artifactId: "heic-photos-zip", sourceId: "heic-batch", blob: packaged.value.blob,
                filename: "heic-photos.zip", expected: { kind: "archive", format: "zip", entries: packaged.value.entries },
                losses: [], signal,
            }, readImageArchiveOutput);
            if (signal.aborted || active.current !== controller) return;
            if (!verified.ok) throw new Error("archive-verification");
            setArchive(own(verified.value));
        } catch {
            if (!signal.aborted && active.current === controller) setError("Could not create a verified ZIP. You can still download the photos individually.");
        } finally {
            if (active.current === controller) {
                active.current = undefined;
                setBusy(undefined);
            }
        }
    }

    function download(event: React.MouseEvent<HTMLAnchorElement>, url: string) {
        if (!event.defaultPrevented && urls.current.has(url)) measurement.download();
    }

    return <form className={SURFACE_CLASS} onSubmit={convert}>
        <label className="block space-y-2"><span className="block font-medium">Choose HEIC or HEIF photos</span>
            <input ref={input} type="file" multiple accept=".heic,.heif,image/heic,image/heif" disabled={!!busy}
                className="tool-file-input text-sm" onChange={event => {
                    clearResults();
                    clearInspection();
                    setSources(Array.from(event.target.files ?? [], file => ({ sourceId: `photo-${++sequence.current}`, file })));
                }} />
        </label>
        <p className="text-sm">{sources.length} selected · {formatImageFileBytes(sources.reduce((bytes, source) => bytes + source.file.size, 0))}</p>
        <label className="flex items-center gap-2"><input type="checkbox" checked={selectItems} disabled={!!busy} onChange={event => {
            clearResults();
            clearInspection();
            setSelectItems(event.target.checked);
        }} />Select images within each file</label>
        {selectItems && <div className="space-y-2">
            <button type="button" className="tool-action-secondary" disabled={!!busy || !sources.length} onClick={inspectItems}>Inspect images</button>
            {busy === "inspect" && <p role="status">Inspecting containers…</p>}
            <p className="text-sm text-text-muted">Choose up to 20 supported top-level images. Auxiliary images, thumbnails and sequences are excluded.</p>
        </div>}
        <ol className="space-y-2" aria-live="polite">
            {sources.map(({ file, sourceId }, ordinal) => {
                const result = !selectItems ? outcome?.items[ordinal]?.outcome : undefined;
                const item = !selectItems ? downloads.find(({ artifact }) => artifact.sourceId === sourceId) : undefined;
                const facts = item?.artifact.facts;
                const inspected = inspections[sourceId];
                return <li key={sourceId} className="min-w-0 space-y-2">
                    <p className="break-all">{file.name}{!selectItems && ` · ${BATCH_STATE[statuses[sourceId] ?? "queued"]}`}</p>
                    {!busy && !outcome && <button type="button" className="tool-action-secondary" onClick={() => {
                        clearResults();
                        clearInspection();
                        setSources(current => current.filter(source => source.sourceId !== sourceId));
                        if (input.current) input.current.value = "";
                    }}>Remove photo {ordinal + 1}</button>}
                    {selectItems && inspected && ("error" in inspected ? <p role="alert">{inspected.error}</p> :
                        <fieldset className="space-y-2">
                            <legend>Images in {file.name}</legend>
                            {inspected.facts.items.map((image, index) => {
                                const key = itemKey(sourceId, image.itemId);
                                const result = outcome?.items.find(item => item.id === key)?.outcome;
                                return <div key={key}>
                                    <label className="flex items-center gap-2">
                                        <input type="checkbox" checked={selection.has(key)} disabled={!!busy || inspectionStatus !== "ready"}
                                            onChange={event => {
                                                clearResults();
                                                const next = new Set(selection);
                                                if (event.target.checked) next.add(key); else next.delete(key);
                                                setSelection(next);
                                            }} />
                                        {index + 1}. {image.width} × {image.height} px{image.itemId === inspected.facts.primaryItemId ? " · Primary" : ""}
                                    </label>
                                    {result && !result.ok && result.code !== "cancelled" && <p role="alert">{BATCH_FAILURE[result.code] ?? "Could not verify the selected image."}</p>}
                                </div>;
                            })}
                        </fieldset>)}
                    {result && !result.ok && result.code !== "cancelled" && <p role="alert">{BATCH_FAILURE[result.code] ?? "This photo could not be processed. Try another file."}</p>}
                    {item && facts?.kind === "still-raster" && <>
                        <p className="break-all">{item.artifact.filename} · {facts.dimensions.width} × {facts.dimensions.height} px · {facts.format.toUpperCase()} · {item.artifact.byteLength} bytes</p>
                        <div className="flex flex-wrap gap-2">
                            <a className="tool-action-primary" href={item.url} download={item.artifact.filename} onClick={event => download(event, item.url)}>Download photo {ordinal + 1}</a>
                            <button type="button" className="tool-action-secondary" aria-expanded={preview === item.url}
                                onClick={() => setPreview(preview === item.url ? undefined : item.url)}>Preview photo {ordinal + 1}</button>
                        </div>
                        {preview === item.url &&
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={item.url} alt={`Converted photo ${ordinal + 1}`} className="max-h-[480px] max-w-full object-contain" />}
                    </>}
                </li>;
            })}
        </ol>
        {selectItems && downloads.length > 0 && <ol aria-label="Verified selected images" className="space-y-2">
            {downloads.map(({ artifact, url }, index) => <li key={artifact.artifactId}>
                <span className="break-all">{artifact.filename} · {artifact.byteLength} bytes</span>{" "}
                <a href={url} download={artifact.filename} className="tool-action-primary" onClick={event => download(event, url)}>Download selected image {index + 1}</a>
            </li>)}
        </ol>}
        <label className="block space-y-2"><span className="block font-medium">Output format</span>
            <select className="tool-control" disabled={!!busy} value={target} onChange={event => {
                clearResults();
                setTarget(event.target.value as HeicPhotoTarget);
            }}>
                <option value="jpeg">JPEG</option><option value="png">PNG</option><option value="webp">WebP</option>
            </select>
        </label>
        {target !== "png" && <label className="block space-y-2"><span className="block font-medium">Quality ({quality})</span>
            <input className="block w-full accent-accent" type="range" min="10" max="100" step="5" value={quality} disabled={!!busy}
                onChange={event => { clearResults(); setQuality(Number(event.target.value)); }} />
        </label>}
        {!selectItems && <p className="text-sm text-text-muted">One photo per file (decoder default; other images and auxiliary items are not extracted)</p>}
        {selectItems && inspectionStatus === "cancelled" && <p className="text-sm">Inspect the files again to start another conversion.</p>}
        <p className="text-sm text-text-muted">Dimensions stay the same. Metadata and original bit depth may be lost. JPEG places transparent pixels on white.</p>
        <div className="flex flex-wrap gap-3">
            <button type="submit" className="tool-action-primary" disabled={!!busy || !sources.length ||
                (selectItems && (!selection.size || inspectionStatus !== "ready"))}>
                {selectItems ? "Convert selected images" : "Convert selected photos"}</button>
            {busy && <button type="button" className="tool-action-secondary" onClick={() => {
                const operation = active.current;
                if (operation && operation === inspectionGeneration.current) setInspectionStatus("cancelled");
                operation?.abort();
            }}>
                {busy === "inspect" ? "Cancel inspection" : busy === "convert" ? "Cancel conversion" : "Cancel ZIP creation"}
            </button>}
            <button type="button" className="tool-action-secondary" onClick={() => {
                clearResults();
                clearInspection();
                setSources([]);
                setTarget("jpeg");
                setQuality(HEIC_DEFAULT_QUALITY);
                if (input.current) input.current.value = "";
            }}>Reset</button>
        </div>
        {outcome && <p role="status">{downloads.length} completed · {outcome.items.filter(item => !item.outcome.ok && item.outcome.code !== "cancelled").length} failed · {outcome.items.filter(item => !item.outcome.ok && item.outcome.code === "cancelled").length} cancelled</p>}
        {downloads.length > 0 && !archive && <button type="button" className="tool-action-secondary" disabled={!!busy}
            onClick={createArchive}>Create ZIP</button>}
        {archive && <a className="tool-action-primary" href={archive.url} download={archive.artifact.filename}
            onClick={event => download(event, archive.url)}>Download ZIP</a>}
        {error && <p role="alert" data-tone="error" className="tool-feedback">{error}</p>}
    </form>;
}
