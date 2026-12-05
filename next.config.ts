import type { NextConfig } from "next";

/*
 * Response security headers (v0.6.1 M2, DEF-02). This file is their only owner for the public
 * application; HSTS stays with the Vercel edge. Values are composed when the configuration loads
 * (build and server start) from the same public provider flags that decide whether a provider can
 * render, so a provider origin is allowed only in a deployment that can load that provider.
 *
 * script-src keeps 'unsafe-inline': every statically rendered page carries Next.js inline payload
 * scripts plus the theme initialization script, and a per-request nonce would require dynamic
 * rendering of every route. That limitation is recorded in the v0.6.1 maintenance plan (DEF-02).
 */
const SELF = "'self'";
const ADSENSE_SOURCE = "https:"; // Google documents no AdSense origin list; it supports only a nonce or a scheme source.
const TINYADZ_ORIGIN = "https://cdn.apitiny.net";
const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";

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

function buildContentSecurityPolicy(flag: ProviderFlag): string {
    const scriptSource = [SELF, "'unsafe-inline'"];
    // blob: URLs exist only when this origin's own script creates them (tool results and previews).
    const connectSource = [SELF, "blob:"];
    const imageSource = [SELF, "blob:", "data:"];
    const frameSource: string[] = [];
    if (flag.development) scriptSource.push("'unsafe-eval'"); // React development diagnostics only.
    if (flag.adsense) {
        scriptSource.push(ADSENSE_SOURCE);
        connectSource.push(ADSENSE_SOURCE);
        imageSource.push(ADSENSE_SOURCE);
        frameSource.push(ADSENSE_SOURCE);
    }
    if (flag.tinyAdz) scriptSource.push(TINYADZ_ORIGIN);
    if (flag.turnstile) {
        scriptSource.push(TURNSTILE_ORIGIN);
        frameSource.push(TURNSTILE_ORIGIN);
    }
    const directive: [string, string[]][] = [
        ["default-src", [SELF]],
        ["script-src", scriptSource],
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

// Capabilities no tool uses. Clipboard and other used features keep the browser default.
const PERMISSIONS_POLICY = [
    "camera=()", "microphone=()", "geolocation=()", "payment=()", "usb=()", "serial=()",
    "hid=()", "bluetooth=()", "midi=()", "display-capture=()", "xr-spatial-tracking=()",
].join(", ");

const nextConfig: NextConfig = {
  output: "standalone",
  experimental: {
    agentUpgrade: "security",
  },
  turbopack: {
    root: __dirname,
    resolveAlias: {
      "decode-named-character-reference": {
        browser: "./node_modules/decode-named-character-reference/index.js",
      },
    },
  },
  outputFileTracingRoot: __dirname,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
        ],
      },
      {
        // Hashed build output is excluded, as the Next.js CSP guide recommends. A policy on those
        // files only takes effect when one becomes a module worker; the HEIC decoder worker
        // (heic-to/next) creates functions from strings, so worker policy is an open DEF-02 decision.
        source: "/((?!_next/static/).*)",
        headers: [{ key: "Content-Security-Policy", value: buildContentSecurityPolicy(readProviderFlag()) }],
      },
    ];
  },
};

export default nextConfig;
