import { binTime, type RangePlan } from "./range";
import { databaseCount, invalid, nullableTimestamp, object, timestamp } from "./reportingContract";

export interface MeasurementCoverage {
    sourceStatus: "AVAILABLE" | "PARTIAL" | "UNAVAILABLE";
    version2Status: "AVAILABLE" | "PARTIAL" | "UNAVAILABLE";
    verifiedCutover: string | null;
    currentUtcDayIncomplete: boolean;
    observed: {
        version1Count: number;
        version2Count: number;
        mixedVersions: boolean;
        oldestVersion2RawReceipt: string | null;
        newestVersion2RawReceipt: string | null;
        oldestVersion2RollupDay: string | null;
        newestVersion2RollupDay: string | null;
        fullyRetainedFrom: string;
        rangeExceedsRawRetention: boolean;
        missingCompletedDays: number;
        mismatchedCompletedDays: number;
        pendingGraceDays: number;
        markedDays: number;
    } | null;
}

export function measurementCoverageFromRow(plan: RangePlan, value: unknown, verifiedCutover: string | null = null): MeasurementCoverage {
    const currentUtcDayIncomplete = plan.today < plan.end;
    if (verifiedCutover !== null) timestamp(verifiedCutover);
    if (value === null) return { sourceStatus: "UNAVAILABLE", version2Status: "UNAVAILABLE", verifiedCutover, currentUtcDayIncomplete, observed: null };
    const row = object(value, ["version1_count", "version2_count", "oldest_v2_raw_receipt", "newest_v2_raw_receipt",
        "oldest_v2_rollup_day", "newest_v2_rollup_day", "missing_completed_days", "mismatched_completed_days",
        "pending_grace_days", "marked_days", "fully_retained_from", "range_exceeds_raw_retention"]);
    const version1Count = databaseCount(row.version1_count), version2Count = databaseCount(row.version2_count);
    const missingCompletedDays = databaseCount(row.missing_completed_days), mismatchedCompletedDays = databaseCount(row.mismatched_completed_days);
    const pendingGraceDays = databaseCount(row.pending_grace_days), markedDays = databaseCount(row.marked_days);
    const oldestVersion2RawReceipt = nullableTimestamp(row.oldest_v2_raw_receipt), newestVersion2RawReceipt = nullableTimestamp(row.newest_v2_raw_receipt);
    const oldestVersion2RollupDay = nullableRollupDay(row.oldest_v2_rollup_day), newestVersion2RollupDay = nullableRollupDay(row.newest_v2_rollup_day);
    const fullyRetainedFrom = timestamp(row.fully_retained_from), rangeExceedsRawRetention = row.range_exceeds_raw_retention;
    if (typeof rangeExceedsRawRetention !== "boolean"
        || !orderedSpan(oldestVersion2RawReceipt, newestVersion2RawReceipt)
        || !orderedSpan(oldestVersion2RollupDay, newestVersion2RollupDay)) return invalid();
    const incomplete = rangeExceedsRawRetention || missingCompletedDays > 0 || mismatchedCompletedDays > 0 || pendingGraceDays > 0;
    const sourceStatus = incomplete ? "PARTIAL" : version1Count || version2Count || markedDays ? "AVAILABLE" : "UNAVAILABLE";
    const mixedVersions = version1Count > 0 && version2Count > 0;
    const verifiedRange = verifiedCutover !== null && verifiedCutover <= plan.start;
    const version2Status = verifiedRange && sourceStatus === "AVAILABLE" && !mixedVersions ? "AVAILABLE"
        : version2Count > 0 ? "PARTIAL" : "UNAVAILABLE";
    return { sourceStatus, version2Status, verifiedCutover, currentUtcDayIncomplete, observed: {
        version1Count, version2Count, mixedVersions, oldestVersion2RawReceipt, newestVersion2RawReceipt, oldestVersion2RollupDay,
        newestVersion2RollupDay, fullyRetainedFrom, rangeExceedsRawRetention, missingCompletedDays, mismatchedCompletedDays,
        pendingGraceDays, markedDays,
    } };
}

function nullableRollupDay(value: unknown): string | null {
    if (value === null) return null;
    if (typeof value !== "string" || value.length !== 10) return invalid();
    timestamp(value + "T00:00:00.000Z");
    return value;
}

function orderedSpan(first: string | null, last: string | null): boolean {
    return first === null ? last === null : last !== null && first <= last;
}

