"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, type FormEvent } from "react";
import { ToolSurface, toolSurfaceClassName } from "@/component/tool/ToolSurface";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import { animationLimit, animationRange, editGifSequence, editableFrameDelay, formatFrameMilliseconds, gifDelay, gifLoop, previewDelayFloor,
    gifPaletteLimits, type AnimationFrame, type AnimationLoop, type EditableGifSequence, type GifGeometry, type GifPaletteLimit, type GifTarget } from "./imageAnimation";
import { admitGifAnimation, admitGifStills, editAdmittedGif, exportEditedGif, exportGifFrames, gifEditPreview, openGifEditReader, timingLossText,
    gifSourceDimensions, previewGifFrame, type AdmittedAnimation, type GifEditorInput } from "./imageAnimationConverter.client";
import { planGifGeometry } from "./imageAnimationGeometry.client";
import { heightFromWidth, widthFromHeight } from "./imageResizer";
import { openGifPlayback, type GifPlaybackState } from "./imageAnimationPlayback.client";
import { gifThumbnailPageSize, ImageAnimationFrameDelay, ImageAnimationTimeline } from "./ImageAnimationTimeline";
import { formatImageFileBytes } from "./imageFile";
import type { ImageResult } from "./imageFormatCapabilities";
import type { VerifiedArtifact } from "./imageOutputVerification.client";
import type { ToolComponentProp } from "../type";

import { convertAnimationTiming, delayMilliseconds, nativeAnimationLoop, type AnimationFormat } from "./imageAnimationTiming";

import { admitMp4Source } from "./imageSourceAdmission.client";
import { inspectMp4 } from "./imageMp4Decode.client";
import { prepareVideoGif, type AdmittedVideo } from "./imageVideoGif.client";
import { defaultVideoClip, parseClipTime, planVideoClip } from "./imageVideoClip";
import { ImageVideoClipSettings, type VideoClipDraft } from "./ImageVideoClipSettings";

const clipError = {
    boundaries: "Enter start and end times within the video, with the end after the start and up to two decimal places.",
    duration: "Choose a clip of 30 seconds or less.",
    minimum: "Choose a longer clip or a higher sampling rate to produce at least two frames.",
    sampling: "Shorten the clip or lower Sampling FPS. The limit is 120 output frames and 30 million sampled pixels.",
    "decode-work": "This clip needs too much video decoding, including pictures before or after the clip. Shorten the clip or choose a different interval.",
};

const animationAccept = ".gif,.png,.apng,.webp,image/gif,image/png,image/apng,image/webp";
const formatName: Record<AnimationFormat, string> = { gif: "GIF", apng: "APNG", webp: "animated WebP" };

function editDelay(value: string, format: AnimationFormat) {
    if (format === "gif") {
        const centiseconds = gifDelay(value);
        if (centiseconds !== undefined) return { centiseconds };
    } else if (/^\d{1,6}$/.test(value) && Number(value) <= animationLimit.duration) {
        const milliseconds = Number(value);
        return { centiseconds: Math.floor(milliseconds / 10), delay: { format: "webp" as const, milliseconds } };
    }
}

function editLoop(kind: AnimationLoop["kind"], value: string): AnimationLoop | undefined {
    if (kind !== "finite") return gifLoop(kind, value);
    const plays = /^\d{1,10}$/.test(value) ? Number(value) : 0;
    if (plays >= 2 && plays <= 0xffff_ffff) return nativeAnimationLoop(plays);
}

interface AnimationModeProp extends ToolComponentProp {
    previousWork: Promise<void>;
    ownWork: (pending: Promise<void>) => void;
}

type Phase = "admission" | "preview" | "export";

function loopText(loop: AnimationLoop): string {
    if (loop.kind === "single") return "Plays once";
    if (loop.kind === "infinite") return "Loops indefinitely";
    return loop.totalPlays + " total plays";
}

function errorText(result: Extract<ImageResult<unknown>, { ok: false }>, phase: Phase,
    source?: AdmittedAnimation, format?: "png" | "zip"): string {
    if (phase === "admission") {
        if (result.detail?.reason === "static") return "Choose an animated GIF with at least two frames.";
        if (result.code === "unsupported-format") return "Choose an animated GIF, APNG or animated WebP file.";
        if (result.code === "resource-limit") {
            return "Choose an animation within 25 MiB, 1,920 px per side, 2,073,600 canvas pixels, 120 frames, 30 million displayed pixels and 120 seconds.";
        }
        if (result.code === "runtime-unavailable") return "Animation decoding is unavailable in this browser. Use a browser with worker ImageDecoder support for APNG and WebP.";
        if (result.code === "unsupported-representation") return "This image is still or uses unsupported animation features. Choose an animated GIF, an 8-bit RGB or RGBA APNG, or an animated WebP with transparent black background.";
        return "This animation could not be read. Choose another local animation.";
    }
    const dimensions = source ? ` (${source.inventory.width} × ${source.inventory.height} px)` : "";
    if (result.code === "resource-limit" && phase === "export") {
        return "This export exceeds the 25 MiB PNG member limit. Choose fewer frames or a smaller animation.";
    }
    return phase === "preview" ? `This frame${dimensions} could not be previewed. Select another frame or choose another animation.`
        : `The ${format?.toUpperCase() ?? "image"} export${dimensions} could not be created and verified. Try the export again or choose another animation.`;
}

export function ImageAnimationConverterTool({ toolId, previousWork, ownWork }: AnimationModeProp) {
    const [operation, setOperation] = useState<{ kind: "inspect" | "video" | GifTarget; previous: Promise<void>; imported?: AdmittedAnimation }>({
        kind: "inspect", previous: previousWork,
    });
    const pending = useRef(previousWork);
    function shareWork(work: Promise<void>) {
        pending.current = work;
        ownWork(work);
    }
    const props = { toolId, previousWork: operation.previous, ownWork: shareWork };
    return <div className="min-w-0 space-y-4">
        <label className="block max-w-xs space-y-2">
            <span className="block font-medium">Animation operation</span>
            <select className="tool-control" value={operation.kind} onChange={event => {
                const value = event.target.value;
                if (value === "inspect" || value === "animated" || value === "static" || value === "video") setOperation({ kind: value, previous: pending.current });
            }}>
                <option value="inspect">Inspect / extract animation</option>
                <option value="animated">Create or edit animation</option>
                <option value="static">Create static GIF</option>
                <option value="video">MP4 clip to GIF</option>
            </select>
        </label>
        {operation.kind === "inspect" ?
            <GifInspector {...props} edit={imported => setOperation({ kind: "animated", previous: pending.current, imported })} /> :
            <GifEditor key={operation.kind} {...props} target={operation.kind === "video" ? "animated" : operation.kind}
                videoMode={operation.kind === "video"} imported={operation.imported}
                forgetImport={() => setOperation(current => current.imported ? { kind: current.kind, previous: current.previous } : current)} />}
    </div>;
}

