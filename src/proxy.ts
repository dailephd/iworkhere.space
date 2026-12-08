import { NextResponse, type NextRequest } from "next/server";
import { OFFLINE_GENERATION_HEADER, readOfflineGeneration } from "./app/sw.js/workerSource";

/*
 * Document security policy owner for the public application (v0.6.1 M2-R1, DEF-02).
 *
 * Every matched request receives a fresh nonce of 16 cryptographically random bytes. The proxy
 * replaces any caller-supplied x-nonce and Content-Security-Policy request headers, so rendering
 * only ever sees this nonce: Next.js reads it from the request policy and attaches it to its own
 * scripts, and the root layout attaches it to the theme initialization script. The same policy is
 * sent on the response. Scripts run only from this origin or with the nonce; there is no
 * 'unsafe-inline', and 'unsafe-eval' exists only in development builds (React diagnostics).
 *
 * Worker-capable resources (/_next/static/, /vendor/, /sw.js) are not matched: next.config.ts gives
 * them the worker policy, so no response carries two policies. Provider sources widen only when the
 * same flags that let a provider render are set.
 *
 * Every matched response also names the build's offline generation (v0.6.1 M4, DEF-04), so the service
 * worker stores and replays only documents of its own deployment, each with the policy it was sent with.
 */

const SELF = "'self'";
const TINYADZ_ORIGIN = "https://cdn.apitiny.net";
const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";
// Google documents no AdSense origin list. Its loader is trusted through the nonce ('strict-dynamic');
// its frames, images and connections need any HTTPS origin.
const ADSENSE_SOURCE = "https:";

interface ProviderFlag {
    adsense: boolean;
    tinyAdz: boolean;
    turnstile: boolean;
    development: boolean;
}

function readProviderFlag(): ProviderFlag {
    return {
        adsense: process.env.NEXT_PUBLIC_ADSENSE_ENABLED === "true",
        tinyAdz: process.env.TINYADZ_MODE === "demo" || process.env.TINYADZ_MODE === "live",
        turnstile: process.env.NEXT_PUBLIC_SUPPORT_ENABLED === "true",
        development: process.env.NODE_ENV === "development",
    };
}

function createNonce(): string {
    const byte = crypto.getRandomValues(new Uint8Array(16));
    return btoa(String.fromCharCode(...byte));
}

function buildDocumentPolicy(nonce: string, flag: ProviderFlag): string {
    const scriptSource = [SELF, `'nonce-${nonce}'`];
    // blob: URLs exist only when this origin's own script creates them (tool results and previews).
    const connectSource = [SELF, "blob:"];
    const imageSource = [SELF, "blob:", "data:"];
    const frameSource: string[] = [];
    if (flag.development) scriptSource.push("'unsafe-eval'");
    if (flag.adsense) {
        // Scripts inserted by a nonced script are trusted; host sources and 'self' no longer apply.
        scriptSource.push("'strict-dynamic'");
        connectSource.push(ADSENSE_SOURCE);
        imageSource.push(ADSENSE_SOURCE);
        frameSource.push(ADSENSE_SOURCE);
    }
    if (flag.tinyAdz) {
        // The TinyAdz loader requests its campaign data from its own origin (/api/gsc).
        scriptSource.push(TINYADZ_ORIGIN);
        connectSource.push(TINYADZ_ORIGIN);
    }
    if (flag.turnstile) {
        scriptSource.push(TURNSTILE_ORIGIN);
        frameSource.push(TURNSTILE_ORIGIN);
    }
    const directive: [string, string[]][] = [
        ["default-src", [SELF]],
        ["script-src", scriptSource],
        // Style attributes stay allowed; a nonce here would disable 'unsafe-inline' for them.
        ["style-src", [SELF, "'unsafe-inline'"]],
        ["img-src", imageSource],
        ["font-src", [SELF]],
        ["connect-src", connectSource],
        ["worker-src", [SELF]],
        ["frame-src", frameSource.length ? frameSource : ["'none'"]],
        ["object-src", ["'none'"]],
        ["base-uri", [SELF]],
        ["form-action", [SELF]],
        ["frame-ancestors", ["'none'"]],
        ["manifest-src", [SELF]],
    ];
    return directive.map(([name, source]) => `${name} ${source.join(" ")}`).join("; ");
}

function hasMalformedRouteParameter(pathname: string): boolean {
    if (!/^\/(?:tool|category|guide|workflows)\/[^/]*%[^/]*\/?$/.test(pathname)) return false;
    try {
        decodeURIComponent(pathname);
        return false;
    } catch (error) {
        if (!(error instanceof URIError)) throw error;
        return true;
    }
}

export function proxy(request: NextRequest): NextResponse {
    const nonce = createNonce();
    const policy = buildDocumentPolicy(nonce, readProviderFlag());
    // Standalone Next.js can report 500 while decoding a malformed dynamic segment.
    if (hasMalformedRouteParameter(request.nextUrl.pathname)) {
        return new NextResponse("Bad Request", {
            status: 400,
            headers: {
                "Cache-Control": "no-store",
                "Content-Security-Policy": policy,
                "Content-Type": "text/plain; charset=utf-8",
                "X-Robots-Tag": "noindex",
            },
        });
    }
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-nonce", nonce);
    requestHeaders.set("content-security-policy", policy);
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set("Content-Security-Policy", policy);
    const generation = readOfflineGeneration();
    if (generation !== undefined) response.headers.set(OFFLINE_GENERATION_HEADER, generation);
    return response;
}

export const config = {
    matcher: ["/((?!_next/static/|_next/image|vendor/|sw\\.js$).*)"],
};
