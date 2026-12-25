import { readFile, rename, writeFile } from "node:fs/promises";
import type { APIRequestContext, Page, Route } from "@playwright/test";
import { CURRENCY_UNAVAILABLE_DIAGNOSTIC, CURRENCY_UNAVAILABLE_HEADER, expect, isolatedTest, test, watchBrowserFailures } from "./support/fixture";
import { waitForHydration } from "./support/hydration";

const tool = "/tool/currency-converter";
const api = "/api/currency-rates";
const control = process.env.B3_ECB_CONTROL;
const ledger = process.env.B3_ECB_REQUEST_LOG;
const provider = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
const baseline = "2026-12-15T12:11:30.000Z";
type Fixture = "ready" | "missing-usd" | "revised" | "malformed" | "unavailable" | "recovered";

async function setServerFixture(clock: string, fixture: Fixture): Promise<void> {
    if (!control) throw new Error("The dedicated ECB fixture control is required.");
    const temporary = control + ".currency-e2e.tmp";
    await writeFile(temporary, JSON.stringify({ clock: Date.parse(clock), fixture }), "utf8");
    await rename(temporary, control);
}

async function acquisitions() {
    if (!ledger) throw new Error("The dedicated ECB fixture request ledger is required.");
    const contents = await readFile(ledger, "utf8");
    return contents.trim().split("\n").filter(Boolean).map(line => JSON.parse(line) as {
        url: string; method: string; exact: boolean; fixture: Fixture;
    });
}

async function assertFailure(request: APIRequestContext) {
    const result = await request.get(api);
    expect(result.status()).toBe(503);
    expect(result.headers()["cache-control"]).toBe("no-store");
    expect(await result.json()).toEqual({ ok: false, code: "rates-unavailable" });
}

async function convert(page: Page, from: string, to: string, value: string, result: string) {
    await page.locator("#currency-from").selectOption(from);
    await page.locator("#currency-to").selectOption(to);
    await page.locator("#currency-value").fill(value);
    await expect(page.locator("#currency-result-value")).toHaveCount(0);
    await page.locator("#currency-convert").click();
    await expect(page.locator("#currency-result-value")).toHaveText(result);
}

test("B4-R3 Currency held defaults and delayed native clipboard completion", async ({ baseURL, createIsolatedContext }) => {
    const context = await createIsolatedContext({ permissions: ["clipboard-read", "clipboard-write"], serviceWorkers: "block" });
    const page = await context.newPage();
    const endpoint = new URL(api, baseURL).href;
    let release = () => {};
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route(endpoint, async route => {
        await held;
        await route.fallback();
    });
    try {
        const initial = page.waitForRequest(endpoint);
        await page.goto(tool);
        await waitForHydration(page);
        const request = await initial;
        expect(request.method()).toBe("GET");
        expect(request.postData()).toBeNull();
        await expect(page.locator("#currency-from")).toHaveValue("USD");
        await expect(page.locator("#currency-to")).toHaveValue("EUR");
        await expect(page.locator("#currency-value")).toHaveValue("");
        await expect(page.getByRole("button", { name: "Cancel refresh" })).toBeVisible();
        await expect(page.locator("#currency-convert")).toBeDisabled();
        await expect(page.locator("#currency-result-value")).toHaveCount(0);
        await expect(page.getByLabel("Reference rates", { exact: true }).locator("time")).toHaveCount(0);

        const response = page.waitForResponse(endpoint);
        release();
        expect((await response).status()).toBe(200);
        await convert(page, "EUR", "USD", "100", "120 USD");
        await page.evaluate(() => {
            const clipboard = navigator.clipboard;
            const original = clipboard.writeText.bind(clipboard);
            const channel = new MessageChannel();
            const gate = new Promise<void>(resolve => { channel.port1.onmessage = () => resolve(); });
            window.addEventListener("b4-currency-release-copy", () => channel.port2.postMessage(null), { once: true });
            clipboard.writeText = async text => {
                clipboard.writeText = original;
                await original(text);
                await gate;
                document.documentElement.dataset.b4CurrencyCopyReleased = "true";
                channel.port1.close();
                channel.port2.close();
            };
        });
        const copy = page.locator("#currency-copy");
        await copy.click();
        await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("120 USD");
        await convert(page, "EUR", "GBP", "100", "80 GBP");
        await page.evaluate(() => window.dispatchEvent(new Event("b4-currency-release-copy")));
        await expect(page.locator("html")).toHaveAttribute("data-b4-currency-copy-released", "true");
        await expect(copy).toHaveText("Copy result");
        await copy.click();
        await expect(copy).toHaveText("Copied");
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("80 GBP");
    } finally {
        release();
        await context.close();
    }
});

