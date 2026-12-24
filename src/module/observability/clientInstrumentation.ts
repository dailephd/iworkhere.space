import { setAnalyticProvider } from "@/module/analytics";
import { createNetworkProvider } from "@/module/analytics/networkProvider";
import { setLogProvider } from "@/module/log/logger";
import { RustLogProvider } from "@/module/log/RustLogProvider";
import { captureError } from "./index";
import { reportClientErrorMetric } from "./errorMetric.client";
import { canonicalMetricPath, referrerHostname } from "./metric";
import { currentMeasurementContext, observabilityEnabled, sendMetric } from "./transport.client";

interface DocumentNavigation {
    initialized: boolean;
    initialReported: boolean;
    pathname?: string;
}

const navigationByDocument = new WeakMap<Document, DocumentNavigation>();
function documentNavigation(): DocumentNavigation {
    const current = navigationByDocument.get(document);
    if (current) return current;
    const created = { initialized: false, initialReported: false };
    navigationByDocument.set(document, created);
    return created;
}

export function reportClientError(error: unknown, failureCategory: "window-error" | "unhandled-rejection"): void {
    reportClientErrorMetric(error, { failureCategory });
    try {
        if (observabilityEnabled()) captureError(error, { boundary: "browser", failureCategory });
    } catch { /* Never affect startup or event dispatch. */ }
}
export function reportNavigation(url: string, navigationType: "initial" | "push" | "replace" | "traverse" = "push"): void {
    try {
        if (!observabilityEnabled()) return;
        const current = new URL(window.location.href);
        const target = new URL(url, current);
        if (target.origin !== current.origin) return;
        const state = documentNavigation();
        const pathname = canonicalMetricPath(target.pathname);
        if (navigationType === "initial") {
            if (state.initialReported) return;
            state.initialReported = true;
        } else if (state.pathname === pathname) return;
        state.pathname = pathname;
        const hostname = navigationType === "initial" ? referrerHostname(document.referrer) : undefined;
        sendMetric({ type: "navigation", ...currentMeasurementContext(), pathname, navigationType, ...(hostname ? { referrerHostname: hostname } : {}) });
    } catch { /* Fail silent. */ }
}
export function initializeClientInstrumentation(): void {
    try {
        if (!observabilityEnabled()) return;
        const state = documentNavigation();
        if (state.initialized) return;
        state.initialized = true;
        setAnalyticProvider(createNetworkProvider());
        setLogProvider(new RustLogProvider());
        window.addEventListener("error", event => reportClientError(event.error ?? new Error(event.message), "window-error"));
        window.addEventListener("unhandledrejection", event => reportClientError(event.reason, "unhandled-rejection"));
        reportNavigation(window.location.pathname, "initial");
    } catch { /* Instrumentation cannot prevent application startup. */ }
}
