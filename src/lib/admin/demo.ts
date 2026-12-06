/*
 * Demo mode: the console runs on in-memory fixtures with no Supabase. Development only.
 * In a production build NODE_ENV is inlined, so DEMO folds to false and the demo code is
 * dead. next.config.ts also refuses to build with ADMIN_DEMO set in production or on Netlify.
 */
export const DEMO =
  process.env.NODE_ENV !== "production" && process.env.ADMIN_DEMO === "1" && !process.env.NETLIFY;

export const DEMO_ADMIN_ID = "00000000-0000-4000-8000-000000000001";
