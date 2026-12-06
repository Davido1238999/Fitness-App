import { createHash, timingSafeEqual } from "node:crypto";
import { rpc, serviceDb } from "@/lib/server/supabase";

/*
 * POST /api/cron/reconcile  (header x-cron-secret: CRON_SECRET)
 * Housekeeping, safe to run any time (the optional Netlify scheduled function calls it hourly):
 *  - retries Supabase Auth ban/unban for accounts whose mirror is pending or failed
 *  - voids available codes in batches past their expiry
 *  - purges old rate-limit windows
 */

export const maxDuration = 60;

function secretOk(given: string | null): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected || !given) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!Object.hasOwn(process.env, "CRON_SECRET") || !process.env.CRON_SECRET) return new Response(null, { status: 404 });
  if (!secretOk(req.headers.get("x-cron-secret"))) return new Response(null, { status: 401 });
  try {
    const pending = await rpc<{ user_id: string; desired_ban: boolean }[]>("system_pending_ban_syncs", { p_limit: 50 });
    let synced = 0;
    let failed = 0;
    for (const p of pending ?? []) {
      const { error } = await serviceDb().auth.admin.updateUserById(p.user_id, { ban_duration: p.desired_ban ? "876000h" : "none" });
      await rpc("system_record_ban_sync", { p_user: p.user_id, p_ok: !error, p_error: error?.message ?? null, p_banned: p.desired_ban });
      if (error) failed++;
      else synced++;
    }
    const housekeeping = await rpc<Record<string, number>>("system_reconcile", {});
    return Response.json({ ban_sync: { synced, failed }, ...housekeeping }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[cron] reconcile failed", e instanceof Error ? e.message : e);
    return new Response(null, { status: 500 });
  }
}
