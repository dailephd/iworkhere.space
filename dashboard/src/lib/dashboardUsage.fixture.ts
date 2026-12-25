import type { DashboardData } from "./model";
import { fixtureRepository } from "../test/fixtureRepository";
import type { RangePlan } from "./range";
import type { MeasurementRow } from "./usageModel";
import { unavailableVercel, type VercelAnalyticsSnapshot } from "./externalAnalytics";

export function dashboardUsageFixture(plan: RangePlan) {
    const row = (value: Partial<MeasurementRow>): MeasurementRow => ({
        bin: plan.today, pathname: "/tool/image-resizer", tool_id: "image-resizer", workflow_id: null,
        measurement_version: 2, traffic_class: "external_candidate", acquisition_category: "not_applicable",
        initial_entry: false, measurement: "open", count: 1, referrer_host: "", subject_type: "tool", ...value,
    });
    const measurement = [
        row({ measurement: "navigation", pathname: "/", tool_id: null, subject_type: null,
            initial_entry: true, acquisition_category: "search_referral", referrer_host: "www.google.com", count: 3 }),
        row({ measurement: "navigation", tool_id: null, subject_type: null, count: 2 }),
        row({ count: 4 }), row({ measurement: "interaction", count: 2 }), row({ measurement: "attempt", count: 2 }),
        row({ measurement: "success", count: 1 }), row({ measurement: "failure", count: 1 }), row({ measurement: "download_request" }),
        row({ traffic_class: "owner", count: 5 }), row({ traffic_class: "development", count: 2 }),
        row({ traffic_class: "known_automated", count: 6 }),
        row({ measurement_version: 1, measurement: "legacy_execution", traffic_class: "unknown", tool_id: null, count: 7 }),
        row({ measurement: "open", tool_id: null, workflow_id: "prepare-image-for-upload", subject_type: "workflow", count: 3 }),
    ];
    const coverage = {
        version1_count: "7", version2_count: "32", oldest_v2_raw_receipt: plan.today, newest_v2_raw_receipt: plan.today,
        oldest_v2_rollup_day: null, newest_v2_rollup_day: null, missing_completed_days: "1", mismatched_completed_days: "0",
        pending_grace_days: "1", marked_days: "9", fully_retained_from: plan.start, range_exceeds_raw_retention: false,
    };
    const database: DashboardData = fixtureRepository(plan);
    const external = unavailableVercel(new Date(plan.end), "disabled");
    const provider: VercelAnalyticsSnapshot = {
        ...external, status: "PARTIAL", pageViews: 13,
        dailyTrend: Array.from({ length: 7 }, (_, index) => ({
            date: new Date(Date.parse(external.since) + index * 86_400_000).toISOString().slice(0, 10),
            visitors: index === 0 ? 1 : 2, pageViews: index === 0 ? 1 : 2,
        })),
        referrers: [{ hostname: "example.org", pageViews: 2, visitors: 1 }], reason: "metric_unavailable",
    };
    return { database, measurement, coverage, provider };
}