export interface ActivityRow {
    bin: string;
    kind: string;
    pathname: string;
    tool_id: string;
    event_name: string;
    failure_category: string;
    device_class: string;
    referrer_host: string;
    count: string | number;
}
export interface VitalRow { metric_name: string; sample_count: string | number; value: number | string }
export interface FailureRow { occurred_at: string; pathname: string; tool_id: string | null; failure_category: string; device_class: string }
export interface FreshnessRow { last_raw_received: string | null; last_rollup_day: string | null }
export interface DiagnosticRow {
    id: string;
    received_at: string;
    reported_at: string | null;
    fingerprint: string;
    origin: string;
    severity: string;
    error_name: string;
    message: string;
    stack: string | null;
    cause: unknown;
    error_detail: unknown;
    component_stack: string | null;
    pathname: string;
    tool_id: string | null;
    boundary: string | null;
    failure_category: string;
    client_context: unknown;
    server_context: unknown;
    deployment_context: unknown;
}
export interface DashboardData {
    activity: ActivityRow[];
    vital: VitalRow[];
    failure: FailureRow[];
    diagnostic: DiagnosticRow[];
    freshness: FreshnessRow;
}
export interface CountItem { name: string; count: number }
export interface ToolItem { name: string; opens: number; executions: number; errors: number }
export interface SeriesPoint { bin: string; count: number; navigations: number; executions: number }
export interface PerformanceItem { name: string; value: number | null; sampleCount: number; label: string }
export interface DashboardModel {
    empty: boolean;
    navigation: number;
    opens: number;
    executions: number;
    copied: number;
    errors: number;
    failureCount: number;
    tool: ToolItem[];
    failureCategory: CountItem[];
    failingRoute: CountItem[];
    failingTool: CountItem[];
    route: CountItem[];
    referrer: CountItem[];
    device: CountItem[];
    series: SeriesPoint[];
    performance: PerformanceItem[];
    failure: FailureRow[];
    diagnostic: DiagnosticRow[];
    freshness: FreshnessRow;
}
function count(value: string | number): number {
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 0) throw new Error("Invalid aggregate count");
    return parsed;
}
function ranked(map: Map<string, number>): CountItem[] {
    return Array.from(map, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 10);
}
function add(map: Map<string, number>, key: string, value: number): void {
    map.set(key, (map.get(key) ?? 0) + value);
}
export function dashboardModel(data: DashboardData, plan: RangePlan): DashboardModel {
    const tool = new Map<string, ToolItem>();
    const failureCategory = new Map<string, number>();
    const failingRoute = new Map<string, number>();
    const failingTool = new Map<string, number>();
    const route = new Map<string, number>();
    const referrer = new Map<string, number>();
    const device = new Map<string, number>();
    const series = new Map<string, SeriesPoint>();
    let navigation = 0, opens = 0, executions = 0, copied = 0, errors = 0;
    for (const row of data.activity) {
        const amount = count(row.count);
        const bin = binTime(row.bin, plan.granularity);
        const point = series.get(bin) ?? { bin, count: 0, navigations: 0, executions: 0 };
        point.count += amount;
        add(device, row.device_class, amount);
        if (row.kind === "navigation") {
            navigation += amount;
            point.navigations += amount;
            add(route, row.pathname, amount);
            add(referrer, row.referrer_host || "No referrer recorded", amount);
        }
        if (row.event_name === "tool_opened") opens += amount;
        if (row.event_name === "tool_executed") { executions += amount; point.executions += amount; }
        if (row.event_name === "tool_result_copied") copied += amount;
        if (row.kind === "client-error") {
            errors += amount;
            add(failureCategory, row.failure_category, amount);
            add(failingRoute, row.pathname, amount);
            if (row.tool_id) add(failingTool, row.tool_id, amount);
        }
        if (row.tool_id) {
            const item = tool.get(row.tool_id) ?? { name: row.tool_id, opens: 0, executions: 0, errors: 0 };
            if (row.event_name === "tool_opened") item.opens += amount;
            if (row.event_name === "tool_executed") item.executions += amount;
            if (row.kind === "client-error") item.errors += amount;
            tool.set(row.tool_id, item);
        }
        series.set(bin, point);
    }
    const label = plan.source === "raw" ? "Range p75" : "Typical daily p75";
    const performance = ["LCP", "INP", "CLS", "FCP", "TTFB", "FID"].map(name => {
        const row = data.vital.find(row => row.metric_name === name);
        const sampleCount = row ? count(row.sample_count) : 0;
        const value = row && sampleCount > 0 ? Number(row.value) : null;
        if (value !== null && (!Number.isFinite(value) || value < 0)) throw new Error("Invalid vital measurement");
        return { name, sampleCount, value, label };
    });
    return {
        empty: data.activity.length === 0 && data.vital.length === 0 && data.diagnostic.length === 0,
        navigation, opens, executions, copied, errors, failureCount: errors,
        tool: Array.from(tool.values()).sort((a, b) => (b.opens + b.executions + b.errors) - (a.opens + a.executions + a.errors) || a.name.localeCompare(b.name)).slice(0, 10),
        failureCategory: ranked(failureCategory), failingRoute: ranked(failingRoute), failingTool: ranked(failingTool), route: ranked(route), referrer: ranked(referrer), device: ranked(device),
        series: Array.from(series.values()).sort((a, b) => a.bin.localeCompare(b.bin)),
        performance, failure: data.failure, diagnostic: data.diagnostic, freshness: data.freshness,
    };
}
