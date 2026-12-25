import type { NextConfig } from "next";

/*
 * Response security headers (v0.6.1 M2 and M2-R1, DEF-02). Vercel Authentication protects every
 * deployment in front of the Dashboard and the Vercel edge owns HSTS. This file owns the headers
 * every response carries. The document policy, with its request-specific nonce, belongs to
 * src/proxy.ts; hashed build output, which the proxy does not match, gets a resource policy here
 * (it would only take effect if a file became a worker, and the Dashboard starts none).
 */
const RESOURCE_POLICY = "default-src 'none'; frame-ancestors 'none'";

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
                { key: "X-Content-Type-Options", value: "nosniff" },
                { key: "X-Frame-Options", value: "DENY" },
                { key: "Referrer-Policy", value: "same-origin" },
                { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
            ],
        }, {
            source: "/_next/static/:path*",
            headers: [{ key: "Content-Security-Policy", value: RESOURCE_POLICY }],
        }];
    },
};
export default config;
