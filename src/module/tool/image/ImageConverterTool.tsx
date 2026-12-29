"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ImageSourcePanel } from "@/component/tool/image/ImageSourcePanel";
import type { ToolComponentProp } from "../type";
import { toolSurfaceClassName, ToolSurface } from "@/component/tool/ToolSurface";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import { IMAGE_FILE_ENCODING, formatImageFileBytes, validateImageFileSize, type ImageFileDimension, type ImageFileFormat } from "./imageFile";
import { ImageFileError, inspectImageFile, readImageFileFormat } from "./imageFile.client";
import { DEFAULT_QUALITY, imageConverterDefaultOutput, imageConverterFilename, imageConverterOutputOptions,
    imageConverterSupportsQuality, validateImageConverterPair, validateImageConverterQuality } from "./imageConverter";
import { convertImage } from "./imageConverter.client";
import { hasAvifDecodeRuntime, hasAvifEncodeRuntime } from "./imageAvif.client";
import { DEFAULT_TRACE_OPTIONS, extendedConverterTargets, ICO_SIZE_OPTIONS, type ConverterExtendedTarget, type ConverterSettings } from "./imageConverterExtended";
import { convertExtendedImage, inspectExtendedConverterSource, previewExtendedConverterSource } from "./imageConverterExtended.client";
import type { VerifiedArtifact } from "./imageOutputVerification.client";
import type { SourceDescriptor } from "./imageSourceAdmission.client";
import { inspectSafeSvg } from "./imageSvgRaster.client";
import type { SvgTraceOptions } from "./imageSvgTrace.workerType";
import { ImageAnimationConverterTool } from "./ImageAnimationConverterTool";
import { ImageMultipageConverterTool } from "./ImageMultipageConverterTool";

type ImageConverterState = "idle" | "selected" | "processing" | "success" | "validation failure" | "processing failure";
interface ImageConverterSource extends ImageFileDimension { file: File; format: ImageFileFormat; url: string }
interface ImageConverterOutcome { outputBytes: number; format: ImageFileFormat; url: string; filename: string }
const SURFACE_CLASS = toolSurfaceClassName("work", "space-y-4");

interface ConverterModeProp extends ToolComponentProp {
    previousWork: Promise<void>;
    ownWork: (work: Promise<void>) => void;
}

export function ImageConverterTool({ toolId }: ToolComponentProp) {
    type Mode = "basic" | "extended" | "animation" | "multipage";
    const [{ mode, previousWork }, setMode] = useState<{ mode: Mode; previousWork: Promise<void> }>(
        () => ({ mode: "basic", previousWork: Promise.resolve() }),
    );
    const work = useRef(new Set<Promise<void>>());
    function ownWork(pending: Promise<void>) {
        work.current.add(pending);
        void pending.then(() => work.current.delete(pending), () => work.current.delete(pending));
    }
    function switchMode(next: Mode) {
        const pending = Promise.allSettled([...work.current]).then(() => undefined);
        setMode({ mode: next, previousWork: pending });
    }
    return <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap gap-3" role="group" aria-label="Image Converter mode">
            {mode !== "basic" && <button type="button" className="tool-action-secondary" onClick={() => switchMode("basic")}>Basic conversion</button>}
            {mode !== "extended" && <button type="button" className="tool-action-secondary" onClick={() => switchMode("extended")}>Extended formats</button>}
            {mode !== "animation" && <button type="button" className="tool-action-secondary" onClick={() => switchMode("animation")}>Animation</button>}
            {mode !== "multipage" && <button type="button" className="tool-action-secondary" onClick={() => switchMode("multipage")}>Multipage images</button>}
        </div>
        {mode === "basic" && <BasicConverter toolId={toolId} previousWork={previousWork} ownWork={ownWork} />}
        {mode === "extended" && <ExtendedConverter toolId={toolId} previousWork={previousWork} ownWork={ownWork} />}
        {mode === "animation" && <ImageAnimationConverterTool toolId={toolId} previousWork={previousWork} ownWork={ownWork} />}
        {mode === "multipage" && <ImageMultipageConverterTool toolId={toolId} previousWork={previousWork} ownWork={ownWork} />}
    </div>;
}

