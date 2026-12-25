import "server-only";
import type { Query } from "./query";
import { array, invalid, ReportingUnavailable } from "./reportingContract";
import { reportingModel, reportingRequest, type ReportingResponse } from "./reportingModel";
import type { MonitoringEvidence } from "./reportingHealth";
import { reportingQuerySet } from "./reportingQuery";
import { reportingRequestVariant, reportingV2Model, type ReportingRequestVariant, type ReportingV2Response } from "./reportingV2";
import { rangePlan } from "./range";

export interface ReportingReadOption {
    readOnly: true;
    isolationLevel: "RepeatableRead";
    statementTimeoutMs: 15000;
    maximumResultBytes: 131072;
    signal: AbortSignal;
}
/** Trusted server adapter only. Must honor cancellation, server-side statement
 * timeout and intermediate byte bound, and return the approved results atomically.
 * B2 supplies a separate least-privilege connection; never the dashboard reader. */
export interface ReportingReader {
    transaction(query: readonly Query[], option: ReportingReadOption): Promise<unknown>;
}
export async function loadReporting(requestValue: unknown, reader: ReportingReader, now: Date, monitoring: MonitoringEvidence | null = null): Promise<ReportingResponse> {
    const request = reportingRequest(requestValue);
    const tuple = await reportingSnapshot(request, reader, now, monitoring);
    return reportingModel(request, { activity: tuple[0], vital: tuple[1], evidence: tuple[2] }, now, monitoring);
}

export async function loadReportingV2(requestValue: unknown, reader: ReportingReader, now: Date, monitoring: MonitoringEvidence | null = null): Promise<ReportingV2Response> {
    const request = reportingRequestVariant(requestValue);
    if (request.schemaVersion !== 2) throw new ReportingUnavailable("invalid_request");
    return reportingV2Model(request, await reportingSnapshot(request, reader, now, monitoring), now, monitoring);
}

async function reportingSnapshot(request: ReportingRequestVariant, reader: ReportingReader, now: Date, monitoring: MonitoringEvidence | null) {
    const plan = rangePlan(request.range, now), queries = reportingQuerySet(request, plan, monitoring?.observedAt ?? plan.end);
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => { controller.abort(); reject(new ReportingUnavailable("timeout")); }, 15_000);
        });
        const result = await Promise.race([reader.transaction(queries, {
            readOnly: true, isolationLevel: "RepeatableRead", statementTimeoutMs: 15000, maximumResultBytes: 131072, signal: controller.signal,
        }), timeout]);
        // Validate tuple without serializing arbitrary error/driver objects.
        const tuple = array(result, queries.length); if (tuple.length !== queries.length) return invalid();
        return tuple;
    } catch (error) {
        if (error instanceof ReportingUnavailable) throw error;
        throw new ReportingUnavailable("database");
    } finally { clearTimeout(timer); controller.abort(); }
}