function GifInspector({ toolId, previousWork, ownWork, edit }: AnimationModeProp & { edit: (source: AdmittedAnimation) => void }) {
    const measure = useToolMeasurement(toolId, "image-converter");
    const input = useRef<HTMLInputElement>(null);
    const generation = useRef(0);
    const pending = useRef(previousWork);
    const controller = useRef<AbortController | null>(null);
    const url = useRef<{ preview?: string; download?: string }>({});
    const [source, setSource] = useState<AdmittedAnimation>();
    const [selected, setSelected] = useState(0);
    const [format, setFormat] = useState<"png" | "zip">("png");
    const [first, setFirst] = useState("1");
    const [last, setLast] = useState("1");
    const [preview, setPreview] = useState<string>();
    const [result, setResult] = useState<{ artifact: VerifiedArtifact; address: string }>();
    const [phase, setPhase] = useState<Phase>();
    const [error, setError] = useState("");
    const [note, setNote] = useState("");
    const [progress, setProgress] = useState("");

    useEffect(() => () => {
        generation.current++;
        controller.current?.abort();
        for (const address of Object.values(url.current)) URL.revokeObjectURL(address);
        url.current = {};
    }, []);

    function revoke(key: keyof typeof url.current) {
        const address = url.current[key];
        if (address) URL.revokeObjectURL(address);
        delete url.current[key];
    }

    function clearResult() {
        revoke("download");
        setResult(undefined);
        setError("");
        setNote("");
        setProgress("");
    }

    function invalidate() {
        generation.current++;
        controller.current?.abort();
        controller.current = null;
        setPhase(undefined);
        clearResult();
    }

    function start(nextPhase: Phase, action: (signal: AbortSignal, current: () => boolean) => Promise<void>) {
        const token = generation.current;
        const abort = new AbortController();
        controller.current = abort;
        setPhase(nextPhase);
        const current = () => token === generation.current && !abort.signal.aborted;
        pending.current = pending.current.then(async () => {
            if (!current()) return;
            try {
                await action(abort.signal, current);
            } catch {
                if (!current()) return;
                if (nextPhase === "export") measure.fail();
                setError(errorText({ ok: false, code: "decode-failed" }, nextPhase, source, format));
            } finally {
                if (current()) {
                    controller.current = null;
                    setPhase(undefined);
                }
            }
        });
        ownWork(pending.current);
    }

    async function showFrame(admitted: AdmittedAnimation, frame: AnimationFrame, signal: AbortSignal, current: () => boolean) {
        const outcome = await previewGifFrame(admitted, frame, signal);
        if (!current()) return;
        if (!outcome.ok) {
            setError(errorText(outcome, "preview", admitted));
            return;
        }
        const address = URL.createObjectURL(outcome.value.blob);
        url.current.preview = address;
        setPreview(address);
    }

    function clearSource() {
        invalidate();
        revoke("preview");
        setPreview(undefined);
        setSource(undefined);
        setSelected(0);
        setFirst("1");
        setLast("1");
        setFormat("png");
    }

    function choose(file?: File) {
        clearSource();
        if (!file) return;
        const sourceId = "gif-source-" + generation.current;
        start("admission", async (signal, current) => {
            const admitted = await admitGifAnimation(file, sourceId, signal);
            if (!current()) return;
            if (!admitted.ok) {
                setError(errorText(admitted, "admission"));
                return;
            }
            setSource(admitted.value);
            setLast(String(Math.min(admitted.value.inventory.frames.length, animationLimit.members)));
            setPhase("preview");
            await showFrame(admitted.value, admitted.value.inventory.frames[0], signal, current);
        });
    }

    function selectFrame(value: string) {
        const frame = source?.inventory.frames[Number(value)];
        if (!source || !frame) return;
        invalidate();
        revoke("preview");
        setPreview(undefined);
        setSelected(frame.ordinal);
        const admitted = source;
        start("preview", (signal, current) => showFrame(admitted, frame, signal, current));
    }

    const inventory = source?.inventory;
    const selectedFrame = inventory?.frames[selected];
    const range = inventory && animationRange(inventory, first, last);
    const invalidRange = Boolean(inventory && format === "zip" && !range);

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!source || !selectedFrame || controller.current || phase || invalidRange) return;
        const frames = format === "zip" ? range : [selectedFrame];
        if (!frames) return;
        const admitted = source;
        invalidate();
        measure.attempt();
        start("export", async (signal, current) => {
            const outcome = await exportGifFrames({ source: admitted, frames, format, signal,
                artifactId: "gif-output-" + generation.current,
                progress: (completed, total) => { if (current()) setProgress(`${completed} of ${total} frames verified`); },
            });
            if (!current()) return;
            if (!outcome.ok) {
                measure.fail();
                setError(errorText(outcome, "export", admitted, format));
                return;
            }
            const address = URL.createObjectURL(outcome.value.blob);
            url.current.download = address;
            setResult({ artifact: outcome.value, address });
            measure.succeed();
        });
    }

    function reset() {
        clearSource();
        if (input.current) input.current.value = "";
    }

    function cancel() {
        if (!source) reset();
        else invalidate();
        setNote("Processing cancelled.");
    }

    let status = "";
    if (phase === "admission") status = "Inspecting animation…";
    if (phase === "preview") status = "Preparing frame preview…";
    if (phase === "export") status = progress ? "Exporting… " + progress : "Exporting frames…";

    return <div className="min-w-0 space-y-4" onChangeCapture={measure.interact}>
        <p className="text-sm text-text-muted">Processed locally in your browser. Your image is not uploaded.</p>
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(280px,320px)_minmax(0,1fr)] lg:items-start">
            <div className="contents lg:col-start-1 lg:row-start-1 lg:flex lg:flex-col lg:gap-4">
                <ToolSurface kind="work" title="Animation source" className="order-1 min-w-0 lg:order-none">
                    <label className="block space-y-2"><span className="block font-medium">Animation file (GIF, APNG or WebP)</span>
                        <input ref={input} type="file" accept={animationAccept} className="tool-file-input max-w-full"
                            onChange={event => choose(event.target.files?.[0])} />
                    </label>
                    {source && inventory && <div className="space-y-1 text-sm">
                        <p className="break-all">{source.file.name} · {formatImageFileBytes(source.file.size)}</p>
                        <p>{inventory.width} × {inventory.height} px · {inventory.frames.length} frames</p>
                        <p>{Number(inventory.duration.toFixed(3))} ms per cycle</p>
                        {inventory.defaultImage === "poster" && <p className="text-text-muted">The separate PNG poster is outside the frame list.</p>}
                        {inventory.warnings.includes("zero-delay") && <p className="text-text-muted">Some frames have an encoded delay of 0 ms.</p>}
                        <button type="button" className="tool-action-secondary" disabled={phase === "export"}
                            onClick={() => edit(source)}>Edit this {formatName[inventory.format ?? "gif"]}</button>
                    </div>}
                </ToolSurface>
                <form onSubmit={submit} noValidate aria-labelledby="gif-settings-title"
                    className={toolSurfaceClassName("work", "order-3 min-w-0 space-y-4 lg:order-none")}>
                    <h2 id="gif-settings-title" className="tool-heading">Frame export settings</h2>
                    <div className="space-y-2">
                        <label htmlFor="gif-displayed-frame" className="block font-medium">Displayed frame</label>
                        <select id="gif-displayed-frame" className="tool-control" value={inventory ? selected : ""} disabled={!inventory || phase === "export"}
                            onChange={event => selectFrame(event.target.value)}>
                            {!inventory && <option value="">Choose an animation first</option>}
                            {inventory?.frames.map(frame => <option key={frame.id} value={frame.ordinal}>Frame {frame.ordinal + 1}</option>)}
                        </select>
                    </div>
                    <div className="space-y-2">
                        <label htmlFor="gif-export-selection" className="block font-medium">Export selection</label>
                        <select id="gif-export-selection" className="tool-control" value={format} disabled={!inventory || phase === "export"}
                            onChange={event => { clearResult(); setFormat(event.target.value === "zip" ? "zip" : "png"); }}>
                            <option value="png">Displayed frame (PNG)</option>
                            <option value="zip">Frame range (PNG ZIP)</option>
                        </select>
                    </div>
                    {format === "zip" && <fieldset className="space-y-2" disabled={phase === "export"}>
                        <legend className="font-medium">Inclusive frame range</legend>
                        <label className="block space-y-2">First frame
                            <input className="tool-control" inputMode="numeric" value={first} aria-invalid={invalidRange}
                                aria-describedby="gif-range-help" onChange={event => { clearResult(); setFirst(event.target.value); }} />
                        </label>
                        <label className="block space-y-2">Last frame
                            <input className="tool-control" inputMode="numeric" value={last} aria-invalid={invalidRange}
                                aria-describedby="gif-range-help" onChange={event => { clearResult(); setLast(event.target.value); }} />
                        </label>
                        <p id="gif-range-help" className="text-sm text-text-muted">Choose up to 20 frames per ZIP. Both endpoints are included.</p>
                        {invalidRange && <p role="alert" data-tone="error" className="tool-feedback">
                            Enter a range from frame 1 to {inventory?.frames.length}, in order, with at most 20 frames.
                        </p>}
                    </fieldset>}
                    <div className="flex flex-wrap gap-3">
                        <button type="submit" className="tool-action-primary" disabled={!inventory || Boolean(phase) || invalidRange}>
                            Export {format === "png" ? "PNG" : "ZIP"}
                        </button>
                        {phase && <button type="button" className="tool-action-secondary" onClick={cancel}>Cancel</button>}
                        <button type="button" className="tool-action-secondary" onClick={reset}>Reset</button>
                    </div>
                    <div role="status" className="text-sm text-text-muted">{status || note}</div>
                </form>
            </div>
            <div className="contents lg:col-start-2 lg:row-start-1 lg:flex lg:flex-col lg:gap-4">
                <ToolSurface kind="preview" title="Frame preview"
                    className="order-2 flex min-h-[300px] min-w-0 flex-col items-center justify-center overflow-hidden p-3 sm:min-h-[380px] lg:min-h-[440px] lg:order-none lg:p-6">
                    {preview ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={preview} alt={`Composited frame ${selected + 1}`} className="block max-h-[min(50vh,480px)] w-full object-contain" />
                    ) : <p className="max-w-xs text-center text-sm text-text-muted">{status && phase !== "export" ? status :
                        inventory ? "Select a frame to see its preview." : "Choose an animation to see its frames."}</p>}
                    {selectedFrame && inventory && <p className="text-center text-sm text-text-muted">
                        Frame {selected + 1} of {inventory.frames.length} · {inventory.width} × {inventory.height} px · {Number(selectedFrame.milliseconds.toFixed(3))} ms
                        <span className="block">{loopText(inventory.loop)}</span>
                    </p>}
                </ToolSurface>
                {error && <ToolSurface kind="feedback" tone="error" role="alert" className="order-4 lg:order-none">{error}</ToolSurface>}
                {result && <ToolSurface kind="result" title={result.artifact.format === "zip" ? "Frame ZIP ready" : "Frame PNG ready"}
                    className="order-4 min-w-0 p-4 lg:order-none" aria-live="polite">
                    <p className="break-all text-sm">{result.artifact.filename}</p>
                    <p className="text-sm text-text-muted">{formatImageFileBytes(result.artifact.byteLength)}</p>
                    <a className="tool-action-primary" href={result.address} download={result.artifact.filename}
                        onClick={event => { if (!event.defaultPrevented && url.current.download === result.address) measure.download(); }}>
                        Download {result.artifact.format === "zip" ? "ZIP" : "PNG"}
                    </a>
                </ToolSurface>}
            </div>
        </div>
    </div>;
}

