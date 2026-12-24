"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { toolSurfaceClassName } from "@/component/tool/ToolSurface";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import type { ToolComponentProp } from "../type";
import { formatImageFileBytes } from "./imageFile";
import { startExifOperation, type ExifClientOperation } from "./exifMetadata.client";
import { exifDownloadName, type ExifErrorCode, type ExifInspection, type ExifRetention } from "./exifMetadata";

type ExifAction = "inspect" | "remove";

interface ActiveExifOperation { id: number; generation: number; handle: ExifClientOperation }
interface OperationError { action: ExifAction; code: ExifErrorCode }
interface ExifDownload { url: string; name: string; retention: ExifRetention }

const retryable = new Set<ExifErrorCode>(["read", "start", "runtime", "protocol", "deadline", "output"]);
const structureFeedback = "This JPEG contains an unsupported structure. Choose another JPEG.";
const preservationFeedback = "We couldn't confirm that the image would keep its orientation or colors. Choose another JPEG.";
const workerFeedback = "Couldn't finish processing this JPEG. Try again.";
const errorFeedback: Record<ExifErrorCode, string> = {
    empty: "The file is empty. Choose a nonempty JPEG up to 25 MiB.",
    size: "This JPEG exceeds the 25 MiB source limit. Choose a smaller JPEG.",
    "not-jpeg": "This file does not have a JPEG signature. Choose a nonempty JPEG up to 25 MiB.",
    read: "Could not read this file. Try reading it again or select it again.",
    dimensions: "The encoded dimensions are invalid or exceed 30 megapixels. Choose another JPEG.",
    structure: "This JPEG structure could not be read safely. Choose another JPEG.",
    "segment-limit": "This JPEG exceeds the 4,096 marker limit. Choose another JPEG.",
    "unsupported-coding": "This JPEG encoding is unsupported. Choose a baseline JPEG.",
    "unsupported-app": structureFeedback,
    mpf: structureFeedback,
    "trailing-data": structureFeedback,
    orientation: preservationFeedback,
    icc: preservationFeedback,
    "color-transform": preservationFeedback,
    start: workerFeedback,
    runtime: workerFeedback,
    protocol: workerFeedback,
    deadline: "Processing reached its 30-second limit. Try a smaller JPEG.",
    output: "The local JPEG result could not be prepared for download. Try removing metadata again.",
};

