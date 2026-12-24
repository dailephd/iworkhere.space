import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { OFFLINE_GENERATION_VARIABLE, isOfflineGeneration } from "./src/app/sw.js/workerSource";

/*
 * Response security headers (v0.6.1 M2 and M2-R1, DEF-02). HSTS stays with the Vercel edge.
 * This file owns the headers every response carries and the policy of worker-capable resources.
 * The document policy, with its request-specific nonce, belongs to src/proxy.ts; the path sets are
 * complementary, so no response carries two policies.
 *
 * A response policy governs only a document or a worker global, so on /_next/static/, /vendor/ and
 * /sw.js it takes effect exactly when the resource becomes a worker. Turbopack serves every
 * application worker through one shared bootstrap (/_next/static/chunks/turbopack-worker-*.js, the
 * entry in the URL fragment), so a single policy covers all workers: same-origin scripts, WebAssembly
 * compilation (QPDF, HEIC), same-origin and blob: reads, nested blob workers (the HEIC decoder) and
 * nothing else. No worker may evaluate strings. Per-worker narrowing needs distinct worker resource
 * identities, which the shared bootstrap does not provide (recorded under DEF-02).
 */
const WORKER_POLICY = [
    "default-src 'none'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "connect-src 'self' blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
].join("; ");

// Capabilities no tool uses. Clipboard and other used features keep the browser default.
const PERMISSIONS_POLICY = [
    "camera=()", "microphone=()", "geolocation=()", "payment=()", "usb=()", "serial=()",
    "hid=()", "bluetooth=()", "midi=()", "display-capture=()", "xr-spatial-tracking=()",
].join(", ");

/*
 * Offline generation (v0.6.1 M4, DEF-04). `npm run build` (script/build.ts) gives every production build a
 * new random generation in IWORKHERE_OFFLINE_GENERATION. The production build phase refuses to run without
 * a valid one and compiles it into server code (compiler.defineServer), so the document header, the /sw.js
 * bytes and the worker's cache name never depend on the environment of `next start`, a replica or a
 * container. Other phases (development, `next start`) embed nothing and never require it.
 */
function readBuildGeneration(): string {
    const value = process.env.IWORKHERE_OFFLINE_GENERATION;
    if (!isOfflineGeneration(value)) {
        throw new Error(`Production builds need a valid ${OFFLINE_GENERATION_VARIABLE} (32 lowercase hexadecimal characters). Build with "npm run build", which creates one.`);
    }
    return value;
}

const sharedConfig: NextConfig = {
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
      ...["/_next/static/:path*", "/vendor/:path*", "/sw.js"].map(source => ({
        source,
        headers: [{ key: "Content-Security-Policy", value: WORKER_POLICY }],
      })),
    ];
  },
};

export default function nextConfig(phase: string): NextConfig {
  if (phase !== PHASE_PRODUCTION_BUILD) return sharedConfig;
  return {
    ...sharedConfig,
    compiler: { defineServer: { [`process.env.${OFFLINE_GENERATION_VARIABLE}`]: readBuildGeneration() } },
  };
}
