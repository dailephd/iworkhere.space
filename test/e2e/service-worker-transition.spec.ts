import type { BrowserContext, Page, TestInfo } from "@playwright/test";
import { expect, isolatedTest as test, type CreateIsolatedContext } from "./support/fixture";
import { activateArtifact, restartArtifact, takeRouterLog, type ArtifactName, type RouterState } from "./support/transitionControl";
import { waitForHydration } from "./support/hydration";

/*
 * v0.6.1 M4 (DEF-04) deployment transitions with real production artifacts, real service workers, real Cache
 * Storage and real tabs. One context per scenario keeps origin, scope and storage across each "deployment";
 * the transition router (support/generationRouter.ts) swaps the artifact behind the origin. Generation b
 * carries a Calculator resource witness (data-transition-witness) so resources can be attributed.
 * Runs only with E2E_TRANSITION_ROOT (see playwright.config.ts). Scenario letters follow the M4 plan.
 */

const UNRELATED = "unrelated-cache-v1";
const LEGACY_CACHE = "iworkhere-shell-v0.4.4";

interface WorkerState { generation: string; state: string }

function cacheNameOf(generation: string | null): string {
    expect(generation, "artifact names its offline generation").not.toBeNull();
    return `iworkhere-shell-g1-${generation}`;
}

async function openContext(createIsolatedContext: CreateIsolatedContext, testInfo: TestInfo): Promise<BrowserContext> {
    return createIsolatedContext({ viewport: testInfo.project.use.viewport, baseURL: testInfo.project.use.baseURL });
}

/** The page that installs the worker stays uncontrolled; its next navigation is controlled. */
async function installAndControl(page: Page): Promise<void> {
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), "installation never claims the open page").toBe(false);
    await page.reload();
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

/** Real worker scopes, identified by the generation their script embeds ("legacy" when it embeds none). */
async function workerStates(context: BrowserContext): Promise<WorkerState[]> {
    const list: WorkerState[] = [];
    for (const worker of context.serviceWorkers()) {
        const value = await worker.evaluate(() => ({
            generation: String(Reflect.get(globalThis, "GENERATION") ?? "legacy"),
            state: String(Reflect.get(Reflect.get(globalThis, "serviceWorker") ?? {}, "state") ?? "unknown"),
        })).catch(() => null); // A redundant worker may be terminated between listing and evaluation.
        if (value !== null) list.push(value);
    }
    return list;
}

async function registrationOf(page: Page) {
    return page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return {
            active: registration?.active?.state ?? null,
            waiting: registration?.waiting?.state ?? null,
            installing: registration?.installing?.state ?? null,
            controlled: Boolean(navigator.serviceWorker.controller),
        };
    });
}

/** Asks the browser to check /sw.js now and waits until any resulting installation has finished either way. */
async function checkForUpdate(page: Page): Promise<void> {
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())!.update(); });
    await expect.poll(async () => (await registrationOf(page)).installing).toBeNull();
}

async function cacheNames(page: Page): Promise<string[]> {
    return page.evaluate(() => caches.keys().then(list => [...list].sort()));
}

async function cachePaths(page: Page, name: string): Promise<string[]> {
    return page.evaluate(async cacheName => {
        if (!(await caches.has(cacheName))) return [];
        return (await (await caches.open(cacheName)).keys()).map(request => new URL(request.url).pathname).sort();
    }, name);
}

/** The generation header of a stored document, "absent" when the entry or cache does not exist. */
async function storedGeneration(page: Page, name: string, path: string): Promise<string> {
    return page.evaluate(async ([cacheName, key]) => {
        if (!(await caches.has(cacheName))) return "absent";
        const response = await (await caches.open(cacheName)).match(key);
        return response === undefined ? "absent" : response.headers.get("x-offline-generation") ?? "none";
    }, [name, path] as const);
}

/** Stored script bodies that carry generation b's resource witness. */
async function witnessEntries(page: Page, name: string): Promise<number> {
    return page.evaluate(async cacheName => {
        if (!(await caches.has(cacheName))) return 0;
        const cache = await caches.open(cacheName);
        let count = 0;
        for (const request of await cache.keys()) {
            if (!new URL(request.url).pathname.endsWith(".js")) continue;
            if ((await (await cache.match(request))!.text()).includes("data-transition-witness")) count += 1;
        }
        return count;
    }, name);
}

