import type { NextConfig } from "next";
import path from "node:path";

/*
 * Response security headers (v0.6.1 M2 and M2-R1, DEF-02). Reporting access is the application-level
 * Stytch OAuth/MCP gate (no Vercel Authentication); the Vercel edge owns HSTS. This file owns the
 * headers every response carries. Pages get their nonce policy from src/proxy.ts; the MCP endpoint,
 * discovery metadata and hashed build output, which the proxy does not match, keep the M2 policy
 * here (no framing, plugins or base changes), so no response carries two policies.
 */
const CONTENT_SECURITY_POLICY = "object-src 'none'; base-uri 'self'; frame-ancestors 'none'";
const PERMISSIONS_POLICY = [
    "camera=()", "microphone=()", "geolocation=()", "payment=()", "usb=()", "serial=()",
    "hid=()", "bluetooth=()", "midi=()", "display-capture=()", "xr-spatial-tracking=()",
].join(", ");

const config: NextConfig = {
    outputFileTracingRoot: path.resolve(import.meta.dirname, ".."),
    async headers() {
        return [{
            source: "/:path*",
            headers: [
                { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
                { key: "Cache-Control", value: "no-store" },
                { key: "X-Content-Type-Options", value: "nosniff" },
                { key: "X-Frame-Options", value: "DENY" },
                { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
                { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
            ],
        },
        ...["/mcp", "/.well-known/:path*", "/_next/static/:path*"].map(source => ({
            source,
            headers: [{ key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY }],
        }))];
    },
};
export default config;
