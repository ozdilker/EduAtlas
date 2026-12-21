import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const appDir = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.join(appDir, "../..");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  turbopack: {
    root: workspaceRoot,
  },
  // Keep Admin SDK outside the Turbopack graph; pair with jose@4 override
  // so jwks-rsa can require() it on Vercel (jose@6 is ESM-only).
  serverExternalPackages: ["firebase-admin", "jose", "jwks-rsa"],
  experimental: {
    // Owner profile uploads: logo 5MB, cover/gallery 10MB, brochure 20MB.
    serverActions: {
      bodySizeLimit: "25mb",
    },
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "firebasestorage.googleapis.com",
      },
      {
        protocol: "https",
        hostname: "storage.googleapis.com",
      },
      {
        protocol: "https",
        hostname: "*.public.blob.vercel-storage.com",
      },
    ],
  },
  /**
   * Canonical host is apex (`eduatlas.com.tr`). Session cookies are host-only,
   * so www and non-www must not both serve the app independently.
   */
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.eduatlas.com.tr" }],
        destination: "https://eduatlas.com.tr/:path*",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/_next/static/(.*)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
  transpilePackages: [
    "@eduatlas/application",
    "@eduatlas/config",
    "@eduatlas/domain",
    "@eduatlas/firebase",
    "@eduatlas/seo",
    "@eduatlas/types",
    "@eduatlas/ui",
    "@eduatlas/utils",
    "@eduatlas/validation",
  ],
};

export default nextConfig;
