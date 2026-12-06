/*
 * v0.6.1 M2-R2 (DEF-28): the one test-side statement of which advertising and support providers an
 * E2E run expects. Specs read the lane from here instead of interpreting individual variables, so a
 * scenario named for one configuration cannot run merely because one of several flags matches.
 *
 * The lane comes from the existing variables (docs/TESTING.md):
 *   E2E_ADS_ENABLED=true                 AdSense build (NEXT_PUBLIC_ADSENSE_ENABLED=true)
 *   E2E_TINYADZ_MODE=demo                TINYADZ_MODE=demo build
 *   E2E_TINYADZ_MODE=coexist             TINYADZ_MODE=demo and the AdSense build
 *   E2E_TINYADZ_MODE=support             both providers requested in a support-enabled build
 *   E2E_SUPPORT_RUN=true                 support-enabled build without advertising
 *   NEXT_PUBLIC_ADSENSE_ENABLED=true with a non-production VERCEL_ENV and no E2E_ADS_ENABLED:
 *                                        preview denial build
 * The global setup compares the lane with what the server actually serves before any test runs.
 */

/** The variables a lane is read from; process.env satisfies it. */
export type VariableMap = Readonly<Record<string, string | undefined>>;

export type ProviderLaneId = "default-off" | "support-only" | "adsense" | "tinyadz-demo" | "coexist" | "support" | "preview";

export interface ProviderLane {
    id: ProviderLaneId;
    /** The AdSense loader is rendered on eligible tool pages. */
    adsense: boolean;
    /** The demo TinyAdz loader is rendered on eligible catalog pages. */
    tinyAdz: boolean;
    /** The support dialog loads the Turnstile widget script. */
    turnstile: boolean;
}

/** What the running server reveals about its build and runtime configuration. */
export interface ServedIdentity {
    /** The document policy carries 'strict-dynamic' (NEXT_PUBLIC_ADSENSE_ENABLED=true). */
    adsensePolicy: boolean;
    /** An eligible tool's HTML renders the AdSense loader. */
    adsenseRendered: boolean;
    /** The document policy admits the TinyAdz origin (TINYADZ_MODE demo or live). */
    tinyAdzPolicy: boolean;
    /** The document policy admits Turnstile (NEXT_PUBLIC_SUPPORT_ENABLED=true). */
    supportPolicy: boolean;
}

const TINYADZ_MODE = ["off", "demo", "coexist", "support"];

const EXPECTED_IDENTITY: Record<ProviderLaneId, ServedIdentity> = {
    "default-off": { adsensePolicy: false, adsenseRendered: false, tinyAdzPolicy: false, supportPolicy: false },
    "support-only": { adsensePolicy: false, adsenseRendered: false, tinyAdzPolicy: false, supportPolicy: true },
    adsense: { adsensePolicy: true, adsenseRendered: true, tinyAdzPolicy: false, supportPolicy: false },
    "tinyadz-demo": { adsensePolicy: false, adsenseRendered: false, tinyAdzPolicy: true, supportPolicy: false },
    coexist: { adsensePolicy: true, adsenseRendered: true, tinyAdzPolicy: true, supportPolicy: false },
    // Support suppresses rendering of both providers; their policy sources follow the build flags.
    support: { adsensePolicy: true, adsenseRendered: false, tinyAdzPolicy: true, supportPolicy: true },
    // Preview denies rendering; the policy follows the public build flag.
    preview: { adsensePolicy: true, adsenseRendered: false, tinyAdzPolicy: false, supportPolicy: false },
};

export function resolveProviderLane(environment: VariableMap = process.env): ProviderLane {
    const tinyAdzMode = environment.E2E_TINYADZ_MODE ?? "off";
    if (!TINYADZ_MODE.includes(tinyAdzMode)) {
        throw new Error(`E2E_TINYADZ_MODE must be one of ${TINYADZ_MODE.join(", ")}; received "${tinyAdzMode}".`);
    }
    const adsenseRequested = environment.E2E_ADS_ENABLED === "true";
    const supportRun = environment.E2E_SUPPORT_RUN === "true";
    const deployment = environment.VERCEL_ENV;
    const previewRequested = environment.NEXT_PUBLIC_ADSENSE_ENABLED === "true" && Boolean(deployment) && deployment !== "production";

    if (previewRequested && (adsenseRequested || tinyAdzMode !== "off" || supportRun)) {
        throw new Error(`Inconsistent provider lane: VERCEL_ENV=${deployment} denies advertising, but E2E_ADS_ENABLED, E2E_TINYADZ_MODE or E2E_SUPPORT_RUN request a provider scenario.`);
    }
    if (tinyAdzMode === "support") return { id: "support", adsense: false, tinyAdz: false, turnstile: true };
    if (supportRun && (adsenseRequested || tinyAdzMode !== "off")) {
        throw new Error("Inconsistent provider lane: E2E_SUPPORT_RUN suppresses advertising; use E2E_TINYADZ_MODE=support for the support lane with both providers requested.");
    }
    if (tinyAdzMode === "coexist") return { id: "coexist", adsense: true, tinyAdz: true, turnstile: false };
    if (tinyAdzMode === "demo") {
        if (adsenseRequested) throw new Error("Inconsistent provider lane: E2E_ADS_ENABLED with E2E_TINYADZ_MODE=demo; use E2E_TINYADZ_MODE=coexist for both providers.");
        return { id: "tinyadz-demo", adsense: false, tinyAdz: true, turnstile: false };
    }
    if (adsenseRequested) return { id: "adsense", adsense: true, tinyAdz: false, turnstile: false };
    if (previewRequested) return { id: "preview", adsense: false, tinyAdz: false, turnstile: false };
    if (supportRun) return { id: "support-only", adsense: false, tinyAdz: false, turnstile: true };
    return { id: "default-off", adsense: false, tinyAdz: false, turnstile: false };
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
        tinyAdzPolicy: scriptSource.includes("https://cdn.apitiny.net"),
        supportPolicy: scriptSource.includes("https://challenges.cloudflare.com"),
    };
}
