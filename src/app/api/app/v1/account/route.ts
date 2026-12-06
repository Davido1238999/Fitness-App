import { z } from "zod";
import { AppApiError, appError, readJson, requireAppUser } from "@/lib/server/app-user";
import { NO_STORE } from "@/lib/server/api-errors";
import { limit } from "@/lib/server/rate-limit";
import { ctxFromHeaders } from "@/lib/server/request-ctx";
import { DbError, rpc, serviceDb } from "@/lib/server/supabase";

/*
 * DELETE /api/app/v1/account  { confirm: true }
 * In-app account deletion (App Store guideline 5.1.1(v)). Removes progress photos, then
 * the auth user (all per-user rows cascade). An App Store subscription is not cancelled by
 * this: the user cancels it in iOS Settings.
 */

const Body = z.object({ confirm: z.literal(true) });

async function removePhotos(userId: string) {
  const bucket = serviceDb().storage.from("progress-photos");
  for (let i = 0; i < 50; i++) {
    const { data, error } = await bucket.list(userId, { limit: 1000 });
    if (error) throw new AppApiError("server_error");
    if (!data?.length) return;
    const { error: rmError } = await bucket.remove(data.map((f) => `${userId}/${f.name}`));
    if (rmError) throw new AppApiError("server_error");
    if (data.length < 1000) return;
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireAppUser(req, { mode: "not_blocked" });
    await limit(`app:delete:${user.id}`, 3, 86_400);
    await readJson(req, Body, 1024);
    try {
      await rpc("app_prepare_account_deletion", { p_user: user.id, p_ctx: ctxFromHeaders(req.headers) });
    } catch (e) {
      if (e instanceof DbError && e.code === "42501") {
        throw new AppApiError("not_eligible", { message: "אי אפשר למחוק את החשבון הזה מהאפליקציה. אפשר לפנות לתמיכה." });
      }
      throw e;
    }
    await removePhotos(user.id);
    const { error } = await serviceDb().auth.admin.deleteUser(user.id);
    if (error) throw new AppApiError("server_error");
    return new Response(null, {
      status: 204,
      headers: { ...NO_STORE, "X-FitFlow-Note": "subscription-cancel-in-ios-settings" },
    });
  } catch (e) {
    return appError(e, "account-delete");
  }
}
