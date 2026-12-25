"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { captureError, trackEvent } from "@/module/observability";

/**
 * Shared clipboard lifecycle for utility tools.
 *
 * The consuming tool owns its result, the exact text it copies, its copy targets and every visible message.
 * This hook owns only the native write and the asynchronous outcome:
 * - Each copy() is a new attempt. Only the latest attempt of the current result generation of a mounted
 *   instance may change the status or report telemetry. Earlier attempts still settle (an issued native write
 *   cannot be cancelled) but are ignored.
 * - invalidate() starts a new result generation and returns the status to idle synchronously. Tools call it
 *   whenever the copied result stops being the displayed result (edit, mode change, new result, Reset).
 * - Unmounting starts a new generation, so pending attempts of an unmounted instance are ignored.
 * - The native write is called synchronously inside copy() to keep the user's transient activation.
 * - Telemetry is content-free and best-effort: { toolId, slug } on success, the fixed error on failure.
 */

export type ClipboardCopyStatus<Target extends string> =
    | { readonly kind: "idle" }
    | { readonly kind: "copied"; readonly target: Target }
    | { readonly kind: "failed"; readonly target: Target };

export interface ClipboardResultOption {
    /** Registered tool identity, passed through to telemetry only. */
    readonly toolId: string;
    /** Tool slug, passed through to the tool_result_copied event only. */
    readonly slug: string;
    /** Error-boundary label for the fixed failure report, for example "Base64Tool.handleCopy". */
    readonly boundary: string;
}

export interface ClipboardResult<Target extends string> {
    readonly status: ClipboardCopyStatus<Target>;
    readonly copy: (target: Target, text: string) => Promise<void>;
    readonly invalidate: () => void;
}

const IDLE: ClipboardCopyStatus<never> = { kind: "idle" };

export function useClipboardResult<Target extends string = "result">(option: ClipboardResultOption): ClipboardResult<Target> {
    const { toolId, slug, boundary } = option;
    const generationRef = useRef(0);
    const attemptRef = useRef(0);
    const [status, setStatus] = useState<ClipboardCopyStatus<Target>>(IDLE);

    useEffect(() => () => {
        generationRef.current++;
    }, []);

    const invalidate = useCallback(() => {
        generationRef.current++;
        setStatus(IDLE);
    }, []);

    const copy = useCallback(async (target: Target, text: string): Promise<void> => {
        const generation = generationRef.current;
        const attempt = ++attemptRef.current;
        let succeeded: boolean;
        try {
            // Evaluated before the first await: a missing API or a synchronous throw is caught here as a failure.
            await navigator.clipboard.writeText(text);
            succeeded = true;
        } catch {
            succeeded = false;
        }
        if (generation !== generationRef.current || attempt !== attemptRef.current) return;

        if (succeeded) {
            setStatus({ kind: "copied", target });
            try {
                trackEvent("tool_result_copied", { toolId, slug });
            } catch {
                // Telemetry never changes the clipboard outcome.
            }
            return;
        }
        setStatus({ kind: "failed", target });
        try {
            captureError(new Error("Clipboard write failed"), { toolId, boundary });
        } catch {
            // Telemetry never changes the clipboard outcome.
        }
    }, [toolId, slug, boundary]);

    return { status, copy, invalidate };
}
