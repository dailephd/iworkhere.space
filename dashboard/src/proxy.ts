import { NextResponse, type NextRequest } from "next/server";

/*
 * Document security policy owner for the Dashboard (v0.6.1 M2-R1, DEF-02). Vercel Authentication
 * protects every deployment in front of it; this policy limits what a rendered document may run.
 * Each request receives a fresh nonce of 16 cryptographically random bytes; caller-supplied x-nonce
 * and Content-Security-Policy request headers are replaced, and Next.js attaches the nonce from the
 * request policy to its own scripts. The Dashboard loads only its own resources and has no workers.
 * Hashed build output is not matched: next.config.ts gives it a resource policy, so no response
 * carries two policies.
 */
function createNonce(): string {
    const byte = crypto.getRandomValues(new Uint8Array(16));
    return btoa(String.fromCharCode(...byte));
}

function buildDocumentPolicy(nonce: string): string {
    const script = ["'self'", `'nonce-${nonce}'`];
    if (process.env.NODE_ENV === "development") script.push("'unsafe-eval'"); // React development diagnostics only.
    return [
        "default-src 'self'",
        `script-src ${script.join(" ")}`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self'",
        "font-src 'self'",
        "connect-src 'self'",
        "worker-src 'none'",
        "frame-src 'none'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
        "manifest-src 'self'",
    ].join("; ");
}

export function proxy(request: NextRequest): NextResponse {
    const nonce = createNonce();
    const policy = buildDocumentPolicy(nonce);
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-nonce", nonce);
    requestHeaders.set("content-security-policy", policy);
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set("Content-Security-Policy", policy);
    return response;
}

export const config = {
    matcher: ["/((?!_next/static/|_next/image).*)"],
};
