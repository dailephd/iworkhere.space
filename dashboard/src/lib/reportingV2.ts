import catalog from "./dashboardCatalog.json";
import identity from "./reportingIdentity.json";
import { reportingMeasurementRowLimit, trafficFilterList, trafficGroup, type TrafficFilter } from "./aggregateQuery";
import { dashboardSelection, sortList } from "./dashboardSelection";
import { providerInterval, searchConsoleUnavailable, unavailableVercel, vercelLimitations, type VercelAnalyticsSnapshot } from "./externalAnalytics";
import { measurementCoverageFromRow, type MeasurementCoverage } from "./model";
import { RANGE, rangePlan, type Range, type RangePlan } from "./range";
import { array, count, databaseCount, invalid, member, nullableTimestamp, object, ReportingUnavailable, timestamp } from "./reportingContract";
import { assessReportingHealth, type MonitoringEvidence, type ReportingHealth } from "./reportingHealth";
import { MAX_REPORTING_BYTES, TOP_LIMIT, reportingDatabaseEvidence, reportingRequest, reportingVitals, validateReportingGlobals, type ReportingRequest, type ReportingVital } from "./reportingModel";
import { acquisitionLabels, subjectMetric, usageModel, type Acquisition, type TrafficGroup, type UsageMeasurementRow } from "./usageModel";

export interface ReportingV2Request { schemaVersion: 2; range: Range; trafficFilter: TrafficFilter }
export type ReportingRequestVariant = ReportingRequest | ReportingV2Request;

export function reportingRequestVariant(value: unknown): ReportingRequestVariant {
    try {
        if (typeof value !== "object" || value === null || Object.getOwnPropertyDescriptor(value, "schemaVersion")?.value !== 2) return reportingRequest(value);
        const row = object(value, ["schemaVersion", "range", "trafficFilter"]);
        return { schemaVersion: 2, range: member(row.range, RANGE), trafficFilter: member(row.trafficFilter, trafficFilterList) };
    } catch { throw new ReportingUnavailable("invalid_request"); }
}

const semantics = {
    clock: "server_receipt", count: "measured_events", selection: "application_events_only",
    delivery: "best_effort", legacyExecution: "tool_executed_only", modernExecution: "explicit_success_event",
    acquisition: "initial_navigation_only", ranking: "descending_count_then_canonical_identity",
    globalScope: "all_traffic", cutoff: "half_open_utc",
} as const;
const limitation = ["events_not_unique_people", "ordinary_production_may_include_unrecognized_automation", "best_effort_delivery",
    "legacy_execution_is_not_modern_success", "attempts_and_outcomes_are_independent_counts", "download_requests_are_not_completed_downloads",
    "search_referral_does_not_identify_organic_search", "no_referrer_does_not_prove_direct_traffic", "zero_requires_coverage",
    "raw_retention_90_days", "current_utc_day_may_be_incomplete", "typical_daily_p75_is_not_full_range_p75",
    "provider_counts_are_independent", "measurement_cutover_unverified"] as const;
const totalKeys = ["navigationCount", "initialNavigationCount", "toolOpenCount", "workflowOpenCount", "toolInteractionCount",
    "workflowInteractionCount", "toolExecutionAttemptCount", "toolExecutionSuccessCount", "toolExecutionFailureCount",
    "toolCalculationReadyCount", "toolCopyCount", "toolDownloadRequestCount", "workflowExecutionAttemptCount",
    "workflowExecutionSuccessCount", "workflowExecutionFailureCount", "workflowCopyCount", "workflowDownloadRequestCount", "legacyToolExecutionCount"] as const;
const groupKeys = ["external", "internal", "automated", "unknown"] as const;
const storedClasses = ["owner", "development", "preview", "automated_test", "known_automated", "external_candidate", "unknown"] as const;
const measurementKeys = Object.keys(subjectMetric) as (keyof typeof subjectMetric)[];
const acquisitionKeys = Object.keys(acquisitionLabels) as Acquisition[];
const toolIds = identity.tool.map(tool => tool.id);
const workflowIds = catalog.filter(item => item.type === "workflow").map(item => item.id);
const workflowLimit = 4;
const sourceStatus = ["AVAILABLE", "PARTIAL", "UNAVAILABLE"] as const;
const externalReasons = ["disabled", "configuration_missing", "unauthorized", "forbidden", "rate_limited", "provider_error", "timeout",
    "invalid_response", "unsupported_interval", "metric_unavailable"] as const;

