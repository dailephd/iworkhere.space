import type { BrowserContext, Route } from "@playwright/test";
import { ADSENSE_SCRIPT, TINYADZ_SCRIPT } from "../../../src/module/ad/config";
import { isDirectHost } from "./networkBoundary";
import type { ProviderLane } from "./providerLane";
import { TURNSTILE_WIDGET_DOUBLE, TURNSTILE_WIDGET_SCRIPT } from "./turnstileWidget";

/*
 * v0.6.1 M2-R2 (DEF-28): the browser-side half of the E2E provider isolation boundary.
 *
 * installProviderIsolation() puts one context route in front of every request a context makes to a
 * host that is not loopback or the application. Before the first navigation it decides, from the
 * lane alone, between two outcomes:
 *   - the exact provider loader the lane renders is fulfilled with a controlled double, in the
 *     browser, so nothing is sent anywhere;
 *   - everything else (another provider URL, a provider the lane does not render, any other
 *     external host) is aborted and recorded as unexpected.
 * A spec may still add its own provider routes for custom doubles: Playwright runs later and
 * page-level routes first. A spec route that falls back reaches this route; one that continues
 * reaches the network, where the deny-by-default proxy (networkBoundary.ts) refuses and records it.
 */

export type ProviderId = "adsense" | "tinyadz" | "turnstile";

export interface ProviderRequestRecord {
    /** The provider the destination belongs to, or "external" for any other non-local host. */
    provider: ProviderId | "external";
    disposition: "controlled" | "blocked";
    host: string;
    /** Path only: query strings and request bodies are never recorded. */
    path: string;
    resourceType: string;
}

export interface ProviderIsolation {
    lane: ProviderLane;
    record: ProviderRequestRecord[];
}

interface ProviderDouble {
    provider: ProviderId;
    url: string;
    body: string;
}

// The doubles count their own execution so positive controls can prove a loader really ran.
const ADSENSE_DOUBLE = "window.adsbygoogle = window.adsbygoogle || []; window.__e2eProviderDouble = Object.assign(window.__e2eProviderDouble || {}, { adsense: ((window.__e2eProviderDouble || {}).adsense || 0) + 1 });";
const TINYADZ_DOUBLE = "window.__e2eProviderDouble = Object.assign(window.__e2eProviderDouble || {}, { tinyadz: ((window.__e2eProviderDouble || {}).tinyadz || 0) + 1 });";

const PROVIDER_HOST: Record<ProviderId, string[]> = {
    adsense: ["googlesyndication.com", "doubleclick.net", "googleadservices.com", "googletagservices.com", "adtrafficquality.google", "fundingchoicesmessages.google.com", "adservice.google.com"],
    tinyadz: ["apitiny.net"],
    turnstile: ["challenges.cloudflare.com"],
};

function matchesDomain(hostname: string, domain: string): boolean {
    return hostname === domain || hostname.endsWith(`.${domain}`);
}

/** The provider a URL belongs to, or null. AdSense also answers on google.com/pagead. */
export function classifyProviderUrl(url: URL): ProviderId | null {
    const hostname = url.hostname.toLowerCase();
    for (const provider of Object.keys(PROVIDER_HOST) as ProviderId[]) {
        if (PROVIDER_HOST[provider].some(domain => matchesDomain(hostname, domain))) return provider;
    }
    if ((hostname === "google.com" || hostname === "www.google.com") && url.pathname.startsWith("/pagead/")) return "adsense";
    return null;
}

/** The controlled loaders a lane renders. Nothing outside this list is ever answered. */
export function laneDoubles(lane: ProviderLane): ProviderDouble[] {
    const doubles: ProviderDouble[] = [];
    if (lane.adsense) doubles.push({ provider: "adsense", url: ADSENSE_SCRIPT, body: ADSENSE_DOUBLE });
    if (lane.tinyAdz) doubles.push({ provider: "tinyadz", url: TINYADZ_SCRIPT, body: TINYADZ_DOUBLE });
    if (lane.turnstile) doubles.push({ provider: "turnstile", url: TURNSTILE_WIDGET_SCRIPT, body: TURNSTILE_WIDGET_DOUBLE });
    return doubles;
}

export function createProviderIsolation(lane: ProviderLane): ProviderIsolation {
    return { lane, record: [] };
}

async function decide(isolation: ProviderIsolation, route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    const provider = classifyProviderUrl(url) ?? "external";
    const double = request.method() === "GET" ? laneDoubles(isolation.lane).find(candidate => candidate.url === url.href) : undefined;
    isolation.record.push({
        provider,
        disposition: double ? "controlled" : "blocked",
        host: url.hostname,
        path: url.pathname,
        resourceType: request.resourceType(),
    });
    if (double) {
        await route.fulfill({
            status: 200,
            contentType: "application/javascript",
            headers: { "access-control-allow-origin": "*", "cache-control": "no-store" },
            body: double.body,
        });
        return;
    }
    await route.abort("blockedbyclient");
}

/** Installs the boundary on a context. Call before the context's first navigation. */
export async function installProviderIsolation(context: BrowserContext, isolation: ProviderIsolation, baseURL: string | undefined): Promise<void> {
    await context.route(url => !isDirectHost(url.hostname, baseURL), route => decide(isolation, route));
}

export function unexpectedProviderRequests(isolation: ProviderIsolation): ProviderRequestRecord[] {
    return isolation.record.filter(entry => entry.disposition === "blocked");
}

export function controlledProviderRequests(isolation: ProviderIsolation): ProviderRequestRecord[] {
    return isolation.record.filter(entry => entry.disposition === "controlled");
}
