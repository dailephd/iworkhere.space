import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { buildRateSnapshot } from "./currencyRates";
import { createCurrencyRateCache } from "./currencyRates.cache.server";
import { parseEcbDailyXml, type RateAcquisitionResult } from "./currencyRates.ecb.server";

const NO_RATES = { ok: false, code: "rates-unavailable" };
const FAIL = { ok: false, code: "provider-unreachable" } as const;
const F01 = "f01-valid-ecb-daily-2026-12-14.xml";

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(yes => { resolve = yes; });
    return { promise, resolve };
}

function fixture(name: string, acquired: string, rateDate?: string): RateAcquisitionResult {
    const xml = parseEcbDailyXml(readFileSync("test/fixtures/currency-rates/" + name));
    if (!xml.ok) throw new Error(xml.code);
    const validated = buildRateSnapshot({ ...xml.document, rateDate: rateDate ?? xml.document.rateDate }, Date.parse(acquired));
    if (!validated.ok) throw new Error(validated.code);
    return validated;
}

function harness(at = "2026-12-15T12:00:00Z") {
    let now = Date.parse(at);
    const acquire = vi.fn<() => Promise<RateAcquisitionResult>>();
    const cache = createCurrencyRateCache({ acquire, nowMs: () => now });
    return { acquire, get: cache.get, clock: (time: string) => { now = Date.parse(time); } };
}

it("E-T11-01 E-T11-02 E-T11-03 E-T11-04 E-T11-05 E-T12-01 uses completion time then the exact one-hour boundary", async () => {
    const h = harness("2026-12-15T11:50:00Z");
    const first = deferred<RateAcquisitionResult>();
    const original = fixture(F01, "2026-12-15T12:00:00Z");
    h.acquire.mockReturnValueOnce(first.promise).mockResolvedValue(original);
    const settled = vi.fn();
    const cold = h.get().then(settled);
    await Promise.resolve();
    expect(h.acquire).toHaveBeenCalledOnce();
    expect(settled).not.toHaveBeenCalled();
    h.clock("2026-12-15T12:00:00Z");
    first.resolve(original);
    await cold;
    expect(settled).toHaveBeenCalledWith({ ...original, freshness: {
        status: "latest-expected", expectedRateDate: "2026-12-14", missedPublicationCount: 0,
    } });
    for (const time of ["2026-12-15T12:10:00Z", "2026-12-15T12:59:59.999Z"]) {
        h.clock(time);
        expect(await h.get()).toMatchObject(original);
        expect(h.acquire).toHaveBeenCalledOnce();
    }
    h.clock("2026-12-15T13:00:00Z");
    expect(await h.get()).toMatchObject(original);
    expect(h.acquire).toHaveBeenCalledTimes(2);
});

it("E-T11-06 E-T11-07 applies the due instant then checks an awaiting publication only every five minutes", async () => {
    const h = harness("2026-12-15T15:55:00Z");
    h.acquire.mockResolvedValue(fixture(F01, "2026-12-15T15:55:00Z"));
    await h.get();
    h.clock("2026-12-15T15:59:59.999Z");
    expect(await h.get()).toMatchObject({ ok: true, freshness: { status: "latest-expected" } });
    expect(h.acquire).toHaveBeenCalledOnce();
    h.clock("2026-12-15T16:00:00Z");
    expect(await h.get()).toMatchObject({ ok: true, freshness: { status: "awaiting-update" } });
    expect(h.acquire).toHaveBeenCalledTimes(2);
    h.clock("2026-12-15T16:04:59.999Z");
    await h.get();
    expect(h.acquire).toHaveBeenCalledTimes(2);
    h.clock("2026-12-15T16:05:00Z");
    await h.get();
    expect(h.acquire).toHaveBeenCalledTimes(3);
});

it("E-T11-08 E-T11-09 E-T11-10 E-T12-06 retains warm rates during backoff and admits one retry at equality", async () => {
    const h = harness("2026-12-15T15:55:00Z");
    const original = fixture(F01, "2026-12-15T15:55:00Z");
    const revised = fixture(F01, "2026-12-15T16:01:00Z", "2026-12-15");
    h.acquire.mockResolvedValueOnce(original).mockResolvedValueOnce(FAIL).mockResolvedValueOnce(revised);
    await h.get();
    h.clock("2026-12-15T16:00:00Z");
    expect(await h.get()).toMatchObject({ ...original, freshness: { status: "awaiting-update" } });
    h.clock("2026-12-15T16:00:59.999Z");
    expect(await h.get()).toMatchObject(original);
    expect(h.acquire).toHaveBeenCalledTimes(2);
    h.clock("2026-12-15T16:01:00Z");
    for (const result of await Promise.all([h.get(), h.get()])) expect(result).toMatchObject(revised);
    expect(h.acquire).toHaveBeenCalledTimes(3);
});

