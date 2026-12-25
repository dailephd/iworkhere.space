import {
    legacyAnalyticEventList, toolMeasurementEventList, workflowMeasurementEventList,
    type LegacyAnalyticEventName, type ToolMeasurementEventName, type WorkflowMeasurementEventName,
    type ToolMeasurementIdentity, type WorkflowMeasurementIdentity,
} from "@/module/analytics/type";
import { getToolBySlug, tool_definition_list } from "@/module/tool/registry";
import { getWorkflow } from "@/module/workflow/registry";
import { getAvailableCategory } from "@/module/tool/metadata";
import { activityContextList, type ActivityContext } from "@/module/analytics/type";
import type { ToolId } from "@/module/tool/type";

export const MAX_TELEMETRY_BYTES = 8192;
export type DeviceClass = "mobile" | "tablet" | "desktop" | "unknown";
export type FailureCategory = "window-error" | "unhandled-rejection" | "tool-render-error" | "unknown";
interface MetricBase { timestamp: string; pathname: string; deviceClass?: DeviceClass }
export interface ClientErrorMetric extends MetricBase {
    type: "client-error";
    failureCategory: FailureCategory;
    toolId?: ToolId;
}
type NonAnalyticMetric =
    | ClientErrorMetric
    | (MetricBase & { type: "navigation"; navigationType: "initial" | "push" | "replace" | "traverse"; referrerHostname?: string })
    | (MetricBase & { type: "web-vital"; name: string; value: number; delta: number; id: string; rating?: string; navigationType?: string });

export interface MeasurementContext { schemaVersion: 2; activityContext: ActivityContext }
interface LegacyContext { schemaVersion?: never; activityContext?: never }

export type MetricRequest =
    | (NonAnalyticMetric & (LegacyContext | MeasurementContext))
    | (MetricBase & LegacyContext & { type: "analytic-event"; event: LegacyAnalyticEventName; prop: ToolMeasurementIdentity })
    | (MetricBase & MeasurementContext & { type: "analytic-event"; event: ToolMeasurementEventName; prop: ToolMeasurementIdentity })
    | (MetricBase & MeasurementContext & { type: "analytic-event"; event: WorkflowMeasurementEventName; prop: WorkflowMeasurementIdentity });

export const unknownMetricPath = "/__unknown";
const publicPath = new Set([
    "/", "/discover", "/privacy", "/about", "/contact", "/workflows", "/guide",
    ...tool_definition_list.map(tool => tool.seo.canonicalPath),
    ...getAvailableCategory().map(category => '/category/' + category),
]);

