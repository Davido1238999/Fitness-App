import "server-only";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { anonAuth, anonKey, rpc, supabaseUrl } from "@/lib/server/supabase";

/*
 * Admin sessions: Supabase Auth tokens kept in httpOnly, SameSite=Strict cookies.
 * The browser never receives a Supabase token it can read. Cookies are written only
 * by Server Actions (this module) and by src/proxy.ts (token refresh).
 *
 * Env: ADMIN_SESSION_MAX_HOURS (default 12, max 24), ADMIN_ORIGIN (magic-link redirect).
 */

const PROD = process.env.NODE_ENV === "production";

export const COOKIE_AT = PROD ? "__Host-ffa_at" : "ffa_at";
export const COOKIE_RT = PROD ? "__Host-ffa_rt" : "ffa_rt";

export function sessionMaxHours(): number {
  const n = Number(process.env.ADMIN_SESSION_MAX_HOURS);
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), 24) : 12;
}

export function cookieOptions() {
  return {
    httpOnly: true,
    secure: PROD,
    sameSite: "strict" as const,
    path: "/",
    maxAge: sessionMaxHours() * 3600,
  };
}

export type Tokens = { access_token: string; refresh_token: string };

/** Server Actions only. */
export async function setSessionCookies(t: Tokens) {
  const jar = await cookies();
  jar.set(COOKIE_AT, t.access_token, cookieOptions());
  jar.set(COOKIE_RT, t.refresh_token, cookieOptions());
}

/** Server Actions only. */
export async function clearSessionCookies() {
  const jar = await cookies();
  jar.delete({ name: COOKIE_AT, path: "/", secure: PROD });
  jar.delete({ name: COOKIE_RT, path: "/", secure: PROD });
}

export async function readTokens(): Promise<Partial<Tokens>> {
  const jar = await cookies();
  return { access_token: jar.get(COOKIE_AT)?.value, refresh_token: jar.get(COOKIE_RT)?.value };
}

export function emailHash(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 32);
}

export function adminOrigin(): string | null {
  const o = process.env.ADMIN_ORIGIN?.trim();
  if (!o) return null;
  try {
    return new URL(o).origin;
  } catch {
    return null;
  }
}

/** Ends a GoTrue session (best effort). */
export async function goTrueLogout(accessToken: string): Promise<void> {
  try {
    await fetch(`${supabaseUrl()}/auth/v1/logout?scope=local`, {
      method: "POST",
      headers: { apikey: anonKey(), Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
  } catch {
    // ignore
  }
}

export async function isAdminEmail(email: string): Promise<boolean> {
  return rpc<boolean>("admin_email_is_admin", { p_email: email });
}

/** Password sign-in. Returns tokens only for an active admin; others are signed out at once. */
export async function signInWithPassword(email: string, password: string): Promise<Tokens | null> {
  const { data, error } = await anonAuth().auth.signInWithPassword({ email, password });
  if (error || !data.session) return null;
  if (!(await isAdminEmail(email))) {
    await goTrueLogout(data.session.access_token);
    return null;
  }
  return { access_token: data.session.access_token, refresh_token: data.session.refresh_token };
}

/** Sends a magic link only to admin emails. Always resolves the same way (no enumeration). */
export async function sendMagicLink(email: string): Promise<void> {
  const origin = adminOrigin();
  if (!origin) return;
  if (!(await isAdminEmail(email).catch(() => false))) return;
  await anonAuth().auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: `${origin}/admin/confirm` },
  });
}

/** Exchanges a magic-link token hash (from the custom email template) for tokens. */
export async function verifyMagicLink(tokenHash: string, type: "email" | "invite" | "magiclink" = "email"): Promise<Tokens | null> {
  const { data, error } = await anonAuth().auth.verifyOtp({ token_hash: tokenHash, type });
  if (error || !data.session) return null;
  const email = data.session.user.email ?? "";
  if (!email || !(await isAdminEmail(email))) {
    await goTrueLogout(data.session.access_token);
    return null;
  }
  return { access_token: data.session.access_token, refresh_token: data.session.refresh_token };
}

async function sessionClient(t: Tokens) {
  const client = anonAuth();
  const { data, error } = await client.auth.setSession(t);
  if (error || !data.session) return null;
  return { client, session: data.session };
}

/** Sets the signed-in admin's own password through Supabase Auth. False when Auth refuses it. */
export async function setOwnPassword(t: Tokens, password: string): Promise<boolean> {
  const s = await sessionClient(t);
  if (!s) return false;
  const { error } = await s.client.auth.updateUser({ password });
  return !error;
}

export type MfaState =
  | { kind: "verify"; factorId: string }
  | { kind: "enroll"; factorId: string; qrCode: string; secret: string; uri: string };

/** What the MFA screen should show: a challenge for an existing TOTP factor, or a new enrollment. */
export async function mfaStart(t: Tokens): Promise<MfaState | null> {
  const s = await sessionClient(t);
  if (!s) return null;
  const { data: factors, error } = await s.client.auth.mfa.listFactors();
  if (error) return null;
  const verified = factors.totp.find((f) => f.status === "verified");
  if (verified) return { kind: "verify", factorId: verified.id };
  for (const f of factors.all) {
    if (f.factor_type === "totp" && f.status !== "verified") await s.client.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error: enrollError } = await s.client.auth.mfa.enroll({ factorType: "totp", friendlyName: "FITFLOW Admin" });
  if (enrollError || !data) return null;
  return { kind: "enroll", factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret, uri: data.totp.uri };
}

/** Verifies a TOTP code; returns aal2 tokens on success. */
export async function mfaVerify(t: Tokens, factorId: string, code: string): Promise<Tokens | null> {
  const s = await sessionClient(t);
  if (!s) return null;
  const { data, error } = await s.client.auth.mfa.challengeAndVerify({ factorId, code });
  if (error || !data) return null;
  return { access_token: data.access_token, refresh_token: data.refresh_token };
}
