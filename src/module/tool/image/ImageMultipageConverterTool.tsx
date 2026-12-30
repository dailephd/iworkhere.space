"use client";

import { useEffect, useRef, useState } from "react";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import type { ToolComponentProp } from "../type";
import { DEFAULT_QUALITY } from "./imageConverter";
import { formatImageFileBytes } from "./imageFile";
import type { ImageResult } from "./imageFormatCapabilities";
import { moveTiffCreationSource, moveTiffPage, toggleTiffPage, validTiffCreationCount, type MultipagePage,
    type TiffCreationCompression, type TiffCreationOperation, type TiffCreationSequence, type TiffCreationSource } from "./imageMultipage";
import { admitMultipageTiff, admitTiffCreationSources, createTiffArtifact, exportTiffPages, previewTiffCreationSource,
    previewTiffPage, previewVerifiedTiff, type AdmittedTiff,
    type TiffExportSettings } from "./imageMultipageConverter.client";
import { ImageCreationPageSelector, ImagePageSelector, tiffThumbnailGroup } from "./ImagePageSelector";
import type { VerifiedArtifact } from "./imageOutputVerification.client";

interface MultipageModeProp extends ToolComponentProp {
    previousWork: Promise<void>;
    ownWork: (pending: Promise<void>) => void;
}
interface DownloadLink { artifact: VerifiedArtifact; url: string }
interface ResultPreview { url: string; ordinal: number }
type Phase = "admission" | "preview" | "thumbnails" | "export" | "create" | "result-preview";

function creationFeedback(result: Extract<ImageResult<unknown>, { ok: false }>): string {
    if (result.code === "resource-limit") {
        return result.detail?.stage === "encode"
            ? "The TIFF would exceed 25 MiB. Use fewer or smaller images, or try Deflate."
            : "The selection exceeds the source limits. Use up to 20 images and 25 MiB combined, with smaller images.";
    }
    if (result.code === "unsupported-format" || result.code === "unsupported-representation" || result.code === "invalid-source") {
        return "Choose still JPEG, PNG or WebP images. Animated PNG and WebP are not supported for TIFF creation.";
    }
    if (result.code === "runtime-unavailable") {
        return "This browser could not start the selected TIFF processor. For Deflate, try Uncompressed or use a current browser.";
    }
    if (result.code === "decode-failed") return "An image could not be decoded. Open and save it as a still JPEG, PNG or WebP and retry.";
    return "The TIFF could not be verified for download. Try fewer images or another compression option.";
}

function feedback(result: Extract<ImageResult<unknown>, { ok: false }>): string {
    if (result.code === "resource-limit") {
        return result.detail?.stage === "admit"
            ? "This TIFF exceeds the inspection limits. Choose a TIFF of at most 25 MiB and 20 pages with smaller page dimensions."
            : "This export exceeds the byte limit. Select fewer pages or choose a smaller output format.";
    }
    if (result.code === "unsupported-format") return "Choose a classic TIFF (.tif or .tiff) file.";
    if (result.code === "unsupported-representation") {
        const reason = result.detail?.reason;
        if (reason === "tiff-compression") return "This TIFF uses unsupported compression. Use uncompressed, PackBits, LZW or Deflate (8).";
        if (reason === "bigtiff") return "BigTIFF is unsupported. Save the document as classic TIFF.";
        return "This TIFF uses unsupported page data. Use unprofiled 8-bit grayscale, RGB or straight-alpha RGB with interleaved strips.";
    }
    if (result.code === "decode-failed") return "The TIFF page could not be decoded. Try another page or save the source again as a supported TIFF.";
    if (result.code === "runtime-unavailable") return "This browser could not start the TIFF processor or output codec. Try a current browser.";
    if (result.detail?.stage === "admit" || result.code === "invalid-source") {
        return "The TIFF page directory or strip layout is invalid. Save the file again as a classic TIFF and retry.";
    }
    return "The requested pages could not be verified for download. Try one page or another output format.";
}

