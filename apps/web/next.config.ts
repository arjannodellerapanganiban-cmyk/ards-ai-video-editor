import type { NextConfig } from "next";

// The browser only ever talks to this Next.js server (same origin). API calls
// and uploads are forwarded to the API server, so the session cookie is
// first-party and no token is ever exposed to frontend code.
const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000";

const nextConfig: NextConfig = {
  transpilePackages: ["@ards/timeline"],
  poweredByHeader: false,
  reactStrictMode: true,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_INTERNAL_URL}/api/:path*` }];
  },
};

export default nextConfig;
