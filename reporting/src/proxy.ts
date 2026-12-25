import { NextResponse, type NextRequest } from "next/server";

/*
 * Document security policy owner for Reporting pages (v0.6.1 M2-R1, DEF-02). Access control stays
 * with the application OAuth/MCP gate: this proxy only adds a request-specific nonce policy and never
 * reads, changes or rejects authorization. It does not match /mcp, /.well-known/ or hashed build
 * output; next.config.ts gives those the M2 policy, so no response carries two policies.
 *
 * Each request receives a fresh nonce of 16 cryptographically random bytes; caller-supplied x-nonce
 * and Content-Security-Policy request headers are replaced, and Next.js attaches the nonce from the
 * request policy to its own scripts. Scripts run only with the nonce or when a nonced script loads
 * them ('strict-dynamic'), because the Stytch browser SDK documents no script origins. 'self' is a
 * fallback for browsers without 'strict-dynamic' and is ignored by those that support it. Connection,
 * frame, image and form sources stay unrestricted until the Stytch sign-in journey can be qualified
 * with live credentials (recorded under DEF-02).
 */
function createNonce(): string {
    const byte = crypto.getRandomValues(new Uint8Array(16));
    return btoa(String.fromCharCode(...byte));
}

function buildDocumentPolicy(nonce: string): string {
    const script = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"];
    if (process.env.NODE_ENV === "development") script.push("'unsafe-eval'"); // React development diagnostics only.
    return [`script-src ${script.join(" ")}`, "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'"].join("; ");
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
    matcher: ["/((?!_next/static/|_next/image|mcp$|\\.well-known/).*)"],
};
