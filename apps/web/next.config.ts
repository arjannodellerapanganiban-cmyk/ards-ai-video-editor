import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Internal workspace packages ship TypeScript source.
  transpilePackages: ["@ards/timeline"],
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;
