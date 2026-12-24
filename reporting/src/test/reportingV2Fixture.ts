import { reportingFixture, reportingNow } from "../../../dashboard/src/test/reportingFixture";
import { reportingV2Model, withReportingVercel } from "../../../dashboard/src/lib/reportingV2";
import { providerInterval, unavailableVercel } from "../../../dashboard/src/lib/externalAnalytics";
import identity from "../../../dashboard/src/lib/reportingIdentity.json";
import catalog from "../../../dashboard/src/lib/dashboardCatalog.json";

export function maximumV2() {
    const amount = 9_999_999_999_999;
    const metrics = ["open", "interaction", "attempt", "success", "failure", "calculation_ready", "clipboard_success", "download_request"];
    const tool = [...identity.tool.map(item => item.id), null].flatMap(id => metrics.map(metric => ({ row: ["tool", id, metric, String(amount)] })));
    const workflow = catalog.filter(item => item.type === "workflow").flatMap(item => metrics.filter(metric => metric !== "calculation_ready")
        .map(metric => ({ row: ["workflow", item.id, metric, String(amount)] })));
    const routes = [...identity.route, null].flatMap(id => ["search_referral", "external_referral", "internal_referral", "no_referrer", "unknown", "not_applicable"]
        .map(category => ({ row: ["navigation", id, category, String(amount)] })));
    const count = (tool.length + workflow.length + routes.length) * amount;
    const raw = [{ row: ["traffic", "external_candidate", null, String(count)] }, { row: ["legacy", null, null, "0"] }, ...tool, ...workflow, ...routes];
    const fixture = reportingFixture();
    const summary = reportingV2Model({ schemaVersion: 2, range: "24h", trafficFilter: "all" }, [raw, fixture.vital, fixture.evidence, [{
        version1_count: "0", version2_count: String(count), oldest_v2_raw_receipt: "2026-10-01T01:00:00.000Z", newest_v2_raw_receipt: "2026-10-01T11:00:00.000Z",
        oldest_v2_rollup_day: "2026-09-30", newest_v2_rollup_day: "2026-09-30", fully_retained_from: "2026-07-04T00:00:00.000Z",
        missing_completed_days: "0", mismatched_completed_days: "0", pending_grace_days: "0", marked_days: "1", range_exceeds_raw_retention: false,
    }]], reportingNow, {
        observedAt: reportingNow.toISOString(), coverage: "partial", runtimeLogs: "partial", attempted: 30, accepted: 0, failed: 30, unresolved: 0, cron: "failed",
        detail: { windowStart: "2026-09-30T12:00:00.000Z", windowEnd: reportingNow.toISOString(), retainedFrom: "2026-09-26T12:00:00.000Z",
            lastCollectedAt: "2026-10-01T11:59:00.000Z", missingIntervalCount: 2, failedCollectionCount: 2, maximumDeliverySeconds: 300 },
    });
    return withReportingVercel(summary, { ...unavailableVercel(reportingNow, "disabled", false), ...providerInterval(reportingNow),
        status: "AVAILABLE", visitors: Number.MAX_SAFE_INTEGER, pageViews: Number.MAX_SAFE_INTEGER, reason: null });
}