it.each(["resolved failure", "thrown failure"])("E-T11-11 cold %s yields the unavailable union through backoff", async mode => {
    const h = harness();
    if (mode === "resolved failure") h.acquire.mockResolvedValue(FAIL);
    else h.acquire.mockRejectedValue(new Error("private diagnosis"));
    expect(await h.get()).toEqual(NO_RATES);
    expect(await h.get()).toEqual(NO_RATES);
    expect(h.acquire).toHaveBeenCalledOnce();
});

it.each([
    ["E-T11-12 identical", F01],
    ["E-T11-12 older", "f13-older-date.xml"],
    ["E-T11-13 failure", null],
] as const)("%s denies expired rates even after refreshing", async (_id, incoming) => {
    const h = harness();
    const original = fixture(F01, "2026-12-15T12:00:00Z");
    h.acquire.mockResolvedValueOnce(original).mockResolvedValueOnce(incoming ? fixture(incoming, "2026-12-18T16:00:00Z") : FAIL);
    expect(await h.get()).toMatchObject(original);
    h.clock("2026-12-18T16:00:00Z");
    expect(await h.get()).toEqual(NO_RATES);
    expect(h.acquire).toHaveBeenCalledTimes(2);
    expect(() => expect(original).toEqual(NO_RATES)).toThrow();
});

it("E-T11-14 isolates state and acquisitions between two server instances", async () => {
    const a = harness(), b = harness();
    a.acquire.mockResolvedValue(fixture(F01, "2026-12-15T12:00:00Z"));
    b.acquire.mockResolvedValue(FAIL);
    expect(await a.get()).toMatchObject({ ok: true });
    expect(await b.get()).toEqual(NO_RATES);
    expect(await a.get()).toMatchObject({ ok: true });
    expect(a.acquire).toHaveBeenCalledOnce();
    expect(b.acquire).toHaveBeenCalledOnce();
});

it("E-T12-02 E-T12-03 collapses 25 concurrent calls including a late join into one acquisition", async () => {
    const h = harness();
    const provider = deferred<RateAcquisitionResult>();
    const original = fixture(F01, "2026-12-15T12:00:00Z");
    h.acquire.mockReturnValue(provider.promise);
    const first = Array.from({ length: 24 }, () => h.get());
    await Promise.resolve();
    expect(h.acquire).toHaveBeenCalledOnce();
    provider.resolve(original);
    const last = h.get();
    const replies = await Promise.all([...first, last]);
    expect(replies).toHaveLength(25);
    for (const reply of replies) expect(reply).toMatchObject(original);
    expect(await h.get()).toMatchObject(original);
    expect(h.acquire).toHaveBeenCalledOnce();
    const unguarded = vi.fn().mockResolvedValue(original);
    await Promise.all(Array.from({ length: 25 }, () => unguarded()));
    expect(() => expect(unguarded).toHaveBeenCalledOnce()).toThrow();
});

it.each([true, false])("E-T12-04 shares failure for 25 concurrent requests with warm=%s", async warm => {
    const at = warm ? "2026-12-15T15:55:00Z" : "2026-12-15T16:00:00Z";
    const h = harness(at);
    const original = fixture(F01, at);
    if (warm) {
        h.acquire.mockResolvedValueOnce(original);
        await h.get();
        h.clock("2026-12-15T16:00:00Z");
    }
    const provider = deferred<RateAcquisitionResult>();
    h.acquire.mockReturnValue(provider.promise);
    const group = Array.from({ length: 25 }, () => h.get());
    await Promise.resolve();
    provider.resolve(FAIL);
    for (const result of await Promise.all(group)) {
        if (warm) expect(result).toMatchObject({ ...original, freshness: { status: "awaiting-update" } });
        else expect(result).toEqual(NO_RATES);
    }
    await h.get();
    expect(h.acquire).toHaveBeenCalledTimes(warm ? 2 : 1);
});

