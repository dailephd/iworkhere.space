import "server-only";
import { unavailableVercel, vercelLimitations, UTC_DAY_MS, type ExternalReason, type ProviderInterval,
    type VercelAnalyticsSnapshot, type VercelDailyRow, type VercelReferrerRow } from "./externalAnalytics";

const ENDPOINT = "https://api.vercel.com/v1/query/web-analytics/visits/";
const FILTER = "environment eq 'production'";
const MAX_BYTES = 128 * 1024;
const DEADLINE = 5_000;
type Dimension = "day" | "referrerHostname";

class ProviderFailure extends Error {
    constructor(readonly reason: ExternalReason) { super(reason); }
}

function invalid(): never { throw new ProviderFailure("invalid_response"); }

function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)
        || Object.keys(value).some(key => !keys.includes(key))) return invalid();
    return value as Record<string, unknown>;
}

function counter(value: unknown): number {
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) return invalid();
    return value;
}

async function boundedJson(response: Response): Promise<unknown> {
    if (!response.body || Number(response.headers.get("content-length")) > MAX_BYTES) return invalid();
    const stream = response.body.getReader();
    const buffer = new Uint8Array(MAX_BYTES);
    let bytes = 0;
    try {
        while (true) {
            const part = await stream.read();
            if (part.done) break;
            if (bytes + part.value.length > MAX_BYTES) {
                void stream.cancel().catch(() => {});
                return invalid();
            }
            buffer.set(part.value, bytes);
            bytes += part.value.length;
        }
        try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, bytes))); }
        catch { return invalid(); }
    } finally {
        stream.releaseLock();
    }
}

function verifyInterval(query: Record<string, unknown>, interval: ProviderInterval): void {
    const nextDay = new Date(Date.parse(interval.until) + UTC_DAY_MS).toISOString();
    if (query.since !== interval.since && query.since !== interval.since + "T00:00:00.000Z") {
        throw new ProviderFailure("unsupported_interval");
    }
    if (query.until !== interval.until && query.until !== interval.until + "T23:59:59.999Z" && query.until !== nextDay) {
        throw new ProviderFailure("unsupported_interval");
    }
    if (query.filter !== undefined && query.filter !== FILTER) return invalid();
}

function returnedCount(value: unknown, interval: ProviderInterval): Pick<VercelAnalyticsSnapshot, "visitors" | "pageViews"> {
    const envelope = record(value, ["version", "query", "data"]);
    if (envelope.version !== 1) return invalid();
    verifyInterval(record(envelope.query, ["since", "until", "filter"]), interval);
    const row = record(envelope.data, ["visitors", "pageviews"]);
    return { visitors: counter(row.visitors), pageViews: counter(row.pageviews) };
}

function returnedRows(value: unknown, interval: ProviderInterval, dimension: Dimension): unknown[] {
    const envelope = record(value, ["version", "query", "data"]);
    const query = record(envelope.query, ["since", "until", "groupBy", "filter", "limit"]);
    verifyInterval(query, interval);
    if (query.groupBy !== undefined && (!Array.isArray(query.groupBy) || query.groupBy.length !== 1
        || query.groupBy[0] !== dimension)) return invalid();
    if (query.limit !== undefined && query.limit !== (dimension === "day" ? 8 : 10)) return invalid();
    if (envelope.version !== 1 || !Array.isArray(envelope.data) || envelope.data.length > (dimension === "day" ? 7 : 11)) return invalid();
    return envelope.data;
}

function dailyRows(rows: unknown[], interval: ProviderInterval): VercelDailyRow[] {
    const seen = new Set<string>();
    return rows.map(value => {
        const row = record(value, ["timestamp", "visitors", "pageviews"]);
        if (typeof row.timestamp !== "string" || !/^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/.test(row.timestamp)
            || !Number.isFinite(Date.parse(row.timestamp)) || new Date(row.timestamp).toISOString() !== row.timestamp) return invalid();
        const date = row.timestamp.slice(0, 10);
        if (date < interval.since || date > interval.until || seen.has(date)) return invalid();
        seen.add(date);
        return { date, visitors: counter(row.visitors), pageViews: counter(row.pageviews) };
    }).sort((a, b) => a.date.localeCompare(b.date));
}