async function seedUnrelated(page: Page): Promise<void> {
    await page.evaluate(async name => { await (await caches.open(name)).put("/synthetic", new Response("synthetic")); }, UNRELATED);
}

async function calculate(page: Page, expression: string, result: string): Promise<void> {
    await page.getByLabel("Expression", { exact: true }).fill(expression);
    await page.getByRole("button", { name: "=", exact: true }).click();
    await expect(page.locator("output")).toHaveText(result);
}

async function runRegex(page: Page, text: string, offset: number): Promise<void> {
    await page.getByLabel("Regular expression").fill("(a)(b)?()");
    await page.getByLabel("Test text").fill(text);
    await page.getByRole("button", { name: "Run test" }).click();
    await expect(page.getByRole("heading", { name: `Match 1 · UTF-16 offset ${offset}` })).toBeVisible();
}

/** Marks the document so a forced reload or replacement would be detected. */
async function markDocument(page: Page): Promise<number> {
    return page.evaluate(() => { Reflect.set(window, "transitionMarker", "kept"); return performance.timeOrigin; });
}

async function expectSameDocument(page: Page, timeOrigin: number): Promise<void> {
    expect(await page.evaluate(() => [Reflect.get(window, "transitionMarker"), performance.timeOrigin])).toEqual(["kept", timeOrigin]);
}

async function activateAndCheck(artifact: ArtifactName, fault: "none" | "discover-without-policy" = "none"): Promise<RouterState> {
    const routerState = await activateArtifact(artifact, fault);
    expect(routerState.active).toBe(artifact);
    expect(routerState.running).toEqual([artifact]);
    return routerState;
}

async function waitForActive(context: BrowserContext, generation: string): Promise<void> {
    await expect.poll(() => workerStates(context)).toContainEqual({ generation, state: "activated" });
}

async function attachEvidence(testInfo: TestInfo, name: string, value: unknown): Promise<void> {
    await testInfo.attach(name, { body: JSON.stringify(value, null, 2), contentType: "application/json" });
}

test("[identity] A: first installation verifies, stores only the shell and controls the next document", async ({ createIsolatedContext }, testInfo) => {
    const a = await activateAndCheck("generation-a");
    await takeRouterLog();
    const context = await openContext(createIsolatedContext, testInfo);
    const page = await context.newPage();
    const document = await page.goto("/");
    expect(document!.headers()["x-offline-generation"]).toBe(a.generation);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await expect.poll(() => workerStates(context)).toContainEqual({ generation: a.generation, state: "activated" });
    expect(await cacheNames(page)).toEqual([cacheNameOf(a.generation)]);
    expect(await cachePaths(page, cacheNameOf(a.generation))).toEqual(["/", "/__offline/install-record", "/discover"]);
    expect(await storedGeneration(page, cacheNameOf(a.generation), "/discover")).toBe(a.generation);
    await installAndControl(page);
    await page.goto("/tool/calculator");
    await expect.poll(() => storedGeneration(page, cacheNameOf(a.generation), "/tool/calculator")).toBe(a.generation);
    await waitForHydration(page);
    await calculate(page, "6*7", "42");
    const log = await takeRouterLog();
    await attachEvidence(testInfo, "scenario-a", { router: a, workerScriptRequests: log.filter(entry => entry.path === "/sw.js").length, caches: await cachePaths(page, cacheNameOf(a.generation)) });
});