test("B4-R3 Currency refresh keeps B after late A", async ({ baseURL, page }) => {
    const endpoint = new URL(api, baseURL).href;
    const initial = page.waitForResponse(endpoint);
    await page.goto(tool);
    expect((await initial).status()).toBe(200);
    await convert(page, "EUR", "USD", "100", "120 USD");

    let releaseA = () => {};
    let finishA = () => {};
    const heldA = new Promise<void>(resolve => { releaseA = resolve; });
    const finishedA = new Promise<void>(resolve => { finishA = resolve; });
    const fixtureA = await (await initial).json();
    fixtureA.snapshot.rates.USD = "3";
    await page.route(endpoint, async route => {
        await heldA;
        try {
            await route.fulfill({ json: fixtureA, headers: { "cache-control": "no-store" } });
        } catch {
            // An aborted native fetch cannot receive the late response.
        } finally {
            finishA();
        }
    }, { times: 1 });
    const refresh = page.getByRole("button", { name: "Refresh rates", exact: true });
    try {
        const pendingA = page.waitForRequest(endpoint);
        await refresh.click();
        const requestA = await pendingA;
        const cancelledA = page.waitForEvent("requestfailed", event => event === requestA);
        await page.getByRole("button", { name: "Cancel refresh", exact: true }).click();
        expect((await cancelledA).failure()?.errorText).toBe("net::ERR_ABORTED");
        const fixtureB = await (await initial).json();
        fixtureB.snapshot.rates.USD = "1.5";
        await page.route(endpoint, route => route.fulfill({ json: fixtureB, headers: { "cache-control": "no-store" } }), { times: 1 });
        const responseB = page.waitForResponse(endpoint);
        await refresh.click();
        expect((await responseB).status()).toBe(200);
        await expect(page.getByRole("button", { name: "Cancel refresh", exact: true })).toHaveCount(0);
        releaseA();
        await finishedA;
        await convert(page, "EUR", "USD", "100", "150 USD");
        await expect(page.getByText("Could not refresh rates. You can try again.", { exact: true })).toHaveCount(0);
    } finally {
        releaseA();
    }
});

test("E-I01 and E-I04: production route rejects query and non-GET without acquiring rates", async ({ request }) => {
    const invalid = await request.get(api + "?amount=777432.123&from=USD&to=GBP");
    expect(invalid.status()).toBe(400);
    expect(invalid.headers()["cache-control"]).toBe("no-store");
    expect(await invalid.json()).toEqual({ ok: false, code: "invalid-request" });
    expect((await request.head(api)).status()).toBe(405);
    expect((await request.post(api)).status()).toBe(405);
    const document = await request.get(tool);
    expect(document.status()).toBe(200);
    expect(await document.text()).toContain("Currency Converter");
});