function referrerRows(rows: unknown[]): VercelReferrerRow[] {
    const seen = new Set<string>();
    let ordinary = 0;
    return rows.map(value => {
        const row = record(value, ["referrerHostname", "visitors", "pageviews"]);
        const input = row.referrerHostname;
        const hostname = input === null || input === "" ? "Unreported" : input;
        if (typeof hostname !== "string") return invalid();
        if (hostname !== "Others" && hostname !== "Unreported") {
            if (hostname.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(hostname)
                || /(?:\.localhost|\.local|\.lan|\.internal|\.home\.arpa)$/i.test(hostname)) return invalid();
        }
        const key = hostname.toLowerCase();
        if (seen.has(key) || (hostname !== "Others" && ++ordinary > 10)) return invalid();
        seen.add(key);
        return { hostname, visitors: counter(row.visitors), pageViews: counter(row.pageviews) };
    });
}

function failureReason(error: unknown): ExternalReason {
    return error instanceof ProviderFailure ? error.reason : "provider_error";
}

export async function loadVercelAnalytics(now: Date, send: typeof fetch = fetch, includeReferrers = true): Promise<VercelAnalyticsSnapshot> {
    const fallback = unavailableVercel(now, "disabled", includeReferrers);
    if (process.env.OBSERVABILITY_VERCEL_ANALYTICS_ENABLED !== "true") return fallback;
    const token = process.env.OBSERVABILITY_VERCEL_ANALYTICS_TOKEN;
    const project = process.env.OBSERVABILITY_VERCEL_ANALYTICS_PROJECT_ID;
    const team = process.env.OBSERVABILITY_VERCEL_ANALYTICS_TEAM_ID;
    if (!token || token.length > 4096 || !/^[!-~]+$/.test(token) || !project || !/^prj_[a-zA-Z0-9]{1,80}$/.test(project)
        || (team !== undefined && !/^team_[a-zA-Z0-9]{1,80}$/.test(team))) {
        return { ...fallback, reason: "configuration_missing" };
    }

    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function query(dimension?: Dimension): Promise<unknown> {
        const url = new URL(ENDPOINT + (dimension ? "aggregate" : "count"));
        url.search = new URLSearchParams({
            projectId: project!, ...(team ? { teamId: team } : {}),
            since: fallback.since + "T00:00:00Z", until: fallback.until + "T23:59:59.999Z",
            ...(dimension ? { by: dimension, limit: dimension === "day" ? "8" : "10" } : {}), filter: FILTER,
        }).toString();
        const response = await send(url, {
            method: "GET", headers: { Authorization: "Bearer " + token, Accept: "application/json" },
            redirect: "error", cache: "no-store", signal: controller.signal,
        });
        if (response.redirected) return invalid();
        if (!response.ok) {
            void response.body?.cancel().catch(() => {});
            throw new ProviderFailure(response.status === 401 ? "unauthorized" : response.status === 403 ? "forbidden"
                : response.status === 429 ? "rate_limited" : "provider_error");
        }
        return boundedJson(response);
    }

    // Keep a valid partial result even if the other request reaches the shared deadline.
    const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => { reject(new ProviderFailure("timeout")); controller.abort(); }, DEADLINE);
    });
    try {
        const [interval, daily, referrers] = await Promise.allSettled([
            Promise.race([query().then(value => returnedCount(value, fallback)), deadline]),
            Promise.race([query("day").then(value => dailyRows(returnedRows(value, fallback, "day"), fallback)), deadline]),
            includeReferrers ? Promise.race([query("referrerHostname").then(value => referrerRows(returnedRows(value, fallback, "referrerHostname"))), deadline]) : null,
        ]);
        const count = interval.status === "fulfilled" ? interval.value : null;
        const trend = daily.status === "fulfilled" ? daily.value : null;
        const referrer = referrers.status === "fulfilled" ? referrers.value : null;
        const rejected = [interval, daily, referrers].find(result => result.status === "rejected");
        const reason = rejected?.status === "rejected" ? failureReason(rejected.reason) : "metric_unavailable";
        if (!count && !trend?.length && !referrer?.length) return { ...fallback, reason };
        const sum = trend?.length === 7 ? trend.reduce((total, row) => total + row.pageViews, 0) : null;
        const visitors = count?.visitors ?? null;
        const pageViews = count?.pageViews ?? (sum !== null && Number.isSafeInteger(sum) ? sum : null);
        const complete = count !== null && trend?.length === 7 && (!includeReferrers || referrer !== null);
        return {
            ...fallback, status: complete ? "AVAILABLE" : "PARTIAL", dailyTrend: trend, referrers: referrer,
            visitors, pageViews, reason: complete ? null : reason,
            limitations: vercelLimitations(visitors, pageViews, includeReferrers),
        };
    } finally {
        clearTimeout(timer);
        controller.abort();
    }
}