export function canonicalMetricPath(value: string): string {
    const path = value.split(/[?#]/, 1)[0].replace(/\/$/, "") || "/";
    if (publicPath.has(path)) return path;
    const workflow = path.startsWith("/workflows/") ? getWorkflow(path.slice("/workflows/".length)) : undefined;
    return workflow?.canonicalPath === path ? path : unknownMetricPath;
}


export function record(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;
}
export function exact(value: Record<string, unknown>, keys: string[]): boolean {
    return Object.keys(value).every(key => keys.includes(key));
}
export function token(value: unknown): value is string {
    return typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}
function member(value: unknown, choices: readonly string[]): boolean {
    return typeof value === "string" && choices.includes(value);
}
export function classifyViewport(width: unknown): DeviceClass {
    if (typeof width !== "number" || !Number.isFinite(width) || width <= 0) return "unknown";
    if (width < 768) return "mobile";
    if (width < 1024) return "tablet";
    return "desktop";
}
export function safePathname(value: string): string {
    const path = value.split(/[?#]/, 1)[0];
    return /^\/(?:[a-zA-Z0-9/_-]*)$/.test(path) && !path.startsWith("//") && path.length <= 256 ? path : "/";
}
export function referrerHostname(value: string): string | undefined {
    try {
        const url = new URL(value);
        const host = url.hostname.replace(/\.$/, "");
        return ["http:", "https:"].includes(url.protocol) && validHostname(host) && !ipv4Hostname(host) ? host : undefined;
    }
    catch { return undefined; }
}

function validHostname(value: unknown): value is string {
    return typeof value === "string" && value.length <= 253 && /^(?:[a-zA-Z0-9-]+\.)*[a-zA-Z0-9-]+$/.test(value);
}

function ipv4Hostname(value: string): boolean {
    return /^(?:[0-9]+\.){3}[0-9]+$/.test(value);
}
export function isMetricRequest(value: unknown): value is MetricRequest {
    if (!record(value) || typeof value.timestamp !== "string" || !/^\d{4}-\d\d-\d\dT/.test(value.timestamp) || !Number.isFinite(Date.parse(value.timestamp))) return false;
    if (typeof value.pathname !== "string" || safePathname(value.pathname) !== value.pathname) return false;
    if (value.deviceClass !== undefined && !member(value.deviceClass, ["mobile", "tablet", "desktop", "unknown"])) return false;
    const versioned = Object.hasOwn(value, "schemaVersion");
    if (versioned && (value.schemaVersion !== 2 || !member(value.activityContext, activityContextList))) return false;
    const base = ["type", "timestamp", "pathname", "deviceClass"];
    if (versioned) base.push("schemaVersion", "activityContext");
    if (value.type === "client-error") {
        return exact(value, [...base, "failureCategory", "toolId"])
            && member(value.failureCategory, ["window-error", "unhandled-rejection", "tool-render-error", "unknown"])
            && (value.toolId === undefined || token(value.toolId));
    }
    if (value.type === "analytic-event") {
        if (!exact(value, [...base, "event", "prop"]) || !record(value.prop)) return false;
        const prop = value.prop;
        if (versioned && member(value.event, workflowMeasurementEventList)) {
            return exact(prop, ["workflowId"]) && token(prop.workflowId) && getWorkflow(prop.workflowId) !== undefined;
        }
        return member(value.event, versioned ? toolMeasurementEventList : legacyAnalyticEventList)
            && exact(prop, ["toolId", "slug"]) && token(prop.toolId) && token(prop.slug)
            && (!versioned || getToolBySlug(prop.slug)?.id === prop.toolId);
    }
    if (value.type === "navigation") {
        return exact(value, [...base, "navigationType", "referrerHostname"]) && member(value.navigationType, ["initial", "push", "replace", "traverse"])
            && (!versioned || value.navigationType === "initial" || value.referrerHostname === undefined)
            && (value.referrerHostname === undefined || validHostname(value.referrerHostname) && (!versioned || !ipv4Hostname(value.referrerHostname)));
    }
    if (value.type === "web-vital") {
        return exact(value, [...base, "name", "value", "delta", "id", "rating", "navigationType"]) && member(value.name, ["LCP", "INP", "CLS", "FCP", "TTFB", "FID"])
            && typeof value.value === "number" && Number.isFinite(value.value) && value.value >= 0
            && typeof value.delta === "number" && Number.isFinite(value.delta) && token(value.id)
            && (value.rating === undefined || member(value.rating, ["good", "needs-improvement", "poor"]))
            && (value.navigationType === undefined || member(value.navigationType, ["navigate", "reload", "back-forward", "back-forward-cache", "prerender", "restore"]));
    }
    return false;
}
export async function readTelemetryBody(request: Request, maximumBytes = MAX_TELEMETRY_BYTES): Promise<unknown> {
    if (!request.body || Number(request.headers.get("content-length")) > maximumBytes) throw new Error("Invalid telemetry size");
    const reader = request.body.getReader();
    let text = "";
    let size = 0;
    const decoder = new TextDecoder();
    try {
        for (;;) {
            const chunk = await reader.read();
            if (chunk.done) break;
            size += chunk.value.byteLength;
            if (size > maximumBytes) { await reader.cancel(); throw new Error("Invalid telemetry size"); }
            text += decoder.decode(chunk.value, { stream: true });
        }
        return JSON.parse(text + decoder.decode());
    } finally { reader.releaseLock(); }
}
