/*
 * Optional Netlify scheduled function: calls /api/cron/reconcile hourly.
 * Needs CRON_SECRET in the site's environment. Netlify sets URL to the site's main URL.
 */

export default async function reconcile(): Promise<Response> {
  const base = process.env.URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) return new Response("not configured", { status: 200 });
  const res = await fetch(`${base}/api/cron/reconcile`, { method: "POST", headers: { "x-cron-secret": secret } });
  return new Response(`reconcile: ${res.status}`, { status: 200 });
}

export const config = { schedule: "@hourly" };
