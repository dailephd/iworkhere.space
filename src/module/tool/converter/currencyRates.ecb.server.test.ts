import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { buildRateSnapshot } from "./currencyRates";
import { acquireEcbSnapshot, parseEcbDailyXml } from "./currencyRates.ecb.server";

const FOLDER = "test/fixtures/currency-rates/";
const DAILY = readFileSync(FOLDER + "f01-valid-ecb-daily-2026-12-14.xml");
const COMPACT = readFileSync(FOLDER + "f02-valid-compact-double-quoted.xml").toString();
const NOW = Date.parse("2026-12-15T12:11:30Z");
const LIMIT = 16_384;
const BODY = [
    ["USD", "1.0754"], ["JPY", "174.07"], ["CZK", "24.515"], ["DKK", "7.4754"], ["GBP", "0.83538"], ["HUF", "368.15"],
    ["PLN", "4.4663"], ["RON", "5.3487"], ["SEK", "11.2915"], ["CHF", "0.9306"], ["ISK", "136.80"], ["NOK", "10.7695"],
    ["TRY", "55.0944"], ["AUD", "1.6583"], ["BRL", "6.2002"], ["CAD", "1.5507"], ["CNY", "7.1966"], ["HKD", "8.4236"],
    ["IDR", "19806.18"], ["ILS", "3.5726"], ["INR", "99.1450"], ["KRW", "1425.31"], ["MXN", "21.4352"], ["MYR", "4.4887"],
    ["NZD", "2.0043"], ["PHP", "68.947"], ["SGD", "1.3968"], ["THB", "36.628"], ["ZAR", "18.8983"],
].map(([currency, rate]) => ({ currency, rate }));
const EXPECTED = { ok: true, document: { rateDate: "2026-12-14", entry: BODY } };

function padded(size: number): Buffer {
    return Buffer.concat([DAILY, Buffer.alloc(size - DAILY.byteLength, 32)]);
}

function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}

function xmlResponse(body: BodyInit | null, init?: ResponseInit): Response {
    return new Response(body, { status: 200, headers: { "Content-Type": "application/xml" }, ...init });
}

function run(fetch: typeof globalThis.fetch) {
    return acquireEcbSnapshot({ fetch, nowMs: () => NOW });
}

afterEach(() => vi.useRealTimers());

it.each([
    ["E-T01-01", DAILY],
    ["E-T01-02", Buffer.from(COMPACT)],
    ["E-T01-03", Buffer.from(DAILY.toString().replace(/>\s*</g, ">\t <"))],
    ["E-T01-04", Buffer.from(COMPACT.replace(/></g, ">\r\n<").replace('currency="USD"', "currency='USD'"))],
    ["E-T01-05", Buffer.from(DAILY.toString().replace(/^<\?xml[^?]+\?>/, "<?xml version='1.0' encoding=\"UTF-8\"?>"))],
    ["E-T01-06", Buffer.from(DAILY.toString().replace(/^<\?xml[^?]+\?>/, ""))],
    ["E-T01-07", Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), DAILY])],
    ["E-T01-08", padded(LIMIT)],
    ["E-S01 explicit empty", Buffer.from(COMPACT.replace('rate="1.0754"/>', 'rate="1.0754">\r\n </Cube>'))],
] as const)("%s recognizes the independent ordered literal quote oracle", (_id, input) => {
    expect(parseEcbDailyXml(input)).toEqual(EXPECTED);
});