type Measure = number | null;
type ReportingTotals = Record<typeof totalKeys[number], Measure>;
interface SubjectRank { identity: string | null; lifecycle: Record<typeof sortList[number], Measure | "N/A"> }
interface RouteRank { identity: string | null; count: number }
interface RankList<T> { entries: T[]; limit: number; omitted: number }
interface ExternalSummary extends Omit<VercelAnalyticsSnapshot, "referrers" | "dailyTrend"> { freshness: "unverified"; optionalDetailOmission: "aggregate_summary_only" }
interface SearchSummary {
    source: "google_search_console"; status: "UNAVAILABLE"; reason: "property_access_unverified";
    observedAt: null; since: null; until: null; timezone: null; freshness: "unverified";
    clicks: null; impressions: null; ctr: null; averagePosition: null;
}
interface DataQuality extends MeasurementCoverage { observedAt: string; legacyStatus: typeof sourceStatus[number] }
export interface ReportingV2Response {
    schemaVersion: 2; operation: "observability_report"; range: Range; start: string; end: string; timezone: "UTC";
    source: "raw" | "daily_and_current_raw"; trafficFilter: TrafficFilter; semantics: typeof semantics; totals: ReportingTotals;
    traffic: Record<TrafficFilter, Measure>; acquisition: Record<Acquisition, Measure>;
    rankings: { tools: RankList<SubjectRank>; workflows: RankList<SubjectRank>; navigationRoutes: RankList<RouteRank>; initialEntryRoutes: RankList<RouteRank> };
    dataQuality: DataQuality; vital: ReportingVital[]; health: ReportingHealth;
    independentAnalytics: { vercel: ExternalSummary; searchConsole: SearchSummary };
    limitations: { definitions: readonly typeof limitation[number][]; unavailableMetrics: (typeof totalKeys[number])[] };
}

const searchSummary: SearchSummary = { ...searchConsoleUnavailable, observedAt: null, since: null, until: null, timezone: null, freshness: "unverified" };
function nullableCount(value: unknown): Measure { return value === null ? null : count(value); }
function canonical(value: unknown, ids: readonly string[]): string | null { return value === null ? null : member(value, ids); }
function sameList(value: unknown, expected: readonly string[]): void {
    const list = array(value, expected.length);
    if (list.length !== expected.length || list.some((item, index) => item !== expected[index])) invalid();
}
function exactConstants(value: unknown, expected: Record<string, unknown>): void {
    const row = object(value, Object.keys(expected));
    if (Object.keys(expected).some(key => row[key] !== expected[key])) invalid();
}
function legacyStatus(coverage: MeasurementCoverage): DataQuality["legacyStatus"] {
    if (coverage.sourceStatus === "AVAILABLE") return "AVAILABLE";
    return coverage.observed?.version1Count ? "PARTIAL" : "UNAVAILABLE";
}
const evidenceKey = {
    version1Count: "version1_count", version2Count: "version2_count", oldestVersion2RawReceipt: "oldest_v2_raw_receipt",
    newestVersion2RawReceipt: "newest_v2_raw_receipt", oldestVersion2RollupDay: "oldest_v2_rollup_day", newestVersion2RollupDay: "newest_v2_rollup_day",
    fullyRetainedFrom: "fully_retained_from", rangeExceedsRawRetention: "range_exceeds_raw_retention", missingCompletedDays: "missing_completed_days",
    mismatchedCompletedDays: "mismatched_completed_days", pendingGraceDays: "pending_grace_days", markedDays: "marked_days",
} as const;
function validateCoverage(value: unknown, plan: RangePlan): MeasurementCoverage {
    const row = object(value, ["observedAt", "sourceStatus", "version2Status", "legacyStatus", "verifiedCutover", "currentUtcDayIncomplete", "observed"]);
    if (timestamp(row.observedAt) !== plan.end || row.verifiedCutover !== null) return invalid();
    const evidence = row.observed === null ? null : object(row.observed, [...Object.keys(evidenceKey), "mixedVersions"]);
    if (evidence) {
        for (const key of ["version1Count", "version2Count", "missingCompletedDays", "mismatchedCompletedDays", "pendingGraceDays", "markedDays"]) count(evidence[key]);
        nullableTimestamp(evidence.oldestVersion2RawReceipt); nullableTimestamp(evidence.newestVersion2RawReceipt);
    }
    const reconstructed = measurementCoverageFromRow(plan, evidence && Object.fromEntries(Object.entries(evidenceKey).map(([key, db]) => [db, evidence[key]])));
    if (row.sourceStatus !== reconstructed.sourceStatus || row.version2Status !== reconstructed.version2Status
        || row.legacyStatus !== legacyStatus(reconstructed) || row.currentUtcDayIncomplete !== reconstructed.currentUtcDayIncomplete
        || evidence && evidence.mixedVersions !== reconstructed.observed?.mixedVersions) return invalid();
    return reconstructed;
}

