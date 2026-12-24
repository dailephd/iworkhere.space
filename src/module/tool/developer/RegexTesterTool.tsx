"use client";

import { useEffect, useId, useRef, useState, type ReactElement } from "react";
import { ToolSurface } from "@/component/tool/ToolSurface";
import { useToolMeasurement } from "@/component/tool/useToolMeasurement";
import type { ToolComponentProp } from "../type";
import { regexInputFailure } from "./regex.workerType";
import { startRegexOperation } from "./regexRunner.client";
import type { RegexFailure, RegexResult } from "./regex.workerType";

const REGEX_ERROR_MESSAGE = {
    "invalid-flags": "Choose only the supported regular-expression flags.",
    "invalid-pattern": "Invalid JavaScript regular expression.",
    "input-too-large": "The pattern or test text exceeds the supported size limit.",
    "result-too-large": "The matches or capture groups exceed the supported result limit.",
    "timeout": "The regular-expression test exceeded the two-second time limit.",
    "cancelled": "Test cancelled.",
    "worker-unavailable": "Regular-expression processing is unavailable in this browser.",
    "protocol": "Unable to complete the regular-expression test.",
} as const satisfies Record<RegexFailure, string>;

const FLAG_OPTION = [
    ["g", "Global"],
    ["i", "Ignore case"],
    ["m", "Multiline"],
    ["s", "Dot matches newline"],
    ["u", "Unicode"],
] as const;

type OperationState =
    | { status: "idle" | "running" | "cancelled" }
    | { status: "success"; result: RegexResult }
    | { status: "error"; message: string };

function captureText(value: string | null) {
    if (value === null) return <span>Unmatched</span>;
    if (value === "") return <span>Empty</span>;
    return <span className="whitespace-pre-wrap font-mono [overflow-wrap:anywhere]">{value}</span>;
}

export function RegexTesterTool({ toolId }: ToolComponentProp): ReactElement {
    const measurement = useToolMeasurement(toolId, "regex-tester");
    const patternId = useId();
    const textId = useId();
    const patternRef = useRef<HTMLInputElement>(null);
    const pending = useRef<ReturnType<typeof startRegexOperation> | null>(null);
    const [pattern, setPattern] = useState("");
    const [text, setText] = useState("");
    const [flags, setFlags] = useState("");
    const [state, setState] = useState<OperationState>({ status: "idle" });

    useEffect(() => () => {
        const operation = pending.current;
        pending.current = null;
        operation?.cancel();
    }, []);

    function invalidate(status: "idle" | "cancelled" = "idle") {
        const operation = pending.current;
        pending.current = null;
        operation?.cancel();
        setState({ status });
    }

    async function run() {
        measurement.interact();
        invalidate();
        const admitted = !regexInputFailure(pattern, flags, text);
        if (admitted) measurement.attempt();
        const operation = startRegexOperation(pattern, flags, text);
        pending.current = operation;
        setState({ status: "running" });
        let result: RegexResult;
        try {
            result = await operation.promise;
        } catch (error) {
            if (pending.current !== operation) return;
            pending.current = null;
            if (error instanceof DOMException && error.name === "AbortError") {
                setState({ status: "cancelled" });
                return;
            }
            if (admitted) measurement.fail();
            const category = error instanceof Error && "category" in error ? error.category : null;
            const message = typeof category === "string" && Object.hasOwn(REGEX_ERROR_MESSAGE, category)
                ? REGEX_ERROR_MESSAGE[category as RegexFailure]
                : REGEX_ERROR_MESSAGE.protocol;
            setState({ status: "error", message });
            return;
        }

        if (pending.current !== operation) return;
        pending.current = null;
        setState({ status: "success", result });
        if (admitted) measurement.succeed();
    }

    function reset() {
        invalidate();
        setPattern("");
        setText("");
        setFlags("");
        patternRef.current?.focus();
    }

    return (
        <ToolSurface kind="work" aria-label="Regex tester">
            <p className="text-sm">Matching stops after two seconds. If it times out, try a shorter sample or a simpler pattern.</p>
            <div className="min-w-0 space-y-1">
                <label htmlFor={patternId} className="block text-sm font-medium">Regular expression</label>
                <input id={patternId} ref={patternRef} className="tool-control min-w-0 max-w-full"
                    value={pattern} onChange={event => { measurement.interact(); setPattern(event.target.value); invalidate(); }} />
            </div>
            <fieldset className="min-w-0">
                <legend className="text-sm font-medium">Flags</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                    {FLAG_OPTION.map(([flag, name]) => (
                        <label key={flag} className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={flags.includes(flag)} onChange={event => {
                                measurement.interact();
                                const selected = event.target.checked;
                                setFlags(FLAG_OPTION.map(([option]) => option)
                                    .filter(option => option === flag ? selected : flags.includes(option)).join(""));
                                invalidate();
                            }} />
                            <span>{flag} — {name}</span>
                        </label>
                    ))}
                </div>
            </fieldset>
            <div className="min-w-0 space-y-1">
                <label htmlFor={textId} className="block text-sm font-medium">Test text</label>
                <textarea id={textId} className="tool-control min-w-0 max-w-full" rows={6}
                    value={text} onChange={event => { measurement.interact(); setText(event.target.value); invalidate(); }} />
            </div>
            <div className="flex flex-wrap gap-2">
                <button type="button" className="tool-action-primary" onClick={run}>Run test</button>
                <button type="button" className="tool-action-secondary" disabled={state.status !== "running"}
                    onClick={() => invalidate("cancelled")}>Cancel</button>
                <button type="button" className="tool-action-secondary" onClick={reset}>Reset</button>
            </div>
            <div role="alert">
                {state.status === "error" && <p className="tool-feedback text-sm" data-tone="error">{state.message}</p>}
            </div>
            <div role="status" className="text-sm">
                {state.status === "running" && "Running test…"}
                {state.status === "cancelled" && REGEX_ERROR_MESSAGE.cancelled}
                {state.status === "success" && (
                    state.result.truncated ? "Showing the first 100 matches. Additional matches exist."
                    : state.result.matches.length === 0 ? "No matches found."
                    : state.result.matches.length + (state.result.matches.length === 1 ? " match found." : " matches found.")
                )}
            </div>
            {state.status === "success" && state.result.matches.length > 0 && (
                <ol aria-label="Matches" className="min-w-0 space-y-2">
                    {state.result.matches.map((match, index) => (
                        <li key={index} className="tool-result min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]">
                            <h3 className="font-medium">Match {index + 1} · UTF-16 offset {match.index}</h3>
                            <p>{captureText(match.text)}</p>
                            {match.groups.length > 0 && (
                                <dl>
                                    {match.groups.map((group, position) => (
                                        <div key={position}>
                                            <dt className="font-medium">Group {position + 1}</dt>
                                            <dd>{captureText(group)}</dd>
                                        </div>
                                    ))}
                                </dl>
                            )}
                            {Object.keys(match.namedGroups).length > 0 && (
                                <dl>
                                    {Object.entries(match.namedGroups).map(([name, group]) => (
                                        <div key={name}>
                                            <dt className="font-medium">Named group {name}</dt>
                                            <dd>{captureText(group)}</dd>
                                        </div>
                                    ))}
                                </dl>
                            )}
                        </li>
                    ))}
                </ol>
            )}
        </ToolSurface>
    );
}