function BasicConverter({ toolId, previousWork, ownWork }: ConverterModeProp) {
    const measurement = useToolMeasurement(toolId, "image-converter");
    const [state, setState] = useState<ImageConverterState>("idle");
    const [source, setSource] = useState<ImageConverterSource | null>(null);
    const [outcome, setOutcome] = useState<ImageConverterOutcome | null>(null);
    const [output, setOutput] = useState<ImageFileFormat | null>(null);
    const [quality, setQuality] = useState(DEFAULT_QUALITY);
    const [error, setError] = useState("");
    const [selecting, setSelecting] = useState(false);
    const generation = useRef(0);
    const converting = useRef(false);
    const sourceUrl = useRef<string | null>(null);
    const resultUrl = useRef<string | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);

    useEffect(() => () => {
        generation.current += 1;
        if (sourceUrl.current) URL.revokeObjectURL(sourceUrl.current);
        if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
        sourceUrl.current = null;
        resultUrl.current = null;
    }, []);

    function clearOutcome() {
        if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
        resultUrl.current = null;
        setOutcome(null);
    }

    function clearSelection() {
        generation.current += 1;
        converting.current = false;
        clearOutcome();
        if (sourceUrl.current) URL.revokeObjectURL(sourceUrl.current);
        sourceUrl.current = null;
        setSource(null);
        setOutput(null);
        setQuality(DEFAULT_QUALITY);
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
        const sizeError = validateImageFileSize(file.size);
        if (sizeError) { setError(sizeError); setState("validation failure"); return; }
        setSelecting(true);
        setState("processing");
        try {
            await previousWork;
            if (token !== generation.current) return;
            const format = await readImageFileFormat(file);
            if (token !== generation.current) return;
            const dimension = await inspectImageFile(file);
            if (token !== generation.current) return;
            const url = URL.createObjectURL(file);
            sourceUrl.current = url;
            setSource({ file, format, url, ...dimension });
            setOutput(imageConverterDefaultOutput(format));
            setState("selected");
        } catch (failure) {
            if (token !== generation.current) return;
            setError(failure instanceof ImageFileError ? failure.message : "Couldn't open this image. Choose it again or try a different file.");
            setState("validation failure");
        } finally { if (token === generation.current) setSelecting(false); }
    }

    function clearConfiguredResult() {
        generation.current += 1;
        converting.current = false;
        clearOutcome();
        setError("");
        setState(source ? "selected" : "idle");
    }

    function changeOutput(value: ImageFileFormat) {
        clearConfiguredResult();
        setOutput(value);
    }

    function changeQuality(value: number) {
        clearConfiguredResult();
        setQuality(value);
    }

    async function convert(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        measurement.interact();
        if (!source || !output || selecting || converting.current) return;
        clearOutcome();
        setError("");
        const validationError = validateImageConverterPair(source.format, output) ||
            (imageConverterSupportsQuality(output) ? validateImageConverterQuality(quality) : null);
        if (validationError) { setError(validationError); setState("validation failure"); return; }
        const token = ++generation.current;
        converting.current = true;
        setState("processing");
        measurement.attempt();
        try {
            await previousWork;
            if (token !== generation.current) return;
            const blob = await convertImage(source.file, output, quality);
            if (token !== generation.current) return;
            const url = URL.createObjectURL(blob);
            resultUrl.current = url;
            setOutcome({ outputBytes: blob.size, format: output, url, filename: imageConverterFilename(source.file.name, output) });
            setState("success");
            measurement.succeed();
        } catch (failure) {
            if (token !== generation.current) return;
            measurement.fail();
            setError(failure instanceof ImageFileError ? failure.message : "Couldn't convert this image. Reset the tool and try again.");
            setState("processing failure");
        } finally { if (token === generation.current) converting.current = false; }
    }

    const busy = state === "processing";
    return <div onChangeCapture={measurement.interact} className="min-w-0 space-y-4">
        <p className="text-sm text-text-muted">Processed locally in your browser. Your image is not uploaded.</p>
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(280px,320px)_minmax(0,1fr)] lg:items-start">
        <div className="contents order-1 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:order-none lg:flex lg:flex-col lg:gap-4">
        <div className="order-1 min-w-0 lg:order-none">
        <ImageSourcePanel titleId="converter-source-title" inputRef={fileInput} onChange={event => ownWork(selectFile(event))} selecting={selecting} showPreview={false}
            source={source ? { name: source.file.name, width: source.width, height: source.height,
                formattedBytes: formatImageFileBytes(source.file.size), formatLabel: IMAGE_FILE_ENCODING[source.format].label, previewUrl: source.url } : null} />
        </div>
        <form onSubmit={event => ownWork(convert(event))} className={`order-3 ${SURFACE_CLASS} lg:order-none`} aria-labelledby="converter-controls-title" noValidate>
            <h2 id="converter-controls-title" className="tool-heading">Conversion settings</h2>
            <div className="space-y-2"><label htmlFor="converter-output-format" className="block font-medium">Output format</label>
                <select id="converter-output-format" value={output ?? ""} disabled={!source || busy} onChange={event => changeOutput(event.target.value as ImageFileFormat)}
                    className="tool-control">
                    {!source && <option value="">Choose an image first</option>}
                    {source && imageConverterOutputOptions(source.format).map(format => <option key={format} value={format}>{IMAGE_FILE_ENCODING[format].label}</option>)}
                </select>
            </div>
            {output && imageConverterSupportsQuality(output) && <>
                <label className="block space-y-2"><span className="block font-medium">Quality</span>
                    <input type="range" min="10" max="100" step="5" value={quality} onChange={event => changeQuality(Number(event.target.value))} disabled={busy} className="block w-full accent-accent" />
                </label>
                <p className="text-sm">Current quality: {quality}</p>
                <p className="text-sm text-text-muted">Lower quality may reduce visual fidelity.</p>
            </>}
            {output && !imageConverterSupportsQuality(output) && <p className="text-sm text-text-muted">{IMAGE_FILE_ENCODING[output].label} output is lossless, so no quality setting applies.</p>}
            {output === "jpeg" && <p className="text-sm text-text-muted">Transparent pixels are placed on a white background for JPEG.</p>}
            <div className="flex flex-wrap gap-3">
                <button type="submit" disabled={!source || busy} className="tool-action-primary">{busy && !selecting ? "Converting…" : "Convert image"}</button>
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
                <img src={source.url} alt="Selected source image preview" className="block max-h-[min(50vh,480px)] w-full object-contain" />
            ) : <p className="max-w-xs text-center text-sm text-text-muted">Choose an image to see its preview here. Your image stays in this browser.</p>}
        </ToolSurface>

        {error && <div role="alert" data-tone="error" className="tool-feedback order-5 lg:order-none">{error}</div>}
        {outcome && source && <ToolSurface kind="result" className="order-4 space-y-4 lg:order-none" aria-labelledby="converter-result-title" aria-live="polite">
            <h2 id="converter-result-title" className="tool-heading">Converted image ready</h2>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div><dt className="text-text-muted">Source format</dt><dd>{IMAGE_FILE_ENCODING[source.format].label}</dd></div>
                <div><dt className="text-text-muted">Output format</dt><dd>{IMAGE_FILE_ENCODING[outcome.format].label}</dd></div>
                <div><dt className="text-text-muted">Source size</dt><dd>{formatImageFileBytes(source.file.size)} ({source.file.size} bytes)</dd></div>
                <div><dt className="text-text-muted">Output size</dt><dd>{formatImageFileBytes(outcome.outputBytes)} ({outcome.outputBytes} bytes)</dd></div>
                <div><dt className="text-text-muted">Source and output dimensions</dt><dd>{source.width} × {source.height} px</dd></div>
            </dl>
            <a href={outcome.url} download={outcome.filename} onClick={event => { if (!event.defaultPrevented && resultUrl.current === outcome.url) measurement.download(); }} className="tool-action-primary">Download converted image</a>
        </ToolSurface>}
        </div>
        </div>
    </div>;
}