function validateRanks(value: unknown, limit: number, identities: readonly string[], subjects: boolean): void {
    const list = object(value, ["entries", "limit", "omitted"]);
    const entries = array(list.entries, limit), omitted = count(list.omitted);
    if (list.limit !== limit || entries.length + omitted > identities.length + 1 || omitted > 0 && entries.length !== limit) invalid();
    const seen = new Set<string | null>();
    let previousCount = Number.POSITIVE_INFINITY, previousId = "";
    for (const item of entries) {
        const row = object(item, subjects ? ["identity", "lifecycle"] : ["identity", "count"]);
        const id = canonical(row.identity, identities);
        if (seen.has(id)) return invalid();
        seen.add(id);
        let rank: number;
        if (subjects) {
            const lifecycle = object(row.lifecycle, sortList);
            for (const key of sortList) if (lifecycle[key] !== "N/A") nullableCount(lifecycle[key]);
            if (lifecycle.opens === "N/A") return invalid();
            rank = nullableCount(lifecycle.opens) ?? 0;
        } else {
            rank = count(row.count);
            if (rank === 0) return invalid();
        }
        const key = id ?? "\uffff";
        if (rank > previousCount || rank === previousCount && previousId.localeCompare(key) > 0) return invalid();
        previousCount = rank;
        previousId = key;
    }
}

function externalSummary(snapshot: VercelAnalyticsSnapshot): ExternalSummary {
    const { source, status, observedAt, since, until, timezone, environment, visitors, pageViews, sessions, reason } = snapshot;
    return { source, status, observedAt, since, until, timezone, environment, visitors, pageViews, sessions, reason,
        freshness: "unverified", optionalDetailOmission: "aggregate_summary_only", limitations: vercelLimitations(visitors, pageViews, false) };
}
export function withReportingVercel(report: ReportingV2Response, snapshot: VercelAnalyticsSnapshot): ReportingV2Response {
    return validateReportingV2({ ...report, independentAnalytics: { vercel: externalSummary(snapshot), searchConsole: searchSummary } });
}

