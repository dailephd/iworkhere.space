import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";

const XML = readFileSync("test/fixtures/currency-rates/f01-valid-ecb-daily-2026-12-14.xml", "utf8");
const UTC = Date.parse("2026-12-15T12:11:30Z");

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.resetModules();
});

it("E-T12-08 composes one server-only acquisition for 25 facade callers and exposes only the safe wire contract", async () => {
    vi.resetModules();
    vi.spyOn(Date, "now").mockReturnValue(UTC);
    let release!: (response: Response) => void;
    const pending = new Promise<Response>(resolve => { release = resolve; });
    const fetch = vi.fn<typeof globalThis.fetch>().mockReturnValue(pending);
    vi.stubGlobal("fetch", fetch);
    const { getCurrencyRates } = await import("./currencyRates.server");
    const responses = Array.from({ length: 25 }, () => getCurrencyRates());
    await Promise.resolve();
    expect(fetch).toHaveBeenCalledOnce();
    release(new Response(XML, { headers: { "Content-Type": "application/xml" } }));
    const expected = {
        ok: true, snapshot: { source: "ECB", base: "EUR", rateDate: "2026-12-14", retrievedAt: "2026-12-15T12:11:30.000Z",
            rates: expect.objectContaining({ EUR: "1", USD: "1.0754" }) },
        freshness: { status: "latest-expected", missedPublicationCount: 0, expectedRateDate: "2026-12-14" },
    };
    for (const response of await Promise.all(responses)) expect(response).toEqual(expected);
    expect(await getCurrencyRates()).toEqual(expected);
    expect(fetch).toHaveBeenCalledExactlyOnceWith("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml", {
        method: "GET", cache: "no-store", redirect: "error", signal: expect.any(AbortSignal), headers: { Accept: "application/xml, text/xml" },
    });
});

it("E-T12-09 an isolated facade instance fails cold while the old instance keeps its lawful cache", async () => {
    vi.resetModules();
    vi.spyOn(Date, "now").mockReturnValue(UTC);
    const fetch = vi.fn<typeof globalThis.fetch>()
        .mockResolvedValueOnce(new Response(XML, { headers: { "Content-Type": "application/xml" } }))
        .mockRejectedValueOnce(new Error("private provider failure"));
    vi.stubGlobal("fetch", fetch);
    const first = await import("./currencyRates.server");
    expect(await first.getCurrencyRates()).toMatchObject({ ok: true });
    vi.resetModules();
    const second = await import("./currencyRates.server");
    expect(await second.getCurrencyRates()).toEqual({ ok: false, code: "rates-unavailable" });
    expect(await first.getCurrencyRates()).toMatchObject({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(2);
});
