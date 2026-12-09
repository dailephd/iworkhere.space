import { test as base, expect, type BrowserContext, type BrowserContextOptions } from "@playwright/test";
import { getConsoleFailure } from "./browserDiagnostic";
import { BOUNDARY_HEADER, CANARY_HOST, readBoundaryAttempts, requireNetworkBoundary } from "./networkBoundary";
import { createProviderIsolation, installProviderIsolation, unexpectedProviderRequests, type ProviderIsolation } from "./providerIsolation";
import { resolveProviderLane } from "./providerLane";

/*
 * Shared E2E fixtures.
 *
 * isolatedTest (v0.6.1 M2-R2, DEF-28) gives every test the provider isolation boundary:
 *   - networkBoundary (worker, automatic): proves with a canary request that this worker's Chromium
 *     is routed through the run's deny-by-default proxy before any test runs;
 *   - providerIsolation (test, automatic): the lane and the sanitized record of every non-local
 *     request the browser-side boundary handled; after the test it fails on any blocked request and
 *     on any request that escaped to the network boundary during the test;
 *   - context: the default context, with the boundary installed before its first page exists, so
 *     additional pages and popups are covered too;
 *   - createIsolatedContext: the only way a test should make another context; it installs the same
 *     boundary before returning and closes the context afterwards.
 * Specs that need their own console policy import isolatedTest; all others import test, which adds
 * the zero page-error, console-error and hydration-diagnostic contract to the default page.
 */

/** Creates a context with the provider isolation boundary installed; the fixture closes it. */
export type CreateIsolatedContext = (options?: BrowserContextOptions) => Promise<BrowserContext>;

interface IsolationTestFixture {
    providerIsolation: ProviderIsolation;
    createIsolatedContext: CreateIsolatedContext;
}

interface IsolationWorkerFixture {
    networkBoundary: string;
}

export const isolatedTest = base.extend<IsolationTestFixture, IsolationWorkerFixture>({
    networkBoundary: [async ({ browser }, provideBoundary) => {
        const origin = requireNetworkBoundary();
        const canary = await browser.newContext();
        try {
            const response = await (await canary.newPage()).goto(`http://${CANARY_HOST}/worker`);
            if (response?.status() !== 403 || await response.headerValue(BOUNDARY_HEADER) !== "denied") {
                throw new Error("This worker's browser is not routed through the E2E network boundary; refusing to run.");
            }
        } finally {
            await canary.close();
        }
        await provideBoundary(origin);
    }, { scope: "worker", auto: true }],

    providerIsolation: [async ({ networkBoundary }, provideIsolation, testInfo) => {
        const isolation = createProviderIsolation(resolveProviderLane());
        const before = (await readBoundaryAttempts(networkBoundary)).length;
        await provideIsolation(isolation);
        const escaped = (await readBoundaryAttempts(networkBoundary)).slice(before).filter(attempt => attempt.host !== CANARY_HOST);
        if (isolation.record.length > 0 || escaped.length > 0) {
            await testInfo.attach("provider-isolation", {
                body: JSON.stringify({ lane: isolation.lane.id, record: isolation.record, escaped }, null, 2),
                contentType: "application/json",
            });
        }
        expect(unexpectedProviderRequests(isolation), "Provider isolation: no unexpected provider or external request").toEqual([]);
        expect(escaped, "Network boundary: no request escaped the browser-side provider isolation").toEqual([]);
    }, { auto: true }],

    context: async ({ context, providerIsolation, baseURL }, provideContext) => {
        await installProviderIsolation(context, providerIsolation, baseURL);
        await provideContext(context);
    },

    createIsolatedContext: async ({ browser, providerIsolation, baseURL }, provideFactory) => {
        const created: BrowserContext[] = [];
        await provideFactory(async options => {
            const context = await browser.newContext(options);
            created.push(context);
            await installProviderIsolation(context, providerIsolation, options?.baseURL ?? baseURL);
            return context;
        });
        for (const context of created) await context.close();
    },
});

export const test = isolatedTest.extend({
    page: async ({ page }, providePage, testInfo) => {
        const failures: string[] = [];
        page.on("pageerror", error => failures.push(`pageerror: ${error.message}`));
        page.on("console", message => {
            const failure = getConsoleFailure({ type: message.type(), text: message.text() });
            if (failure) failures.push(failure);
        });
        await providePage(page);
        if (failures.length) {
            await testInfo.attach("browser-diagnostics", {
                body: JSON.stringify(failures, null, 2),
                contentType: "application/json",
            });
        }
        expect(failures, "No page errors, console errors or hydration diagnostics").toEqual([]);
    },
});

export { expect };