export function validateReportingV2(value: unknown): ReportingV2Response {
    const row = object(value, ["schemaVersion", "operation", "range", "start", "end", "timezone", "source", "trafficFilter", "semantics", "totals",
        "traffic", "acquisition", "rankings", "dataQuality", "vital", "health", "independentAnalytics", "limitations"]);
    const plan = rangePlan(member(row.range, RANGE), new Date(timestamp(row.end)));
    member(row.trafficFilter, trafficFilterList);
    if (row.schemaVersion !== 2 || row.operation !== "observability_report" || row.timezone !== "UTC" || row.start !== plan.start
        || row.source !== (plan.source === "raw" ? "raw" : "daily_and_current_raw")) return invalid();
    exactConstants(row.semantics, semantics);
    const totals = object(row.totals, totalKeys);
    for (const key of totalKeys) nullableCount(totals[key]);
    const coverage = validateCoverage(row.dataQuality, plan);
    const traffic = object(row.traffic, trafficFilterList), all = nullableCount(traffic.all);
    if (all === null ? groupKeys.some(key => traffic[key] !== null) : all !== count(groupKeys.reduce((sum, key) => sum + count(traffic[key]), 0))) return invalid();
    if (coverage.observed && (all ?? 0) !== count(coverage.observed.version1Count + coverage.observed.version2Count)) return invalid();
    const acquisition = object(row.acquisition, acquisitionKeys);
    const entries = acquisitionKeys.reduce((sum, key) => sum + (nullableCount(acquisition[key]) ?? 0), 0);
    if (count(entries) !== (totals.initialNavigationCount ?? 0) || entries > Number(totals.navigationCount ?? 0)) return invalid();
    const ranks = object(row.rankings, ["tools", "workflows", "navigationRoutes", "initialEntryRoutes"]);
    validateRanks(ranks.tools, TOP_LIMIT, toolIds, true); validateRanks(ranks.workflows, workflowLimit, workflowIds, true);
    validateRanks(ranks.navigationRoutes, TOP_LIMIT, identity.route, false); validateRanks(ranks.initialEntryRoutes, TOP_LIMIT, identity.route, false);
    validateReportingGlobals(row.vital, row.health, plan);
    const analytics = object(row.independentAnalytics, ["vercel", "searchConsole"]);
    exactConstants(analytics.searchConsole, { ...searchSummary });
    const vercel = object(analytics.vercel, ["source", "status", "observedAt", "since", "until", "timezone", "environment", "visitors", "pageViews", "sessions",
        "reason", "limitations", "freshness", "optionalDetailOmission"]);
    const period = providerInterval(new Date(timestamp(vercel.observedAt)));
    const visitors = nullableCount(vercel.visitors), pageViews = nullableCount(vercel.pageViews), status = member(vercel.status, sourceStatus);
    if (vercel.source !== "vercel_web_analytics" || vercel.since !== period.since || vercel.until !== period.until || vercel.timezone !== period.timezone
        || vercel.environment !== "production" || vercel.sessions !== null || vercel.freshness !== "unverified" || vercel.optionalDetailOmission !== "aggregate_summary_only") invalid();
    if (status === "AVAILABLE") {
        if (vercel.reason !== null || visitors === null || pageViews === null) invalid();
    } else member(vercel.reason, externalReasons);
    if (status === "UNAVAILABLE" && (visitors !== null || pageViews !== null)) invalid();
    sameList(vercel.limitations, vercelLimitations(visitors, pageViews, false));
    const limits = object(row.limitations, ["definitions", "unavailableMetrics"]);
    sameList(limits.definitions, limitation);
    sameList(limits.unavailableMetrics, totalKeys.filter(key => totals[key] === null));
    if (Buffer.byteLength(JSON.stringify(value), "utf8") > MAX_REPORTING_BYTES) throw new ReportingUnavailable("size_limit");
    return value as ReportingV2Response;
}

function reportingUsage(value: unknown, coverage: MeasurementCoverage, plan: RangePlan, trafficFilter: TrafficFilter) {
    const traffic: Record<TrafficGroup, number> = { external: 0, internal: 0, automated: 0, unknown: 0 };
    const selected: UsageMeasurementRow[] = [];
    const seen = new Set<string>();
    let selectedVersion1: number | undefined;
    for (const item of array(value, reportingMeasurementRowLimit)) {
        const tuple = array(object(item, ["row"]).row, 4);
        if (tuple.length !== 4) return invalid();
        const [kind, id, key, rawCount] = tuple;
        const amount = databaseCount(rawCount);
        const bucket = member(kind, ["traffic", "legacy", "navigation", "tool", "workflow"]);
        if (bucket === "traffic") { member(id, storedClasses); if (key !== null) return invalid(); }
        else if (bucket === "legacy") { if (id !== null || key !== null) return invalid(); }
        else if (bucket === "navigation") { canonical(id, identity.route); member(key, [...acquisitionKeys, "not_applicable"]); }
        else { canonical(id, bucket === "tool" ? toolIds : workflowIds); member(key, measurementKeys); }
        const composite = JSON.stringify([bucket, id, key]);
        if (seen.has(composite) || amount === 0 && bucket !== "legacy") return invalid();
        seen.add(composite);
        if (bucket === "traffic") { const group = trafficGroup(String(id)); traffic[group] = count(traffic[group] + amount); }
        else if (bucket === "legacy") selectedVersion1 = amount;
        else selected.push({ count: amount, measurement: bucket === "navigation" ? "navigation" : String(key),
            pathname: bucket === "navigation" && id !== null ? String(id) : "", subject_type: bucket === "navigation" ? null : bucket,
            tool_id: bucket === "tool" && id !== null ? String(id) : null, workflow_id: bucket === "workflow" && id !== null ? String(id) : null,
            acquisition_category: bucket === "navigation" ? String(key) : "not_applicable", initial_entry: bucket === "navigation" && key !== "not_applicable" });
    }
    const selectedTotal = trafficFilter === "all" ? count(Object.values(traffic).reduce((sum, n) => sum + n, 0)) : traffic[trafficFilter];
    if (selectedVersion1 === undefined || selectedVersion1 > selectedTotal || selectedVersion1 > (coverage.observed?.version1Count ?? 0)
        || count(selected.reduce((sum, row) => sum + Number(row.count), 0)) > selectedTotal) return invalid();
    return usageModel(selected, coverage, plan, dashboardSelection({ range: plan.range, traffic: trafficFilter }), { traffic, selectedVersion1 });
}

