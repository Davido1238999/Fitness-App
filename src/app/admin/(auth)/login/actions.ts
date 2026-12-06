"use server";

import { redirect } from "next/navigation";
import { MSG, type ActionState, fromZod } from "@/lib/admin/action";
import { assertSameOrigin, AdminAuthError } from "@/lib/admin/dal";
import { DEMO } from "@/lib/admin/demo";
import { MagicLink, SignIn, VerifyMagicLink } from "@/lib/admin/schemas";
import {
  clearSessionCookies,
  emailHash,
  goTrueLogout,
  readTokens,
  sendMagicLink as sendLink,
  setSessionCookies,
  signInWithPassword,
  verifyMagicLink as verifyLink,
} from "@/lib/admin/session";
import { limit, RateLimitError } from "@/lib/server/rate-limit";
import { requestCtx } from "@/lib/server/request-ctx";

/* Login actions: origin-checked and rate-limited, not admin-gated. */

const BAD_LOGIN = "הפרטים לא נכונים, או שאין לחשבון הזה הרשאת ניהול.";
const LINK_SENT = "אם הכתובת שייכת לחשבון ניהול, נשלח אליה קישור כניסה.";
const LINK_BAD = "הקישור לא תקין או שפג תוקפו. אפשר לבקש קישור חדש.";

function afterLoginPath() {
  return process.env.NODE_ENV !== "production" && process.env.ADMIN_DEV_SKIP_MFA === "1" ? "/admin" : "/admin/mfa";
}

async function guard(): Promise<ActionState | null> {
  try {
    await assertSameOrigin();
    return null;
  } catch (e) {
    if (e instanceof AdminAuthError) return { ok: false, code: "bad_origin", message: MSG.badOrigin };
    throw e;
  }
}

export async function signIn(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const blocked = await guard();
  if (blocked) return blocked;
  if (DEMO) redirect("/admin");
  const parsed = SignIn.safeParse({ email: fd.get("email"), password: fd.get("password") });
  if (!parsed.success) return { ok: false, code: "invalid", message: BAD_LOGIN };
  const { ip } = await requestCtx();
  try {
    // The tight bucket is per address AND source, so somebody who only knows an admin's email
    // cannot lock that admin out from elsewhere. The per-email ceiling is a wide backstop.
    const eh = emailHash(parsed.data.email);
    await limit(`admin-login:ip:${ip ?? "unknown"}`, 20, 900);
    await limit(`admin-login:pair:${ip ?? "unknown"}:${eh}`, 5, 900);
    await limit(`admin-login:email:${eh}`, 50, 900);
  } catch (e) {
    if (e instanceof RateLimitError) return { ok: false, code: "rate_limited", message: "יותר מדי ניסיונות. אפשר לנסות שוב בעוד כמה דקות." };
    return { ok: false, code: "unknown", message: MSG.failed };
  }
  let tokens;
  try {
    tokens = await signInWithPassword(parsed.data.email, parsed.data.password);
  } catch {
    return { ok: false, code: "unknown", message: MSG.failed };
  }
  if (!tokens) return { ok: false, code: "bad_login", message: BAD_LOGIN };
  await setSessionCookies(tokens);
  redirect(afterLoginPath());
}

export async function sendMagicLink(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const blocked = await guard();
  if (blocked) return blocked;
  const parsed = MagicLink.safeParse({ email: fd.get("email") });
  if (!parsed.success) return fromZod(parsed.error);
  const { ip } = await requestCtx();
  try {
    const eh = emailHash(parsed.data.email);
    await limit(`admin-link:ip:${ip ?? "unknown"}`, 5, 900);
    await limit(`admin-link:pair:${ip ?? "unknown"}:${eh}`, 3, 900);
    await limit(`admin-link:email:${eh}`, 6, 3600); // caps the emails one address can be sent; password sign-in is unaffected
    if (!DEMO) await sendLink(parsed.data.email);
  } catch (e) {
    if (e instanceof RateLimitError) return { ok: false, code: "rate_limited", message: "יותר מדי ניסיונות. אפשר לנסות שוב בעוד כמה דקות." };
    // Same answer either way: never reveal whether the address is an admin.
  }
  return { ok: true, message: LINK_SENT };
}

/** Called by the button on /admin/confirm (never on GET, so link scanners cannot use the token). */
export async function verifyMagicLink(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const blocked = await guard();
  if (blocked) return blocked;
  const parsed = VerifyMagicLink.safeParse({ token_hash: fd.get("token_hash"), type: fd.get("type") ?? undefined });
  if (!parsed.success) return { ok: false, code: "invalid", message: LINK_BAD };
  const { ip } = await requestCtx();
  let tokens;
  try {
    await limit(`admin-confirm:ip:${ip ?? "unknown"}`, 10, 900);
    tokens = await verifyLink(parsed.data.token_hash, parsed.data.type);
  } catch (e) {
    if (e instanceof RateLimitError) return { ok: false, code: "rate_limited", message: "יותר מדי ניסיונות. אפשר לנסות שוב בעוד כמה דקות." };
    return { ok: false, code: "unknown", message: MSG.failed };
  }
  if (!tokens) return { ok: false, code: "invalid", message: LINK_BAD };
  await setSessionCookies(tokens);
  redirect(afterLoginPath());
}

export async function signOut(): Promise<void> {
  const blocked = await guard();
  if (blocked) return;
  const { access_token } = await readTokens();
  if (access_token) await goTrueLogout(access_token);
  await clearSessionCookies();
  redirect("/admin/login");
}
