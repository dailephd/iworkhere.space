import "server-only";
import { neon } from "@neondatabase/serverless";
import { measurementCoverageFromRow, type DashboardData, type MeasurementCoverage } from "./model";
import { dashboardQuery } from "./query";
import type { RangePlan } from "./range";
import { assessReportingHealth, type DatabaseEvidence, type MonitoringEvidence, type ReportingHealth } from "./reportingHealth";
import { monitoringFromRow, monitoringQuery } from "./reportingMonitoringQuery";
import { reportingDatabaseEvidence } from "./reportingModel";
import { reportingQuery } from "./reportingQuery";
import type { MeasurementRow } from "./usageModel";

export interface DashboardSnapshot extends DashboardData {
    measurement: MeasurementRow[];
    coverage: MeasurementCoverage;
    health: ReportingHealth;
    monitoring: MonitoringEvidence | null;
}

export class DashboardUnavailable extends Error {
    constructor(public readonly category: "configuration" | "database") {
        super(category === "configuration" ? "Dashboard database configuration is required." : "Dashboard data is temporarily unavailable.");
    }
}

export async function loadDashboard(plan: RangePlan): Promise<DashboardSnapshot> {
    const url = process.env.OBSERVABILITY_DASHBOARD_DATABASE_URL;
    if (!url) throw new DashboardUnavailable("configuration");
    try {
        const query = dashboardQuery(plan);
        const monitor = monitoringQuery(new Date(plan.end));
        let monitoring: MonitoringEvidence | null = null;
        try {
            const monitoringReader = neon(url, { fetchOptions: { signal: AbortSignal.timeout(5_000) } });
            const rows = await monitoringReader.query(monitor.text, monitor.parameter);
            monitoring = monitoringFromRow(rows[0], new Date(plan.end));
        } catch { /* The application snapshot remains useful when independent evidence is unavailable. */ }
        const observedAt = monitoring?.observedAt ?? plan.end;
        const audit = reportingQuery(plan, observedAt).evidence;
        const sql = neon(url, { fetchOptions: { signal: AbortSignal.timeout(15_000) } });
        const [, activity, vital, failure, freshness, diagnostic, measurement, coverage, health] = await sql.transaction([
            sql.query("SELECT set_config('statement_timeout', $1, true)", ["15000"]),
            ...[query.activity, query.vital, query.failure, query.freshness, query.diagnostic,
                query.measurement, query.measurementCoverage, audit].map(q => sql.query(q.text, q.parameter)),
        ], {
            readOnly: true,
            isolationLevel: "RepeatableRead",
        });
        let databaseEvidence: DatabaseEvidence | null = null;
        try { databaseEvidence = reportingDatabaseEvidence(health); }
        catch { /* An invalid audit row cannot establish positive health. */ }
        return { activity: activity as DashboardData["activity"], vital: vital as DashboardData["vital"],
            failure: failure as DashboardData["failure"], freshness: freshness[0] as DashboardData["freshness"],
            diagnostic: diagnostic as DashboardData["diagnostic"], measurement: measurement as MeasurementRow[],
            coverage: measurementCoverageFromRow(plan, coverage[0] ?? null),
            health: assessReportingHealth(observedAt, databaseEvidence, monitoring), monitoring };
    } catch {
        throw new DashboardUnavailable("database");
    }
}
