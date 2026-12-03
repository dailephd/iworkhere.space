import type { NextConfig } from "next";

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
  // Tool URLs can carry entered values. Send only the origin as referrer, even
  // between our own pages, so a third-party script cannot read them.
  async headers() {
    return [{ source: "/:path*", headers: [{ key: "Referrer-Policy", value: "strict-origin" }] }];
  },
};

export default nextConfig;