if (process.env.B4_CURRENCY_NAVIGATION_RELAY === "1") {
    test("B4-R4 Currency navigation aborts the pending production request", async ({ context, page, request, baseURL }, info) => {
        const endpoint = new URL(api, baseURL).href;
        const relay = "/__currency-navigation";
        await page.route(endpoint, route => route.continue());
        const session = await context.newCDPSession(page);
        await session.send("Network.enable");
        const ids = new Set<string>();
        const cancelled: Array<{ id: string; error: string; cancelled: boolean }> = [];
        const kinds: string[] = [];
        session.on("Network.requestWillBeSent", event => {
            if (event.request.url === endpoint) ids.add(event.requestId);
            if (event.type === "Document") kinds.push(event.request.url);
        });
        session.on("Network.loadingFailed", event => {
            if (ids.has(event.requestId)) cancelled.push({ id: event.requestId, error: event.errorText, cancelled: event.canceled ?? false });
        });
        await page.clock.setFixedTime(new Date(baseline));
        const first = page.waitForResponse(endpoint);
        await page.goto(tool);
        expect((await first).status()).toBe(200);
        await convert(page, "EUR", "USD", "100", "107.54 USD");
        await page.evaluate(endpoint => {
            const nativeFetch = window.fetch;
            const events: string[] = [];
            Object.defineProperty(window, "b4CurrencyNavigationEvents", { value: events });
            window.fetch = function (input, init) {
                if (new URL(input instanceof Request ? input.url : input, location.href).href === endpoint) {
                    events.push("started");
                    init?.signal?.addEventListener("abort", () => events.push("aborted"), { once: true });
                }
                return nativeFetch.call(this, input, init);
            };
        }, endpoint);
        const events = () => page.evaluate(() => {
            const state = window as Window & { b4CurrencyNavigationEvents?: string[] };
            return state.b4CurrencyNavigationEvents;
        });
        expect((await request.post(relay + "/arm")).ok()).toBe(true);
        try {
            await page.getByRole("button", { name: "Refresh rates", exact: true }).click();
            await expect.poll(async () => (await request.get(relay + "/state")).json(), { timeout: 3000 })
                .toMatchObject({ held: true, method: "GET", path: api, responseStarted: false });
            expect(await events()).toEqual(["started"]);
            await expect(page.getByRole("button", { name: "Cancel refresh", exact: true })).toBeVisible();
            const before = [...kinds];
            await page.getByRole("link", { name: "iworkhere.space", exact: true }).click();
            await expect(page).toHaveURL(new URL("/", baseURL).href);
            await expect(page.locator("#currency-from")).toHaveCount(0);
            expect(kinds).toEqual(before);
            expect(await events()).toEqual(["started", "aborted"]);
            await expect.poll(() => cancelled, { timeout: 3000 }).toEqual([
                { id: expect.any(String), error: "net::ERR_ABORTED", cancelled: true },
            ]);
            await expect.poll(async () => (await request.get(relay + "/state")).json(), { timeout: 3000 })
                .toMatchObject({ disconnected: true, released: false, responseStarted: false });
            const state = await (await request.get(relay + "/state")).json();
            expect(state.elapsedMilliseconds).toBeLessThan(10_000);
            await info.attach("native-route-unmount", {
                body: JSON.stringify({ sameDocument: kinds, signal: await events(), cancelled, relay: state }, null, 2),
                contentType: "application/json",
            });
        } finally {
            await request.post(relay + "/release");
        }
        const fresh = page.waitForResponse(endpoint);
        await page.goBack();
        await expect(page).toHaveURL(new URL(tool, baseURL).href);
        expect((await fresh).status()).toBe(200);
        await expect(page.getByLabel("Reference rates", { exact: true }).getByRole("alert")).toHaveCount(0);
        await expect(page.locator("#currency-result-value")).toHaveCount(0);
        await expect(page.locator("#currency-copy")).toHaveCount(0);
        await convert(page, "EUR", "USD", "100", "107.54 USD");
        await session.detach();
    });
}

function currencyUnavailableDiagnostic(page: Page, url: string) {
    return page.waitForEvent("console", message => message.type() === "error" &&
        message.text() === CURRENCY_UNAVAILABLE_DIAGNOSTIC && message.location().url === url && message.args().length === 0);
}