it.each([
    ["E-T02-01", "truncated.xml", "xml-malformed"],
    ["E-T02-02", "empty.xml", "xml-malformed"],
    ["E-T02-03", "billion-laughs.xml", "xml-forbidden-construct"],
    ["E-T02-04", "external-entity.xml", "xml-forbidden-construct"],
    ["E-T02-05", "external-dtd.xml", "xml-forbidden-construct"],
    ["E-T02-06", "comment.xml", "xml-forbidden-construct"],
    ["E-T02-07", "cdata.xml", "xml-forbidden-construct"],
    ["E-T02-08", "processing-instruction.xml", "xml-forbidden-construct"],
    ["E-T02-09", "character-reference.xml", "xml-forbidden-construct"],
    ["E-T02-10", "wrong-root.xml", "xml-unexpected-structure"],
    ["E-T02-11", "wrong-namespace.xml", "xml-unexpected-structure"],
    ["E-T02-12", "wrong-sender.xml", "xml-unexpected-structure"],
    ["E-T02-13", "two-dated-cubes.xml", "xml-unexpected-structure"],
    ["E-T02-14", "extra-attribute.xml", "xml-unexpected-structure"],
    ["E-T02-15", "duplicate-attribute.xml", "xml-malformed"],
    ["E-T02-16", "unclosed-quote.xml", "xml-malformed"],
    ["E-T02-19", "deep-nesting.xml", "xml-malformed"],
    ["E-T02-20", "oversized-padding.xml", "xml-too-large"],
    ["E-T02-21", "not-utf8.bin", "xml-not-utf8"],
    ["E-T02-22", "utf16le.bin", "xml-not-utf8"],
    ["E-T02-23", "ecb-404-html.bin", "xml-too-large"],
    ["E-T02-24", "ecb-hist-90d.xml", "xml-too-large"],
    ["E-T02-25", "whitespace-redos-probe.xml", "xml-malformed"],
])("%s rejects the archived malformed fixture without exposing diagnostics", (_id, name, code) => {
    expect(parseEcbDailyXml(readFileSync(FOLDER + "f09-" + name))).toEqual({ ok: false, code });
});

it.each([
    ["E-T02-17", "invalid-date.xml"],
    ["E-T02-18", "future-date.xml"],
])("%s distinguishes syntactically valid XML from an unacceptable publication date", (_id, name) => {
    const parsed = parseEcbDailyXml(readFileSync(FOLDER + "f09-" + name));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(buildRateSnapshot(parsed.document, NOW)).toEqual({ ok: false, code: "snapshot-rate-date" });
});

const noDeclaration = COMPACT.replace(/^<\?xml[^?]+\?>/, "");
const firstQuote = '<Cube currency="USD" rate="1.0754"/>';
const tags = COMPACT.replace(/<Cube currency=.+(?=<\/Cube><\/Cube>)/, firstQuote.repeat(123));

it.each([
    ["E-T02-26", Buffer.from(COMPACT.replace('version="1.0"', 'version="1.1"')), "xml-forbidden-construct"],
    ["E-T02-27", Buffer.from(COMPACT.replace("?>", ' standalone="yes"?>')), "xml-forbidden-construct"],
    ["E-T02-28", Buffer.from(COMPACT.replace("</gesmes:Envelope>", "<Unexpected/></gesmes:Envelope>")), "xml-unexpected-structure"],
    ["E-T02-29", Buffer.from(noDeclaration + noDeclaration), "xml-malformed"],
    ["E-T02-30", Buffer.from(COMPACT.replace("</Cube></gesmes:Envelope>", "</Other></gesmes:Envelope>")), "xml-malformed"],
    ["E-T02-31", Buffer.from(COMPACT + "x"), "xml-malformed"],
    ["E-T02-32", Buffer.from(tags), "xml-malformed"],
    ["E-T02-33", padded(LIMIT + 1), "xml-too-large"],
    ["E-S01 double BOM", Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf, 0xef, 0xbb, 0xbf]), DAILY]), "xml-malformed"],
    ["E-S01 interior BOM", Buffer.from(COMPACT + "\uFEFF"), "xml-malformed"],
    ["E-S01 non XML space", Buffer.from(COMPACT + "\u00a0"), "xml-malformed"],
    ["E-S01 control", Buffer.from(COMPACT.replace("Reference", "Reference\u000B")), "xml-malformed"],
])("%s refuses constructed malformed boundary cases", (_id, bytes, code) => {
    if (_id === "E-T02-32") expect(bytes.toString().match(/<(?![/?])[^>]+>/g)).toHaveLength(129);
    expect(parseEcbDailyXml(bytes)).toEqual({ ok: false, code });
});

