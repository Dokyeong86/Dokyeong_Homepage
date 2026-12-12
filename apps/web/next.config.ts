import type { NextConfig } from "next";

/**
 * Phase 1 web = static portfolio (AP-002 §3.2). `output: "export"` emits plain files to out/.
 * Response headers (CSP etc.) cannot be set by Next.js in static export mode; they are generated
 * into out/_headers by scripts/generate-headers.ts and applied by Cloudflare (see docs/dev/SCAFFOLD.md).
 */
const nextConfig: NextConfig = {
  output: "export",
  reactStrictMode: true,
  poweredByHeader: false,
  trailingSlash: false,
  images: { unoptimized: true },
};

export default nextConfig;