if (process.env.B4_CURRENCY_CANARY_TEST === "1") {
    isolatedTest("B4-R3 Currency contains provider error canary on enabled transport", async ({ page, baseURL }) => {
        const canary = "b4-r3-currency-provider-private-diagnostic-93a4f";
        const endpoint = new URL(api, baseURL).href;
        const readFailures = await watchBrowserFailures(page);
        const requests: string[] = [];
        const console: string[] = [];
        const metrics: unknown[] = [];
        const logs: unknown[] = [];
        page.on("request", request => requests.push(request.url() + "\n" + (request.postData() ?? "")));
        page.on("console", message => console.push(message.text()));
        await page.route("**/api/metric", async route => {
            metrics.push(route.request().postDataJSON());
            await route.fulfill({ status: 204 });
        });
        await page.route("**/api/log", async route => {
            logs.push(route.request().postDataJSON());
            await route.fulfill({ status: 204 });
        });
        await page.route(endpoint, async route => {
            const response = await route.fetch();
            await route.fulfill({ response });
        });
        await page.clock.setFixedTime(new Date(baseline));
        const first = page.waitForResponse(endpoint);
        const diagnostic = currencyUnavailableDiagnostic(page, endpoint);
        await page.goto(tool);
        const failure = await first;
        expect(failure.status()).toBe(503);
        expect(await failure.json()).toEqual({ ok: false, code: "rates-unavailable" });
        await diagnostic;
        await expect(page.getByText("Rates are unavailable. Refresh rates and try again.", { exact: true })).toBeVisible();
        await expect(page.locator("#currency-copy")).toHaveCount(0);

        const ready = "2026-12-15T12:13:30.000Z";
        await setServerFixture(ready, "ready");
        await page.clock.setFixedTime(new Date(ready));
        const recovered = page.waitForResponse(endpoint);
        await page.getByRole("button", { name: "Refresh rates", exact: true }).click();
        expect((await recovered).status()).toBe(200);
        await convert(page, "EUR", "USD", "100", "107.54 USD");
        await expect.poll(() => metrics).toContainEqual(expect.objectContaining({
            event: "tool_execution_succeeded", pathname: tool, prop: { toolId: "currency-converter", slug: "currency-converter" },
        }));
        expect(await acquisitions()).toEqual([
            { url: provider, method: "GET", exact: true, fixture: "unavailable" },
            { url: provider, method: "GET", exact: true, fixture: "ready" },
        ]);
        const browserState = await page.evaluate(async () => ({
            address: location.href, dom: document.body.innerText, local: { ...localStorage }, session: { ...sessionStorage },
            databases: await indexedDB.databases(), cache: await caches.keys(),
        }));
        expect(JSON.stringify({ requests, console, metrics, logs, browserState })).not.toContain(canary);
        expect(readFailures()).toEqual([`console error: ${CURRENCY_UNAVAILABLE_DIAGNOSTIC}`]);
    });
}

test.describe("isolated Currency failure", () => {
    test.use({ currencyRatesUnavailable: true });

    test("synthetic 503 keeps the selected currencies and blocks conversion until rates recover", async ({ page, baseURL }) => {
        const endpoint = new URL(api, baseURL).href;
        const failure = page.waitForResponse(response => response.url() === endpoint);
        const diagnostic = currencyUnavailableDiagnostic(page, endpoint);
        await page.goto(tool);
        await waitForHydration(page);
        const response = await failure;
        expect(response.request().method()).toBe("GET");
        expect(response.status()).toBe(503);
        expect(await response.headerValue(CURRENCY_UNAVAILABLE_HEADER)).toBe("1");
        expect(await response.headerValue("cache-control")).toBe("no-store");
        expect(await response.json()).toEqual({ ok: false, code: "rates-unavailable" });
        await diagnostic;

        const referenceRates = page.getByLabel("Reference rates", { exact: true });
        const ratesAlert = referenceRates.getByRole("alert");
        await expect(ratesAlert).toHaveText("Rates are unavailable. Refresh rates and try again.");
        const from = page.locator("#currency-from");
        const to = page.locator("#currency-to");
        const amount = page.locator("#currency-value");
        const convertButton = page.locator("#currency-convert");
        const result = page.locator("#currency-result-value");
        await expect(from).toBeVisible();
        await expect(from).toHaveValue("USD");
        await expect(to).toBeVisible();
        await expect(to).toHaveValue("EUR");
        await from.selectOption("GBP");
        await amount.fill("100");
        await expect(convertButton).toBeDisabled();
        await expect(referenceRates.locator("time")).toHaveCount(0);
        await expect(result).toHaveCount(0);

        const success = page.waitForResponse(one => one.url() === endpoint);
        await page.getByRole("button", { name: "Refresh rates", exact: true }).click();
        expect((await success).status()).toBe(200);
        await expect(ratesAlert).toHaveCount(0);
        await expect(from).toHaveValue("GBP");
        await expect(to).toHaveValue("EUR");
        await expect(amount).toHaveValue("100");
        await expect(result).toHaveCount(0);
        await expect(convertButton).toBeEnabled();
        await convertButton.click();
        await expect(result).toHaveText("125 EUR");
    });
});

