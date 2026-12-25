/*
 * v0.6.1 M2-R2 (DEF-28): the one test-side statement of which advertising and support providers an
 * E2E run expects. Specs read the lane from here instead of interpreting individual variables, so a
 * scenario named for one configuration cannot run merely because one of several flags matches.
 *
 * The lane comes from the existing variables (docs/TESTING.md):
 *   E2E_ADS_ENABLED=true                 AdSense build (NEXT_PUBLIC_ADSENSE_ENABLED=true)
 *   E2E_SUPPORT_RUN=true                 support-enabled build without advertising
 *   Set both E2E flags for the support build that requests and suppresses AdSense.
 *   NEXT_PUBLIC_ADSENSE_ENABLED=true with a non-production VERCEL_ENV and no E2E_ADS_ENABLED:
 *                                        preview denial build
 * The global setup compares the lane with what the server actually serves before any test runs.
 */

/** The variables a lane is read from; process.env satisfies it. */
export type VariableMap = Readonly<Record<string, string | undefined>>;

export type ProviderLaneId = "default-off" | "support-only" | "adsense" | "support" | "preview";

export interface ProviderLane {
    id: ProviderLaneId;
    /** The AdSense loader is rendered on eligible tool pages. */
    adsense: boolean;
    /** The support dialog loads the Turnstile widget script. */
    turnstile: boolean;
}

/** What the running server reveals about its build and runtime configuration. */
export interface ServedIdentity {
    /** The document policy carries 'strict-dynamic' (NEXT_PUBLIC_ADSENSE_ENABLED=true). */
    adsensePolicy: boolean;
    /** An eligible tool's HTML renders the AdSense loader. */
    adsenseRendered: boolean;
    /** The document policy admits Turnstile (NEXT_PUBLIC_SUPPORT_ENABLED=true). */
    supportPolicy: boolean;
}


const EXPECTED_IDENTITY: Record<ProviderLaneId, ServedIdentity> = {
    "default-off": { adsensePolicy: false, adsenseRendered: false, supportPolicy: false },
    "support-only": { adsensePolicy: false, adsenseRendered: false, supportPolicy: true },
    adsense: { adsensePolicy: true, adsenseRendered: true, supportPolicy: false },
    // Support suppresses rendering of AdSense; policy sources follow the build flags.
    support: { adsensePolicy: true, adsenseRendered: false, supportPolicy: true },
    // Preview denies rendering; the policy follows the public build flag.
    preview: { adsensePolicy: true, adsenseRendered: false, supportPolicy: false },
};

export function resolveProviderLane(environment: VariableMap = process.env): ProviderLane {
    const adsenseRequested = environment.E2E_ADS_ENABLED === "true";
    const supportRun = environment.E2E_SUPPORT_RUN === "true";
    const deployment = environment.VERCEL_ENV;
    const previewRequested = environment.NEXT_PUBLIC_ADSENSE_ENABLED === "true" && Boolean(deployment) && deployment !== "production";

    if (previewRequested && (adsenseRequested || supportRun)) {
        throw new Error(`Inconsistent provider lane: VERCEL_ENV=${deployment} denies advertising, but E2E_ADS_ENABLED or E2E_SUPPORT_RUN request a provider scenario.`);
    }
    if (supportRun && adsenseRequested) return { id: "support", adsense: false, turnstile: true };
    if (adsenseRequested) return { id: "adsense", adsense: true, turnstile: false };
    if (previewRequested) return { id: "preview", adsense: false, turnstile: false };
    if (supportRun) return { id: "support-only", adsense: false, turnstile: true };
    return { id: "default-off", adsense: false, turnstile: false };
}

export function expectedServedIdentity(lane: ProviderLane): ServedIdentity {
    return EXPECTED_IDENTITY[lane.id];
}

/** Every disagreement between the test lane and the served build, as readable statements. */
export function servedIdentityMismatch(lane: ProviderLane, served: ServedIdentity): string[] {
    const expected = expectedServedIdentity(lane);
    return (Object.keys(expected) as (keyof ServedIdentity)[])
        .filter(name => expected[name] !== served[name])
        .map(name => `${name}: lane ${lane.id} expects ${expected[name]}, server reports ${served[name]}`);
}

export function readServedIdentity(documentPolicy: string, eligibleToolHtml: string): ServedIdentity {
    const scriptSource = /(?:^|;)\s*script-src ([^;]*)/.exec(documentPolicy)?.[1].split(/\s+/) ?? [];
    return {
        adsensePolicy: scriptSource.includes("'strict-dynamic'"),
        adsenseRendered: eligibleToolHtml.includes('id="google-adsense"') || eligibleToolHtml.includes("pagead/js/adsbygoogle.js"),
        supportPolicy: scriptSource.includes("https://challenges.cloudflare.com"),
    };
}
