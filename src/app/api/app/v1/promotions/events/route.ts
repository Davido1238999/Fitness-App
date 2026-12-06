import { z } from "zod";
import { appError, readJson, requireAppUser } from "@/lib/server/app-user";
import { NO_STORE } from "@/lib/server/api-errors";
import { limit } from "@/lib/server/rate-limit";
import { rpc } from "@/lib/server/supabase";

/* POST /api/app/v1/promotions/events  { events: [{ promotion_id, kind }] }  (batched, max 20) */

const Body = z.object({
  events: z.array(z.object({ promotion_id: z.uuid(), kind: z.enum(["impression", "click", "dismiss"]) })).min(1).max(20),
});

export async function POST(req: Request) {
  try {
    const user = await requireAppUser(req, { mode: "not_blocked" });
    await limit(`app:events:${user.id}`, 60, 60);
    const body = await readJson(req, Body, 8192);
    await rpc("app_record_promotion_events", { p_user: user.id, p_events: body.events });
    return new Response(null, { status: 204, headers: NO_STORE });
  } catch (e) {
    return appError(e, "promotion-events");
  }
}