isolatedTest("Currency diagnostic guard detects unrelated failures and confines the 503 expectation to one page", async ({ page, baseURL, createIsolatedContext }) => {
    const endpoint = new URL(api, baseURL).href;
    const readFailures = await watchBrowserFailures(page, endpoint);
    const expected = currencyUnavailableDiagnostic(page, endpoint);
    await page.goto(tool);
    await expected;
    const ratesAlert = page.getByLabel("Reference rates", { exact: true }).getByRole("alert");
    await expect(ratesAlert).toHaveText("Rates are unavailable. Refresh rates and try again.");
    expect(readFailures()).toEqual([]);

    const unrelated = new URL("/e2e-currency-unexpected-http", baseURL).href;
    await page.route(unrelated, route => route.fulfill({ status: 503, body: "Unexpected outage" }));
    const unexpected = currencyUnavailableDiagnostic(page, unrelated);
    expect(await page.evaluate(async url => (await fetch(url)).status, unrelated)).toBe(503);
    await unexpected;
    const consoleError = "Unexpected Currency guard console canary";
    const logged = page.waitForEvent("console", entry => entry.type() === "error" && entry.text() === consoleError);
    await page.evaluate(message => window.console.error(message), consoleError);
    await logged;
    expect(readFailures()).toEqual([
        `console error: ${CURRENCY_UNAVAILABLE_DIAGNOSTIC}`,
        `console error: ${consoleError}`,
    ]);

    const separate = await (await createIsolatedContext()).newPage();
    const readSeparateFailures = await watchBrowserFailures(separate);
    await separate.route(endpoint, route => route.fulfill({
        status: 503,
        headers: { [CURRENCY_UNAVAILABLE_HEADER]: "1" },
        json: { ok: false, code: "rates-unavailable" },
    }));
    const separateDiagnostic = currencyUnavailableDiagnostic(separate, endpoint);
    await separate.goto(tool);
    await separateDiagnostic;
    expect(readSeparateFailures()).toEqual([`console error: ${CURRENCY_UNAVAILABLE_DIAGNOSTIC}`]);
});