it.each([
    ["E-T07-01", "application/xml", DAILY.toString(), {}],
    ["E-T07-02", "text/xml; charset=utf-8", DAILY.toString(), {}],
    ["E-T07-10", "application/xml", padded(LIMIT).toString(), { "Content-Length": String(LIMIT) }],
    ["E-T07-11", "application/xml", DAILY.toString(), {}],
] as const)("%s uses exactly the fixed XML request and preserves the successful quote identity", async (_id, media, body, headers) => {
    const response = xmlResponse(body, { headers: { ...headers, "Content-Type": media } });
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(response);
    expect(await run(fetch)).toMatchObject({
        ok: true,
        snapshot: { retrievedAt: "2026-12-15T12:11:30.000Z", rateDate: "2026-12-14", rates: { EUR: "1", USD: "1.0754" } },
    });
    expect(fetch).toHaveBeenCalledExactlyOnceWith("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml", {
        method: "GET", cache: "no-store", redirect: "error", headers: { Accept: "application/xml, text/xml" }, signal: expect.any(AbortSignal),
    });
    expect(response.body?.locked).toBe(false);
});

it.each([
    ["E-T07-03 404", 404, { "Content-Type": "application/xml" }, "provider-status"],
    ["E-T07-03 503", 503, { "Content-Type": "application/xml" }, "provider-status"],
    ["E-T07-05", 200, { "Content-Type": "text/html" }, "provider-content-type"],
    ["E-T07-06", 200, {}, "provider-content-type"],
    ["E-T07-07 returned", 301, { Location: "https://example.invalid/" }, "provider-status"],
    ["E-T07-09", 200, { "Content-Type": "application/xml", "Content-Length": "999999999999999999999999" }, "provider-too-large"],
    ["E-T07-17 exponent", 200, { "Content-Type": "application/xml", "Content-Length": "1e4" }, "provider-invalid"],
    ["E-T07-17 negative", 200, { "Content-Type": "application/xml", "Content-Length": "-1" }, "provider-invalid"],
] as const)("%s cancels unread bodies on fixed-header refusal without following any destination", async (_id, status, headers, code) => {
    const cancel = vi.fn();
    const response = new Response(new ReadableStream({ cancel }), { status, headers });
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(response);
    expect(await run(fetch)).toEqual({ ok: false, code });
    expect(fetch).toHaveBeenCalledOnce();
    expect(cancel).toHaveBeenCalledOnce();
    expect(response.body?.locked).toBe(false);
});

it("E-T07-04 E-T07-07 E-T07-08 distinguishes real 304 and redirect/network rejection without conditionals", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(new Response(null, { status: 304 }))
        .mockRejectedValueOnce(new TypeError("redirect not allowed https://example.invalid"))
        .mockRejectedValueOnce(new Error("provider-private canary"));
    expect(await run(fetch)).toEqual({ ok: false, code: "provider-status" });
    expect(await run(fetch)).toEqual({ ok: false, code: "provider-unreachable" });
    expect(await run(fetch)).toEqual({ ok: false, code: "provider-unreachable" });
    expect(fetch.mock.calls.map(call => call[1]?.headers)).toEqual(Array(3).fill({ Accept: "application/xml, text/xml" }));
});

