import { randomBytes } from "node:crypto";
import path from "node:path";
import { defineConfig } from "@playwright/test";
import { configuredLaunchProxy } from "./test/e2e/support/networkBoundary";
import { TRANSITION_ORIGIN, TRANSITION_ROOT_VARIABLE } from "./test/e2e/support/transitionControl";
import { MERGED_SWITCH_VARIABLE } from "./test/e2e/support/windowsLoopback";

const runId = process.env.E2E_RUN_ID ?? `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomBytes(4).toString("hex")}`;
process.env.E2E_RUN_ID = runId;
const reportDir = path.resolve("test-report", "e2e", runId);
const externalBaseUrl = process.env.E2E_BASE_URL;
// Windows loopback mitigation (DEF-09): set by the global setup, which workers inherit; absent elsewhere.
const mergedDisableFeatureSwitch = process.env[MERGED_SWITCH_VARIABLE];
// v0.6.1 M4 (DEF-04): the deployment-transition lane serves retained artifacts through one loopback router.
const transitionRoot = process.env[TRANSITION_ROOT_VARIABLE];
const baseURL = externalBaseUrl ?? (transitionRoot ? TRANSITION_ORIGIN : "http://127.0.0.1:3100");
const dedicatedLane = transitionRoot || process.env.E2E_SUPPORT_RUN === "true" ||
    process.env.NEXT_PUBLIC_ADSENSE_ENABLED === "true";
const applicationServer = {
    env: { NEXT_PUBLIC_VERCEL_ANALYTICS_ENABLED: "false", NEXT_PUBLIC_OBSERVABILITY_ENABLED: "false", OBSERVABILITY_PERSISTENCE_ENABLED: "false", OBSERVABILITY_DATABASE_URL: "" },
    command: "npm run start -- --hostname 127.0.0.1 --port 3100",
    url: "http://127.0.0.1:3100/api/health",
    reuseExistingServer: false,
    timeout: 60_000,
};
const transitionRouter = {
    ...applicationServer,
    command: "npx --no-install tsx test/e2e/support/generationRouter.ts",
    url: `${TRANSITION_ORIGIN}/api/health`,
};

process.stdout.write(`E2E_RUN_ID: ${runId}\nE2E report: ${reportDir}\n`);

export default defineConfig({
    testDir: "./test/e2e",
    // The reporting journey needs a support-enabled build, disposable storage and provider doubles; `npm run test:support-e2e` provisions them.
    // The deployment-transition journey needs retained artifacts behind the transition router.
    testIgnore: [
        ...(process.env.E2E_SUPPORT_RUN === "true" ? [] : ["**/support-report.spec.ts"]),
        ...(transitionRoot ? [] : ["**/service-worker-transition.spec.ts"]),
    ],
    // Provider isolation (DEF-28): the deny-by-default network boundary and the lane identity check.
    globalSetup: "./test/e2e/support/networkBoundary.setup.ts",
    fullyParallel: false,
    workers: process.env.GITHUB_ACTIONS === "true" && !dedicatedLane ? 2 : 1,
    retries: 0,
    outputDir: path.join(reportDir, "artifacts"),
    reporter: [
        ["list"],
        ["json", { outputFile: path.join(reportDir, "results.json") }],
        ["junit", { outputFile: path.join(reportDir, "results.xml") }],
        ["html", { outputFolder: path.join(reportDir, "html"), open: "never" }],
    ],
    use: {
        baseURL,
        browserName: "chromium",
        headless: true,
        trace: "retain-on-failure",
        screenshot: "only-on-failure",
        video: "off",
        // Every launched Chromium sends non-loopback traffic only to the deny proxy; it never forwards.
        launchOptions: {
            proxy: configuredLaunchProxy(baseURL),
            ...(mergedDisableFeatureSwitch ? { args: [mergedDisableFeatureSwitch] } : {}),
        },
    },
    projects: [
        { name: "desktop-chromium", use: { viewport: { width: 1280, height: 720 } } },
        { name: "mobile-chromium", use: { viewport: { width: 390, height: 844 } } },
    ],
    ...(externalBaseUrl ? {} : { webServer: transitionRoot ? transitionRouter : applicationServer }),
});
