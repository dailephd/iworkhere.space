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
};

export default nextConfig;
