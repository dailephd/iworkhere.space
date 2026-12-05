import type { NextConfig } from "next";

/*
 * Response security headers (v0.6.1 M2, DEF-02). This file owns them for the Dashboard; Vercel
 * Authentication protects every deployment in front of it and the Vercel edge owns HSTS. The
 * Dashboard renders server-side with no third-party browser resources, so every source is the
 * Dashboard's own origin. script-src keeps 'unsafe-inline' for the Next.js inline payload scripts;
 * a per-request nonce would need a request proxy (recorded under DEF-02).
 */
const CONTENT_SECURITY_POLICY = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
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

const PERMISSIONS_POLICY = [
    "camera=()", "microphone=()", "geolocation=()", "payment=()", "usb=()", "serial=()",
    "hid=()", "bluetooth=()", "midi=()", "display-capture=()", "xr-spatial-tracking=()",
].join(", ");

const config: NextConfig = {
    turbopack: { root: __dirname },
    async headers() {
        return [{
            source: "/:path*",
            headers: [
                { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
                { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
                { key: "X-Content-Type-Options", value: "nosniff" },
                { key: "X-Frame-Options", value: "DENY" },
                { key: "Referrer-Policy", value: "same-origin" },
                { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
            ],
        }];
    },
};
export default config;