it.each([["E-T07-12", {}], ["E-T07-13", { "Content-Length": "1" }]] as const)(
    "%s counts the actual stream and suppresses reads beyond the first oversized chunk", async (_id, headers) => {
        const cancel = vi.fn();
        const pull = vi.fn((stream: ReadableStreamDefaultController<Uint8Array>) => {
            if (pull.mock.calls.length === 1) stream.enqueue(new Uint8Array(LIMIT));
            else if (pull.mock.calls.length === 2) stream.enqueue(new Uint8Array(1));
            else stream.error(new Error("must not read poison"));
        });
        const body = new ReadableStream({ pull, cancel }, { highWaterMark: 0 });
        const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(xmlResponse(body, { headers: {
            ...headers, "Content-Type": "application/xml",
        } }));
        expect(await run(fetch)).toEqual({ ok: false, code: "provider-too-large" });
        expect(pull).toHaveBeenCalledTimes(2);
        expect(cancel).toHaveBeenCalledOnce();
        expect(body.locked).toBe(false);
        expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
    },
);

it.each([
    ["E-T07-14", Uint8Array.from([0xff])],
    ["E-T07-15", "<!DOCTYPE root><root>bad</root>"],
    ["E-T07-16", null],
] as const)("%s refuses invalid bodies without retaining a diagnostic", async (_id, input) => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(xmlResponse(input));
    expect(await run(fetch)).toEqual({ ok: false, code: "provider-invalid" });
    expect(fetch).toHaveBeenCalledOnce();
});

it("E-T08-01 E-T08-04 E-T08-05 settles at the deadline and discards a noncooperative late fetch", async () => {
    vi.useFakeTimers();
    const headers = deferred<Response>();
    const fetch = vi.fn<typeof globalThis.fetch>().mockReturnValue(headers.promise);
    const settlement = vi.fn();
    const pending = run(fetch).then(settlement);
    await vi.advanceTimersByTimeAsync(4_999);
    expect(settlement).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(settlement).toHaveBeenCalledExactlyOnceWith({ ok: false, code: "provider-timeout" });
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
    const cancel = vi.fn();
    headers.resolve(xmlResponse(new ReadableStream({ cancel })));
    await pending;
    await vi.advanceTimersByTimeAsync(0);
    expect(cancel).toHaveBeenCalledOnce();
    expect(settlement).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    const control = (abortGated: boolean) => {
        if (abortGated) cancel();
    };
    cancel.mockClear();
    control(false);
    expect(() => expect(cancel).toHaveBeenCalledOnce()).toThrow();
});

it.each(["E-T08-02", "E-T08-06", "E-S04"])("%s uses one shared deadline even when reader cleanup rejects or stalls", async id => {
    vi.useFakeTimers();
    const headers = deferred<Response>();
    const fetch = vi.fn<typeof globalThis.fetch>().mockReturnValue(headers.promise);
    const result = run(fetch);
    await vi.advanceTimersByTimeAsync(4_500);
    const hanging = deferred<void>();
    const cancel = vi.fn(() => {
        if (id === "E-T08-06") return Promise.reject(new Error("private cleanup failure"));
        return id === "E-S04" ? hanging.promise : undefined;
    });
    const stream = new ReadableStream({ cancel });
    headers.resolve(xmlResponse(stream));
    await vi.advanceTimersByTimeAsync(499);
    expect(stream.locked).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toEqual({ ok: false, code: "provider-timeout" });
    expect(cancel).toHaveBeenCalledOnce();
    expect(stream.locked).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    hanging.resolve();
});

it("E-T08-03 accepts a complete body at 4999 ms and clears its watchdog", async () => {
    vi.useFakeTimers();
    const headers = deferred<Response>();
    const fetch = vi.fn<typeof globalThis.fetch>().mockReturnValue(headers.promise);
    const result = run(fetch);
    await vi.advanceTimersByTimeAsync(4_999);
    headers.resolve(xmlResponse(DAILY.toString()));
    expect(await result).toMatchObject({ ok: true });
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
});

it("E-T08-05 ignores late rejection after settling a silent transport", async () => {
    vi.useFakeTimers();
    const headers = deferred<Response>();
    const fetch = vi.fn<typeof globalThis.fetch>().mockReturnValue(headers.promise);
    const result = run(fetch);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await result).toEqual({ ok: false, code: "provider-timeout" });
    headers.reject(new Error("late private diagnostic"));
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.getTimerCount()).toBe(0);
});
