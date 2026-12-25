"use client";

import { useMemo, useRef } from "react";
import { trackEvent } from "@/module/observability";

/** Opening-level deduplication. The tool still owns admission and current outcomes. */
export function useToolMeasurement(toolId: string, slug: string) {
    const interacted = useRef(false);
    const calculationReady = useRef(false);

    return useMemo(() => {
        const identity = { toolId, slug };

        function interact() {
            if (interacted.current) return;
            interacted.current = true;
            trackEvent("tool_interacted", identity);
        }

        return {
            interact,
            ready() {
                if (!interacted.current || calculationReady.current) return;
                calculationReady.current = true;
                trackEvent("tool_calculation_ready", identity);
            },
            attempt() {
                interact();
                trackEvent("tool_execution_attempted", identity);
            },
            succeed() {
                trackEvent("tool_execution_succeeded", identity);
            },
            fail() {
                trackEvent("tool_execution_failed", identity);
            },
            download() {
                interact();
                trackEvent("tool_result_download_requested", identity);
            },
        };
    }, [toolId, slug]);
}
