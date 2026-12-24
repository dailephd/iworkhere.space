import "server-only";
import { neon, neonConfig } from "@neondatabase/serverless";
import { loadReporting, loadReportingV2, type ReportingReader } from "../../../dashboard/src/lib/reportingDatabase.server";
import type { ReportingResponse } from "../../../dashboard/src/lib/reportingModel";
import { reportingQuerySet } from "../../../dashboard/src/lib/reportingQuery";
import { reportingRequestVariant, withReportingVercel, type ReportingV2Response } from "../../../dashboard/src/lib/reportingV2";
import { loadVercelAnalytics } from "../../../dashboard/src/lib/vercelAnalytics.server";
import { unavailableVercel } from "../../../dashboard/src/lib/externalAnalytics";
import { rangePlan } from "../../../dashboard/src/lib/range";
import { boundedBytes, ServiceUnavailable } from "./response";
import { readMonitoring } from "./monitoring.server";

// Module-wide immutable transport policy, never per-request mutable credentials.
// Applies only to this independently installed service's Neon driver instance.
neonConfig.fetchFunction = async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const response = await fetch(input, { ...init, redirect: "error", cache: "no-store" });
    const bytes = await boundedBytes(response, 131072);
    return new Response(bytes, { status: response.status, headers: response.headers });
};
export function reportingReader(url: string, requestValue: unknown, now: Date, healthAt: string = now.toISOString()): ReportingReader {
    const request = reportingRequestVariant(requestValue);
    const approved = reportingQuerySet(request, rangePlan(request.range, now), healthAt);
    return {
        async transaction(queries, option) {
            if (queries.length !== approved.length || !option.readOnly || option.isolationLevel !== "RepeatableRead" || option.statementTimeoutMs !== 15000 || option.maximumResultBytes !== 131072) throw new ServiceUnavailable("database");
            if (queries.some((query, index) => query.text !== approved[index].text || JSON.stringify(query.parameter) !== JSON.stringify(approved[index].parameter))) throw new ServiceUnavailable("database");
            const sql = neon(url, { fetchOptions: { signal: option.signal } });
            const result = await sql.transaction([
                sql.query("SELECT set_config('statement_timeout', $1, true) AS timeout", [String(option.statementTimeoutMs)]),
                ...queries.map(query => sql.query(query.text, query.parameter)),
            ], { readOnly: true, isolationLevel: "RepeatableRead", fetchOptions: { signal: option.signal } });
            if (!Array.isArray(result) || result.length !== approved.length + 1) throw new ServiceUnavailable("invalid_result");
            // Result byte bound is enforced by streamed fetch before driver JSON decoding.
            return result.slice(1);
        },
    };
}
export async function observe(requestValue: unknown): Promise<ReportingResponse | ReportingV2Response> {
    const request = reportingRequestVariant(requestValue);
    const url = process.env.REPORTING_DATABASE_URL;
    if (!url) throw new ServiceUnavailable("configuration");
    try {
        const parsed = new URL(url);
        if (!["postgres:", "postgresql:"].includes(parsed.protocol) || parsed.username !== "observability_reporting") throw new ServiceUnavailable("configuration");
        const now = new Date();
        const monitoring = await readMonitoring(url, now);
        const reader = reportingReader(url, request, now, monitoring?.observedAt ?? now.toISOString());
        if (request.schemaVersion === 1) return await loadReporting(request, reader, now, monitoring);
        const report = await loadReportingV2(request, reader, now, monitoring);
        const observedAt = new Date();
        try { return withReportingVercel(report, await loadVercelAnalytics(observedAt, fetch, false)); }
        catch { return withReportingVercel(report, unavailableVercel(observedAt, "provider_error", false)); }
    } catch { throw new ServiceUnavailable("database"); }
}
