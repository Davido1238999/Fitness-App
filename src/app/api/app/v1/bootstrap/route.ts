import { connection } from "next/server";
import { appError, appVersion, json, requireAppUser } from "@/lib/server/app-user";
import { limit } from "@/lib/server/rate-limit";
import { compareVersions, getSettings } from "@/lib/server/settings";
import { rpc } from "@/lib/server/supabase";

/*
 * GET /api/app/v1/bootstrap: everything the app needs at launch, on foreground (throttled)
 * and after a purchase. Blocked accounts get 403 account_blocked; suspended ones get 200
 * with account.state = "suspended" and read_only = true. Offer codes never include the code
 * text here (see /offer-codes/{id}/reveal).
 */
export async function GET(req: Request) {
  await connection(); // per-user, request time only
  try {
    const user = await requireAppUser(req, { mode: "not_blocked", skipGates: true });
    await limit(`app:bootstrap:${user.id}`, 30, 60);
    const version = appVersion(req);
    const [s, boot] = await Promise.all([
      getSettings(),
      rpc<Record<string, unknown> & { account: { state: string; until: string | null; message: string | null } }>("app_bootstrap", {
        p_user: user.id,
        p_app_version: version,
      }),
    ]);
    const updateRequired = Boolean(s.app_version.minimum && version && compareVersions(version, s.app_version.minimum) < 0);
    return json({
      v: 1,
      server_time: new Date().toISOString(),
      account: { ...boot.account, read_only: boot.account.state !== "active" },
      maintenance: { active: s.maintenance.active, message: s.maintenance.message, blocks_app: s.maintenance.blocks_app, blocks_ai: s.maintenance.blocks_ai },
      app_version: { ...s.app_version, update_required: updateRequired },
      support_email: s.support.email ?? process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? null,
      subscription: boot.subscription,
      promotions: boot.promotions,
      offer_codes: boot.offer_codes,
      promotional_offers: boot.promotional_offers,
    });
  } catch (e) {
    return appError(e, "bootstrap");
  }
}
