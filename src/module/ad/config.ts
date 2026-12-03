import { isToolCategory } from "@/module/tool/category";

export const ADSENSE_CLIENT = "ca-pub-7976885058339852";
export const ADSENSE_SLOT = { header: "4100977160", right: "2496999884" } as const;
export const ADSENSE_SCRIPT = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`;
export const ADS_TXT = "google.com, pub-7976885058339852, DIRECT, f08c47fec0942fa0\n";
export type AdPlacement = keyof typeof ADSENSE_SLOT;
/**
 * A supplied deployment environment other than "production" (preview,
 * development, custom or empty) denies serving. An absent value keeps the
 * standalone behavior. Only the server eligibility boundary supplies it.
 */
export function adsenseEnabled(flag = process.env.NEXT_PUBLIC_ADSENSE_ENABLED, mode = process.env.NODE_ENV, deploymentEnvironment?: string): boolean {
    if (deploymentEnvironment !== undefined && deploymentEnvironment !== "production") return false;
    return flag === "true" && mode === "production";
}

/** Shared server gate for AdSense rendering and its document boundary. */
export function adsensePageEnabled(): boolean {
    return process.env.NEXT_PUBLIC_SUPPORT_ENABLED !== "true" &&
        adsenseEnabled(process.env.NEXT_PUBLIC_ADSENSE_ENABLED, process.env.NODE_ENV, process.env.VERCEL_ENV);
}

export const TINYADZ_SCRIPT = "https://cdn.apitiny.net/scripts/v2.0/main.js";
export const TINYADZ_SITE_ID = "6b0edcc96d8c8bff56d27588";
export type TinyAdzMode = "off" | "demo" | "live";

interface TinyAdzEnvironment {
    mode?: string;
    nodeEnvironment?: string;
    deploymentEnvironment?: string;
    supportEnabled?: boolean;
}

/**
 * Deployment eligibility only. Whether a visitor agreed to advertising is a
 * separate browser decision owned by preference.client.ts.
 */
export function resolveTinyAdzMode({
    mode,
    nodeEnvironment,
    deploymentEnvironment,
    supportEnabled,
}: TinyAdzEnvironment): TinyAdzMode {
    // The support dialog can collect private input directly in the shared shell.
    if (supportEnabled) return "off";
    if (mode === "demo" && (deploymentEnvironment === undefined || deploymentEnvironment === "development")) return "demo";
    if (mode === "live" && nodeEnvironment === "production" && deploymentEnvironment === "production") return "live";
    return "off";
}

/** Shared server gate for the root layout and the privacy page control. */
export function tinyAdzPageMode(): TinyAdzMode {
    return resolveTinyAdzMode({
        mode: process.env.TINYADZ_MODE,
        nodeEnvironment: process.env.NODE_ENV,
        deploymentEnvironment: process.env.VERCEL_ENV,
        supportEnabled: process.env.NEXT_PUBLIC_SUPPORT_ENABLED === "true",
    });
}

export function tinyAdzDocumentAllowed(mode: TinyAdzMode, hostname: string): boolean {
    return mode === "live" || (mode === "demo" && ["localhost", "127.0.0.1", "[::1]"].includes(hostname));
}

export function isTinyAdzRoute(pathname: string): boolean {
    if (pathname === "/" || pathname === "/discover") return true;
    const category = /^\/category\/([^/]+)$/.exec(pathname)?.[1];
    return category !== undefined && isToolCategory(category);
}