export function reportingV2Model(request: ReportingV2Request, result: unknown, now: Date, monitoring: MonitoringEvidence | null = null): ReportingV2Response {
    const plan = rangePlan(request.range, now), tuple = array(result, 4);
    if (tuple.length !== 4) return invalid();
    const coverageRows = array(tuple[3], 1);
    const coverage = measurementCoverageFromRow(plan, coverageRows[0] ?? null);
    const usage = reportingUsage(tuple[0], coverage, plan, request.trafficFilter);
    const { tool, workflow } = usage.lifecycle;
    const totals: ReportingTotals = {
        navigationCount: usage.count.navigation, initialNavigationCount: usage.count.entries, toolOpenCount: tool.opens, workflowOpenCount: workflow.opens,
        toolInteractionCount: tool.interactions, workflowInteractionCount: workflow.interactions, toolExecutionAttemptCount: tool.attempts,
        toolExecutionSuccessCount: tool.successes, toolExecutionFailureCount: tool.failures, toolCalculationReadyCount: tool.calculations,
        toolCopyCount: tool.copies, toolDownloadRequestCount: tool.downloads, workflowExecutionAttemptCount: workflow.attempts,
        workflowExecutionSuccessCount: workflow.successes, workflowExecutionFailureCount: workflow.failures, workflowCopyCount: workflow.copies,
        workflowDownloadRequestCount: workflow.downloads, legacyToolExecutionCount: tool.legacy,
    };
    const ranked = <T extends { identity: string | null }>(items: T[], size: number, total: number, score: (item: T) => number): RankList<T> => ({
        entries: items.sort((a, b) => score(b) - score(a) || (a.identity ?? "\uffff").localeCompare(b.identity ?? "\uffff")).slice(0, size),
        limit: size, omitted: Math.max(0, total - size),
    });
    const subjects = (kind: "tool" | "workflow", limit: number) => {
        const entries = usage.observedSubject.filter(subject => subject.type === kind)
            .map(subject => ({ identity: subject.id === "unknown" ? null : subject.id, lifecycle: subject.metric }));
        return ranked(entries, limit, entries.length, subject => typeof subject.lifecycle.opens === "number" ? subject.lifecycle.opens : 0);
    };
    const routes = (rows: typeof usage.route, total: number) => ranked(rows.map(row => ({ identity: row.name === "Unknown route" ? null : row.name, count: row.count })), TOP_LIMIT, total, row => row.count);
    return validateReportingV2({ schemaVersion: 2, operation: "observability_report", range: plan.range, start: plan.start, end: plan.end, timezone: "UTC",
        source: plan.source === "raw" ? "raw" : "daily_and_current_raw", trafficFilter: request.trafficFilter, semantics, totals,
        traffic: { ...usage.traffic, all: usage.observed }, acquisition: usage.acquisitionCount,
        rankings: { tools: subjects("tool", TOP_LIMIT), workflows: subjects("workflow", workflowLimit),
            navigationRoutes: routes(usage.route, usage.routeCount), initialEntryRoutes: routes(usage.entryRoute, usage.entryRouteCount) },
        dataQuality: { ...coverage, observedAt: plan.end, legacyStatus: legacyStatus(coverage) }, vital: reportingVitals(tuple[1], plan),
        health: assessReportingHealth(monitoring?.observedAt ?? plan.end, tuple[2] === null ? null : reportingDatabaseEvidence(tuple[2]), monitoring),
        independentAnalytics: { vercel: externalSummary(unavailableVercel(now, "disabled", false)), searchConsole: searchSummary },
        limitations: { definitions: limitation, unavailableMetrics: totalKeys.filter(key => totals[key] === null) },
    });
}
