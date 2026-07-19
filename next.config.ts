import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep native/ WASM database drivers out of the webpack/turbopack bundle so
  // they can be required at runtime (docker slim images rely on this too).
  serverExternalPackages: ["pg", "@electric-sql/pglite"],

  // Strict mode + powered-by header hardening for production deployments.
  reactStrictMode: true,
  poweredByHeader: false,

  // Self-contained production bundle for slim Docker images.
  output: "standalone",

  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-DNS-Prefetch-Control", value: "on" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
