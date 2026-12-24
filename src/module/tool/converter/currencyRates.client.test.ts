import { afterEach, expect, it, vi } from "vitest";
import { validateCurrencyRatesResponse } from "./currencyRates";
import { fetchCurrencyRates } from "./currencyRates.client";

const NOW = Date.parse("2026-12-15T12:11:30Z");
const SNAPSHOT = {
    source: "ECB", base: "EUR", rateDate: "2026-12-14", retrievedAt: "2026-12-15T12:11:30Z",
    rates: { EUR: "1", USD: "1.0754" },
};
const WIRE = { ok: true, snapshot: SNAPSHOT, freshness: { status: "latest-expected", expectedRateDate: "2026-12-14", missedPublicationCount: 0 } };
const UNAVAILABLE = { ok: false, code: "rates-unavailable" };

function response(body: unknown = WIRE, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
}

function setup() {
    let now = NOW;
    const controller = new AbortController();
    const fetch = vi.fn<typeof globalThis.fetch>();
    const run = (signal = controller.signal) => fetchCurrencyRates(signal, { fetch, nowMs: () => now });
    return { controller, fetch, run, time: (instant: string) => { now = Date.parse(instant); } };
}

function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(yes => { resolve = yes; });
    return { promise, resolve };
}

afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
});

it("E-T14-01 uses the exact same-origin request with no amount, pair, credentials or body", async () => {
    const h = setup();
    const ready = response();
    h.fetch.mockResolvedValue(ready);
    expect(await h.run()).toEqual(WIRE);
    expect(h.fetch).toHaveBeenCalledExactlyOnceWith("/api/currency-rates", {
        method: "GET", redirect: "error", credentials: "omit", cache: "no-store",
        headers: { Accept: "application/json" }, signal: expect.any(AbortSignal),
    });
    expect(ready.body?.locked).toBe(false);
});

it("acquires rates with the global receiver when the default browser transport is used", async () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async function (this: unknown) {
        if (this !== globalThis) throw new TypeError("Illegal invocation");
        return response();
    });
    expect(await fetchCurrencyRates(new AbortController().signal)).toEqual(WIRE);
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/currency-rates", {
        method: "GET", redirect: "error", credentials: "omit", cache: "no-store",
        headers: { Accept: "application/json" }, signal: expect.any(AbortSignal),
    });
});

it.each([
    ["E-T14-02", () => response(UNAVAILABLE, 503), "rates-unavailable"],
    ["E-T14-03", () => response({ ...WIRE, providerFailure: "private" }), "invalid-response"],
    ["E-T14-05", () => new Response('{"ok":', { headers: { "Content-Type": "application/json" } }), "invalid-response"],
    ["E-T14-07", () => response(WIRE, 503), "invalid-response"],
    ["E-T14-17", () => response({ ...WIRE, freshness: { ...WIRE.freshness, missedPublicationCount: 2 } }), "invalid-response"],
    ["E-T14-17 inconsistent date", () => response({ ...WIRE, freshness: { ...WIRE.freshness, expectedRateDate: "2026-12-11", status: "stale", missedPublicationCount: 2 } }), "invalid-response"],
] as const)("%s validates the exact transport and wire envelope", async (_id, answer, code) => {
    const h = setup();
    h.fetch.mockResolvedValue(answer());
    expect(await h.run()).toEqual({ ok: false, code });
});

it("E-T14-03 rejects a forged direct packet with inherited or accessor-backed rates", () => {
    const inherited = Object.assign(Object.create({ USD: "1.0754" }), { EUR: "1" });
    expect(validateCurrencyRatesResponse({ ...WIRE, snapshot: { ...SNAPSHOT, rates: inherited } }, NOW)).toBeNull();
    const getter = vi.fn(() => WIRE.snapshot);
    expect(validateCurrencyRatesResponse(Object.defineProperty({ ...WIRE }, "snapshot", { get: getter }), NOW)).toBeNull();
    expect(getter).not.toHaveBeenCalled();
});

it("E-S06 accepts a genuinely early publication and rejects an unrelated earlier expected date", async () => {
    const h = setup();
    const early = { ...WIRE, snapshot: { ...SNAPSHOT, rateDate: "2026-12-15" } };
    h.fetch.mockResolvedValueOnce(response(early)).mockResolvedValueOnce(response({
        ...early, freshness: { ...early.freshness, expectedRateDate: "2026-12-11" },
    }));
    expect(await h.run()).toEqual(early);
    expect(await h.run()).toEqual({ ok: false, code: "invalid-response" });
});

it.each([
    ["E-T14-04 404", 404, { "Content-Type": "application/json" }, "request-failed"],
    ["E-T14-04 502", 502, { "Content-Type": "application/json" }, "request-failed"],
    ["E-T14-06 wrong type", 200, { "Content-Type": "text/html" }, "invalid-response"],
    ["E-T14-06 absent type", 200, {}, "invalid-response"],
] as const)("%s cancels an unread unauthorized response body", async (_id, status, headers, code) => {
    const h = setup();
    const cancel = vi.fn();
    const stream = new ReadableStream({ cancel });
    h.fetch.mockResolvedValue(new Response(stream, { status, headers }));
    expect(await h.run()).toEqual({ ok: false, code });
    expect(cancel).toHaveBeenCalledOnce();
    expect(stream.locked).toBe(false);
});