const EXTENDED_LABEL: Record<ConverterExtendedTarget, string> = { jpeg: "JPEG", png: "PNG", webp: "WebP", svg: "SVG", ico: "ICO", bmp: "BMP", avif: "AVIF" };
const EXTENDED_ACCEPT = ".jpg,.jpeg,.png,.webp,.svg,.ico,.bmp,image/jpeg,image/png,image/webp,image/svg+xml,image/x-icon,image/vnd.microsoft.icon,image/bmp";

function ExtendedConverter({ toolId, previousWork, ownWork }: ConverterModeProp) {
    const measure = useToolMeasurement(toolId, "image-converter");
    const input = useRef<HTMLInputElement>(null);
    const generation = useRef(0);
    const pending = useRef(previousWork);
    const controller = useRef<AbortController | null>(null);
    const url = useRef<{ source?: string; preview?: string; download?: string }>({});
    const [source, setSource] = useState<{ file: File; descriptor: SourceDescriptor }>();
    const [itemId, setItemId] = useState("");
    const [target, setTarget] = useState<ConverterExtendedTarget>();
    const [quality, setQuality] = useState(90);
    const [background, setBackground] = useState("#ffffff");
    const [bmp, setBmp] = useState<"rgb24" | "rgba32">("rgb24");
    const [sizes, setSizes] = useState<readonly number[]>(ICO_SIZE_OPTIONS);
    const [trace, setTrace] = useState<SvgTraceOptions>(DEFAULT_TRACE_OPTIONS);
    const [width, setWidth] = useState("");
    const [height, setHeight] = useState("");
    const [viewAspect, setViewAspect] = useState("");
    const [busy, setBusy] = useState<"source" | "convert">();
    const [note, setNote] = useState("");
    const [error, setError] = useState("");
    const [sourcePreview, setSourcePreview] = useState("");
    const [result, setResult] = useState<{ artifact: VerifiedArtifact; preview: string; download: string }>();

    useEffect(() => () => {
        generation.current++;
        controller.current?.abort();
        for (const address of Object.values(url.current)) URL.revokeObjectURL(address);
        url.current = {};
    }, []);

    function revoke(key: keyof typeof url.current) {
        const previous = url.current[key];
        if (previous) URL.revokeObjectURL(previous);
        delete url.current[key];
    }

    function invalidate(clearSource = false) {
        generation.current++;
        controller.current?.abort();
        controller.current = null;
        revoke("preview");
        revoke("download");
        if (clearSource) {
            revoke("source");
            setSourcePreview("");
        }
        setResult(undefined);
        setBusy(undefined);
        setNote("");
        setError("");
    }

    function start(phase: "source" | "convert", action: (signal: AbortSignal, current: () => boolean) => Promise<void>) {
        const token = generation.current;
        const abort = new AbortController();
        controller.current = abort;
        const current = () => token === generation.current && !abort.signal.aborted;
        setBusy(phase);
        pending.current = pending.current.catch(() => undefined).then(async () => {
            if (!current()) return;
            try { await action(abort.signal, current); }
            catch {
                if (!current()) return;
                setError("This image could not be processed. Choose it again or try another image.");
                if (phase === "convert") measure.fail();
            } finally {
                if (current()) {
                    controller.current = null;
                    setBusy(undefined);
                }
            }
        });
        ownWork(pending.current);
    }

    function clearSource() {
        invalidate(true);
        setSource(undefined);
        setItemId("");
        setTarget(undefined);
        setWidth("");
        setHeight("");
        setViewAspect("");
        setQuality(90);
        setBackground("#ffffff");
        setBmp("rgb24");
        setSizes(ICO_SIZE_OPTIONS);
        setTrace(DEFAULT_TRACE_OPTIONS);
    }

    async function loadPreview(file: File, descriptor: SourceDescriptor, item: string | undefined, signal: AbortSignal, current: () => boolean) {
        const preview = await previewExtendedConverterSource(file, descriptor, item, signal);
        if (!current()) return;
        if (!preview.ok) {
            setError("The source could not be previewed. Choose another image or frame.");
            return;
        }
        url.current.source = URL.createObjectURL(preview.value);
        setSourcePreview(url.current.source);
    }

    function choose(file: File | undefined) {
        clearSource();
        if (!file) return;
        const sourceId = "converter-source-" + generation.current;
        start("source", async (signal, current) => {
            const inspected = await inspectExtendedConverterSource(file, sourceId, signal);
            if (!current()) return;
            if (!inspected.ok) {
                setError(inspected.code === "resource-limit" ? "The source exceeds the supported size or frame limit. Choose a smaller image." :
                    inspected.code === "runtime-unavailable" ? "This format is unavailable in this browser." :
                    "This source could not be opened as a supported still image or static SVG. Choose a different file.");
                return;
            }
            const descriptor = inspected.value;
            if (descriptor.format === "svg") {
                const safe = await inspectSafeSvg(file, signal);
                if (!current()) return;
                if (safe.ok) {
                    const [, , w, h] = safe.value.geometry.viewBox;
                    setViewAspect(w + " : " + h);
                }
            }
            setSource({ file, descriptor });
            setTarget(extendedConverterTargets(descriptor, undefined)[0]);
            setWidth(String(descriptor.dimensions?.width ?? ""));
            setHeight(String(descriptor.dimensions?.height ?? ""));
            if (descriptor.format !== "ico") await loadPreview(file, descriptor, undefined, signal, current);
        });
    }

    function chooseItem(value: string) {
        if (!source) return;
        const { file, descriptor } = source;
        invalidate(true);
        setItemId(value);
        setTarget(extendedConverterTargets(descriptor, value)[0]);
        if (value) start("source", (signal, current) => loadPreview(file, descriptor, value, signal, current));
    }

    function change(update: () => void) {
        invalidate();
        update();
    }

    const selected = itemId || undefined;
    const avifEncodingAvailable = hasAvifEncodeRuntime();
    const available = source ? extendedConverterTargets(source.descriptor, selected, avifEncodingAvailable) : [];
    const svgRaster = source?.descriptor.format === "svg" && (target === "png" || target === "jpeg" || target === "webp");
    const dimensions = svgRaster ? { width: Number(width), height: Number(height) } : undefined;
    const validDimensions = !dimensions || [dimensions.width, dimensions.height].every(n => Number.isSafeInteger(n) && n > 0);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        measure.interact();
        if (!source || !target || busy || controller.current || !available.includes(target) || !validDimensions ||
            (target === "ico" && !sizes.length) || (target === "svg" && !(Number.isInteger(trace.colors) && trace.colors >= 2 && trace.colors <= 64))) return;
        const rgb = { r: Number.parseInt(background.slice(1, 3), 16), g: Number.parseInt(background.slice(3, 5), 16),
            b: Number.parseInt(background.slice(5, 7), 16) };
        let settings: ConverterSettings;
        switch (target) {
            case "jpeg": settings = { target, quality, background: rgb, dimensions }; break;
            case "webp": settings = { target, quality, dimensions }; break;
            case "avif": settings = { target, quality }; break;
            case "png": settings = { target, dimensions }; break;
            case "ico": settings = { target, sizes }; break;
            case "bmp": settings = { target, variant: bmp, background: bmp === "rgb24" ? rgb : undefined }; break;
            case "svg": settings = { target, trace }; break;
        }
        invalidate();
        measure.attempt();
        start("convert", async (signal, current) => {
            const conversion = await convertExtendedImage({ ...source, artifactId: "converter-result-" + generation.current,
                sourceId: source.descriptor.sourceId, itemId: selected, settings, signal });
            if (!current()) return;
            if (!conversion.ok) {
                measure.fail();
                setError(conversion.code === "resource-limit" ? "The conversion exceeds the supported resource limit. Choose a smaller source or output." :
                    conversion.code === "runtime-unavailable" && target === "avif" ? "AVIF output is unavailable in this browser." :
                    "The selected output could not be created and verified. Check the settings or try another input.");
                return;
            }
            const { artifact, preview } = conversion.value;
            url.current.preview = URL.createObjectURL(preview);
            url.current.download = URL.createObjectURL(artifact.blob);
            setResult({ artifact, preview: url.current.preview, download: url.current.download });
            measure.succeed();
        });
    }

    const excluded = source?.descriptor.warnings.find(warning => /^ico-excluded-\d+$/.test(warning));
    const facts = result?.artifact.facts;
    return <div className="min-w-0 space-y-4" onChangeCapture={measure.interact}>
        <p className="text-sm text-text-muted">Processed locally in your browser. Your image is not uploaded.</p>
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(280px,320px)_minmax(0,1fr)] lg:items-start">
            <div className="space-y-4">
                <ToolSurface kind="work" className="space-y-3">
                    <label className="block space-y-2"><span className="block font-medium">Extended image file</span>
                        <input ref={input} type="file" accept={EXTENDED_ACCEPT + (hasAvifDecodeRuntime() ? ",.avif,image/avif" : "")} className="tool-control max-w-full"
                            onChange={event => choose(event.target.files?.[0])} />
                    </label>
                    <p className="text-sm text-text-muted">JPEG, PNG, WebP, static SVG, PNG-backed ICO, RGB24 or RGBA32 BMP{hasAvifDecodeRuntime() ? ", and supported still AVIF" : ""}.</p>
                    {source && <p className="break-all text-sm">{source.file.name} · {formatImageFileBytes(source.file.size)}</p>}
                    {viewAspect && <p className="text-sm">SVG viewBox aspect ratio {viewAspect}</p>}
                    {source?.descriptor.format === "ico" && <label className="block space-y-2">ICO frame
                        <select className="tool-control" value={itemId} onChange={event => chooseItem(event.target.value)}>
                            <option value="">Choose a frame</option>
                            {source.descriptor.items?.map(item => <option key={item.itemId} value={item.itemId}>
                                Frame {Number(item.itemId.slice(10)) + 1} ({item.width} × {item.height})
                            </option>)}
                        </select>
                    </label>}
                    {excluded && <p className="text-sm">{excluded.slice("ico-excluded-".length)} unsupported ICO frame(s) excluded.</p>}
                </ToolSurface>
                <form onSubmit={submit} className={SURFACE_CLASS} aria-label="Extended conversion settings">
                    <h2 className="tool-heading">Conversion settings</h2>
                    <label className="block space-y-2">Output format
                        <select className="tool-control" disabled={!available.length || busy === "source"} value={target ?? ""}
                            onChange={event => change(() => setTarget(event.target.value as ConverterExtendedTarget))}>
                            {!available.length && <option value="">Choose an image or frame first</option>}
                            {available.map(format => <option key={format} value={format}>{EXTENDED_LABEL[format]}</option>)}
                        </select>
                    </label>
                    {source && ["jpeg", "png", "webp"].includes(source.descriptor.format) && !available.includes("avif") &&
                        <p className="text-sm text-text-muted">{avifEncodingAvailable
                            ? "AVIF output is unavailable at this image size." : "AVIF output is unavailable in this browser."}</p>}
                    {svgRaster && <div className="grid grid-cols-2 gap-2">
                        <label>Output width<input className="tool-control w-full" type="number" min={1} step={1} value={width}
                            onChange={event => change(() => setWidth(event.target.value))} /></label>
                        <label>Output height<input className="tool-control w-full" type="number" min={1} step={1} value={height}
                            onChange={event => change(() => setHeight(event.target.value))} /></label>
                    </div>}
                    {(target === "jpeg" || target === "webp" || target === "avif") && <label className="block">Quality
                        <input className="block w-full accent-accent" type="range" min={10} max={100} step={5} value={quality}
                            onChange={event => change(() => setQuality(Number(event.target.value)))} />
                        <span className="text-sm">{quality}</span>
                    </label>}
                    {target === "avif" && <p className="text-sm text-text-muted">AVIF keeps transparency. Quality is specific to this encoder.</p>}
                    {avifEncodingAvailable && <a className="text-sm underline underline-offset-4" href="/licenses/jsquash-avif-2.1.1/NOTICE.html">AVIF encoder licenses</a>}
                    {target === "bmp" && <label className="block">BMP layout
                        <select className="tool-control" value={bmp} onChange={event => change(() => setBmp(event.target.value as typeof bmp))}>
                            <option value="rgb24">RGB24 opaque</option><option value="rgba32">RGBA32 with alpha</option>
                        </select>
                    </label>}
                    {(target === "jpeg" || (target === "bmp" && bmp === "rgb24")) && <label className="block">Opaque background
                        <input className="ml-2" type="color" value={background} onChange={event => change(() => setBackground(event.target.value))} />
                    </label>}
                    {target === "ico" && <fieldset className="space-y-2">
                        <legend>ICO frame sizes</legend>
                        <div className="flex flex-wrap gap-3">{ICO_SIZE_OPTIONS.map(size => <label key={size} className="flex gap-1">
                            <input type="checkbox" checked={sizes.includes(size)} onChange={event => change(() => setSizes(event.target.checked
                                ? [...sizes, size] : sizes.filter(value => value !== size)))} />{size} px
                        </label>)}</div>
                        <p className="text-sm text-text-muted">Icons fit inside a transparent square. Raster sources may be enlarged.</p>
                    </fieldset>}
                    {target === "svg" && <fieldset className="space-y-2">
                        <legend>Vector approximation</legend>
                        <p className="text-sm text-text-muted">Traced shapes and alpha approximate the original. Color count sets the tracing palette.</p>
                        <label className="block">Color count<input className="tool-control" type="number" min={2} max={64} step={1} value={trace.colors}
                            onChange={event => change(() => setTrace({ ...trace, colors: Number(event.target.value) }))} /></label>
                        <label className="block">Detail<select className="tool-control" value={trace.detail}
                            onChange={event => change(() => setTrace({ ...trace, detail: event.target.value as SvgTraceOptions["detail"] }))}>
                            <option value="high">High</option><option value="balanced">Balanced</option><option value="low">Low</option>
                        </select></label>
                        {(["noise", "smoothing"] as const).map(control => <label key={control} className="block capitalize">{control}
                            <select className="tool-control" value={trace[control]} onChange={event => change(() => setTrace({
                                ...trace, [control]: event.target.value as SvgTraceOptions["noise"],
                            }))}><option value="off">Off</option><option value="low">Low</option><option value="high">High</option></select>
                        </label>)}
                    </fieldset>}
                    <p className="text-sm text-text-muted">Output uses 8-bit sRGB. Source metadata is removed.</p>
                    <div className="flex flex-wrap gap-2">
                        <button type="submit" className="tool-action-primary" disabled={!target || !!busy || !validDimensions ||
                            (target === "ico" && !sizes.length)}>{busy === "convert" ? "Converting…" : "Convert image"}</button>
                        {busy && <button type="button" className="tool-action-secondary" onClick={() => {
                            invalidate(); setNote("Conversion cancelled.");
                        }}>Cancel</button>}
                        <button type="button" className="tool-action-secondary" onClick={() => {
                            clearSource(); if (input.current) input.current.value = "";
                        }}>Reset</button>
                    </div>
                </form>
            </div>
            <div className="min-w-0 space-y-4">
                <ToolSurface kind="preview" aria-label="Extended image previews" className="grid gap-4 p-4 sm:grid-cols-2">
                    {sourcePreview ? <figure className="min-w-0 space-y-2">
                        <figcaption>Source preview</figcaption>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={sourcePreview} alt="Selected extended source preview" className="max-h-80 w-full object-contain" />
                    </figure> : <p className="text-sm text-text-muted">Choose an image or ICO frame to see its preview.</p>}
                    {result && <figure className="min-w-0 space-y-2">
                        <figcaption>{facts?.kind === "image-collection" ? "Largest ICO frame preview" :
                            facts?.kind === "vector-document" ? "Vector approximation preview" : "Converted preview"}</figcaption>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={result.preview} alt="Verified converted image preview" className="max-h-80 w-full object-contain" />
                    </figure>}
                </ToolSurface>
                {busy === "source" && <p role="status">Opening source…</p>}
                {note && <p role="status">{note}</p>}
                {error && <div role="alert" data-tone="error" className="tool-feedback">{error}</div>}
                {result && facts && <ToolSurface kind="result" className="space-y-3" aria-live="polite">
                    <h2 className="tool-heading">Converted image ready</h2>
                    <p>{EXTENDED_LABEL[facts.format as ConverterExtendedTarget]} · {result.artifact.byteLength} bytes</p>
                    {facts.kind === "still-raster" && <p>{facts.dimensions.width} × {facts.dimensions.height} px</p>}
                    {facts.kind === "vector-document" && <p>{facts.pathCount} geometric paths</p>}
                    {facts.kind === "image-collection" && <p>{facts.frames.map(frame => frame.width + " px").join(", ")} · {facts.frames.length} frames</p>}
                    {result.artifact.losses.includes("opaque-background") && <p>Transparency was flattened onto the selected background.</p>}
                    <a href={result.download} download={result.artifact.filename} className="tool-action-primary"
                        onClick={event => { if (!event.defaultPrevented && url.current.download === result.download) measure.download(); }}>
                        Download converted image
                    </a>
                </ToolSurface>}
            </div>
        </div>
    </div>;
}
