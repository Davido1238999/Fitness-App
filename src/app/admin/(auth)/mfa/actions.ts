"use server";

import { redirect } from "next/navigation";
import { MSG, type ActionState, fromZod } from "@/lib/admin/action";
import { assertSameOrigin, AdminAuthError } from "@/lib/admin/dal";
import { DEMO } from "@/lib/admin/demo";
import { VerifyMfa } from "@/lib/admin/schemas";
import { mfaStart, mfaVerify, readTokens, setSessionCookies, type MfaState } from "@/lib/admin/session";
import { limit, RateLimitError } from "@/lib/server/rate-limit";
import { anonAuth } from "@/lib/server/supabase";

/* Two-step verification (TOTP). Mandatory in production. */

const WRONG_CODE = "הקוד שגוי. כדאי לבדוק שהשעון בטלפון מעודכן.";

async function tokensOrNull() {
  const t = await readTokens();
  return t.access_token && t.refresh_token ? { access_token: t.access_token, refresh_token: t.refresh_token } : null;
}

async function userIdOf(at: string): Promise<string | null> {
  try {
    const { data } = await anonAuth().auth.getClaims(at);
    return typeof data?.claims.sub === "string" ? data.claims.sub : null;
  } catch {
    return null;
  }
}

/** Starts MFA: returns the challenge factor, or a new TOTP enrollment (QR code + secret). */
export async function beginMfa(): Promise<ActionState<MfaState>> {
  try {
    await assertSameOrigin();
  } catch (e) {
    if (e instanceof AdminAuthError) return { ok: false, code: "bad_origin", message: MSG.badOrigin };
    throw e;
  }
  if (DEMO) redirect("/admin");
  const t = await tokensOrNull();
  if (!t) redirect("/admin/login");
  const state = await mfaStart(t).catch(() => null);
  if (!state) return { ok: false, code: "unknown", message: MSG.failed };
  return { ok: true, data: state };
}

export async function verifyMfa(_prev: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await assertSameOrigin();
  } catch (e) {
    if (e instanceof AdminAuthError) return { ok: false, code: "bad_origin", message: MSG.badOrigin };
    throw e;
  }
  if (DEMO) redirect("/admin");
  const parsed = VerifyMfa.safeParse({ factorId: fd.get("factorId"), code: fd.get("code") });
  if (!parsed.success) return fromZod(parsed.error);
  const t = await tokensOrNull();
  if (!t) redirect("/admin/login");
  const uid = await userIdOf(t.access_token);
  try {
    await limit(`admin-mfa:${uid ?? "unknown"}`, 5, 300);
  } catch (e) {
    if (e instanceof RateLimitError) return { ok: false, code: "rate_limited", message: "יותר מדי ניסיונות. אפשר לנסות שוב בעוד כמה דקות." };
    return { ok: false, code: "unknown", message: MSG.failed };
  }
  const next = await mfaVerify(t, parsed.data.factorId, parsed.data.code).catch(() => null);
  if (!next) return { ok: false, code: "wrong_code", message: WRONG_CODE };
  await setSessionCookies(next);
  redirect("/admin");
}