export function ExifMetadataTool({ toolId }: ToolComponentProp): React.JSX.Element {
    const measurement = useToolMeasurement(toolId, "exif-viewer-remover");
    const fileInput = useRef<HTMLInputElement>(null);
    const selected = useRef<File | null>(null);
    const sequence = useRef(0);
    const generation = useRef(0);
    const active = useRef<ActiveExifOperation | null>(null);
    const resultUrl = useRef<string | null>(null);
    const [source, setSource] = useState<File | null>(null);
    const [busy, setBusy] = useState<ExifAction | null>(null);
    const [inspection, setInspection] = useState<ExifInspection | null>(null);
    const [error, setError] = useState<OperationError | null>(null);
    const [download, setDownload] = useState<ExifDownload | null>(null);

    useEffect(() => () => {
        generation.current++;
        const previous = active.current;
        active.current = null;
        previous?.handle.cancel();
        if (resultUrl.current !== null) URL.revokeObjectURL(resultUrl.current);
        resultUrl.current = null;
        selected.current = null;
    }, []);

    function invalidate() {
        generation.current++;
        const previous = active.current;
        active.current = null;
        previous?.handle.cancel();
        if (resultUrl.current !== null) URL.revokeObjectURL(resultUrl.current);
        resultUrl.current = null;
        setDownload(null);
    }

    function begin(action: ExifAction, file: File) {
        if (active.current || selected.current !== file) return;
        invalidate();
        setError(null);
        setBusy(action);
        if (action === "inspect") setInspection(null);
        const id = ++sequence.current;
        const startedGeneration = generation.current;
        if (action === "remove") measurement.attempt();
        else measurement.interact();
        const handle = startExifOperation({ id, operation: action, file });
        active.current = { id, generation: startedGeneration, handle };

        void handle.promise.then(outcome => {
            if (generation.current !== startedGeneration || active.current?.id !== id ||
                active.current.generation !== startedGeneration || selected.current !== file) return;
            active.current = null;
            setBusy(null);
            if (outcome.status === "failed") {
                if (action === "remove") measurement.fail();
                setError({ action, code: outcome.code });
                return;
            }
            if (outcome.status === "inspected") {
                setInspection(outcome.inspection);
                measurement.ready();
                return;
            }
            if (outcome.status === "removed") {
                try {
                    const url = URL.createObjectURL(outcome.blob);
                    resultUrl.current = url;
                    setDownload({ url, name: exifDownloadName(file.name), retention: outcome.retention });
                } catch {
                    measurement.fail();
                    setError({ action, code: "output" });
                    return;
                }
                measurement.succeed();
            }
        });
    }

    function select(event: ChangeEvent<HTMLInputElement>) {
        const file = event.currentTarget.files?.[0];
        if (!file) return;
        invalidate();
        selected.current = file;
        setSource(file);
        begin("inspect", file);
    }

    function reset() {
        invalidate();
        selected.current = null;
        setSource(null);
        setBusy(null);
        setInspection(null);
        setError(null);
        if (fileInput.current) {
            fileInput.current.value = "";
            fileInput.current.focus();
        }
    }

    function cancel() {
        invalidate();
        setBusy(null);
        setError(null);
        fileInput.current?.focus();
    }

    const retryInspection = source && !busy && !inspection &&
        (!error || (error.action === "inspect" && retryable.has(error.code)));

    return (
        <div onChangeCapture={measurement.interact} className="min-w-0 space-y-4">
            <p className="text-sm text-text-muted">Your JPEG and its metadata are processed locally in your browser.</p>
            <section className={toolSurfaceClassName("work")} aria-label="Source JPEG">
                <label className="block space-y-2">
                    <span className="block font-medium">Choose JPEG image</span>
                    <input ref={fileInput} className="tool-file-input text-sm" type="file" accept=".jpg,.jpeg,image/jpeg" onChange={select} />
                </label>
                <p className="text-sm text-text-muted">Baseline JPEG only. Maximum 25 MiB and 30 megapixels.</p>
                {source && <p className="break-all text-sm">{source.name} · {formatImageFileBytes(source.size)}</p>}
                <div className="flex flex-wrap gap-3">
                    {source && <button type="button" className="tool-action-primary" disabled={!inspection || busy !== null}
                        onClick={() => { if (inspection && selected.current) begin("remove", selected.current); }}>Remove metadata</button>}
                    {retryInspection && <button type="button" className="tool-action-secondary"
                        onClick={() => { if (selected.current) begin("inspect", selected.current); }}>Retry inspection</button>}
                    {busy && <button type="button" className="tool-action-secondary" onClick={cancel}>Cancel</button>}
                    {source && <button type="button" className="tool-action-secondary" onClick={reset}>Reset</button>}
                </div>
                {busy && <p role="status" className="text-sm">{busy === "inspect" ? "Reading metadata…" : "Removing metadata…"}</p>}
                {error && <p role="alert" className="text-sm">
                    {error.action === "inspect" ? "Inspection. " : "Removal. "}{errorFeedback[error.code]}
                </p>}
            </section>
            {inspection && <InspectionSummary inspection={inspection} />}
            {download && (
                <section className={toolSurfaceClassName("result")} aria-label="Verified JPEG result">
                    <h2 className="tool-heading">Metadata removal complete</h2>
                    <p>Supported metadata was removed from this JPEG.</p>
                    <RetentionSummary retention={download.retention} />
                    <a className="tool-action-primary" href={download.url} download={download.name} onClick={event => { if (!event.defaultPrevented && resultUrl.current === download.url) measurement.download(); }}>Download JPEG</a>
                </section>
            )}
        </div>
    );
}

function InspectionSummary({ inspection }: { inspection: ExifInspection }): React.JSX.Element {
    const hasRemovable = inspection.presentFamily.length > 0 || inspection.hasComment ||
        inspection.hasJfifThumbnail || inspection.hasJfxxThumbnail;
    return (
        <section className={toolSurfaceClassName("result")} aria-label="Original JPEG metadata">
            <h2 className="tool-heading">Original JPEG metadata</h2>
            <p>{inspection.width} × {inspection.height} px · Orientation {inspection.orientation}</p>
            {inspection.hasValidatedIcc && <p>Validated ICC color profile present.</p>}
            {inspection.hasJfifThumbnail && <p>Embedded JFIF thumbnail present.</p>}
            {inspection.hasJfxxThumbnail && <p>Embedded JFXX thumbnail present.</p>}
            {inspection.hasComment && <p>JPEG comment present.</p>}
            {inspection.status !== "read" && <p role="status">Some metadata could not be read.</p>}
            {inspection.status === "read" && !hasRemovable && <p>No supported metadata found.</p>}
            {inspection.presentFamily.map(family => (
                <section key={family} aria-label={family}>
                    <h3 className="font-medium">{family}</h3>
                    <dl className="space-y-2">
                        {inspection.fields.filter(field => field.family === family).map(field => (
                            <div key={field.label} className="break-words">
                                <dt>{field.label}</dt><dd>{field.value}</dd>
                            </div>
                        ))}
                    </dl>
                </section>
            ))}
        </section>
    );
}

function RetentionSummary({ retention }: { retention: ExifRetention }): React.JSX.Element | null {
    if (retention.orientation === null && !retention.icc && !retention.jfif && !retention.adobeApp14) return null;
    return (
        <>
            <p>Retained in this JPEG</p>
            <ul className="list-disc pl-5">
                {retention.orientation !== null && <li>Orientation {retention.orientation}</li>}
                {retention.icc && <li>ICC color profile, which can contain vendor or device text</li>}
                {retention.jfif && <li>JFIF density information</li>}
                {retention.adobeApp14 && <li>Adobe APP14 color transform information</li>}
            </ul>
        </>
    );
}
