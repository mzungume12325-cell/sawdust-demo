import type { NextConfig } from "next";

// Static export: `npm run build` writes the whole site to out/, which is uploaded to
// Hostinger's public_html. trailingSlash keeps the live URLs (/gallery/, /signs/, ...).
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
};

export default nextConfig;