// This case requires a fresh dedicated standalone process and its private fixed-provider fixture.
// Ordinary catalog, browser and container lanes exercise the provider-independent cases above.
if (control || ledger) {
    test("E-I02: standalone cache retains valid rates, rejects expiry and recovers", async ({ request }, info) => {
        expect(await acquisitions()).toEqual([]);
        const fetched = "2026-12-15T12:11:30.000Z";
        await setServerFixture(fetched, "ready");
        const first = await request.get(api);
        expect(first.status()).toBe(200);
        expect(first.headers()["cache-control"]).toBe("no-store");
        const known = await first.json();
        expect(known).toMatchObject({
            ok: true,
            snapshot: { rateDate: "2026-12-14", retrievedAt: fetched, rates: { USD: "1.0754" } },
            freshness: { status: "latest-expected", expectedRateDate: "2026-12-14" },
        });

        for (const [clock, fixture, freshness] of [
            ["2026-12-15T16:01:00.000Z", "malformed", "awaiting-update"],
            ["2026-12-16T16:01:00.000Z", "unavailable", "stale"],
        ] as const) {
            await setServerFixture(clock, fixture);
            const result = await request.get(api);
            expect(result.status()).toBe(200);
            expect(result.headers()["cache-control"]).toBe("no-store");
            expect(await result.json()).toMatchObject({ ok: true, snapshot: known.snapshot, freshness: { status: freshness } });
        }

        await setServerFixture("2026-12-18T16:01:00.000Z", "unavailable");
        await assertFailure(request);
        await assertFailure(request);
        expect((await acquisitions()).map(item => item.fixture)).toEqual(["ready", "malformed", "unavailable", "unavailable"]);

        const recovered = "2026-12-18T16:02:01.000Z";
        await setServerFixture(recovered, "recovered");
        const fresh = await request.get(api);
        expect(fresh.status()).toBe(200);
        expect(fresh.headers()["cache-control"]).toBe("no-store");
        expect(await fresh.json()).toMatchObject({
            ok: true,
            snapshot: { rateDate: "2026-12-18", retrievedAt: recovered, rates: { USD: "1.0754" } },
            freshness: { status: "latest-expected", expectedRateDate: "2026-12-18" },
        });
        const recorded = await acquisitions();
        expect(recorded).toEqual(["ready", "malformed", "unavailable", "unavailable", "recovered"].map(fixture => ({
            url: provider, method: "GET", exact: true, fixture,
        })));
        await info.attach("standalone cache fixed acquisition ledger", { body: JSON.stringify(recorded), contentType: "application/json" });
    });

    test("E-I02 and E-E2E01–05: standalone ECB cache, native controls, privacy and expiry", async ({
        request, baseURL, createIsolatedContext,
    }, testInfo) => {
        test.setTimeout(120_000);
        expect(baseURL).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/?$/);
        expect(JSON.parse(await readFile(control!, "utf8"))).toEqual({ clock: Date.parse(baseline), fixture: "ready" });
        expect(await acquisitions()).toEqual([]);
        await setServerFixture(baseline, "unavailable");
        await assertFailure(request);
        expect((await acquisitions()).map(item => item.fixture)).toEqual(["unavailable"]);

        const ready = "2026-12-15T12:12:31.000Z";
        await setServerFixture(ready, "ready");
        const warm = await Promise.all(Array.from({ length: 8 }, () => request.get(api)));
        for (const result of warm) {
            expect(result.status()).toBe(200);
            expect(result.headers()["cache-control"]).toBe("no-store");
            expect(await result.json()).toEqual({
                ok: true,
                snapshot: { rateDate: "2026-12-14", retrievedAt: ready, base: "EUR", source: "ECB",
                    rates: expect.objectContaining({ EUR: "1", USD: "1.0754", GBP: "0.83538" }) },
                freshness: { status: "latest-expected", expectedRateDate: "2026-12-14", missedPublicationCount: 0 },
            });
        }
        expect((await acquisitions()).map(item => item.fixture)).toEqual(["unavailable", "ready"]);

        const context = await createIsolatedContext({
            viewport: testInfo.project.use.viewport, serviceWorkers: "block",
            permissions: ["clipboard-read", "clipboard-write"],
        });
        const page = await context.newPage();
        const requests: Array<{ url: string; method: string; body: string | null }> = [];
        const consoleOutput: string[] = [];
        page.on("request", event => requests.push({ url: event.url(), method: event.method(), body: event.postData() }));
        page.on("console", event => consoleOutput.push(event.text()));
        await page.clock.setFixedTime(new Date(ready));
        await page.route(new URL(api, baseURL!).href, route => route.continue());
        const initial = page.waitForResponse(response => response.url() === new URL(api, baseURL!).href);
        await page.goto(tool);
        await waitForHydration(page);
        expect((await initial).status()).toBe(200);
        const from = page.locator("#currency-from");
        const to = page.locator("#currency-to");
        const value = page.locator("#currency-value");
        const result = page.locator("#currency-result-value");
        const refresh = page.getByRole("button", { name: "Refresh rates", exact: true });
        const copy = page.locator("#currency-copy");
        await expect(from).toHaveValue("USD");
        await expect(to).toHaveValue("EUR");
        await expect(value).toHaveValue("");
        await expect(page.getByText("Latest expected reference rates.", { exact: true })).toBeVisible();
        await expect(page.locator(`time[datetime="${ready}"]`)).toHaveText(ready);
        await expect(page.locator('time[datetime="2026-12-14"]')).toHaveText("2026-12-14");
        await expect(page.getByText("Calculated from European Central Bank reference rates for information only. Do not use these results for transactions.", { exact: true })).toBeVisible();
        const precedingBrowserCount = requests.filter(record => new URL(record.url).pathname === api).length;
        await convert(page, "EUR", "USD", "100", "107.54 USD");
        await copy.click();
        await expect(copy).toHaveText("Copied");
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("107.54 USD");
        await page.locator("#currency-swap").click();
        await expect(from).toHaveValue("USD");
        await expect(to).toHaveValue("EUR");
        await expect(value).toHaveValue("100");
        await expect(copy).toHaveCount(0);
        await convert(page, "USD", "EUR", "107.54", "100 EUR");
        await convert(page, "USD", "GBP", "100", "77.6808629347219639 GBP");
        await expect(page.locator("#currency-rounded-notice")).toContainText("18 significant digits");
        await page.evaluate(() => {
            const clipboard = navigator.clipboard;
            const original = clipboard.writeText.bind(clipboard);
            clipboard.writeText = () => {
                clipboard.writeText = original;
                return Promise.reject(new DOMException("b3-private-clipboard-canary", "NotAllowedError"));
            };
        });
        await copy.click();
        await expect(page.getByText("Copying failed. Select the result above and copy it manually.", { exact: true })).toBeVisible();
        await copy.click();
        await expect(copy).toHaveText("Copied");
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("77.6808629347219639 GBP");
        await convert(page, "USD", "USD", "777432.123", "777432.123 USD");
        await page.locator("#currency-reset").click();
        await expect(from).toHaveValue("USD");
        await expect(to).toHaveValue("EUR");
        await expect(value).toBeFocused();
        await expect(value).toHaveValue("");
        await expect(result).toHaveCount(0);
        await expect(copy).toHaveCount(0);
        expect(requests.filter(record => new URL(record.url).pathname === api)).toHaveLength(precedingBrowserCount);

        const fixed = new URL(api, baseURL!).href;
        let release = () => {};
        const held = new Promise<void>(resolve => { release = resolve; });
        const delayResponse = async (route: Route) => {
            const response = await route.fetch();
            await held;
            await route.fulfill({ response }).catch(() => undefined);
        };
        await page.route(fixed, delayResponse);
        try {
            const waiting = page.waitForRequest(one => one.url() === fixed);
            await refresh.click();
            await waiting;
            await page.getByRole("button", { name: "Cancel refresh", exact: true }).click();
            await expect(page.getByRole("button", { name: "Cancel refresh", exact: true })).toHaveCount(0);
            await expect(page.getByText("Latest expected reference rates.", { exact: true })).toBeVisible();
            await expect(page.getByText("Could not refresh rates. You can try again.", { exact: true })).toHaveCount(0);
        } finally {
            release();
            await page.unroute(fixed, delayResponse);
        }

        const update = async (clock: string, fixture: Fixture) => {
            await setServerFixture(clock, fixture);
            await page.clock.setFixedTime(new Date(clock));
            const response = page.waitForResponse(one => one.url() === new URL(api, baseURL!).href);
            await refresh.click();
            return response;
        };
        expect((await update("2026-12-15T13:13:32.000Z", "missing-usd")).status()).toBe(200);
        await expect(from).toHaveValue("USD");
        await expect(from).toHaveAttribute("aria-describedby", "currency-from-error");
        await expect(page.locator("#currency-from-error")).toHaveText("The selected currency rate is unavailable.");
        await expect(page.locator("#currency-convert")).toBeDisabled();
        expect((await update("2026-12-15T14:15:00.000Z", "revised")).status()).toBe(200);
        await expect(from).toHaveValue("USD");
        await expect(to).toHaveValue("EUR");
        await expect(page.locator("#currency-convert")).toBeEnabled();
        await convert(page, "EUR", "USD", "100", "107.55 USD");
        expect((await update("2026-12-15T16:01:00.000Z", "malformed")).status()).toBe(200);
        await expect(page.getByText("Awaiting updated reference rates.", { exact: true })).toBeVisible();
        await expect(result).toHaveText("107.55 USD");
        expect((await update("2026-12-16T16:01:00.000Z", "unavailable")).status()).toBe(200);
        await expect(page.getByText("Reference rates are stale.", { exact: true })).toBeVisible();
        await expect(result).toHaveText("107.55 USD");

        // Browser network goes offline while the previous snapshot is still usable.
        await context.setOffline(true);
        await expect(result).toHaveText("107.55 USD");
        const expired = "2026-12-18T16:01:00.000Z";
        await page.clock.setFixedTime(new Date(expired));
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        await expect(result).toHaveCount(0);
        await expect(page.locator("#currency-convert")).toBeDisabled();
        await expect(page.getByText("Rates are unavailable. Refresh rates and try again.", { exact: true })).toBeVisible();
        await context.setOffline(false);
        await setServerFixture(expired, "unavailable");
        await assertFailure(request);

        const recorded = await acquisitions();
        expect(recorded.map(item => item.fixture)).toEqual(["unavailable", "ready", "missing-usd", "revised", "malformed", "unavailable", "unavailable"]);
        for (const item of recorded) expect(item).toMatchObject({ url: provider, method: "GET", exact: true });
        const canaries = ["777432.123", "107.55 USD", "77.6808629347219639 GBP", "b3-private-clipboard-canary"];
        const clientAddress = page.url();
        const storage = await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
        for (const canary of canaries) {
            expect(JSON.stringify({ requests, consoleOutput, clientAddress, storage })).not.toContain(canary);
        }
        for (const event of requests) {
            expect(new URL(event.url).origin).toBe(new URL(fixed).origin);
            if (new URL(event.url).pathname === api) expect(event).toEqual({ url: fixed, method: "GET", body: null });
        }
        await testInfo.attach("fixed ECB provider witness", { body: JSON.stringify(recorded, null, 2), contentType: "application/json" });
    });
}
