"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type { ToolComponentProp } from "../type";
import { toolSurfaceClassName, ToolSurface } from "@/component/tool/ToolSurface";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import { formatPdfBytes, PdfFileError } from "./pdfFile";
import { inspectPdfFile, type PdfFileInspection } from "./pdfFile.client";
import { addOrderedFile, moveOrderedFile, removeOrderedFile, type OrderedFileItem } from "./orderedFile";
import { mergePdfAdditionError, mergePdfFilename, mergePdfPageError } from "./mergePdf";
import { startMergePdfOperation, type PdfLibOperation } from "./pdfLib.client";
import { verifyPdfLibOutput } from "./pdfLibVerification.client";

interface MergePdfResult { url: string; filename: string; pageCount: number; size: number }
const PANEL = toolSurfaceClassName("work", "space-y-4");
const SECONDARY = "tool-action-secondary";

export function MergePdfTool({ toolId }: ToolComponentProp) {
    const measurement = useToolMeasurement(toolId, "merge-pdf");
    const [item, setItem] = useState<OrderedFileItem<PdfFileInspection>[]>([]);
    const [result, setResult] = useState<MergePdfResult | null>(null);
    const [selecting, setSelecting] = useState(false);
    const [processing, setProcessing] = useState(false);
    const [error, setError] = useState("");
    const generation = useRef(0);
    const nextId = useRef(0);
    const controller = useRef<AbortController | null>(null);
    const operation = useRef<PdfLibOperation | null>(null);
    const resultUrl = useRef<string | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);
    const alert = useRef<HTMLParagraphElement>(null);
    const resultHeading = useRef<HTMLHeadingElement>(null);

    useEffect(() => () => {
        generation.current++;
        controller.current?.abort(); operation.current?.cancel();
        if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
    }, []);
    useEffect(() => { if (error) alert.current?.focus(); }, [error]);
    useEffect(() => { if (result) resultHeading.current?.focus(); }, [result]);

    function invalidate() {
        generation.current++;
        controller.current?.abort(); controller.current = null;
        operation.current?.cancel(); operation.current = null;
        if (resultUrl.current) URL.revokeObjectURL(resultUrl.current);
        resultUrl.current = null;
        setResult(null); setError(""); setSelecting(false); setProcessing(false);
    }
    function reset() {
        invalidate(); setItem([]);
        if (fileInput.current) { fileInput.current.value = ""; fileInput.current.focus(); }
    }
    async function select(event: ChangeEvent<HTMLInputElement>) {
        const file = Array.from(event.target.files ?? []);
        event.target.value = "";
        if (!file.length) return;
        invalidate();
        const limitError = mergePdfAdditionError(item.map(value => value.file), file);
        if (limitError) { setError(limitError); return; }
        const token = generation.current;
        const abort = new AbortController(); controller.current = abort;
        setSelecting(true);
        try {
            const addition: OrderedFileItem<PdfFileInspection>[] = [];
            for (const source of file) {
                const metadata = await inspectPdfFile(source, abort.signal);
                if (token !== generation.current) return;
                addition.push({ id: `merge-source-${++nextId.current}`, file: source, metadata });
            }
            const pageError = mergePdfPageError([...item, ...addition].map(value => value.metadata.inspection.pageCount));
            if (pageError) { setError(pageError); return; }
            setItem(addOrderedFile(item, addition));
        } catch (failure) {
            if (token !== generation.current || abort.signal.aborted) return;
            setError(failure instanceof PdfFileError ? failure.message : "PDF inspection failed. Choose another PDF or reload and try again.");
        } finally { if (token === generation.current) { setSelecting(false); controller.current = null; } }
    }
    function move(id: string, direction: "up" | "down") { invalidate(); setItem(moveOrderedFile(item, id, direction)); }
    function remove(id: string) { invalidate(); setItem(removeOrderedFile(item, id)); fileInput.current?.focus(); }
    async function merge(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        measurement.interact();
        if (item.length < 2 || selecting || processing || operation.current) return;
        invalidate();
        const token = generation.current;
        const abort = new AbortController(); controller.current = abort;
        setProcessing(true);
        let stage = "processing";
        measurement.attempt();
        try {
            const work = startMergePdfOperation(item.map(value => value.metadata.bytes)); operation.current = work;
            const bytes = await work.promise;
            if (token !== generation.current) return;
            operation.current = null; stage = "verification";
            const expected = item.flatMap(value => value.metadata.inspection.page);
            await verifyPdfLibOutput(bytes, expected, abort.signal);
            if (token !== generation.current) return;
            const blob = new Blob([bytes.slice().buffer], { type: "application/pdf" });
            const url = URL.createObjectURL(blob); resultUrl.current = url;
            setResult({ url, filename: mergePdfFilename(item[0].file.name), pageCount: expected.length, size: blob.size });
            measurement.succeed();
        } catch {
            if (token !== generation.current || abort.signal.aborted) return;
            measurement.fail();
            setError(stage === "verification" ? "We couldn't verify the merged PDF. Try a different set of files." : "Couldn't merge these PDFs. Try fewer or smaller files.");
        } finally { if (token === generation.current) { operation.current = null; controller.current = null; setProcessing(false); } }
    }
    return <div onChangeCapture={measurement.interact} className="min-w-0 space-y-4">
        <p className="text-sm text-text-muted">Your browser processes the files without uploading them.</p>
        <ToolSurface kind="work" className="space-y-4" aria-labelledby="merge-source-title">
            <h2 id="merge-source-title" className="tool-heading">Source PDFs</h2>
            <label htmlFor="merge-source" className="block font-medium">Choose PDFs</label>
            <input id="merge-source" ref={fileInput} type="file" multiple accept="application/pdf,.pdf" onChange={select} className="tool-file-input" />
            <p className="text-sm text-text-muted">2–10 PDFs; 10 MiB per file, 25 MiB and 100 pages combined. You can add more files after choosing the first batch.</p>
            <ol aria-label="PDF merge order" className="space-y-3">{item.map((value, index) => <li key={value.id} className="min-w-0 space-y-2 rounded-lg border border-panel-border p-3">
                <p className="break-all">{index + 1}. {value.file.name}</p>
                <p className="text-sm text-text-muted">{value.metadata.inspection.pageCount} pages · {formatPdfBytes(value.file.size)}</p>
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={SECONDARY} disabled={index === 0} aria-label={`Move up PDF ${index + 1}: ${value.file.name}`} onClick={() => move(value.id, "up")}>Move up</button>
                    <button type="button" className={SECONDARY} disabled={index === item.length - 1} aria-label={`Move down PDF ${index + 1}: ${value.file.name}`} onClick={() => move(value.id, "down")}>Move down</button>
                    <button type="button" className={SECONDARY} aria-label={`Remove PDF ${index + 1}: ${value.file.name}`} onClick={() => remove(value.id)}>Remove</button>
                </div>
            </li>)}</ol>
        </ToolSurface>
        <form aria-label="Merge actions" onSubmit={merge} className={PANEL}>
            <div className="flex flex-wrap gap-3">
                <button type="submit" disabled={item.length < 2 || selecting || processing} className="tool-action-primary">Merge PDF</button>
                <button type="button" className={SECONDARY} onClick={reset}>Reset</button>
            </div>
            <p className="text-sm text-text-muted">Static pages only. Metadata, bookmarks, forms and signatures may not be preserved.</p>
        </form>
        {(selecting || processing) && <p role="status">{selecting ? "Inspecting PDFs…" : "Merging PDFs…"}</p>}
        {error && <p ref={alert} tabIndex={-1} role="alert" data-tone="error" className="tool-feedback break-words">{error}</p>}
        {result && <ToolSurface kind="result" aria-labelledby="merge-result-title">
            <h2 id="merge-result-title" ref={resultHeading} tabIndex={-1} className="font-semibold">Merged PDF ready</h2>
            <p role="status">{result.pageCount} pages · {formatPdfBytes(result.size)}</p>
            <a href={result.url} download={result.filename} onClick={event => { if (!event.defaultPrevented && resultUrl.current === result.url) measurement.download(); }} className="tool-action-primary">Download merged PDF</a>
        </ToolSurface>}
    </div>;
}