test("[identity] B: restarting the same artifact keeps the worker and its cache", async ({ createIsolatedContext }, testInfo) => {
    const a = await activateAndCheck("generation-a");
    const context = await openContext(createIsolatedContext, testInfo);
    const page = await context.newPage();
    await page.goto("/");
    await installAndControl(page);
    await page.goto("/privacy");
    await expect.poll(() => storedGeneration(page, cacheNameOf(a.generation), "/privacy")).toBe(a.generation);
    const before = await page.request.get("/sw.js").then(response => response.text());
    const pathsBefore = await cachePaths(page, cacheNameOf(a.generation));

    const restarted = await restartArtifact();
    expect(restarted.generation, "a restart never creates a new generation").toBe(a.generation);
    expect(restarted.startCount["generation-a"]).toBeGreaterThan(a.startCount["generation-a"]);
    expect(await page.request.get("/sw.js").then(response => response.text())).toBe(before);
    await checkForUpdate(page);
    expect(await registrationOf(page)).toEqual({ active: "activated", waiting: null, installing: null, controlled: true });
    expect(await cacheNames(page)).toEqual([cacheNameOf(a.generation)]);
    expect(await cachePaths(page, cacheNameOf(a.generation))).toEqual(pathsBefore);

    await context.setOffline(true);
    try {
        const replayed = await page.goto("/privacy");
        expect(replayed!.status()).toBe(200);
        expect(replayed!.headers()["x-offline-generation"]).toBe(a.generation);
    } finally { await context.setOffline(false); }
    await attachEvidence(testInfo, "scenario-b", { generation: a.generation, startCount: restarted.startCount, workerBytesStable: true });
});

