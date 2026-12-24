export type ExternalStatus = "AVAILABLE" | "PARTIAL" | "UNAVAILABLE";
export type ExternalReason = "disabled" | "configuration_missing" | "unauthorized" | "forbidden" | "rate_limited"
    | "provider_error" | "timeout" | "invalid_response" | "unsupported_interval" | "metric_unavailable";

const providerLimitations = ["provider_defined_visitors", "application_traffic_filter_not_applied",
    "historic_owner_exclusion_unverified", "provider_freshness_unverified", "sessions_unavailable"] as const;
type ExternalLimitation = typeof providerLimitations[number] | "interval_visitors_unavailable"
    | "interval_page_views_unavailable" | "referrer_coverage_partial";

export interface ProviderInterval {
    observedAt: string;
    since: string;
    until: string;
    timezone: "UTC";
}

export interface VercelDailyRow { date: string; visitors: number; pageViews: number }
export interface VercelReferrerRow { hostname: string; visitors: number; pageViews: number }

export interface VercelAnalyticsSnapshot extends ProviderInterval {
    source: "vercel_web_analytics";
    status: ExternalStatus;
    environment: "production";
    visitors: number | null;
    pageViews: number | null;
    sessions: null;
    dailyTrend: VercelDailyRow[] | null;
    referrers: VercelReferrerRow[] | null;
    limitations: readonly ExternalLimitation[];
    reason: ExternalReason | null;
}

export interface SearchConsoleSnapshot {
    source: "google_search_console";
    status: "UNAVAILABLE";
    clicks: null;
    impressions: null;
    ctr: null;
    averagePosition: null;
    reason: "property_access_unverified";
}

export const searchConsoleUnavailable: SearchConsoleSnapshot = {
    source: "google_search_console", status: "UNAVAILABLE", clicks: null, impressions: null, ctr: null,
    averagePosition: null, reason: "property_access_unverified",
};

export const UTC_DAY_MS = 86_400_000;

export function providerInterval(now: Date): ProviderInterval {
    const observedAt = now.toISOString();
    const midnight = Date.parse(observedAt.slice(0, 10) + "T00:00:00.000Z");
    return {
        observedAt,
        since: new Date(midnight - 7 * UTC_DAY_MS).toISOString().slice(0, 10),
        until: new Date(midnight - UTC_DAY_MS).toISOString().slice(0, 10),
        timezone: "UTC",
    };
}

export function vercelLimitations(visitors: number | null, pageViews: number | null, includeReferrers: boolean): ExternalLimitation[] {
    const result: ExternalLimitation[] = [...providerLimitations];
    if (visitors === null) result.push("interval_visitors_unavailable");
    if (pageViews === null) result.push("interval_page_views_unavailable");
    if (includeReferrers) result.push("referrer_coverage_partial");
    return result;
}

export function unavailableVercel(now: Date, reason: ExternalReason, includeReferrers = true): VercelAnalyticsSnapshot {
    return {
        ...providerInterval(now), source: "vercel_web_analytics", status: "UNAVAILABLE", environment: "production",
        visitors: null, pageViews: null, sessions: null, dailyTrend: null, referrers: null, reason,
        limitations: vercelLimitations(null, null, includeReferrers),
    };
}
