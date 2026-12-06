import type { NextConfig } from "next";

// The admin console's demo mode runs on fake data and must never reach a real deployment.
if (process.env.ADMIN_DEMO && (process.env.NODE_ENV === "production" || process.env.NETLIFY)) {
  throw new Error("ADMIN_DEMO is dev-only: unset it for production builds and on Netlify.");
}

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // forbidden() renders the 403 page for admins without the needed role.
    authInterrupts: true,
    // Offer-code CSV uploads (up to 3MB) go through Server Actions.
    serverActions: { bodySizeLimit: "4mb" },
  },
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