it("E-T12-05 E-T12-07 rechecks waiting responses at completion and leaves early stale hits alone", async () => {
    const h = harness("2026-12-18T15:54:59Z");
    h.acquire.mockResolvedValueOnce(fixture(F01, "2026-12-18T15:54:59Z"));
    await h.get();
    h.clock("2026-12-18T15:59:58.999Z");
    for (const result of await Promise.all([h.get(), h.get()])) expect(result).toMatchObject({ ok: true, freshness: { status: "stale" } });
    expect(h.acquire).toHaveBeenCalledOnce();
    h.clock("2026-12-18T15:59:59Z");
    const pending = deferred<RateAcquisitionResult>();
    h.acquire.mockReturnValueOnce(pending.promise);
    const waiting = [h.get(), h.get()];
    h.clock("2026-12-18T16:00:00Z");
    pending.resolve(fixture(F01, "2026-12-18T16:00:00Z"));
    expect(await Promise.all(waiting)).toEqual([NO_RATES, NO_RATES]);
    h.clock("2026-12-18T16:05:00Z");
    h.acquire.mockResolvedValueOnce(fixture(F01, "2026-12-18T16:05:00Z", "2026-12-18"));
    expect(await h.get()).toMatchObject({ ok: true, snapshot: { rateDate: "2026-12-18" } });
    expect(h.acquire).toHaveBeenCalledTimes(3);
});

it("E-T13-01 E-T13-02 E-T13-03 E-T13-04 E-T13-06 applies numeric/date identity and keeps successful checkedAt separate", async () => {
    const h = harness();
    const revised = fixture("f13-revised-usd.xml", "2026-12-15T13:00:00Z");
    const representation = fixture("f13-representation-only.xml", "2026-12-15T14:00:00Z");
    h.acquire.mockResolvedValueOnce(fixture(F01, "2026-12-15T12:00:00Z"))
        .mockResolvedValueOnce(revised).mockResolvedValueOnce(representation)
        .mockResolvedValueOnce(fixture("f13-older-date.xml", "2026-12-15T15:00:00Z"))
        .mockResolvedValueOnce(fixture(F01, "2026-12-15T16:00:00Z", "2026-12-15"))
        .mockResolvedValueOnce(fixture(F01, "2026-12-15T17:00:00Z", "2026-12-15"));
    await h.get();
    h.clock("2026-12-15T13:00:00Z");
    expect(await h.get()).toMatchObject({ ok: true, snapshot: { rates: { USD: "1.0755" }, retrievedAt: "2026-12-15T13:00:00.000Z" } });
    h.clock("2026-12-15T14:00:00Z");
    const retained = await h.get();
    expect(retained).toMatchObject({ ok: true, snapshot: { rates: { USD: "1.0755", ISK: "136.80" }, retrievedAt: "2026-12-15T13:00:00.000Z" } });
    expect(() => expect(representation).toMatchObject(retained)).toThrow();
    h.clock("2026-12-15T14:59:59.999Z");
    expect(await h.get()).toEqual(retained);
    expect(h.acquire).toHaveBeenCalledTimes(3);
    h.clock("2026-12-15T15:00:00Z");
    expect(await h.get()).toEqual(retained);
    h.clock("2026-12-15T16:00:00Z");
    expect(await h.get()).toMatchObject({ ok: true, snapshot: { rateDate: "2026-12-15", retrievedAt: "2026-12-15T16:00:00.000Z" } });
    h.clock("2026-12-15T17:00:00Z");
    const next = await h.get();
    expect(next).toMatchObject({ ok: true, snapshot: { rateDate: "2026-12-15", retrievedAt: "2026-12-15T16:00:00.000Z" } });
    h.clock("2026-12-15T17:59:59.999Z");
    expect(await h.get()).toEqual(next);
    expect(h.acquire).toHaveBeenCalledTimes(6);
});

it.each(["future", "invalid rate"])("E-T13-05 refuses malformed %s candidates and keeps the valid identity", async mode => {
    const h = harness();
    const original = fixture(F01, "2026-12-15T12:00:00Z");
    if (!original.ok) throw new Error("Invalid independent input");
    const candidate = mode === "future" ? { ...original.snapshot, rateDate: "2026-12-16" }
        : { ...original.snapshot, rates: { EUR: "1", USD: "NaN" } };
    h.acquire.mockResolvedValueOnce(original).mockResolvedValueOnce({ ok: true, snapshot: candidate });
    await h.get();
    h.clock("2026-12-15T13:00:00Z");
    expect(await h.get()).toMatchObject(original);
    expect(await h.get()).toMatchObject(original);
    expect(h.acquire).toHaveBeenCalledTimes(2);
});