it("E-T14-08 enforces the streamed 16 KiB cap even with a false declared length", async () => {
    const h = setup();
    const cancel = vi.fn();
    const pull = vi.fn((stream: ReadableStreamDefaultController<Uint8Array>) => {
        stream.enqueue(new Uint8Array(pull.mock.calls.length === 1 ? 16_384 : 1));
    });
    const body = new ReadableStream({ pull, cancel }, { highWaterMark: 0 });
    h.fetch.mockResolvedValue(new Response(body, { headers: { "Content-Type": "application/json", "Content-Length": "1" } }));
    expect(await h.run()).toEqual({ ok: false, code: "invalid-response" });
    expect(pull).toHaveBeenCalledTimes(2);
    expect(cancel).toHaveBeenCalledOnce();
    expect(body.locked).toBe(false);
});

it("E-T14-09 rejects a pre-cancelled request before allocating a timer or listener", async () => {
    vi.useFakeTimers();
    const h = setup();
    const add = vi.spyOn(h.controller.signal, "addEventListener");
    h.controller.abort();
    expect(await h.run()).toEqual({ ok: false, code: "cancelled" });
    expect(h.fetch).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
});

it("E-T14-10 E-T14-13 aborts before headers and prevents a late response displacing a later request", async () => {
    const h = setup();
    const old = deferred<Response>();
    const removed = vi.spyOn(h.controller.signal, "removeEventListener");
    h.fetch.mockReturnValueOnce(old.promise).mockResolvedValueOnce(response());
    const settled = vi.fn();
    const first = h.run().then(settled);
    h.controller.abort();
    await first;
    expect(settled).toHaveBeenCalledExactlyOnceWith({ ok: false, code: "cancelled" });
    expect(h.fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(removed).toHaveBeenCalledExactlyOnceWith("abort", expect.any(Function));
    expect(await h.run(new AbortController().signal)).toEqual(WIRE);
    const cancel = vi.fn();
    old.resolve(new Response(new ReadableStream({ cancel }), { headers: { "Content-Type": "application/json" } }));
    await old.promise;
    expect(cancel).toHaveBeenCalledOnce();
    expect(settled).toHaveBeenCalledOnce();
});

it("E-T14-11 cancels an acquired stalled reader and removes its external signal link", async () => {
    const h = setup();
    const cancel = vi.fn();
    const body = new ReadableStream({ cancel });
    h.fetch.mockResolvedValue(new Response(body, { headers: { "Content-Type": "application/json" } }));
    const removed = vi.spyOn(h.controller.signal, "removeEventListener");
    const work = h.run();
    await Promise.resolve();
    expect(body.locked).toBe(true);
    h.controller.abort();
    expect(await work).toEqual({ ok: false, code: "cancelled" });
    expect(removed).toHaveBeenCalledOnce();
    expect(cancel).toHaveBeenCalledOnce();
    expect(body.locked).toBe(false);
});

it.each(["headers", "body"])("E-T14-12 applies the 10000 ms watchdog to both transport stages, including %s", async phase => {
    vi.useFakeTimers();
    const h = setup();
    const late = deferred<Response>();
    const cancel = vi.fn();
    const response = new Response(new ReadableStream({ cancel }), { headers: { "Content-Type": "application/json" } });
    if (phase === "headers") h.fetch.mockReturnValue(late.promise);
    else h.fetch.mockResolvedValue(response);
    const settled = vi.fn();
    const work = h.run().then(settled);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await work;
    expect(settled).toHaveBeenCalledExactlyOnceWith({ ok: false, code: "timeout" });
    expect(h.fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
    late.resolve(response);
    await vi.advanceTimersByTimeAsync(0);
    expect(cancel).toHaveBeenCalledOnce();
    expect(response.body?.locked).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
});

it("E-T14-14 E-T14-15 isolates two requests and clears old listeners and watchdogs before subsequent abort", async () => {
    vi.useFakeTimers();
    const h = setup();
    const observed = vi.spyOn(h.controller.signal, "removeEventListener");
    h.fetch.mockResolvedValueOnce(response(UNAVAILABLE, 503)).mockResolvedValueOnce(response());
    const settlements = vi.fn();
    await h.run().then(settlements);
    await h.run(new AbortController().signal).then(settlements);
    expect(settlements.mock.calls).toEqual([[UNAVAILABLE], [WIRE]]);
    expect(observed).toHaveBeenCalledOnce();
    h.controller.abort();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(settlements).toHaveBeenCalledTimes(2);
    for (const request of h.fetch.mock.calls) expect(request[1]?.signal?.aborted).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
});

it.each([
    ["E-T14-16", "2026-12-18T16:00:00Z", UNAVAILABLE],
    ["E-T14-18", "2026-12-15T16:00:00Z", {
        ok: true, snapshot: SNAPSHOT, freshness: { status: "awaiting-update", expectedRateDate: "2026-12-15", missedPublicationCount: 1 },
    }],
] as const)("%s classifies against completion time without equating wire and local freshness", async (_id, clock, expected) => {
    const h = setup();
    const pending = deferred<Response>();
    h.fetch.mockReturnValue(pending.promise);
    const work = h.run();
    h.time(clock);
    pending.resolve(response());
    expect(await work).toEqual(expected);
});
