"use client";

import { useId, useRef, useState, type ReactElement } from "react";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import type { ToolComponentProp } from "../type";
import { compareTextLines, type DiffResult } from "./textDiff";

const DIFF_ERROR_MESSAGE = {
    "input-too-large": "Each input is limited to 128 KiB of UTF-8 text.",
    "too-many-lines": "Each input is limited to 600 lines.",
    "complexity-limit": "These texts are too complex to compare at once. Try comparing shorter sections."
} as const;

const DIFF_LABEL = { equal: "Unchanged", delete: "Removed", insert: "Added" } as const;

export function TextDiffTool({ toolId }: ToolComponentProp): ReactElement {
    const measurement = useToolMeasurement(toolId, "text-diff");
    const originalId = useId();
    const revisedId = useId();
    const originalRef = useRef<HTMLTextAreaElement>(null);
    const [original, setOriginal] = useState("");
    const [revised, setRevised] = useState("");
    const [result, setResult] = useState<DiffResult | null>(null);

    function compare() {
        measurement.interact();
        const next = compareTextLines(original, revised);
        if (next.ok) measurement.attempt();
        setResult(next);
        if (next.ok) measurement.succeed();
    }

    function reset() {
        setOriginal("");
        setRevised("");
        setResult(null);
        originalRef.current?.focus();
    }

    const rows = result?.ok ? result.value : null;
    const count = { equal: 0, delete: 0, insert: 0 };
    for (const row of rows ?? []) count[row.kind]++;

    return (
        <ToolSurface kind="work" aria-label="Text diff">
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <div className="min-w-0 space-y-1">
                    <label htmlFor={originalId} className="block text-sm font-medium">Original text</label>
                    <textarea id={originalId} ref={originalRef} className="tool-control min-w-0 max-w-full"
                        rows={6} value={original} onChange={(event) => {
                            measurement.interact();
                            setOriginal(event.target.value);
                            setResult(null);
                        }} />
                </div>
                <div className="min-w-0 space-y-1">
                    <label htmlFor={revisedId} className="block text-sm font-medium">Revised text</label>
                    <textarea id={revisedId} className="tool-control min-w-0 max-w-full"
                        rows={6} value={revised} onChange={(event) => {
                            measurement.interact();
                            setRevised(event.target.value);
                            setResult(null);
                        }} />
                </div>
            </div>
            <div className="flex flex-wrap gap-2">
                <button type="button" className="tool-action-primary" onClick={compare}>Compare lines</button>
                <button type="button" className="tool-action-secondary" onClick={reset}>Reset</button>
            </div>
            <div role="alert">
                {result && !result.ok && (
                    <p className="tool-feedback text-sm" data-tone="error">{DIFF_ERROR_MESSAGE[result.code]}</p>
                )}
            </div>
            <div role="status" className="text-sm">
                {rows && <p>{count.equal} unchanged, {count.delete} removed, {count.insert} added.</p>}
            </div>
            {rows && (
                <div className="tool-result min-w-0 max-w-full overflow-x-auto">
                    <table className="w-full table-fixed border-collapse text-left text-sm">
                        <caption className="sr-only">Line comparison</caption>
                        <thead>
                            <tr>
                                <th scope="col" className="w-12 px-1">Before</th>
                                <th scope="col" className="w-12 px-1">After</th>
                                <th scope="col" className="w-21 px-1">Change</th>
                                <th scope="col" className="px-1">Text</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row) => (
                                <tr key={row.beforeLine === null ? "after-" + row.afterLine : "before-" + row.beforeLine}
                                    data-diff-kind={row.kind} className="border-t border-[var(--card-border)] align-top">
                                    <td className="px-1 py-1 tabular-nums">{row.beforeLine ?? "—"}</td>
                                    <td className="px-1 py-1 tabular-nums">{row.afterLine ?? "—"}</td>
                                    <td className="px-1 py-1 font-medium">{DIFF_LABEL[row.kind]}</td>
                                    <td className="px-1 py-1 font-mono whitespace-pre-wrap [overflow-wrap:anywhere]">{row.text}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </ToolSurface>
    );
}