test("[transition] C-E: a new deployment waits for old tabs, never mixes documents and activates normally", async ({ createIsolatedContext }, testInfo) => {
    const a = await activateAndCheck("generation-a");
    const cacheA = cacheNameOf(a.generation);
    const context = await openContext(createIsolatedContext, testInfo);
    const calculator = await context.newPage();
    await calculator.goto("/robots.txt");
    await seedUnrelated(calculator);
    await calculator.goto("/tool/calculator");
    await installAndControl(calculator);
    const regex = await context.newPage();
    await regex.goto("/tool/regex-tester");
    expect(await regex.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await runRegex(regex, "za", 1);
    await calculator.getByLabel("Expression", { exact: true }).fill("7*8");
    const calculatorOrigin = await markDocument(calculator);
    const regexOrigin = await markDocument(regex);
    await expect.poll(() => storedGeneration(calculator, cacheA, "/tool/calculator")).toBe(a.generation);
    const pathsA = await cachePaths(calculator, cacheA);

    // C. New deployment with old tabs.
    const b = await activateAndCheck("generation-b");
    const cacheB = cacheNameOf(b.generation);
    expect(b.generation).not.toBe(a.generation);
    await checkForUpdate(calculator);
    expect(await registrationOf(calculator)).toEqual({ active: "activated", waiting: "installed", installing: null, controlled: true });
    expect(await workerStates(context)).toContainEqual({ generation: a.generation, state: "activated" });
    expect(await cachePaths(calculator, cacheB)).toEqual(["/", "/__offline/install-record", "/discover"]);
    expect(await cachePaths(calculator, cacheA)).toEqual(pathsA);
    await expect(calculator.getByLabel("Expression", { exact: true })).toHaveValue("7*8");
    await calculator.getByRole("button", { name: "=", exact: true }).click();
    await expect(calculator.locator("output")).toHaveText("56");
    await runRegex(regex, "zza", 2);
    await expectSameDocument(calculator, calculatorOrigin);
    await expectSameDocument(regex, regexOrigin);
    await expect(calculator.locator("[data-transition-witness]")).toHaveCount(0);
    expect((await registrationOf(regex)).waiting, "b keeps waiting while a controls tabs").toBe("installed");

    // D. Cross-generation document delivery while a is still active.
    const crossing = await context.newPage();
    const crossingDocument = await crossing.goto("/tool/calculator");
    expect(crossingDocument!.headers()["x-offline-generation"]).toBe(b.generation);
    await expect(crossing.locator("[data-transition-witness]")).toHaveCount(1);
    await calculate(crossing, "2+3", "5");
    expect(await storedGeneration(crossing, cacheA, "/tool/calculator"), "a never stores b's document").toBe(a.generation);
    expect(await cachePaths(crossing, cacheA), "a's cache gains nothing from b's tab").toEqual(pathsA);
    expect(await witnessEntries(crossing, cacheA)).toBe(0);
    await crossing.close();
    // Documented limitation: offline during the waiting interval, the active generation answers with its own coherent copy.
    await context.setOffline(true);
    const offline = await context.newPage();
    try {
        const replayed = await offline.goto("/tool/calculator");
        expect(replayed!.headers()["x-offline-generation"]).toBe(a.generation);
        await expect(offline.locator("[data-transition-witness]")).toHaveCount(0);
        await calculate(offline, "9-4", "5");
    } finally { await context.setOffline(false); }
    await offline.close();

    // E. Normal activation once no tab is controlled by a.
    await calculator.close();
    await regex.close();
    await waitForActive(context, b.generation!);
    const fresh = await context.newPage();
    const freshDocument = await fresh.goto("/tool/calculator");
    expect(freshDocument!.headers()["x-offline-generation"]).toBe(b.generation);
    expect(await fresh.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await expect(fresh.locator("[data-transition-witness]")).toHaveCount(1);
    await calculate(fresh, "3*3", "9");
    await expect.poll(() => storedGeneration(fresh, cacheB, "/tool/calculator")).toBe(b.generation);
    await expect.poll(() => witnessEntries(fresh, cacheB)).toBeGreaterThan(0);
    expect(await cacheNames(fresh)).toEqual([cacheB, UNRELATED].sort());
    await attachEvidence(testInfo, "scenario-c-e", { a: a.generation, b: b.generation, pathsA, finalCaches: await cacheNames(fresh), workerScriptRequests: (await takeRouterLog()).filter(entry => entry.path === "/sw.js").length });
});

test("[transition] F: a failed installation leaves the active generation and its cache untouched", async ({ createIsolatedContext }, testInfo) => {
    const a = await activateAndCheck("generation-a");
    const cacheA = cacheNameOf(a.generation);
    const context = await openContext(createIsolatedContext, testInfo);
    const page = await context.newPage();
    await page.goto("/tool/calculator");
    await installAndControl(page);
    await expect.poll(() => storedGeneration(page, cacheA, "/tool/calculator")).toBe(a.generation);
    const pathsA = await cachePaths(page, cacheA);

    const b = await activateAndCheck("generation-b", "discover-without-policy");
    await checkForUpdate(page);
    expect(await registrationOf(page)).toEqual({ active: "activated", waiting: null, installing: null, controlled: true });
    expect(await cacheNames(page), "the failed installation wrote and deleted nothing").toEqual([cacheA]);
    expect(await cachePaths(page, cacheA)).toEqual(pathsA);
    expect(await workerStates(context)).toContainEqual({ generation: a.generation, state: "activated" });
    await calculate(page, "8/2", "4");
    await context.setOffline(true);
    try {
        const replayed = await page.goto("/tool/calculator");
        expect(replayed!.headers()["x-offline-generation"]).toBe(a.generation);
        await calculate(page, "5+5", "10");
    } finally { await context.setOffline(false); }
    await activateAndCheck("generation-a");
    await attachEvidence(testInfo, "scenario-f", { a: a.generation, rejectedGeneration: b.generation, caches: await cacheNames(page) });
});

test("[transition] G: a superseded waiting generation never removes required caches", async ({ createIsolatedContext }, testInfo) => {
    const a = await activateAndCheck("generation-a");
    const cacheA = cacheNameOf(a.generation);
    const context = await openContext(createIsolatedContext, testInfo);
    const page = await context.newPage();
    await page.goto("/robots.txt");
    await seedUnrelated(page);
    await page.goto("/tool/calculator");
    await installAndControl(page);
    const pathsA = await cachePaths(page, cacheA);

    const b = await activateAndCheck("generation-b");
    await checkForUpdate(page);
    expect((await registrationOf(page)).waiting).toBe("installed");
    const c = await activateAndCheck("generation-c");
    expect(c.generation, "identical source still gives a new build its own generation").not.toBe(a.generation);
    await checkForUpdate(page);
    expect(await registrationOf(page)).toEqual({ active: "activated", waiting: "installed", installing: null, controlled: true });
    const waitingCaches = await cacheNames(page);
    expect(waitingCaches).toEqual([cacheA, cacheNameOf(b.generation), cacheNameOf(c.generation), UNRELATED].sort());
    expect(await cachePaths(page, cacheA)).toEqual(pathsA);
    await calculate(page, "1+1", "2");

    await page.close();
    await waitForActive(context, c.generation!);
    const fresh = await context.newPage();
    const document = await fresh.goto("/tool/calculator");
    expect(document!.headers()["x-offline-generation"]).toBe(c.generation);
    await expect(fresh.locator("[data-transition-witness]")).toHaveCount(0);
    await expect.poll(() => cacheNames(fresh)).toEqual([cacheNameOf(c.generation), UNRELATED].sort());
    await attachEvidence(testInfo, "scenario-g", { a: a.generation, b: b.generation, c: c.generation, waitingCaches, finalCaches: await cacheNames(fresh) });
});

test("[rollback] H: rolling back to an older artifact stays coherent and retires the newer cache", async ({ createIsolatedContext }, testInfo) => {
    const b = await activateAndCheck("generation-b");
    const cacheB = cacheNameOf(b.generation);
    const context = await openContext(createIsolatedContext, testInfo);
    const page = await context.newPage();
    await page.goto("/tool/calculator");
    await installAndControl(page);
    await expect(page.locator("[data-transition-witness]")).toHaveCount(1);
    await page.goto("/tool/regex-tester");
    await runRegex(page, "za", 1);
    await expect.poll(() => storedGeneration(page, cacheB, "/tool/regex-tester")).toBe(b.generation);
    await page.goto("/tool/calculator");
    await expect.poll(() => witnessEntries(page, cacheB)).toBeGreaterThan(0);

    const a = await activateAndCheck("generation-a");
    const cacheA = cacheNameOf(a.generation);
    await checkForUpdate(page);
    expect((await registrationOf(page)).waiting).toBe("installed");
    await page.close();
    await waitForActive(context, a.generation!);
    const fresh = await context.newPage();
    const document = await fresh.goto("/tool/calculator");
    expect(document!.headers()["x-offline-generation"]).toBe(a.generation);
    await expect(fresh.locator("[data-transition-witness]")).toHaveCount(0);
    await waitForHydration(fresh);
    await calculate(fresh, "4*4", "16");
    await expect.poll(() => storedGeneration(fresh, cacheA, "/tool/calculator")).toBe(a.generation);
    expect(await cacheNames(fresh), "the newer generation's cache is retired by install order, not by name").toEqual([cacheA]);
    expect(await witnessEntries(fresh, cacheA), "no b resource enters a's cache").toBe(0);
    // Pages warmed under the retired generation must be warmed again.
    expect(await storedGeneration(fresh, cacheA, "/tool/regex-tester")).toBe("absent");
    await context.setOffline(true);
    try {
        const unwarmed = await fresh.goto("/tool/regex-tester");
        expect(unwarmed!.status()).toBe(503);
    } finally { await context.setOffline(false); }
    await attachEvidence(testInfo, "scenario-h", { from: b.generation, to: a.generation, finalCaches: await cacheNames(fresh), rewarmRequired: ["/tool/regex-tester"] });
});

test("[legacy] I: the pre-M4 worker hands over to the generation worker, which retires the legacy cache", async ({ createIsolatedContext }, testInfo) => {
    const legacy = await activateAndCheck("legacy");
    expect(legacy.generation).toBeNull();
    const context = await openContext(createIsolatedContext, testInfo);
    const page = await context.newPage();
    await page.goto("/robots.txt");
    await seedUnrelated(page);
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    // The historical worker claims open pages immediately; that behavior belongs to the deployed legacy artifact.
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await page.goto("/privacy");
    await expect.poll(() => storedGeneration(page, LEGACY_CACHE, "/privacy")).toBe("none");
    expect(await workerStates(context)).toContainEqual({ generation: "legacy", state: "activated" });

    const a = await activateAndCheck("generation-a");
    const cacheA = cacheNameOf(a.generation);
    await checkForUpdate(page);
    expect(await registrationOf(page)).toEqual({ active: "activated", waiting: "installed", installing: null, controlled: true });
    expect(await cachePaths(page, cacheA), "the new generation never adopts legacy entries").toEqual(["/", "/__offline/install-record", "/discover"]);
    // Limitation: until it is replaced, the legacy worker keeps its own unchecked admission policy.
    await page.goto("/about");
    const legacyAdmittedNewDocument = await storedGeneration(page, LEGACY_CACHE, "/about");

    await page.close();
    await waitForActive(context, a.generation!);
    const fresh = await context.newPage();
    await fresh.goto("/");
    expect(await fresh.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await expect.poll(() => cacheNames(fresh)).toEqual([cacheA, UNRELATED].sort());
    await context.setOffline(true);
    try {
        const notMigrated = await fresh.goto("/privacy");
        expect(notMigrated!.status(), "legacy entries are never replayed").toBe(503);
        const shell = await fresh.goto("/");
        expect(shell!.headers()["x-offline-generation"]).toBe(a.generation);
    } finally { await context.setOffline(false); }
    await attachEvidence(testInfo, "scenario-i", { to: a.generation, legacyAdmittedNewDocument, finalCaches: await cacheNames(fresh) });
});

test("[transition] J: offline use and reconnection while an update waits keep each generation's documents apart", async ({ createIsolatedContext }, testInfo) => {
    const a = await activateAndCheck("generation-a");
    const cacheA = cacheNameOf(a.generation);
    const context = await openContext(createIsolatedContext, testInfo);
    const page = await context.newPage();
    await page.goto("/tool/calculator");
    await installAndControl(page);
    await expect.poll(() => storedGeneration(page, cacheA, "/tool/calculator")).toBe(a.generation);
    const b = await activateAndCheck("generation-b");
    await checkForUpdate(page);
    expect((await registrationOf(page)).waiting).toBe("installed");

    await context.setOffline(true);
    try {
        await calculate(page, "12/4", "3");
        const replayed = await page.goto("/tool/calculator");
        expect(replayed!.headers()["x-offline-generation"]).toBe(a.generation);
        const nonce = /'nonce-([^']+)'/.exec(replayed!.headers()["content-security-policy"] ?? "")?.[1];
        expect(nonce).toBeDefined();
        expect(await replayed!.text()).toContain(` nonce="${nonce}"`);
        await calculate(page, "2*5", "10");
    } finally { await context.setOffline(false); }

    const online = await page.goto("/tool/calculator");
    expect(online!.headers()["x-offline-generation"]).toBe(b.generation);
    await expect(page.locator("[data-transition-witness]")).toHaveCount(1);
    await calculate(page, "6+1", "7");
    expect(await storedGeneration(page, cacheA, "/tool/calculator"), "reconnection never stores b's document in a's cache").toBe(a.generation);
    expect(await witnessEntries(page, cacheA)).toBe(0);
    expect((await registrationOf(page)).waiting).toBe("installed");
    await attachEvidence(testInfo, "scenario-j", { a: a.generation, b: b.generation, caches: await cacheNames(page) });
});

test("[transition] K: losing cached entries yields explicit unavailability and normal recovery, never another route", async ({ createIsolatedContext }, testInfo) => {
    const a = await activateAndCheck("generation-a");
    const cacheA = cacheNameOf(a.generation);
    const context = await openContext(createIsolatedContext, testInfo);
    const page = await context.newPage();
    await page.goto("/");
    await installAndControl(page);
    await page.goto("/privacy");
    await expect.poll(() => storedGeneration(page, cacheA, "/privacy")).toBe(a.generation);

    await page.evaluate(async name => { await (await caches.open(name)).delete("/privacy"); }, cacheA);
    await context.setOffline(true);
    try {
        const lost = await page.goto("/privacy");
        expect(lost!.status()).toBe(503);
        expect(await lost!.text()).toContain("not available offline");
        const kept = await page.goto("/");
        expect(kept!.status()).toBe(200);
    } finally { await context.setOffline(false); }

    await page.evaluate(async name => { await caches.delete(name); }, cacheA);
    await context.setOffline(true);
    try {
        const evicted = await page.goto("/");
        expect(evicted!.status()).toBe(503);
    } finally { await context.setOffline(false); }

    const recovered = await page.goto("/privacy");
    expect(recovered!.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeVisible();
    await expect.poll(() => storedGeneration(page, cacheA, "/privacy")).toBe(a.generation);
    await attachEvidence(testInfo, "scenario-k", { a: a.generation, recoveredCache: await cachePaths(page, cacheA) });
});