type EditorPhase = "admission" | "prepare" | "preview" | "playback" | "export";

interface GifEditorProp extends AnimationModeProp {
    target: GifTarget;
    videoMode: boolean;
    imported?: AdmittedAnimation;
    forgetImport: () => void;
}

function gifEditorError(failure: Extract<ImageResult<unknown>, { ok: false }>, phase: EditorPhase, format: AnimationFormat = "gif"): string {
    if (failure.detail?.stage === "transform") {
        switch (failure.detail.reason) {
            case "dimensions": return "The images have different dimensions. Choose Pad, Crop or Resize to set a common output size.";
            case "common-dimensions": return "Fit produces different output dimensions. Choose Pad, Crop or Resize.";
            case "upscale-disabled": return "This size requires upscaling. Choose smaller dimensions or turn off Prevent upscaling.";
            case "target-dimensions": return "Enter positive whole-pixel width and height.";
            case "focal-point": return "Enter focal positions from 0% to 100%.";
            case "pixel-area": return "Choose a smaller size. Each canvas can use up to 1,920 px per axis and 2,073,600 pixels, with up to 30,000,000 pixels across the output sequence.";
            default: return "The frame geometry could not be prepared. Check the geometry settings and try again.";
        }
    }
    if (failure.code === "runtime-unavailable") return "This format needs browser support for native animation decoding or encoding. Choose GIF or try another browser.";
    if (phase === "admission") {
        if (failure.detail?.reason === "static") return "Choose an animated GIF with at least two frames to edit.";
        if (failure.code === "invalid-option") return "Choose at least two still images for an animation, or one for a static GIF.";
        if (failure.code === "resource-limit") return "This selection exceeds the animation source limits. Use up to 20 still images, 25 MiB combined, and a canvas of up to 1,920 px per axis and 2,073,600 pixels. The sequence can display up to 30,000,000 pixels in total.";
        if (failure.code === "unsupported-format" || failure.code === "unsupported-representation") {
            return "Choose still JPEG, PNG or WebP images, or use the animation input for supported GIF, APNG and animated WebP files.";
        }
        return "The image selection could not be opened. Choose readable local images.";
    }
    if (phase === "export") {
        if (failure.code === "resource-limit") return `The ${formatName[format]} exceeds the 25 MiB output limit. Remove frames or choose smaller images and try again.`;
        return `The ${formatName[format]} could not be created and verified. Try again with fewer frames or different images.`;
    }
    return "The displayed frame could not be prepared. Select a frame to try again.";
}