export function ImageMultipageConverterTool({ toolId, previousWork, ownWork }: MultipageModeProp) {
    const fileInput = useRef<HTMLInputElement>(null);
    const pending = useRef(previousWork);
    const controller = useRef<AbortController | null>(null);
    const urls = useRef({ preview: "", resultPreview: "", thumbnails: new Map<string, string>(), downloads: [] as DownloadLink[] });
    const [creation, setCreation] = useState<TiffCreationSequence>();
    const [creationPreviewId, setCreationPreviewId] = useState("");
    const [resultPreview, setResultPreview] = useState<ResultPreview>();
    const [source, setSource] = useState<AdmittedTiff>();
    const [page, setPage] = useState<MultipagePage>();
    const [preview, setPreview] = useState("");
    const [thumbnail, setThumbnail] = useState<Readonly<Record<string, string>>>({});
    const [selected, setSelected] = useState<readonly string[]>([]);
    const [group, setGroup] = useState(0);
    const [format, setFormat] = useState<TiffExportSettings["format"]>("png");
    const [quality, setQuality] = useState(DEFAULT_QUALITY);
    const [background, setBackground] = useState("#ffffff");
    const [phase, setPhase] = useState<Phase>();
    const [status, setStatus] = useState("");
    const [error, setError] = useState("");
    const [downloads, setDownloads] = useState<readonly DownloadLink[]>([]);
    const measure = useToolMeasurement(toolId, "image-converter");

    useEffect(() => {
        const owned = urls.current;
        return () => {
            controller.current?.abort();
            if (owned.preview) URL.revokeObjectURL(owned.preview);
            if (owned.resultPreview) URL.revokeObjectURL(owned.resultPreview);
            for (const url of owned.thumbnails.values()) URL.revokeObjectURL(url);
            for (const link of owned.downloads) URL.revokeObjectURL(link.url);
        };
    }, []);

    function clearPreview() {
        if (urls.current.preview) URL.revokeObjectURL(urls.current.preview);
        urls.current.preview = "";
        setPreview("");
    }
    function clearDownloads() {
        for (const link of urls.current.downloads) URL.revokeObjectURL(link.url);
        urls.current.downloads = [];
        setDownloads([]);
        if (urls.current.resultPreview) URL.revokeObjectURL(urls.current.resultPreview);
        urls.current.resultPreview = "";
        setResultPreview(undefined);
    }
    function clearThumbnails() {
        for (const url of urls.current.thumbnails.values()) URL.revokeObjectURL(url);
        urls.current.thumbnails.clear();
        setThumbnail({});
    }
    function clearSource() {
        controller.current?.abort();
        clearPreview();
        clearDownloads();
        clearThumbnails();
        setCreationPreviewId("");
        setSource(undefined);
        setPage(undefined);
        setSelected([]);
        setGroup(0);
        setPhase(undefined);
        setError("");
        setStatus("");
    }

    function schedule(next: Phase, text: string, run: (signal: AbortSignal) => Promise<void>) {
        controller.current?.abort();
        const current = new AbortController();
        controller.current = current;
        setPhase(next);
        setStatus(text);
        setError("");
        pending.current = pending.current.catch(() => undefined).then(async () => {
            try {
                if (!current.signal.aborted) await run(current.signal);
            } catch {
                if (!current.signal.aborted) setError(creation
                    ? "TIFF creation could not finish. Try fewer or smaller images."
                    : "TIFF processing could not finish. Try a smaller TIFF or another output format.");
            } finally {
                if (!current.signal.aborted) {
                    setPhase(undefined);
                    setStatus("");
                    controller.current = null;
                }
            }
        });
        ownWork(pending.current);
    }

    async function showPreview(next: AdmittedTiff, displayed: MultipagePage, signal: AbortSignal) {
        const result = await previewTiffPage(next, displayed, false, signal);
        if (signal.aborted) return;
        if (!result.ok) { setError(feedback(result)); return; }
        urls.current.preview = URL.createObjectURL(result.value);
        setPreview(urls.current.preview);
    }

    async function showThumbnails(next: AdmittedTiff, pageGroup: number, signal: AbortSignal) {
        setPhase("thumbnails");
        setStatus("Preparing thumbnails…");
        const first = pageGroup * tiffThumbnailGroup;
        for (const candidate of next.inventory.pages.slice(first, first + tiffThumbnailGroup)) {
            if (signal.aborted) return;
            if (urls.current.thumbnails.has(candidate.id)) continue;
            const result = await previewTiffPage(next, candidate, true, signal);
            if (signal.aborted) return;
            if (!result.ok) continue;
            const url = URL.createObjectURL(result.value);
            urls.current.thumbnails.set(candidate.id, url);
            setThumbnail(previous => ({ ...previous, [candidate.id]: url }));
        }
    }

    function choose(file?: File) {
        clearSource();
        if (!file) return;
        measure.interact();
        schedule("admission", "Inspecting TIFF…", async signal => {
            const result = await admitMultipageTiff(file, crypto.randomUUID(), signal);
            if (signal.aborted) return;
            if (!result.ok) { setError(feedback(result)); return; }
            const displayed = result.value.inventory.pages[0];
            setSource(result.value);
            setPage(displayed);
            setSelected([displayed.id]);
            measure.ready();
            setPhase("preview");
            setStatus("Preparing page preview…");
            await showPreview(result.value, displayed, signal);
            if (!signal.aborted) await showThumbnails(result.value, 0, signal);
        });
    }

    function choosePreview(id: string) {
        const displayed = source?.inventory.pages.find(page => page.id === id);
        if (!source || !displayed) return;
        setPage(displayed);
        clearPreview();
        schedule("preview", "Preparing page preview…", async signal => {
            await showPreview(source, displayed, signal);
            if (!signal.aborted) await showThumbnails(source, group, signal);
        });
    }

    function changeGroup(next: number) {
        if (!source) return;
        setGroup(next);
        schedule("thumbnails", "Preparing thumbnails…", signal => showThumbnails(source, next, signal));
    }

    function changeSelection(ids: readonly string[]) {
        clearDownloads();
        setSelected(ids);
    }

    function publish(artifacts: readonly VerifiedArtifact[]) {
        for (const artifact of artifacts) urls.current.downloads.push({ artifact, url: URL.createObjectURL(artifact.blob) });
        setDownloads([...urls.current.downloads]);
    }

    function runExport(archive: boolean) {
        if (!source || !selected.length) return;
        clearDownloads();
        const color = Number.parseInt(background.slice(1), 16);
        const settings: TiffExportSettings = format === "png" ? { format }
            : format === "webp" ? { format, quality }
            : { format, quality, background: { r: (color >>> 16) & 255, g: (color >>> 8) & 255, b: color & 255 } };
        measure.attempt();
        schedule("export", "Extracting pages…", async signal => {
            const result = await exportTiffPages({ source, ids: selected, settings, archive, signal,
                progress(completed) { if (!signal.aborted) setStatus(`Verified ${completed} of ${selected.length} pages…`); } });
            if (signal.aborted) return;
            if (!result.ok) { setError(feedback(result)); measure.fail(); return; }
            publish(result.value.archive ? [...result.value.pages, result.value.archive] : result.value.pages);
            measure.succeed();
            if (urls.current.thumbnails.size < source.inventory.pageCount) await showThumbnails(source, group, signal);
        });
    }

    function cancel() {
        controller.current?.abort();
        controller.current = null;
        setPhase(undefined);
        setStatus("Cancelled.");
    }

    function chooseOperation(operation?: TiffCreationOperation) {
        if (creation?.operation === operation) return;
        clearSource();
        if (fileInput.current) fileInput.current.value = "";
        setFormat("png");
        setQuality(DEFAULT_QUALITY);
        setBackground("#ffffff");
        setCreation(operation && { id: crypto.randomUUID(), revision: 0, operation, compression: 1, pages: [] });
    }

    function reviseCreation(next: TiffCreationSequence) {
        controller.current?.abort();
        setPhase(undefined);
        setStatus("");
        setError("");
        clearDownloads();
        const revised = { ...next, revision: next.revision + 1 };
        setCreation(revised);
        return revised;
    }

    function changeCreationCompression(compression: TiffCreationCompression) {
        if (!creation || compression === creation.compression) return;
        if (phase === "create" || phase === "result-preview") {
            controller.current?.abort();
            setPhase(undefined);
            setStatus("");
        }
        if (!phase || phase === "create" || phase === "result-preview") setError("");
        clearDownloads();
        setCreation(current => current && { ...current, compression, revision: current.revision + 1 });
    }

    async function showCreationPages(pages: readonly TiffCreationSource[], id: string, pageGroup: number, signal: AbortSignal) {
        const displayed = pages.find(page => page.id === id);
        if (displayed && !urls.current.preview) {
            const result = await previewTiffCreationSource(displayed, false, signal);
            if (signal.aborted) return;
            if (result.ok) {
                urls.current.preview = URL.createObjectURL(result.value);
                setPreview(urls.current.preview);
            } else setError(creationFeedback(result));
        }
        if (signal.aborted) return;
        setPhase("thumbnails");
        setStatus("Preparing thumbnails…");
        const first = pageGroup * tiffThumbnailGroup;
        for (const page of pages.slice(first, first + tiffThumbnailGroup)) {
            if (signal.aborted) return;
            if (urls.current.thumbnails.has(page.id)) continue;
            const result = await previewTiffCreationSource(page, true, signal);
            if (signal.aborted) return;
            if (!result.ok) continue;
            const url = URL.createObjectURL(result.value);
            urls.current.thumbnails.set(page.id, url);
            setThumbnail(previous => ({ ...previous, [page.id]: url }));
        }
    }

    function addCreationImages(files: readonly File[]) {
        if (!creation || !files.length) return;
        const next = reviseCreation(creation);
        measure.interact();
        schedule("admission", "Checking still images…", async signal => {
            const result = await admitTiffCreationSources(next.pages, files, signal);
            if (signal.aborted) return;
            if (!result.ok) { setError(creationFeedback(result)); return; }
            const id = creationPreviewId || result.value[0].id;
            // The admission signal owns page validity. Compression may revise the output while it runs.
            setCreation(current => current?.id === next.id ? { ...current, pages: result.value } : current);
            setCreationPreviewId(id);
            measure.ready();
            await showCreationPages(result.value, id, group, signal);
        });
    }

    function changeCreationPages(pages: readonly TiffCreationSource[]) {
        if (!creation || pages === creation.pages) return;
        reviseCreation({ ...creation, pages });
        const id = pages.some(page => page.id === creationPreviewId) ? creationPreviewId : pages[0]?.id ?? "";
        if (id !== creationPreviewId) clearPreview();
        setCreationPreviewId(id);
        const pageGroup = Math.min(group, Math.max(0, Math.ceil(pages.length / tiffThumbnailGroup) - 1));
        setGroup(pageGroup);
        clearThumbnails();
        if (pages.length) schedule("preview", "Preparing page preview…", signal => showCreationPages(pages, id, pageGroup, signal));
    }

    function chooseCreationPreview(id: string, pageGroup: number) {
        if (!creation) return;
        if (id !== creationPreviewId) clearPreview();
        if (pageGroup !== group) clearThumbnails();
        setCreationPreviewId(id);
        setGroup(pageGroup);
        schedule("preview", "Preparing page preview…", signal => showCreationPages(creation.pages, id, pageGroup, signal));
    }

    async function showVerifiedPreview(artifact: VerifiedArtifact, ordinal: number, signal: AbortSignal) {
        const result = await previewVerifiedTiff(artifact, ordinal, signal);
        if (signal.aborted) return;
        if (!result.ok) { setError(creationFeedback(result)); return; }
        if (urls.current.resultPreview) URL.revokeObjectURL(urls.current.resultPreview);
        const url = URL.createObjectURL(result.value);
        urls.current.resultPreview = url;
        setResultPreview({ url, ordinal });
    }

    function runCreation() {
        if (!creation || !validTiffCreationCount(creation.operation, creation.pages.length)) return;
        clearDownloads();
        measure.attempt();
        schedule("create", "Creating TIFF…", async signal => {
            const result = await createTiffArtifact(creation, signal, (stage, completed) => {
                if (signal.aborted) return;
                setStatus(`${stage === "encode" ? "Encoded" : "Verified"} ${completed} of ${creation.pages.length} pages…`);
            });
            if (signal.aborted) return;
            if (!result.ok) { setError(creationFeedback(result)); measure.fail(); return; }
            const ordinal = Math.max(0, creation.pages.findIndex(page => page.id === creationPreviewId));
            await showVerifiedPreview(result.value, ordinal, signal);
            if (signal.aborted) return;
            publish([result.value]);
            measure.succeed();
        });
    }

    const working = phase === "admission" || phase === "preview" || phase === "export";
    const creationPage = creation?.pages.find(page => page.id === creationPreviewId);
    const verified = creation ? downloads[0] : undefined;
    const inventory = verified?.artifact.facts.kind === "tiff-output" ? verified.artifact.facts.inventory : undefined;
    const countValid = creation && validTiffCreationCount(creation.operation, creation.pages.length);
    return <div className="min-w-0 space-y-4">
        <p className="text-sm text-text-muted">Processed locally in your browser. Your files are not uploaded.</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Multipage operation">
            <button type="button" className="tool-action-secondary aria-pressed:outline-2 aria-pressed:-outline-offset-2 aria-pressed:outline-accent"
                aria-pressed={!creation}
                onClick={() => chooseOperation()}>Inspect / extract TIFF</button>
            <button type="button" className="tool-action-secondary aria-pressed:outline-2 aria-pressed:-outline-offset-2 aria-pressed:outline-accent"
                aria-pressed={creation?.operation === "single"}
                onClick={() => chooseOperation("single")}>Create single-page TIFF</button>
            <button type="button" className="tool-action-secondary aria-pressed:outline-2 aria-pressed:-outline-offset-2 aria-pressed:outline-accent"
                aria-pressed={creation?.operation === "multipage"}
                onClick={() => chooseOperation("multipage")}>Create multipage TIFF</button>
        </div>
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(280px,320px)_minmax(0,1fr)] lg:items-start" data-testid="tiff-workspace">
            {creation ? <>
                <div className="contents lg:col-start-1 lg:row-start-1 lg:flex lg:flex-col lg:gap-4">
                    <ToolSurface kind="work" title="Image sources" className="order-1 min-w-0 lg:order-none">
                        <label className="block space-y-2"><span className="block font-medium">Add images</span>
                            <input ref={fileInput} type="file" multiple accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                                className="tool-file-input max-w-full" onChange={event => {
                                    const files = Array.from(event.currentTarget.files ?? []);
                                    event.currentTarget.value = "";
                                    addCreationImages(files);
                                }} />
                        </label>
                        <p className="text-sm">{creation.pages.length} {creation.pages.length === 1 ? "page" : "pages"}</p>
                        {creationPage && <p className="break-all text-sm">{creationPage.file.name} · {creationPage.display.width} × {creationPage.display.height} px</p>}
                        <p className="text-sm text-text-muted">Still JPEG, PNG and WebP. Up to 25 MiB combined.</p>
                    </ToolSurface>
                    <ToolSurface kind="work" title="TIFF output settings" className="order-4 min-w-0 lg:order-none">
                        <label className="block space-y-2"><span className="block font-medium">Compression</span>
                            <select className="tool-control" value={creation.compression} onChange={event => {
                                changeCreationCompression(event.currentTarget.value === "8" ? 8 : 1);
                            }}>
                                <option value="1">Uncompressed</option>
                                <option value="8">Deflate (lossless)</option>
                            </select>
                        </label>
                        <p className="text-sm text-text-muted">Lossless for normalized browser samples. Source metadata is omitted.</p>
                        {!countValid && <p id="tiff-creation-count" className="text-sm">{creation.operation === "single"
                            ? "Select exactly one image for single-page TIFF. Remove extra images to continue."
                            : "Select 2 to 20 images for multipage TIFF. Add images to continue."}</p>}
                        <div className="flex flex-wrap gap-2">
                            <button type="button" className="tool-action-primary" disabled={!countValid || phase === "admission" || phase === "create"}
                                aria-describedby={!countValid ? "tiff-creation-count" : undefined} onClick={runCreation}>Create TIFF</button>
                            {phase && <button type="button" className="tool-action-secondary" onClick={cancel}>Cancel</button>}
                            <button type="button" className="tool-action-secondary" onClick={() => {
                                clearSource();
                                reviseCreation({ ...creation, compression: 1, pages: [] });
                            }}>Reset</button>
                        </div>
                        <p role="status" className="text-sm text-text-muted">{status}</p>
                    </ToolSurface>
                </div>
                <div className="contents lg:col-start-2 lg:row-start-1 lg:flex lg:flex-col lg:gap-4">
                    <ToolSurface kind="preview" title="Page preview"
                        className="order-2 flex min-h-[300px] min-w-0 flex-col items-center justify-center overflow-hidden p-3 sm:min-h-[380px] lg:min-h-[440px] lg:order-none lg:p-6">
                        {preview && creationPage ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={preview} alt={`Source page ${creation.pages.indexOf(creationPage) + 1} preview`}
                                className="block max-h-[min(50vh,480px)] w-full object-contain" />
                        ) : <p className="text-sm text-text-muted">{creation.pages.length ? "Choose a page to preview." : "Add still images to preview your pages."}</p>}
                        {creationPage && <p className="text-sm text-text-muted">{creationPage.display.width} × {creationPage.display.height} px</p>}
                    </ToolSurface>
                    {creation.pages.length > 0 && <div className="order-3 min-w-0 lg:order-none">
                        <ImageCreationPageSelector pages={creation.pages} previewId={creationPreviewId} thumbnails={thumbnail}
                            group={group} onPreview={id => chooseCreationPreview(id, group)}
                            onGroup={next => chooseCreationPreview(creationPreviewId, next)}
                            onMove={(id, direction) => changeCreationPages(moveTiffCreationSource(creation.pages, id, direction))}
                            onRemove={id => changeCreationPages(creation.pages.filter(page => page.id !== id))} />
                    </div>}
                    {error && <ToolSurface kind="feedback" tone="error" role="alert" className="order-4 lg:order-none">{error}</ToolSurface>}
                    {verified && inventory && <ToolSurface kind="result" title="Verified TIFF ready" className="order-5 min-w-0 lg:order-none">
                        <p className="text-sm">{formatImageFileBytes(verified.artifact.byteLength)} · {inventory.pages[0].compression === 8 ? "Deflate (lossless)" : "Uncompressed"}</p>
                        {resultPreview && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={resultPreview.url} alt={`Verified TIFF page ${resultPreview.ordinal + 1} preview`}
                                className="block h-32 max-w-full object-contain object-left" />
                        )}
                        <ol aria-label="Verified TIFF pages" className="space-y-2">
                            {inventory.pages.map(page => <li key={page.id} className="flex flex-wrap items-center gap-2">
                                <button type="button" className="tool-action-secondary aria-pressed:outline-2 aria-pressed:-outline-offset-2 aria-pressed:outline-accent"
                                    aria-pressed={resultPreview?.ordinal === page.ordinal}
                                    onClick={() => schedule("result-preview", "Preparing verified TIFF preview…",
                                        signal => showVerifiedPreview(verified.artifact, page.ordinal, signal))}>Preview output page {page.ordinal + 1}</button>
                                <span className="text-sm">{page.original.width} × {page.original.height} px · {page.alpha === "straight" ? "RGBA8"
                                    : page.color === "black-is-zero" ? "Gray8" : "RGB8"}</span>
                            </li>)}
                        </ol>
                        <a className="tool-action-secondary max-w-full break-all" href={verified.url} download={verified.artifact.filename}
                            onClick={measure.download}>Download TIFF</a>
                    </ToolSurface>}
                </div>
            </> : <>
            <div className="order-1 contents lg:col-start-1 lg:row-start-1 lg:flex lg:flex-col lg:gap-4">
                <ToolSurface kind="work" title="Multipage images" className="order-1 min-w-0 lg:order-none">
                    <label className="block space-y-2"><span className="block font-medium">TIFF file</span>
                        <input ref={fileInput} type="file" accept=".tif,.tiff,image/tiff" className="tool-file-input max-w-full"
                            onChange={event => choose(event.currentTarget.files?.[0])} />
                    </label>
                    {source && <div className="space-y-1 text-sm">
                        <p className="break-all">{source.file.name} · {formatImageFileBytes(source.file.size)}</p>
                        <p>{source.inventory.pageCount} {source.inventory.pageCount === 1 ? "page" : "pages"}</p>
                        {page && <p>Previewing page {page.ordinal + 1} · {page.display.width} × {page.display.height} px</p>}
                    </div>}
                    <p className="text-sm text-text-muted">Classic TIFF, up to 25 MiB and 20 pages.</p>
                </ToolSurface>
                <ToolSurface kind="work" title="Page export settings" className="order-4 min-w-0 lg:order-none">
                    <fieldset className="space-y-3" disabled={phase === "export"}>
                        <legend className="sr-only">Page output</legend>
                        <label className="block space-y-2"><span className="block font-medium">Output format</span>
                            <select className="tool-control" value={format} onChange={event => {
                                const next = event.currentTarget.value;
                                clearDownloads();
                                if (next === "png" || next === "jpeg" || next === "webp") setFormat(next);
                            }}>
                                <option value="png">PNG</option><option value="jpeg">JPEG</option><option value="webp">WebP</option>
                            </select>
                        </label>
                        {format !== "png" && <label className="block space-y-2">Quality · {quality}
                            <input aria-label="Quality" className="tool-control w-full" type="range" min="10" max="100" step="5" value={quality}
                                onChange={event => { clearDownloads(); setQuality(event.currentTarget.valueAsNumber); }} />
                        </label>}
                        {format === "jpeg" && <label className="block space-y-2">JPEG background
                            <input aria-label="JPEG background" className="tool-control" type="color" value={background}
                                onChange={event => { clearDownloads(); setBackground(event.currentTarget.value); }} />
                        </label>}
                        <p className="text-sm text-text-muted">{format === "png" ? "PNG keeps the displayed samples and transparency."
                            : format === "jpeg" ? "JPEG uses lossy encoding and fills transparent areas with the selected background."
                            : "WebP keeps transparency. Color may change even at quality 100."}</p>
                    </fieldset>
                    <p className="text-sm text-text-muted">{selected.length} selected</p>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" className="tool-action-primary" disabled={working || !selected.length}
                            onClick={() => runExport(false)}>Extract selected pages</button>
                        <button type="button" className="tool-action-secondary" disabled={working || !selected.length}
                            onClick={() => runExport(true)}>Export ordered ZIP</button>
                        {phase && <button type="button" className="tool-action-secondary" onClick={cancel}>Cancel</button>}
                        <button type="button" className="tool-action-secondary" onClick={() => {
                            clearSource();
                            if (fileInput.current) fileInput.current.value = "";
                            setFormat("png");
                            setQuality(DEFAULT_QUALITY);
                            setBackground("#ffffff");
                        }}>Reset</button>
                    </div>
                    <p role="status" className="text-sm text-text-muted">{status}</p>
                </ToolSurface>
            </div>
            <div className="contents lg:col-start-2 lg:row-start-1 lg:flex lg:flex-col lg:gap-4">
                <ToolSurface kind="preview" title="Page preview"
                    className="order-2 flex min-h-[300px] min-w-0 flex-col items-center justify-center overflow-hidden p-3 sm:min-h-[380px] lg:min-h-[440px] lg:order-none lg:p-6">
                    {preview && page ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={preview} alt={`TIFF page ${page.ordinal + 1} preview`}
                            className="block max-h-[min(50vh,480px)] w-full object-contain" />
                    ) : <p className="text-sm text-text-muted">{source ? "Choose a page to preview." : "Choose a TIFF to preview its pages."}</p>}
                    {page && <p className="text-center text-sm text-text-muted">Page {page.ordinal + 1} · Original {page.original.width} × {page.original.height} px · Orientation {page.orientation}.
                        <span className="block">Unprofiled samples are displayed as sRGB. TIFF metadata is omitted from exports.</span>
                    </p>}
                </ToolSurface>
                {source && <div className="order-3 min-w-0 lg:order-none">
                    <ImagePageSelector inventory={source.inventory} previewId={page?.id ?? ""} selected={selected} thumbnails={thumbnail}
                        group={group} disabled={working} onGroup={changeGroup} onPreview={choosePreview}
                        onToggle={id => changeSelection(toggleTiffPage(source.inventory, selected, id))}
                        onSelectAll={() => changeSelection(source.inventory.pages.map(page => page.id))}
                        onClear={() => changeSelection([])}
                        onMove={(id, direction) => changeSelection(moveTiffPage(source.inventory, selected, id, direction))} />
                </div>}
                {error && <ToolSurface kind="feedback" tone="error" role="alert" className="order-4 lg:order-none">{error}</ToolSurface>}
                {!!downloads.length && <ToolSurface kind="result" title="Extracted pages ready" className="order-5 min-w-0 lg:order-none" aria-live="polite">
                    <ul className="space-y-2">{downloads.map(({ artifact, url }) => <li key={artifact.artifactId} className="flex flex-wrap items-center gap-2">
                        <a className="tool-action-secondary max-w-full break-all" href={url} download={artifact.filename}
                            onClick={measure.download}>Download {artifact.filename}</a>
                        <span className="text-sm text-text-muted">{formatImageFileBytes(artifact.byteLength)}</span>
                    </li>)}</ul>
                </ToolSurface>}
            </div>
            </>}
        </div>
    </div>;
}
