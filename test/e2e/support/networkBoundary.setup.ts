import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { FullConfig } from "@playwright/test";
import { CANARY_HOST, NETWORK_BOUNDARY_ENV, directHostList, startDenyProxy } from "./networkBoundary";
import { expectedServedIdentity, readServedIdentity, resolveProviderLane, servedIdentityMismatch } from "./providerLane";
import { MERGED_SWITCH_VARIABLE, loopbackMitigationApplies, mergedDisableFeatureSwitch, readDefaultCommandLine } from "./windowsLoopback";

/*
 * v0.6.1 M2-R2 (DEF-28) global setup, run once by the Playwright runner after the web server is up
 * and before any worker starts:
 *   1. starts the deny-by-default proxy and publishes its origin to the workers, whose Chromium
 *      launch configuration (playwright.config.ts) points at it;
 *   2. resolves the test lane and refuses to run when the served build disagrees with it;
 *   3. at teardown writes the sanitized boundary evidence next to the run's reports and fails the
 *      run if anything other than the per-worker canary reached the proxy.
 * v0.6.1 M6 (DEF-09): on Windows loopback runs it also publishes the merged --disable-features switch
 * (see windowsLoopback.ts).
 */

/** The eligible tool whose HTML reveals whether the AdSense loader renders. */
const ELIGIBLE_TOOL = "/tool/calculator";

export default async function globalSetup(config: FullConfig): Promise<() => Promise<void>> {
    const lane = resolveProviderLane();
    const baseURL = config.projects[0]?.use.baseURL;
    if (!baseURL) throw new Error("The network boundary needs the configured baseURL.");

    const home = await fetch(new URL("/", baseURL));
    const documentPolicy = home.headers.get("content-security-policy") ?? "";
    const eligibleHtml = await (await fetch(new URL(ELIGIBLE_TOOL, baseURL))).text();
    const served = readServedIdentity(documentPolicy, eligibleHtml);
    const mismatch = servedIdentityMismatch(lane, served);
    if (mismatch.length > 0) {
        throw new Error(`The served build does not match test lane "${lane.id}"; refusing to run.\n  ${mismatch.join("\n  ")}`);
    }

    delete process.env[MERGED_SWITCH_VARIABLE];
    if (loopbackMitigationApplies(process.platform, baseURL, process.env)) {
        process.env[MERGED_SWITCH_VARIABLE] = mergedDisableFeatureSwitch(await readDefaultCommandLine());
    }
    process.stdout.write(`E2E Windows loopback mitigation: ${process.env[MERGED_SWITCH_VARIABLE] ? "on" : "off"}\n`);

    const proxy = await startDenyProxy();
    process.env[NETWORK_BOUNDARY_ENV] = proxy.origin;
    process.stdout.write(`E2E provider lane: ${lane.id}; network boundary: ${proxy.origin}; direct hosts: ${directHostList(baseURL).join(", ")}\n`);

    return async () => {
        const unexpected = proxy.attempts.filter(attempt => attempt.host !== CANARY_HOST);
        const runId = process.env.E2E_RUN_ID ?? "unknown-run";
        const reportDir = path.resolve("test-report", "e2e", runId);
        mkdirSync(reportDir, { recursive: true });
        writeFileSync(path.join(reportDir, "network-boundary.json"), JSON.stringify({
            runId,
            lane,
            servedIdentity: served,
            expectedServedIdentity: expectedServedIdentity(lane),
            directHosts: directHostList(baseURL),
            canaryAttempts: proxy.attempts.length - unexpected.length,
            unexpectedAttempts: unexpected,
            unobservable: [
                "Node-side APIRequestContext and test-process fetch calls (application and loopback fixtures only).",
                "Traffic of processes other than the Chromium instances launched with this configuration.",
                "Loopback destinations, which bypass the proxy by design.",
            ],
        }, null, 2));
        await proxy.close();
        if (unexpected.length > 0) {
            throw new Error(`The network boundary refused ${unexpected.length} request(s) that escaped the browser-side isolation: ${unexpected.map(attempt => `${attempt.method} ${attempt.host}:${attempt.port}`).join(", ")}`);
        }
    };
}
