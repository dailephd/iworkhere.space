import { SITE_URL } from "@/lib/seo";
import type { ActivityContext } from "@/module/analytics/type";
import type { MetricRequest } from "./metric";

export type DeploymentEnvironment = "production" | "preview" | "development" | "unknown";
export type TrafficClass = "owner" | "development" | "preview" | "automated_test" | "known_automated" | "external_candidate" | "unknown";
export type AcquisitionCategory = "search_referral" | "external_referral" | "internal_referral" | "no_referrer" | "unknown" | "not_applicable";

export function deploymentEnvironment(platform: string | undefined, node: string | undefined, vercel?: string): DeploymentEnvironment {
    if (vercel !== undefined && vercel !== "1") return "unknown";
    if (platform === undefined) return vercel === undefined && node === "development" ? "development" : "unknown";
    if ((platform === "production" || platform === "preview") && node === "production") return platform;
    if (platform === "development" && node === "development") return "development";
    return "unknown";
}

export function classifyTraffic(environment: DeploymentEnvironment, activity: ActivityContext): TrafficClass {
    if (environment === "preview" || environment === "development") return environment;
    if (environment !== "production" || activity === "unknown") return "unknown";
    if (activity === "owner") return "owner";
    if (activity === "test" || activity === "synthetic") return "automated_test";
    return "external_candidate";
}

const productionHost = new URL(SITE_URL).hostname;
const searchHosts = ["google.com", "bing.com", "search.yahoo.com", "duckduckgo.com"];

export function acquisitionCategory(metric: MetricRequest): AcquisitionCategory {
    if (metric.schemaVersion !== 2) return "unknown";
    if (metric.type !== "navigation" || metric.navigationType !== "initial") return "not_applicable";
    if (!metric.referrerHostname) return "no_referrer";
    const host = metric.referrerHostname.toLowerCase();
    if (host === productionHost) return "internal_referral";
    if (searchHosts.some(base => host === base || host.endsWith("." + base))) return "search_referral";
    return "external_referral";
}
