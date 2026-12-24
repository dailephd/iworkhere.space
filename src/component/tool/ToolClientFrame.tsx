"use client";

import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ToolComponentProp, ToolQueryOption } from "@/module/tool/type";
import { logEvent, captureError, trackEvent } from "@/module/observability";
import { resolveToolComponent } from "@/module/tool/componentRegistry.client";

export interface ToolClientFrameProp {
    toolId: string;
    /** Test seam. Production routes omit it and the registered implementation for toolId is resolved. */
    ToolComponent?: React.ComponentType<ToolComponentProp>;
    defaultQuery?: Record<string, string>;
}

export function ToolClientFrame(prop: ToolClientFrameProp) {
    const { toolId, ToolComponent: injected, defaultQuery } = prop;

    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const lastOpening = useRef("");

    // Single owner of page-open telemetry; tool components track operations only.
    useEffect(() => {
        const opening = toolId + ":" + pathname;
        if (lastOpening.current === opening) return;
        lastOpening.current = opening;
        logEvent("Tool opened", { toolId, pathname });
        trackEvent("tool_opened", { toolId, slug: pathname.split("/").pop() || "" });
    }, [toolId, pathname]);

    const query = useMemo(() => {
        const q: Record<string, string> = {};
        for (const [k, v] of searchParams.entries()) q[k] = v;

        // Apply defaults if missing (but do not write them to URL yet)
        if (defaultQuery) {
            for (const [k, v] of Object.entries(defaultQuery)) {
                if (q[k] == null || q[k] === "") q[k] = v;
            }
        }
        return q;
    }, [searchParams, defaultQuery]);

    const setQuery = useCallback(
        (next: Record<string, string>, option?: ToolQueryOption) => {
            try {
                const sp = new URLSearchParams(searchParams.toString());

                // remove keys not present in `next` to keep URL tidy
                for (const key of Array.from(sp.keys())) {
                    if (!(key in next)) sp.delete(key);
                }

                // set keys in `next`
                for (const [k, v] of Object.entries(next)) {
                    if (v == null || v === "") sp.delete(k);
                    else sp.set(k, v);
                }

                const qs = sp.toString();
                const href = qs ? `${pathname}?${qs}` : pathname;
                if (option?.sameDocument) {
                    // Next integrates native history with useSearchParams. Local
                    // edits must not request RSC data or replace the document offline.
                    window.history.replaceState(null, "", href);
                } else {
                    router.replace(href, { scroll: false });
                }
            } catch (e) {
                captureError(e, { toolId, boundary: "ToolClientFrame.setQuery" });
            }
        },
        [router, pathname, searchParams, toolId]
    );

    // An unbound id is a defect, not a fallback: the surrounding ToolErrorBoundary captures it.
    const ToolComponent = injected ?? resolveToolComponent(toolId);
    if (!ToolComponent) throw new Error("No implementation is bound to the requested tool.");

    // The binding is a stable module-level identity, not a component created here; createElement keeps the
    // react-hooks/static-components rule from misreading the lookup as an inline component definition.
    return React.createElement(ToolComponent, { toolId, query, setQuery });
}
