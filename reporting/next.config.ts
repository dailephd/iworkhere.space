import type { NextConfig } from "next";
import path from "node:path";

/*
 * Response security headers (v0.6.1 M2, DEF-02). This file owns them for Reporting, whose access is
 * the application-level Stytch OAuth/MCP gate (no Vercel Authentication); the Vercel edge owns HSTS.
 * The policy forbids framing (the OAuth consent pages must not be clickjackable), plugins and base
 * changes. Script, connection, frame and form sources stay unrestricted: the Stytch browser SDK
 * documents no CSP origins and its sign-in journey cannot be qualified without live credentials
 * (recorded under DEF-02).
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
                { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
                { key: "X-Content-Type-Options", value: "nosniff" },
                { key: "X-Frame-Options", value: "DENY" },
                { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
                { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
            ],
        }];
    },
};
export default config;
