"use server";

import { redirect } from "next/navigation";
import { MSG, type ActionState, fromZod } from "@/lib/admin/action";
import { requireAdmin, AdminAuthError } from "@/lib/admin/dal";
import { DEMO } from "@/lib/admin/demo";
import { SetPassword } from "@/lib/admin/schemas";
import { readTokens, setOwnPassword } from "@/lib/admin/session";
import { limit, RateLimitError } from "@/lib/server/rate-limit";
import { rpc } from "@/lib/server/supabase";

/* The signed-in admin chooses their own password (required once after an invitation). */

export async function setPassword(_prev: ActionState, fd: FormData): Promise<ActionState> {
  let admin;
  try {
    admin = await requireAdmin("users.view", { mutation: true });
  } catch (e) {
    if (e instanceof AdminAuthError) {
      if (e.reason === "no_session") redirect("/admin/login");
      if (e.reason === "mfa_required") redirect("/admin/mfa");
      return { ok: false, code: e.reason, message: e.reason === "bad_origin" ? MSG.badOrigin : MSG.forbidden };
    }
    throw e;
  }
  if (DEMO) redirect("/admin");
  const parsed = SetPassword.safeParse({ password: fd.get("password"), confirm: fd.get("confirm") });
  if (!parsed.success) return fromZod(parsed.error);
  try {
    await limit(`admin-password:${admin.id}`, 5, 900);
  } catch (e) {
    if (e instanceof RateLimitError) return { ok: false, code: "rate_limited", message: MSG.rateLimited };
    return { ok: false, code: "unknown", message: MSG.failed };
  }
  const t = await readTokens();
  if (!t.access_token || !t.refresh_token) redirect("/admin/login");
  const ok = await setOwnPassword({ access_token: t.access_token, refresh_token: t.refresh_token }, parsed.data.password).catch(() => false);
  if (!ok) return { ok: false, code: "weak_password", message: "הסיסמה לא התקבלה. כדאי לבחור סיסמה ארוכה וייחודית יותר." };
  try {
    await rpc("admin_mark_password_set", { p_actor: admin.id, p_ctx: admin.ctx });
  } catch {
    return { ok: false, code: "unknown", message: MSG.failed };
  }
  redirect("/admin");
}
