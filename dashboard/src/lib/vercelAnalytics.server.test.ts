import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { providerInterval, UTC_DAY_MS } from "./externalAnalytics";
import { loadVercelAnalytics } from "./vercelAnalytics.server";

const now = new Date("2026-12-19T11:00:00Z");
const interval = { since: "2026-12-12T00:00:00.000Z", until: "2026-12-19T00:00:00.000Z" };
const days = Array.from({ length: 7 }, (_, i) => ({
    timestamp: new Date(Date.parse(interval.since) + i * UTC_DAY_MS).toISOString(), visitors: i, pageviews: i,
}));
const response = (data: unknown[], extra = {}) => Response.json({ version: 1, query: interval, data, ...extra });
const countResponse = (data: unknown = { visitors: 12, pageviews: 21 }, query: unknown = interval) => Response.json({ version: 1, query, data });
const invalidCountInterval = () => countResponse(undefined, { ...interval, since: "2026-01-01" });

beforeEach(() => {
    vi.stubEnv("OBSERVABILITY_VERCEL_ANALYTICS_ENABLED", "true");
    vi.stubEnv("OBSERVABILITY_VERCEL_ANALYTICS_PROJECT_ID", "prj_fixture");
    vi.stubEnv("OBSERVABILITY_VERCEL_ANALYTICS_TEAM_ID", "team_fixture");
    vi.stubEnv("OBSERVABILITY_VERCEL_ANALYTICS_TOKEN", "synthetic-credential");
});
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("private Vercel aggregate reader", () => {
    it("uses seven completed UTC days across a month and year boundary", () => {
        expect(providerInterval(now)).toMatchObject({ since: "2026-12-12", until: "2026-12-18", timezone: "UTC" });
        expect(providerInterval(new Date("2027-01-02T00:00:00Z"))).toMatchObject({ since: "2026-12-26", until: "2027-01-01" });
    });

    it("uses the fixed interval count and keeps daily visitor counts separate", async () => {
        const send = vi.fn<typeof fetch>().mockResolvedValueOnce(countResponse()).mockResolvedValueOnce(response(days))
            .mockResolvedValueOnce(response([{ referrerHostname: "example.org", visitors: 3, pageviews: 5 }]));
        const data = await loadVercelAnalytics(now, send);
        expect(data).toMatchObject({ status: "AVAILABLE", visitors: 12, pageViews: 21, sessions: null, reason: null,
            referrers: [{ hostname: "example.org", visitors: 3, pageViews: 5 }] });
        expect(data.limitations).toContain("sessions_unavailable");
        expect(data.limitations).not.toContain("interval_visitors_unavailable");
        expect(data.dailyTrend).toHaveLength(7);
        expect(JSON.stringify(data)).not.toContain("synthetic-credential");
        expect(send).toHaveBeenCalledTimes(3);
        expect(send.mock.calls.map(args => (args[0] as URL).pathname)).toEqual([
            "/v1/query/web-analytics/visits/count", "/v1/query/web-analytics/visits/aggregate", "/v1/query/web-analytics/visits/aggregate",
        ]);
        expect(send.mock.calls.map(args => (args[0] as URL).searchParams.get("by"))).toEqual([null, "day", "referrerHostname"]);
        expect(send.mock.calls.map(args => (args[0] as URL).searchParams.get("limit"))).toEqual([null, "8", "10"]);
        for (const [url, init] of send.mock.calls) {
            expect(url).toBeInstanceOf(URL);
            expect((url as URL).origin).toBe("https://api.vercel.com");
            expect(Object.fromEntries((url as URL).searchParams)).toMatchObject({
                since: "2026-12-12T00:00:00Z", until: "2026-12-18T23:59:59.999Z",
                filter: "environment eq 'production'", projectId: "prj_fixture", teamId: "team_fixture",
            });
            expect(init).toMatchObject({ method: "GET", redirect: "error", cache: "no-store",
                headers: { Authorization: "Bearer synthetic-credential" } });
        }
        expect(send.mock.calls.every(([, init]) => init?.signal === send.mock.calls[0][1]?.signal)).toBe(true);
    });

    it("omits the referrer operation when the consumer requests interval and daily aggregates only", async () => {
        const send = vi.fn<typeof fetch>().mockResolvedValueOnce(countResponse({ visitors: 0, pageviews: 0 }))
            .mockResolvedValueOnce(response(days.map(row => ({ ...row, visitors: 0, pageviews: 0 }))));
        expect(await loadVercelAnalytics(now, send, false)).toMatchObject({ status: "AVAILABLE", reason: null, visitors: 0, pageViews: 0, referrers: null });
        expect(send).toHaveBeenCalledTimes(2);
    });

    it("withholds all numeric values without explicit enablement and valid settings", async () => {
        const send = vi.fn<typeof fetch>();
        vi.stubEnv("OBSERVABILITY_VERCEL_ANALYTICS_ENABLED", "TRUE");
        expect(await loadVercelAnalytics(now, send)).toMatchObject({ status: "UNAVAILABLE", pageViews: null, reason: "disabled" });
        vi.stubEnv("OBSERVABILITY_VERCEL_ANALYTICS_ENABLED", "true");
        vi.stubEnv("OBSERVABILITY_VERCEL_ANALYTICS_TOKEN", "");
        expect(await loadVercelAnalytics(now, send)).toMatchObject({ pageViews: null, reason: "configuration_missing" });
        expect(send).not.toHaveBeenCalled();
    });

    it.each([[401, "unauthorized"], [403, "forbidden"], [429, "rate_limited"], [503, "provider_error"]] as const)(
        "maps HTTP %i to a fixed reason without retry or exposure", async (code, reason) => {
            const send = vi.fn<typeof fetch>(async () => new Response("secret downstream detail", { status: code }));
            const data = await loadVercelAnalytics(now, send);
            expect(data).toMatchObject({ status: "UNAVAILABLE", reason, visitors: null, pageViews: null });
            expect(JSON.stringify(data)).not.toContain("secret");
            expect(send).toHaveBeenCalledTimes(3);
        });

    it("preserves a complete observed zero while a rejected referrer payload stays unavailable", async () => {
        const send = vi.fn<typeof fetch>().mockResolvedValueOnce(countResponse({ visitors: 0, pageviews: 0 }))
            .mockResolvedValueOnce(response(days.map(row => ({ ...row, pageviews: 0 }))))
            .mockResolvedValueOnce(response([{ referrerHostname: "https://private.example/path", visitors: 1, pageviews: 2 }]));
        expect(await loadVercelAnalytics(now, send)).toMatchObject({ status: "PARTIAL", pageViews: 0, referrers: null, reason: "invalid_response" });
    });

    it("keeps a sparse daily trend without treating missing buckets as zero", async () => {
        const send = vi.fn<typeof fetch>().mockResolvedValueOnce(invalidCountInterval())
            .mockResolvedValueOnce(response(days.slice(0, 2))).mockResolvedValueOnce(response([]));
        expect(await loadVercelAnalytics(now, send)).toMatchObject({ pageViews: null, dailyTrend: days.slice(0, 2).map(r => ({
            date: r.timestamp.slice(0, 10), visitors: r.visitors, pageViews: r.pageviews,
        })) });
    });

    it.each([
        [invalidCountInterval, "unsupported_interval"],
        [() => countResponse({ visitors: 12, pageviews: 21, visitorId: "private" }), "invalid_response"],
        [() => countResponse({ visitors: 12, pageviews: 21 }, { ...interval, requestPath: "/private" }), "invalid_response"],
        [() => countResponse({ visitors: Number.MAX_SAFE_INTEGER + 1, pageviews: 21 }), "invalid_response"],
        [() => countResponse(undefined, { ...interval, until: "2026-12-19T00:00:00.001Z" }), "unsupported_interval"],
    ] as const)("keeps interval visitors unavailable after rejecting an unverified count", async (make, reason) => {
        const send = vi.fn<typeof fetch>().mockResolvedValueOnce(make()).mockResolvedValueOnce(response(days));
        const snapshot = await loadVercelAnalytics(now, send, false);
        expect(snapshot).toMatchObject({ status: "PARTIAL", reason, visitors: null, pageViews: 21, sessions: null });
        expect(snapshot.limitations).toContain("interval_visitors_unavailable");
        expect(snapshot.dailyTrend).toHaveLength(7);
        expect(JSON.stringify(snapshot)).not.toContain("private");
    });

    it.each([
        [() => response([{ ...days[0], visitorId: "private" }]), "invalid_response"],
        [() => response([days[0], days[0]]), "invalid_response"],
        [() => response(days, { query: { ...interval, until: "2026-12-20" } }), "unsupported_interval"],
        [() => new Response(" ".repeat(128 * 1024 + 1)), "invalid_response"],
        [() => Object.defineProperty(response(days), "redirected", { value: true }), "invalid_response"],
    ] as const)("rejects invalid daily groups while keeping the verified count", async (make, reason) => {
        const send = vi.fn<typeof fetch>().mockResolvedValueOnce(countResponse()).mockImplementationOnce(async () => make());
        expect(await loadVercelAnalytics(now, send, false)).toMatchObject({ status: "PARTIAL", reason, visitors: 12, pageViews: 21, dailyTrend: null });
    });

    it("uses one five-second deadline and returns a completed partial read", async () => {
        vi.useFakeTimers();
        const send = vi.fn<typeof fetch>().mockResolvedValueOnce(countResponse()).mockResolvedValueOnce(response(days))
            .mockImplementationOnce(() => new Promise(() => {}));
        const result = loadVercelAnalytics(now, send);
        await vi.advanceTimersByTimeAsync(5000);
        expect(await result).toMatchObject({ status: "PARTIAL", reason: "timeout", pageViews: 21, referrers: null });
        expect(send.mock.calls.every(([, init]) => init?.signal?.aborted)).toBe(true);
    });
});
