import { z } from "zod";
import { AppApiError, appError, json, requireAppUser } from "@/lib/server/app-user";
import { limit } from "@/lib/server/rate-limit";
import { DbError, rpc } from "@/lib/server/supabase";

/*
 * POST /api/app/v1/offer-codes/{assignmentId}/reveal
 * Returns the plaintext code of an offer code assigned to the caller, plus Apple's
 * redemption URL. Marks the assignment "revealed" (it can no longer return to the pool).
 */

export async function POST(req: Request, ctx: { params: Promise<{ assignmentId: string }> }) {
  try {
    const user = await requireAppUser(req, { mode: "active" });
    const { assignmentId } = await ctx.params;
    if (!z.uuid().safeParse(assignmentId).success) throw new AppApiError("not_found");
    await limit(`app:reveal:${user.id}`, 10, 86_400);
    let r: { code: string; label: string; product_id: string; environment: string };
    try {
      r = await rpc("app_reveal_offer_code", { p_user: user.id, p_assignment: assignmentId });
    } catch (e) {
      if (e instanceof DbError && e.code === "P0002") throw new AppApiError("not_found");
      if (e instanceof DbError && e.code === "42501") throw new AppApiError("account_suspended", { extra: { account: user.account } });
      throw e;
    }
    const appId = process.env.APPLE_APP_ID;
    const redeem_url = appId
      ? `https://apps.apple.com/redeem?ctx=offercodes&id=${encodeURIComponent(appId)}&code=${encodeURIComponent(r.code)}`
      : null;
    return json({ code: r.code, label: r.label, product_id: r.product_id, redeem_url });
  } catch (e) {
    return appError(e, "offer-code-reveal");
  }
}
