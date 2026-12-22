import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  headers: async () => [
    // No other site may show this one inside a frame.
    { source: "/:path*", headers: [{ key: "X-Frame-Options", value: "DENY" }] },
    // Browsers may not keep pages, or the Back button would still show yours after
    // you log out. Vercel allows it unless told otherwise. Files under /_next are
    // safe to keep: they're the same for everyone.
    { source: "/((?!_next/).*)", headers: [{ key: "Cache-Control", value: "private, no-store" }] },
  ],
  // Only used in development. It ships a WebAssembly file the bundler shouldn't touch.
  serverExternalPackages: ["@electric-sql/pglite"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
