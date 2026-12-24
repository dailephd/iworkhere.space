"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { toolSurfaceClassName } from "@/component/tool/ToolSurface";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import type { ToolComponentProp } from "../type";
import { startMp4Operation, type Mp4Operation } from "./mp4ToMp3.client";
import { normalizeMp3Progress, safeMp3Message, validateMp4Size, type Mp4FailureCode } from "./mp4ToMp3";

export function Mp4ToMp3Tool({ toolId }: ToolComponentProp): React.JSX.Element {
    const descriptionId = useId();
    const measurement = useToolMeasurement(toolId, "mp4-to-mp3");
    const picker = useRef<HTMLInputElement>(null);
    const active = useRef<Mp4Operation | null>(null);
    const sequence = useRef(0);
    const generation = useRef(0);
    const resultUrl = useRef<string | null>(null);
    const [source, setSource] = useState<File | null>(null);
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState<number | null>(null);
    const [error, setError] = useState<Mp4FailureCode | null>(null);
    const [download, setDownload] = useState<{ url: string; channels: 1 | 2 } | null>(null);

    useEffect(() => () => {
        generation.current++;
        const previous = active.current;
        active.current = null;
        previous?.cancel();
        if (resultUrl.current !== null) URL.revokeObjectURL(resultUrl.current);
        resultUrl.current = null;
    }, []);

    function invalidate() {
        generation.current++;
        const previous = active.current;
        active.current = null;
        previous?.cancel();
        if (resultUrl.current !== null) URL.revokeObjectURL(resultUrl.current);
        resultUrl.current = null;
        setDownload(null);
        setProgress(null);
        setBusy(false);
        setError(null);
    }

    function select(event: ChangeEvent<HTMLInputElement>) {
        const files = event.currentTarget.files;
        if (!files?.length) return;
        measurement.interact();
        invalidate();
        const file = files.length === 1 ? files[0] : null;
        if (!file) {
            setSource(null);
            setError("empty");
            return;
        }
        const size = validateMp4Size(file.size);
        if (!size.ok) {
            setSource(null);
            setError(size.code);
            return;
        }
        setSource(file);
    }

    function convert() {
        if (!source || active.current) return;
        measurement.interact();
        invalidate();
        const expected = generation.current;
        setBusy(true);
        let admitted = false;
        const handle = startMp4Operation({
            file: source,
            id: ++sequence.current,
            onAdmitted() {
                if (generation.current !== expected || admitted) return;
                admitted = true;
                measurement.attempt();
            },
            onProgress(fraction) {
                if (generation.current === expected && active.current === handle) {
                    setProgress(previous => normalizeMp3Progress(previous, fraction));
                }
            },
        });
        active.current = handle;
        void handle.promise.then(outcome => {
            if (generation.current !== expected || active.current !== handle) return;
            active.current = null;
            setBusy(false);
            setProgress(null);
            if (!outcome.ok) {
                setError(outcome.code);
                if (admitted) measurement.fail();
                return;
            }
            try {
                const url = URL.createObjectURL(outcome.value.blob);
                resultUrl.current = url;
                setDownload({ url, channels: outcome.value.encoding.channels });
            } catch {
                setError("download-unavailable");
                if (admitted) measurement.fail();
                return;
            }
            if (admitted) measurement.succeed();
        }, () => {
            if (generation.current !== expected || active.current !== handle) return;
            active.current = null;
            setBusy(false);
            setProgress(null);
            if (admitted) measurement.fail();
        });
    }

    function reset() {
        invalidate();
        setSource(null);
        if (picker.current) {
            picker.current.value = "";
            picker.current.focus();
        }
    }

    function cancel() {
        invalidate();
        picker.current?.focus();
    }

    return (
        <div className="min-w-0 space-y-4">
            <p className="text-sm text-text-muted">Your MP4 is processed locally in your browser.</p>
            <p className="text-sm text-text-muted">
                This tool uses <a className="rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus-ring)]" href="/licenses/ffmpeg-lame-5.1.11-3.100/NOTICE.txt">FFmpeg and LAME</a>.{" "}
                 <a className="rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus-ring)]" href="/licenses/ffmpeg-lame-5.1.11-3.100/corresponding-source.tar.gz">Corresponding source</a> · <a className="rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus-ring)]" href="/licenses/ffmpeg-lame-5.1.11-3.100/relink-inputs.tar.gz">Relinking inputs</a> · <a className="rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus-ring)]" href="/licenses/ffmpeg-lame-5.1.11-3.100/REBUILD.txt">Rebuild instructions</a>
            </p>
            <section className={toolSurfaceClassName("work")} aria-label="Source MP4">
                <label className="block space-y-2">
                    <span className="block font-medium">Choose MP4 file</span>
                    <input ref={picker} className="tool-file-input text-sm" type="file" accept=".mp4,video/mp4"
                        aria-describedby={descriptionId} onChange={select} />
                </label>
                <p id={descriptionId} className="text-sm text-text-muted">
                    Up to 25 MiB and 20 minutes of audio. The first audio stream must use AAC.
                </p>
                <p className="text-sm text-text-muted">Output is MP3 at 44.1 kHz and 192 kb/s. Mono stays mono. Surround becomes stereo.</p>
                {source && <p className="break-all text-sm">{source.name}</p>}
                <div className="flex flex-wrap gap-3">
                    <button type="button" className="tool-action-primary" disabled={!source || busy} onClick={convert}>
                        Convert
                    </button>
                    {busy && <button type="button" className="tool-action-secondary" onClick={cancel}>Cancel</button>}
                    {(source || error) && <button type="button" className="tool-action-secondary" onClick={reset}>Reset</button>}
                </div>
                {busy && <>
                    <p role="status" className="text-sm">{progress === null ? "Checking MP4…" : "Converting audio…"}</p>
                    <progress aria-label="Conversion progress" max={1} value={progress ?? undefined} />
                </>}
                {error && <p role="alert" className="text-sm">{safeMp3Message(error)}</p>}
            </section>
            {download && <section className={toolSurfaceClassName("result")} aria-label="Verified MP3 result">
                <h2 className="tool-heading">Conversion complete</h2>
                <p className="text-sm">{download.channels === 1 ? "Mono" : "Stereo"} MP3 at 44.1 kHz, 192 kb/s.</p>
                <a className="tool-action-primary" href={download.url} download="converted.mp3" onClick={event => {
                    if (!event.defaultPrevented && resultUrl.current === download.url) measurement.download();
                }}>Download MP3</a>
            </section>}
        </div>
    );
}
