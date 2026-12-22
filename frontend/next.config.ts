import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Turbopack (default in Next.js 16) handles browser polyfills automatically.
  // Empty turbopack config silences the webpack-conflict warning.
  turbopack: {},
};

export default nextConfig;
