import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dynamic, GET, maxDuration, runtime } from "./route";
import { getCurrencyRates } from "@/module/tool/converter/currencyRates.server";

vi.mock("@/module/tool/converter/currencyRates.server", () => ({ getCurrencyRates: vi.fn() }));

const service = vi.mocked(getCurrencyRates);
const url = "https://iworkhere.space/api/currency-rates";
const snapshot = {
    source: "ECB", base: "EUR", rateDate: "2026-12-14",
    retrievedAt: "2026-12-14T17:04:00.000Z", rates: { EUR: "1", USD: "1.1729" },
} as const;

async function expectWire(response: Response, status: number, body: object) {
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cdn-cache-control")).toBeNull();
    expect(response.headers.get("vercel-cdn-cache-control")).toBeNull();
    expect(await response.json()).toEqual(body);
}

describe("currency snapshot route", () => {
    beforeEach(() => service.mockReset());
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it("uses the Node dynamic contract and a 30 second route budget", () => {
        expect({ runtime, dynamic, maxDuration }).toEqual({ runtime: "nodejs", dynamic: "force-dynamic", maxDuration: 30 });
    });

    it.each([
        { status: "latest-expected", expectedRateDate: "2026-12-14", missedPublicationCount: 0 },
        { status: "awaiting-update", expectedRateDate: "2026-12-15", missedPublicationCount: 1 },
        { status: "stale", expectedRateDate: "2026-12-16", missedPublicationCount: 2 },
        { status: "stale", expectedRateDate: "2026-12-17", missedPublicationCount: 3 },
    ] as const)("passes through the frozen $status envelope with $missedPublicationCount missed publications", async freshness => {
        const result = { ok: true, snapshot, freshness } as const;
        service.mockResolvedValue(result);
        const request = new Request(url, { headers: { "X-Input-Canary": "private-amount", "If-None-Match": '"previous"' } });
        await expectWire(await GET(request), 200, result);
        expect(service.mock.calls).toEqual([[]]);
    });

    it.each(["?amount=642&from=USD&to=EUR", "?unsupported=", "?unsupported=private", "?a=1&a=2", "?=private"])(
        "rejects parameters without invoking the rates service or echoing values (%s)", async query => {
            await expectWire(await GET(new Request(url + query)), 400, { ok: false, code: "invalid-request" });
            expect(service).not.toHaveBeenCalled();
        },
    );

    it("maps rate unavailability and an unexpected exception to the same safe response", async () => {
        const result = { ok: false, code: "rates-unavailable" } as const;
        service.mockResolvedValueOnce(result);
        service.mockRejectedValueOnce(new Error("private provider diagnostics"));
        service.mockImplementationOnce(() => { throw new Error("private synchronous diagnostics"); });
        for (let i = 0; i < 3; i++) await expectWire(await GET(new Request(url)), 503, result);
    });

    it("keeps framework-delegated HEAD from acquiring rates", async () => {
        const response = await GET(new Request(url, { method: "HEAD" }));
        expect(response.status).toBe(405);
        expect(response.headers.get("allow")).toBe("GET");
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(await response.text()).toBe("");
        expect(service).not.toHaveBeenCalled();
    });

    it("composes the real facade with the fixed no-store ECB request under an isolated transport", async () => {
        vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-15T12:11:30Z"));
        const xml = readFileSync("test/fixtures/currency-rates/f01-valid-ecb-daily-2026-12-14.xml", "utf8");
        const fetch = vi.fn().mockResolvedValue(new Response(xml, { headers: { "Content-Type": "application/xml" } }));
        vi.stubGlobal("fetch", fetch);
        const facade = await vi.importActual<typeof import("@/module/tool/converter/currencyRates.server")>("@/module/tool/converter/currencyRates.server");
        service.mockImplementation(facade.getCurrencyRates);

        const rejected = await GET(new Request(url + "?pair=private"));
        expect(rejected.status).toBe(400);
        expect(fetch).not.toHaveBeenCalled();
        const response = await GET(new Request(url, { headers: { Authorization: "opaque-browser-canary" } }));
        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toBe("no-store");
        expect(await response.json()).toMatchObject({
            ok: true,
            snapshot: { source: "ECB", base: "EUR", rateDate: "2026-12-14", rates: { EUR: "1", USD: "1.0754" } },
            freshness: { status: "latest-expected", expectedRateDate: "2026-12-14", missedPublicationCount: 0 },
        });
        expect(fetch).toHaveBeenCalledExactlyOnceWith("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml", {
            method: "GET", cache: "no-store", redirect: "error", signal: expect.any(AbortSignal),
            headers: { Accept: "application/xml, text/xml" },
        });
    });
});
