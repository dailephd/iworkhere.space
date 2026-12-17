import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import type { ProviderLaneId } from "../test/e2e/support/providerLane";
import { removeAmbientConfiguration } from "../test/setup/ambientConfiguration";

/*
 * v0.6.1 M6 (DEF-16, DEF-20): the configured browser lanes that need their own production build.
 * `npm run test:e2e:lane -- <name>` removes inherited application configuration, builds with exactly the
 * lane's variables and runs its specifications with the same variables at runtime. CI runs the same names.
 * No lane contacts a live provider: the Playwright isolation boundary and its served-identity check apply.
 */

export interface E2eLane {
    name: string;
    /** The lane the test side must resolve from this configuration (test/e2e/support/providerLane.ts). */
    providerLane: ProviderLaneId;
    /** Variables the build and the server both need. */
    build: Record<string, string>;
    /** Variables only the tests read. */
    test: Record<string, string>;
    spec: readonly string[];
    grep?: string;
}

const PROVIDER_SPEC = [
    "ads-eligibility", "browser-launch", "production-integration", "provider-isolation", "security-headers",
    "site-title-navigation", "theme", "tinyadz", "v050-discovery-privacy", "v060-catalog-privacy",
    "v070-catalog-privacy", "v080-catalog-privacy",
];
const SUPPORT_SITE_KEY = "e2e-site-key";
const ADSENSE = { NEXT_PUBLIC_ADSENSE_ENABLED: "true" };
const SUPPORT = { NEXT_PUBLIC_SUPPORT_ENABLED: "true", NEXT_PUBLIC_SUPPORT_TURNSTILE_SITE_KEY: SUPPORT_SITE_KEY };

export const E2E_LANE: readonly E2eLane[] = [
    { name: "support-only", providerLane: "support-only", build: SUPPORT, test: { E2E_SUPPORT_RUN: "true" }, spec: ["browser-launch", "footer-flow", "v0.4.2-integration", "v0.4.3-contact-footer"] },
    { name: "adsense", providerLane: "adsense", build: ADSENSE, test: { E2E_ADS_ENABLED: "true" }, spec: [...PROVIDER_SPEC, "sitewide-tool-theme"] },
    { name: "tinyadz-demo", providerLane: "tinyadz-demo", build: { TINYADZ_MODE: "demo" }, test: { E2E_TINYADZ_MODE: "demo" }, spec: [...PROVIDER_SPEC, "sitewide-tool-theme"] },
    { name: "coexist", providerLane: "coexist", build: { ...ADSENSE, TINYADZ_MODE: "demo" }, test: { E2E_TINYADZ_MODE: "coexist" }, spec: [...PROVIDER_SPEC, "sitewide-tool-theme"] },
    // Preview denies advertising and indexing; it is the only execution of the preview robots boundary.
    { name: "preview", providerLane: "preview", build: { ...ADSENSE, VERCEL_ENV: "preview" }, test: {}, spec: [...PROVIDER_SPEC, "sitewide-tool-theme"] },
    { name: "support-providers", providerLane: "support", build: { ...ADSENSE, ...SUPPORT, TINYADZ_MODE: "demo" }, test: { E2E_TINYADZ_MODE: "support" }, spec: [...PROVIDER_SPEC, "v0.4.3-contact-footer"] },
    // Isolated enabled-transport tests. The OCR canary needs this build without repeating the ordinary OCR suite.
    {
        name: "discovery-enabled",
        providerLane: "adsense",
        build: { ...ADSENSE, NEXT_PUBLIC_OBSERVABILITY_ENABLED: "true" },
        test: { E2E_ADS_ENABLED: "true", V050_ADS_BASE_URL: "http://127.0.0.1:3100", OCR_R3_ENABLED_TRANSPORT: "true" },
        spec: ["browser-launch", "v050-discovery-privacy", "v090-image-ocr"],
        grep: /browser-launch\.spec\.ts|v050-discovery-privacy\.spec\.ts|B-E2E05 native vendor diagnostic canaries stay out of application surfaces/.source,
    },
];

/** Safe defaults every lane starts from: no vendor analytics, no telemetry transport, no persistence, no ads. */
const DEFAULT_VARIABLE: Record<string, string> = {
    NEXT_PUBLIC_VERCEL_ANALYTICS_ENABLED: "false", NEXT_PUBLIC_OBSERVABILITY_ENABLED: "false", NEXT_PUBLIC_ADSENSE_ENABLED: "false",
    OBSERVABILITY_PERSISTENCE_ENABLED: "false", NEXT_TELEMETRY_DISABLED: "1",
};
/** Harness inputs a caller may choose; every other application or lane variable is replaced. */
const CALLER_CHOICE = ["E2E_RUN_ID", "E2E_DISABLE_TCP_PORT_RANDOMIZATION_WIN"];

/** The child environment for one phase. The parent process environment is never modified. */
export function laneEnvironment(parent: Record<string, string | undefined>, variable: Record<string, string>): NodeJS.ProcessEnv {
    const environment: Record<string, string | undefined> = { ...parent };
    removeAmbientConfiguration(environment);
    delete environment.V050_ADS_BASE_URL;
    delete environment.NODE_ENV;
    for (const name of CALLER_CHOICE) if (parent[name] !== undefined) environment[name] = parent[name];
    return { ...environment, ...DEFAULT_VARIABLE, ...variable } as NodeJS.ProcessEnv;
}

export function findLane(name: string): E2eLane {
    const lane = E2E_LANE.find(value => value.name === name);
    if (!lane) throw new Error(`Unknown E2E lane "${name}". Lanes: ${E2E_LANE.map(value => value.name).join(", ")}.`);
    return lane;
}

function npm(args: string[], env: NodeJS.ProcessEnv): number {
    const windows = process.platform === "win32";
    const result = spawnSync(windows ? process.env.ComSpec ?? "cmd.exe" : "npm", windows ? ["/d", "/s", "/c", ["npm", ...args].join(" ")] : args, { env, stdio: "inherit", windowsHide: true });
    if (result.error) process.stderr.write(`npm ${args.join(" ")} could not run: ${result.error.message}\n`);
    return result.error ? 1 : result.status ?? 1;
}

function runLane(argument: string[]): number {
    const [name, ...rest] = argument;
    const lane = findLane(name ?? "");
    const runId = process.env.E2E_RUN_ID ?? `lane-${lane.name}-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomBytes(4).toString("hex")}`;
    process.stdout.write(`E2E lane: ${lane.name}; build variables: ${Object.keys(lane.build).sort().join(", ")}; E2E_RUN_ID: ${runId}\n`);
    const built = npm(["run", "build"], laneEnvironment(process.env, lane.build));
    if (built !== 0) return built;
    const spec = lane.spec.map(value => `${value}.spec.ts`);
    const grep = lane.grep ? ["--grep", process.platform === "win32" ? `"${lane.grep}"` : lane.grep] : [];
    return npm(["run", "test:e2e", "--", ...spec, ...grep, ...rest], laneEnvironment(process.env, { ...lane.build, ...lane.test, E2E_RUN_ID: runId }));
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("script/e2eLane.ts")) {
    process.exitCode = runLane(process.argv.slice(2));
}
