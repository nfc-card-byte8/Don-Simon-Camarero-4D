import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async redirects() {
    // Alias en español por si se imprime /mesa/<token> en algún QR.
    return [{ source: "/mesa/:token", destination: "/m/:token", permanent: true }];
  },
};

export default nextConfig;