function GifEditor({ target, videoMode, toolId, previousWork, ownWork, imported, forgetImport }: GifEditorProp) {
    const measure = useToolMeasurement(toolId, "image-converter");
    const stillInput = useRef<HTMLInputElement>(null);
    const gifInput = useRef<HTMLInputElement>(null);
    const videoInput = useRef<HTMLInputElement>(null);
    const [video, setVideo] = useState<AdmittedVideo>();
    const [clip, setClip] = useState<VideoClipDraft>();
    const clipPlan = useMemo(() => video && clip ? planVideoClip(video.inventory, {
        start: parseClipTime(clip.start), end: parseClipTime(clip.end), fps: clip.fps,
    }) : undefined, [video, clip]);
    const pending = useRef(previousWork);
    const generation = useRef(0);
    const controller = useRef<AbortController | null>(null);
    const player = useRef<ReturnType<typeof openGifPlayback>>(undefined);
    const addresses = useRef<{ preview?: string; output?: string; thumbnails: Record<string, string> }>({ thumbnails: {} });
    const [input, setInput] = useState<GifEditorInput | undefined>(() => imported && editAdmittedGif(imported));
    const [selected, setSelected] = useState(0);
    const [page, setPage] = useState(0);
    const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
    const [preview, setPreview] = useState<{ address: string; ordinal: number }>();
    const [result, setResult] = useState<{ artifact: VerifiedArtifact; address: string }>();
    const [phase, setPhase] = useState<EditorPhase>();
    const [showOutput, setShowOutput] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [playback, setPlayback] = useState<GifPlaybackState>();
    const [delayDraft, setDelayDraft] = useState<{ id: string; value: string }>();
    const [loopDraft, setLoopDraft] = useState<string>();
    const [transformed, setTransformed] = useState(false);
    const [locked, setLocked] = useState(true);
    const [outputFormat, setOutputFormat] = useState<AnimationFormat>("gif");
    const [acknowledgedRevision, setAcknowledgedRevision] = useState<number>();
    const outputName = formatName[outputFormat];

    const previewImported = useEffectEvent(() => {
        if (input && imported) start("preview", (signal, active) => populate(input, 0, 0, signal, active));
    });
    useEffect(() => {
        let active = true;
        if (imported) queueMicrotask(() => { if (active) previewImported(); });
        return () => { active = false; };
    }, [imported]);

    useEffect(() => {
        const owned = addresses.current;
        return () => {
            controller.current?.abort();
            if (owned.preview) URL.revokeObjectURL(owned.preview);
            if (owned.output) URL.revokeObjectURL(owned.output);
            Object.values(owned.thumbnails).forEach(address => URL.revokeObjectURL(address));
        };
    }, []);

    function stop() {
        generation.current++;
        controller.current?.abort();
        controller.current = null;
        setPhase(undefined);
    }

    function start(next: EditorPhase, action: (signal: AbortSignal, active: () => boolean) => Promise<void>) {
        stop();
        setError("");
        setMessage("");
        const revision = generation.current;
        const abort = new AbortController();
        controller.current = abort;
        setPhase(next);
        const active = () => generation.current === revision && !abort.signal.aborted;
        pending.current = pending.current.then(async () => {
            if (!active()) return;
            try { await action(abort.signal, active); }
            catch {
                if (!active()) return;
                if (next === "export") measure.fail();
                setError(gifEditorError({ ok: false, code: "decode-failed" }, next));
            } finally {
                if (active()) {
                    controller.current = null;
                    setPhase(undefined);
                }
            }
        });
        ownWork(pending.current);
    }

    function clearResult() {
        if (addresses.current.output) URL.revokeObjectURL(addresses.current.output);
        delete addresses.current.output;
        setResult(undefined);
        setShowOutput(false);
    }

    function clearThumbnails() {
        Object.values(addresses.current.thumbnails).forEach(address => URL.revokeObjectURL(address));
        addresses.current.thumbnails = {};
        setThumbnails({});
    }

    function clearPreview() {
        if (addresses.current.preview) URL.revokeObjectURL(addresses.current.preview);
        delete addresses.current.preview;
        setPreview(undefined);
    }

    function publishPreview(address: string, ordinal: number) {
        if (addresses.current.preview) URL.revokeObjectURL(addresses.current.preview);
        addresses.current.preview = address;
        setPreview({ address, ordinal });
    }

    function showThumbnail(id: string, blob: Blob) {
        const cached = addresses.current.thumbnails;
        if (cached[id]) return;
        if (Object.keys(cached).length >= gifThumbnailPageSize) clearThumbnails();
        addresses.current.thumbnails[id] = URL.createObjectURL(blob);
        setThumbnails({ ...addresses.current.thumbnails });
    }

    async function populate(editor: GifEditorInput, ordinal: number | undefined, group: number, signal: AbortSignal, active: () => boolean,
        useTransformed = transformed) {
        const { source, sequence } = editor;
        const plan = useTransformed ? planGifGeometry(sequence, item => gifSourceDimensions(source, item)) : undefined;
        if (plan && !plan.ok) return;
        const reader = openGifEditReader(source, sequence, signal, plan?.value);
        const first = group * gifThumbnailPageSize;
        try {
            if (ordinal !== undefined) {
                const decoded = await reader.read(sequence.frames[ordinal]);
                if (!active()) return;
                if (!decoded.ok) { setError(gifEditorError(decoded, "preview")); return; }
                const display = await gifEditPreview(decoded.value, signal);
                if (!active()) return;
                if (!display.ok) { setError(gifEditorError(display, "preview")); return; }
                publishPreview(URL.createObjectURL(display.value), ordinal);
                if (sequence.target === "animated" && !addresses.current.thumbnails[sequence.frames[ordinal].id]) {
                    const thumb = await gifEditPreview(decoded.value, signal, true);
                    if (!active()) return;
                    if (thumb.ok) showThumbnail(sequence.frames[ordinal].id, thumb.value);
                }
            }
            if (sequence.target === "static") return;
            for (const frame of sequence.frames.slice(first, first + gifThumbnailPageSize)) {
                if (!active()) return;
                if (addresses.current.thumbnails[frame.id]) continue;
                const decoded = await reader.read(frame);
                if (!active()) return;
                if (!decoded.ok) { setError(gifEditorError(decoded, "preview")); return; }
                const thumb = await gifEditPreview(decoded.value, signal, true);
                if (!active()) return;
                if (!thumb.ok) { setError(gifEditorError(thumb, "preview")); return; }
                showThumbnail(frame.id, thumb.value);
            }
        } finally { reader.close(); }
    }

    function resetPlayer() {
        player.current = undefined;
        setPlayback(undefined);
    }

    function clearInput() {
        stop();
        forgetImport();
        clearPreview();
        clearThumbnails();
        clearResult();
        resetPlayer();
        setInput(undefined);
        setPage(0);
        setSelected(0);
        setDelayDraft(undefined);
        setLoopDraft(undefined);
        setAcknowledgedRevision(undefined);
        setTransformed(false);
        setLocked(true);
        setError("");
        setMessage("");
    }

    function choose(files: readonly File[], fromGif: boolean) {
        clearInput();
        const other = fromGif ? stillInput.current : gifInput.current;
        if (other) other.value = "";
        if (!files.length) return;
        const sourceId = "gif-editor-" + generation.current;
        start("admission", async (signal, active) => {
            const admitted = fromGif ? await admitGifAnimation(files[0], sourceId, signal) :
                await admitGifStills(files, target, sourceId, signal);
            if (!active()) return;
            if (!admitted.ok) { setError(gifEditorError(admitted, "admission")); return; }
            const source = "inventory" in admitted.value ? editAdmittedGif(admitted.value) : admitted.value;
            const editor = { ...source, sequence: { ...source.sequence, outputFormat: outputFormat === "gif" ? undefined : outputFormat } };
            setInput(editor);
            setPhase("preview");
            await populate(editor, 0, 0, signal, active, false);
        });
    }

    function chooseVideo(file?: File) {
        clearInput();
        setVideo(undefined);
        setClip(undefined);
        if (!file) return;
        const sourceId = "mp4-editor-" + generation.current;
        start("admission", async (signal, active) => {
            const admitted = await admitMp4Source(file, sourceId, signal, inspectMp4);
            if (!active()) return;
            if (!admitted.ok) {
                const messages = {
                    "runtime-unavailable": "This browser needs native H.264 decoding in a WebCodecs worker. Try a browser with that support.",
                    "unsupported-format": "Choose a local MP4 video.",
                    "unsupported-representation": "Choose an unencrypted, nonfragmented MP4 with one square-pixel, progressive SDR H.264 video track and supported color and timing.",
                    "resource-limit": "Choose a video up to 25 MiB and 120 seconds, with up to 7,200 pictures, 1,920 px per axis and 2,073,600 pixels per canvas.",
                };
                const code = admitted.code;
                setError(code in messages ? messages[code as keyof typeof messages] :
                    "The MP4 container or sample table could not be read. Choose another local video.");
                return;
            }
            const defaults = defaultVideoClip(admitted.value);
            setVideo({ file, inventory: admitted.value });
            setClip({ start: "0.00", end: (defaults.end / 100).toFixed(2), fps: defaults.fps });
        });
    }

    function changeClip(draft: VideoClipDraft) {
        clearInput();
        setClip(draft);
    }

    function prepareClip() {
        if (!video || !clipPlan?.ok) return;
        clearInput();
        start("prepare", async (signal, active) => {
            const prepared = await prepareVideoGif(video, clipPlan.value, signal);
            if (!active()) return;
            if (!prepared.ok) {
                setError(prepared.code === "resource-limit" ?
                    "This clip exceeded the video preparation limits. Shorten the clip or reduce Sampling FPS." :
                    "The browser could not decode and verify the sampled video pictures. Try another H.264 MP4 or compatible browser.");
                return;
            }
            setPhase("preview");
            await populate(prepared.value, 0, 0, signal, active, false);
            if (active() && addresses.current.preview) setInput(prepared.value);
        });
    }

    function reset() {
        clearInput();
        setVideo(undefined);
        setClip(undefined);
        if (videoInput.current) videoInput.current.value = "";
        setOutputFormat("gif");
        if (stillInput.current) stillInput.current.value = "";
        if (gifInput.current) gifInput.current.value = "";
    }

    function cancel() {
        if (phase === "admission") reset();
        else stop();
        setMessage("Processing cancelled.");
    }

    function select(ordinal: number) {
        if (!input?.sequence.frames[ordinal] || phase === "export") return;
        const group = Math.floor(ordinal / gifThumbnailPageSize);
        resetPlayer();
        setDelayDraft(undefined);
        if (group !== page) clearThumbnails();
        setPage(group);
        setSelected(ordinal);
        if (preview?.ordinal !== ordinal) clearPreview();
        start("preview", (signal, active) => populate(input, ordinal, group, signal, active));
    }

    function turn(group: number) {
        if (!input) return;
        clearThumbnails();
        setPage(group);
        start("preview", (signal, active) => populate(input, undefined, group, signal, active));
    }

    function update(sequence: EditableGifSequence, ordinal = selected, replacePreview = false, useTransformed = transformed) {
        if (!input || input.sequence === sequence) return;
        const editor = { ...input, sequence };
        const group = Math.floor(ordinal / gifThumbnailPageSize);
        clearResult();
        clearThumbnails();
        resetPlayer();
        setInput(editor);
        setSelected(ordinal);
        setPage(group);
        if (replacePreview) clearPreview();
        start("preview", (signal, active) => populate(editor, replacePreview || !preview ? ordinal : undefined, group, signal, active, useTransformed));
    }

    const sequence = input?.sequence;
    const frame = sequence?.frames[selected];
    const planned = input && planGifGeometry(input.sequence, item => gifSourceDimensions(input.source, item));
    const geometryError = planned && !planned.ok ? gifEditorError(planned, "export") : "";
    const geometry = sequence?.geometry;
    const dimensions = input && frame ? gifSourceDimensions(input.source, frame) : undefined;
    const previewDimensions = transformed ? (planned?.ok ? planned.value.sequence : undefined) : dimensions;
    const firstFrame = sequence?.frames[0];
    const aspect = input && firstFrame ? gifSourceDimensions(input.source, firstFrame) : undefined;
    const commonAspect = aspect && input?.sequence.frames.every(item => {
        const size = gifSourceDimensions(input.source, item);
        return size && size.width * aspect.height === size.height * aspect.width;
    }) ? aspect : undefined;
    const stretching = geometry?.mode === "resize" && (!locked || !commonAspect) && planned?.ok &&
        planned.value.frames.some(({ source }) => geometry.target.width * source.height !== geometry.target.height * source.width);

    function changeGeometry(next: GifGeometry) {
        if (!sequence) return;
        const useTransformed = transformed && next.mode !== "original";
        setTransformed(useTransformed);
        update({ ...sequence, geometry: next, revision: sequence.revision + 1 }, selected, true, useTransformed);
    }

    function changeAxis(axis: "width" | "height", value: number) {
        if (!geometry || geometry.mode === "original") return;
        const target = { ...geometry.target, [axis]: value };
        if (geometry.mode === "resize" && locked && commonAspect && Number.isSafeInteger(value) && value > 0) {
            if (axis === "width") target.height = heightFromWidth(value, commonAspect);
            else target.width = widthFromHeight(value, commonAspect);
        }
        changeGeometry({ ...geometry, target });
    }

    function changePreview(useTransformed: boolean) {
        if (!input) return;
        setTransformed(useTransformed);
        resetPlayer();
        clearPreview();
        clearThumbnails();
        start("preview", (signal, active) => populate(input, selected, page, signal, active, useTransformed));
    }
    function changeOutput(format: AnimationFormat) {
        setOutputFormat(format);
        setDelayDraft(undefined);
        if (sequence) update({ ...sequence, outputFormat: format === "gif" ? undefined : format, revision: sequence.revision + 1 });
    }

    const draft = frame && delayDraft?.id === frame.id ? delayDraft.value : undefined;
    const delay = draft ?? (frame ? formatFrameMilliseconds(frame) : "");
    const loopKind = sequence?.loop.kind ?? "single";
    const totalPlays = loopDraft ?? String(sequence?.loop.kind === "finite" ? sequence.loop.totalPlays : 2);
    const timing = sequence && target === "animated" ?
        convertAnimationTiming(sequence.frames.map(editableFrameDelay), sequence.loop, outputFormat) : undefined;
    const delayInvalid = draft !== undefined && !editDelay(draft, outputFormat);
    const loopInvalid = loopKind === "finite" && !editLoop(loopKind, totalPlays);
    const maxPlays = outputFormat === "gif" ? "65,536" : outputFormat === "webp" ? "65,535" : "4,294,967,295";
    let timingError = "";
    if (delayInvalid) timingError = outputFormat === "gif" ? "Enter a delay from 0 to 655,350 ms in steps of 10 ms." :
        "Enter a whole number of milliseconds from 0 to 120,000.";
    else if (loopInvalid || (timing?.ok === false && timing.reason === "loop")) {
        timingError = `Choose up to ${maxPlays} total plays for ${outputName}, or change the output format.`;
    } else if (timing?.ok === false) timingError = "The total cycle must be 120,000 ms or less before and after conversion.";
    const playbackBlocked = !frame || delayInvalid || loopInvalid || (timing?.ok === false && timing.reason === "source-cycle") ||
        (target === "animated" && sequence.frames.length < 2);
    const acknowledged = !!sequence && acknowledgedRevision === sequence.revision;
    const blocked = playbackBlocked || Boolean(timingError) || (timing?.ok === true && timing.quantized && !acknowledged);
    const busy = phase === "admission" || phase === "prepare" || phase === "export";
    const playing = phase === "playback" && playback?.status !== "complete";

    const preparedVideo = input?.source.kind === "video" ? input.source : undefined;
    const changedClipTiming = preparedVideo && sequence &&
        (sequence.frames.length !== preparedVideo.plan.frames.length || sequence.frames.some((item, index) => {
            const original = preparedVideo.plan.frames[index];
            return item.sourceOrdinal !== index || item.centiseconds !== original.centiseconds;
        }));

    function play() {
        if (!input || playbackBlocked || busy || (transformed && !planned?.ok)) return;
        setShowOutput(false);
        const session = player.current ?? openGifPlayback(input.sequence, selected);
        player.current = session;
        let shownGroup = page;
        start("playback", async (signal, active) => {
            const reader = openGifEditReader(input.source, input.sequence, signal, transformed && planned?.ok ? planned.value : undefined);
            const staged = new Set<string>();
            try {
                await session.play(signal, async item => {
                    const decoded = await reader.read(item);
                    if (!decoded.ok) throw new Error("Frame decode");
                    const visible = await gifEditPreview(decoded.value, signal);
                    if (!visible.ok) throw new Error("Frame preview");
                    const thumb = await gifEditPreview(decoded.value, signal, true);
                    signal.throwIfAborted();
                    const address = URL.createObjectURL(visible.value);
                    staged.add(address);
                    const image = new Image();
                    const cancel = () => image.removeAttribute("src");
                    signal.addEventListener("abort", cancel, { once: true });
                    try {
                        image.src = address;
                        await image.decode();
                    } finally { signal.removeEventListener("abort", cancel); }
                    return { address, thumb: thumb.ok ? thumb.value : undefined, id: item.id };
                }, (state, images) => {
                    if (!active()) return;
                    setPlayback(state);
                    if (!images) return;
                    const group = Math.floor(state.position / gifThumbnailPageSize);
                    if (group !== shownGroup) {
                        clearThumbnails();
                        shownGroup = group;
                    }
                    if (images.thumb) showThumbnail(images.id, images.thumb);
                    setPage(group);
                    setSelected(state.position);
                    staged.delete(images.address);
                    publishPreview(images.address, state.position);
                });
            } finally {
                reader.close();
                staged.forEach(address => URL.revokeObjectURL(address));
            }
            if (active()) await populate(input, undefined, shownGroup, signal, active);
        });
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!input || blocked || busy || !planned?.ok) return;
        clearResult();
        measure.attempt();
        const revision = input.sequence.revision;
        start("export", async (signal, active) => {
            const outcome = await exportEditedGif(input.source, input.sequence, `gif-result-${generation.current}`, signal,
                text => { if (active()) setMessage(text); }, acknowledged);
            if (!active()) return;
            if (!outcome.ok || outcome.value.variantId !== String(revision)) {
                measure.fail();
                setError(gifEditorError(outcome.ok ? { ok: false, code: "verification-failed" } : outcome, "export", outputFormat));
                return;
            }
            const address = URL.createObjectURL(outcome.value.blob);
            addresses.current.output = address;
            setResult({ artifact: outcome.value, address });
            if (videoMode) setShowOutput(true);
            setMessage("");
            measure.succeed();
            if (!addresses.current.preview || videoMode) {
                await populate(input, addresses.current.preview ? undefined : selected, page, signal, active);
            }
        });
    }

    return <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(280px,320px)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:items-start"
        onChangeCapture={measure.interact}>
        <ToolSurface kind="work" title="Animation source" className="min-w-0 lg:col-start-1 lg:row-start-1">
            <p className="text-sm text-text-muted">Processed locally in your browser.</p>
            {videoMode ? <>
                <label className="block space-y-2">
                    <span className="block font-medium">MP4 video</span>
                    <input ref={videoInput} type="file" accept=".mp4,video/mp4" className="tool-file-input max-w-full"
                        onChange={event => chooseVideo(event.target.files?.[0])} />
                </label>
                {video && clip && <ImageVideoClipSettings video={video.inventory} draft={clip}
                    change={changeClip} frames={clipPlan?.ok ? clipPlan.value.frames.length : undefined}
                    error={clipPlan?.ok === false ? clipError[clipPlan.reason] : undefined} disabled={busy} prepare={prepareClip} />}
                <p className="text-sm text-text-muted">Sampling can reduce motion detail. Video colors are normalized to sRGB. GIF contains no audio.</p>
                {(phase === "admission" || phase === "prepare") && <button type="button"
                    className="tool-action-secondary" onClick={cancel}>Cancel</button>}
            </> : <>
            <label className="block space-y-2">
                <span className="block font-medium">{target === "static" ? "Still image" : "Ordered still images"}</span>
                <input ref={stillInput} type="file" multiple={target === "animated"}
                    accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" className="tool-file-input max-w-full"
                    onChange={event => choose(Array.from(event.target.files ?? []), false)} />
            </label>
            {target === "animated" && <label className="block space-y-2">
                <span className="block font-medium">Animation to edit (GIF, APNG or WebP)</span>
                <input ref={gifInput} type="file" accept={animationAccept} className="tool-file-input max-w-full"
                    onChange={event => choose(Array.from(event.target.files ?? []), true)} />
            </label>}
            <p className="text-sm text-text-muted">{target === "animated" ?
                "Choose 2–20 still JPEG, PNG or WebP files, up to 25 MiB combined. Set a common output size for mixed dimensions." :
                "Choose one still JPEG, PNG or WebP file, up to 25 MiB."}</p>
            {input && input.source.kind !== "video" && <ul aria-label="Source inventory" className="space-y-1 text-sm">
                {(input.source.kind === "animation" ? [input.source.source.file] : input.source.items.map(item => item.file))
                    .map((file, index) => {
                        const size = input.source.kind === "animation" ? input.source.source.inventory :
                            input.source.kind === "still" ? input.source.items[index].descriptor.dimensions : undefined;
                        return <li key={index} className="break-all">{file.name} · {formatImageFileBytes(file.size)}
                            {size && ` · ${size.width} × ${size.height} px`}</li>;
                    })}
            </ul>}
            </>}
        </ToolSurface>

        <div className="min-w-0 space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <ToolSurface kind="preview" title={videoMode ? "Sampled clip preview" : "Frame preview"}
                className="flex min-h-[300px] min-w-0 flex-col items-center justify-center overflow-hidden p-3 sm:min-h-[380px] lg:min-h-[440px] lg:p-6">
                {geometry && geometry.mode !== "original" && <label className="w-full max-w-xs space-y-2">
                    <span className="block font-medium">Preview representation</span>
                    <select className="tool-control" value={transformed ? "transformed" : "original"} disabled={busy}
                        onChange={event => changePreview(event.target.value === "transformed")}>
                        <option value="original">Original preview</option>
                        <option value="transformed">Transformed preview</option>
                    </select>
                </label>}
                {transformed && <p className="text-center text-sm text-text-muted">
                    {outputFormat === "gif" ? "Geometry preview before GIF palette quantization." : "Transformed frame before encoding."}
                </p>}
                {preview ?
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={preview.address} alt={`Output frame ${preview.ordinal + 1}`}
                        className="block max-h-[min(50vh,480px)] w-full object-contain" /> :
                    <p className="text-center text-sm text-text-muted">{transformed && geometryError ? "Set valid geometry to see transformed frames." :
                        phase === "preview" ? "Preparing frame preview…" :
                            videoMode ? "Choose a video and prepare a clip to see sampled frames." : "Choose image files to see a preview."}</p>}
                {frame && <p className="text-center text-sm text-text-muted">
                    {target === "animated" && `Frame ${selected + 1} of ${sequence.frames.length}`}
                    {previewDimensions && `${target === "animated" ? " · " : ""}${previewDimensions.width} × ${previewDimensions.height} px`}
                    {target === "animated" && ` · ${formatFrameMilliseconds(frame)} ms`}
                </p>}
                {preparedVideo && <p className="text-center text-sm text-text-muted">
                    Selected clip · {(preparedVideo.plan.end - preparedVideo.plan.start) / 100} seconds · {preparedVideo.plan.frames.length} sampled frames
                    {preparedVideo.plan.repeated > 0 && <span className="block">
                        {preparedVideo.plan.repeated} output positions repeat an earlier source picture.
                    </span>}
                    {changedClipTiming && <span className="block">Frame edits changed the animation’s original clip timing or order.</span>}
                </p>}
                {target === "animated" && sequence && <>
                    <div className="flex flex-wrap justify-center gap-2" aria-label="Playback controls">
                        <button type="button" className="tool-action-secondary" disabled={busy || selected === 0}
                            onClick={() => select(selected - 1)}>Previous frame</button>
                        <button type="button" className="tool-action-secondary" disabled={busy || playbackBlocked || (transformed && !planned?.ok)}
                            onClick={playing ? stop : play}>{playing ? "Pause" : playback?.status === "complete" ? "Restart playback" : "Play"}</button>
                        <button type="button" className="tool-action-secondary" disabled={busy || selected === sequence.frames.length - 1}
                            onClick={() => select(selected + 1)}>Next frame</button>
                    </div>
                    {sequence.frames.some(item => delayMilliseconds(editableFrameDelay(item)) < previewDelayFloor) &&
                        <p className="text-center text-sm text-text-muted">Preview displays each frame for at least 100 ms. Export keeps the encoded delays.</p>}
                    {playback?.slower && <p className="text-center text-sm text-text-muted">Decoding is slowing the preview. Every frame is shown in order.</p>}
                    {playback?.status === "complete" && <p role="status" className="text-sm">Playback complete · {playback.completedPlays} {playback.completedPlays === 1 ? "play" : "plays"}</p>}
                </>}
            </ToolSurface>
            {target === "animated" && sequence && <ImageAnimationTimeline frames={sequence.frames} selected={selected}
                page={page} thumbnail={thumbnails} disabled={busy} select={select} turn={turn}
                move={(id, step) => update(editGifSequence(sequence, { kind: "move", id, step }), selected + step, true)}
                remove={id => update(editGifSequence(sequence, { kind: "remove", id }), Math.min(selected, sequence.frames.length - 2), true)} />}
        </div>

        <form aria-label={`${outputName} export settings`} onSubmit={submit} noValidate
            className={toolSurfaceClassName("work", "min-w-0 space-y-4 lg:col-start-1 lg:row-start-2")}>
            <h2 className="tool-heading">{target === "animated" ? (outputFormat === "gif" ? "Animated GIF settings" : `${outputName} settings`) : "Static GIF settings"}</h2>
            {target === "animated" && !videoMode && <label className="block space-y-2">
                <span className="block font-medium">Animation output format</span>
                <select className="tool-control" value={outputFormat} disabled={phase === "admission"}
                    onChange={event => changeOutput(event.target.value as AnimationFormat)}>
                    <option value="gif">Animated GIF</option>
                    <option value="apng">APNG</option>
                    <option value="webp">Animated WebP</option>
                </select>
            </label>}
            {target === "animated" && sequence && <fieldset className="space-y-3" disabled={busy}>
                {frame && <ImageAnimationFrameDelay frame={frame} value={delay} invalid={delayInvalid}
                    change={(id, value) => {
                        setDelayDraft({ id, value });
                        const parsed = editDelay(value, outputFormat);
                        if (!parsed) { stop(); clearResult(); return; }
                        update(editGifSequence(sequence, { kind: "delay", id, ...parsed }));
                    }} />}
                <label className="block space-y-2"><span className="block font-medium">Loop playback</span>
                    <select className="tool-control" value={loopKind} onChange={event => {
                        const kind = event.target.value as AnimationLoop["kind"];
                        const loop = editLoop(kind, "2");
                        setLoopDraft(undefined);
                        if (loop) update(editGifSequence(sequence, { kind: "loop", loop }));
                    }}>
                        <option value="single">Play once</option><option value="finite">Finite loop</option><option value="infinite">Loop forever</option>
                    </select>
                </label>
                {loopKind === "finite" && <label className="block space-y-2">
                    <span className="block font-medium">Total plays</span>
                    <input className="tool-control" inputMode="numeric" value={totalPlays}
                        aria-invalid={loopInvalid || (timing?.ok === false && timing.reason === "loop")} onChange={event => {
                            const value = event.target.value;
                            setLoopDraft(value);
                            const loop = editLoop("finite", value);
                            if (!loop) { stop(); clearResult(); return; }
                            update(editGifSequence(sequence, { kind: "loop", loop }));
                        }} />
                </label>}
                {timing?.ok && <p className="text-sm text-text-muted">{timing.sourceMs} ms per cycle</p>}
            </fieldset>}
            {timing?.ok && (timing.quantized || outputFormat !== "gif" || sequence?.frames.some(item => item.delay)) &&
                <ToolSurface kind="feedback" aria-live="polite">
                    <p>{timing.quantized ? timingLossText(timing) :
                        `Source cycle ${timing.sourceMs} ms, target cycle ${timing.targetMs} ms. Maximum and total frame delay change 0 ms. No timing quantization.`}</p>
                    {timing.quantized && <label className="flex items-start gap-2">
                        <input type="checkbox" className="mt-1 accent-accent" checked={acknowledged}
                            onChange={event => setAcknowledgedRevision(event.target.checked ? sequence?.revision : undefined)} />
                        <span>Accept timing changes for this export</span>
                    </label>}
                </ToolSurface>}
            {timingError && <p role="alert" data-tone="error" className="tool-feedback">{timingError}</p>}
            {sequence && target === "animated" && sequence.frames.length < 2 &&
                <p role="alert" data-tone="error" className="tool-feedback">An animation requires at least two frames. Choose a new selection to add more frames.</p>}
            {sequence && geometry && <>
                <fieldset className="space-y-3">
                    <legend className="tool-heading">Geometry</legend>
                    <label className="block space-y-2">
                        <span className="block font-medium">Transformation mode</span>
                        <select className="tool-control" value={geometry.mode} onChange={event => {
                            const mode = event.target.value as GifGeometry["mode"];
                            if (mode === "original") { changeGeometry({ mode }); return; }
                            const target = geometry.mode === "original" ? { width: 0, height: 0 } : { ...geometry.target };
                            if (mode === "resize" && locked && commonAspect && target.width > 0) {
                                target.height = heightFromWidth(target.width, commonAspect);
                            }
                            changeGeometry({ mode, target, noUpscale: geometry.mode !== "original" && geometry.noUpscale,
                                focal: { x: 0.5, y: 0.5 }, fill: { kind: "transparent" } });
                        }}>
                            <option value="original">Original</option>
                            <option value="resize">Resize</option>
                            <option value="fit">Fit</option>
                            <option value="crop">Crop</option>
                            <option value="pad">Pad</option>
                        </select>
                    </label>
                    {geometry.mode !== "original" && <>
                        <div className="grid grid-cols-2 gap-2">
                            {(["width", "height"] as const).map(axis => <label key={axis} className="min-w-0 space-y-2">
                                <span className="block font-medium">{axis === "width" ? "Width (px)" : "Height (px)"}</span>
                                <input type="number" className="tool-control" min={1} max={animationLimit.axis}
                                    value={geometry.target[axis] || ""} onChange={event => changeAxis(axis, event.target.valueAsNumber)} />
                            </label>)}
                        </div>
                        {geometry.mode === "resize" && commonAspect && <label className="flex items-center gap-2">
                            <input type="checkbox" className="accent-accent" checked={locked} onChange={event => {
                                const preserve = event.target.checked;
                                setLocked(preserve);
                                const { width } = geometry.target;
                                if (preserve && Number.isSafeInteger(width) && width > 0) {
                                    changeGeometry({ ...geometry, target: { width, height: heightFromWidth(width, commonAspect) } });
                                } else changeGeometry(geometry);
                            }} />Preserve aspect ratio
                        </label>}
                        {stretching && <p className="text-sm text-text-muted">Resize stretches frames whose aspect ratios differ from the target.</p>}
                        <label className="flex items-center gap-2">
                            <input type="checkbox" className="accent-accent" checked={geometry.noUpscale}
                                onChange={event => changeGeometry({ ...geometry, noUpscale: event.target.checked })} />Prevent upscaling
                        </label>
                        {geometry.mode === "crop" && <div className="grid grid-cols-2 gap-2">
                            {(["x", "y"] as const).map(axis => <label key={axis} className="min-w-0 space-y-2">
                                <span className="block font-medium">{axis === "x" ? "Focal X (%)" : "Focal Y (%)"}</span>
                                <input type="number" className="tool-control" min={0} max={100} step="any"
                                    value={Number.isNaN(geometry.focal?.[axis]) ? "" :
                                        Number(((geometry.focal?.[axis] ?? 0.5) * 100).toPrecision(12))}
                                    onChange={event => changeGeometry({ ...geometry, focal: {
                                        x: geometry.focal?.x ?? 0.5, y: geometry.focal?.y ?? 0.5,
                                        [axis]: event.target.valueAsNumber / 100,
                                    } })} />
                            </label>)}
                        </div>}
                        {geometry.mode === "pad" && <>
                            <label className="block space-y-2">
                                <span className="block font-medium">Padding fill</span>
                                <select className="tool-control" value={geometry.fill.kind} onChange={event => changeGeometry({
                                    ...geometry, fill: event.target.value === "solid" ?
                                        { kind: "solid", color: { r: 255, g: 255, b: 255 } } : { kind: "transparent" },
                                })}>
                                    <option value="transparent">Transparent</option><option value="solid">Solid color</option>
                                </select>
                            </label>
                            {geometry.fill.kind === "solid" && <label className="block space-y-2">
                                <span className="block font-medium">Padding color</span>
                                <input type="color" className="tool-control"
                                    value={"#" + [geometry.fill.color.r, geometry.fill.color.g, geometry.fill.color.b]
                                        .map(value => value.toString(16).padStart(2, "0")).join("")}
                                    onChange={event => {
                                        const rgb = Number.parseInt(event.target.value.slice(1), 16);
                                        changeGeometry({ ...geometry, fill: { kind: "solid", color: { r: rgb >> 16, g: (rgb >> 8) & 255, b: rgb & 255 } } });
                                    }} />
                            </label>}
                        </>}
                    </>}
                    {planned?.ok && <p className="text-sm text-text-muted">Planned output {planned.value.sequence.width} × {planned.value.sequence.height} px</p>}
                    {videoMode && geometry.mode !== "original" && <p className="text-sm text-text-muted">
                        Geometry changes the sampled frame size or framing before palette preparation.
                    </p>}
                    {geometryError && <p role="alert" data-tone="error" className="tool-feedback">{geometryError}</p>}
                </fieldset>
                {outputFormat === "gif" && <fieldset className="space-y-3">
                    <legend className="tool-heading">GIF quality</legend>
                    <label className="block space-y-2">
                        <span className="block font-medium">Maximum colors</span>
                        <select className="tool-control" value={sequence.maximumColors} onChange={event =>
                            update({ ...sequence, maximumColors: Number(event.target.value) as GifPaletteLimit, revision: sequence.revision + 1 }, selected, true)}>
                            {gifPaletteLimits.map(limit => <option key={limit} value={limit}>{limit}</option>)}
                        </select>
                    </label>
                    <p className="text-sm text-text-muted">Colors above the frame limit are quantized. Transparent frames reserve one palette entry.
                        Alpha below 128 becomes transparent. Alpha of 128 or above becomes opaque.</p>
                </fieldset>}
                {outputFormat === "apng" && <p className="text-sm text-text-muted">APNG stores lossless RGBA with 8-bit alpha. Delays are fractions of a second.</p>}
                {outputFormat === "webp" && <fieldset className="space-y-3">
                    <legend className="tool-heading">WebP quality</legend>
                    <label className="block space-y-2"><span className="block font-medium">Quality</span>
                        <input className="block w-full accent-accent" type="range" min={10} max={100} step={5} value={sequence.webpQuality ?? 90}
                            onChange={event => update({ ...sequence, webpQuality: Number(event.target.value), revision: sequence.revision + 1 })} />
                    </label>
                    <p className="text-sm text-text-muted">Current quality: {sequence.webpQuality ?? 90}. Native WebP encoding can change colors at any quality setting.</p>
                </fieldset>}
            </>}
            <div className="flex flex-wrap gap-3">
                <button type="submit" className="tool-action-primary" disabled={blocked || busy || !planned?.ok}>{videoMode ? "Export GIF" : outputFormat === "gif" ? `Export ${target} GIF` : `Export ${outputName}`}</button>
                {phase && !(videoMode && (phase === "admission" || phase === "prepare")) &&
                    <button type="button" className="tool-action-secondary" onClick={cancel}>Cancel</button>}
                <button type="button" className="tool-action-secondary" onClick={reset}>Reset</button>
            </div>
            <div role="status" className="text-sm text-text-muted">{message || (phase === "admission" ?
                (videoMode ? "Checking MP4 video…" : "Checking image files…") : phase === "prepare" ? "Decoding sampled video frames…" :
                phase === "export" ? `Encoding ${outputName}…` : "")}</div>
        </form>

        {(error || result) && <div className="min-w-0 space-y-4 lg:col-start-2">
            {error && <ToolSurface kind="feedback" tone="error" role="alert">{error}</ToolSurface>}
            {result && <ToolSurface kind="result" title={target === "static" ? "Static GIF ready" : outputFormat === "gif" ? "Animated GIF ready" : `${outputName} ready`}
                className="min-w-0 p-4" aria-live="polite">
                <p className="break-all text-sm">{result.artifact.filename}</p>
                <p className="text-sm text-text-muted">{result.artifact.byteLength.toLocaleString()} bytes</p>
                {result.artifact.facts.kind === "gif-output" && <p className="text-sm text-text-muted">
                    {result.artifact.facts.dimensions.width} × {result.artifact.facts.dimensions.height} px · Maximum colors {sequence?.maximumColors}
                    {" · "}Largest encoded palette {Math.max(...result.artifact.facts.frames.map(item => item.colors))} entries
                </p>}
                {result.artifact.facts.kind === "native-animation" && <p className="text-sm text-text-muted">
                    {result.artifact.facts.dimensions.width} × {result.artifact.facts.dimensions.height} px · {result.artifact.facts.frames.length} frames
                </p>}
                {result.artifact.losses.map(loss => <p key={loss} className="text-sm text-text-muted">{loss}</p>)}
                <div className="flex flex-wrap gap-2">
                    <a className="tool-action-primary" href={result.address} download={result.artifact.filename}
                        onClick={event => { if (!event.defaultPrevented && addresses.current.output === result.address) measure.download(); }}>Download {outputName}</a>
                    {target === "animated" && <button type="button" className="tool-action-secondary"
                        onClick={() => setShowOutput(current => !current)}>{showOutput ? `Hide ${outputName} preview` : `Preview exported ${outputName}`}</button>}
                </div>
                {(target === "static" || showOutput) &&
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={result.address} alt={`Verified ${outputName} output`} className="block max-h-[min(50vh,480px)] w-full object-contain" />}
            </ToolSurface>}
        </div>}
    </div>;
}
