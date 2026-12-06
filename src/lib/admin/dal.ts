import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { requestCtx, type RequestCtx } from "@/lib/server/request-ctx";
import { anonAuth, rpc } from "@/lib/server/supabase";
import { DEMO, DEMO_ADMIN_ID } from "./demo";
import { can, isRole, type Permission, type Role } from "./permissions";
import { adminOrigin, readTokens, sessionMaxHours } from "./session";

/*
 * Data access layer for admin authorization. Every page, Server Action and admin route
 * handler calls requireAdmin(perm). The database checks the role again in every RPC.
 */

/** needsPassword = invited admin who has not chosen a password yet (the console sends them to /admin/password). */
export type AdminIdentity = { id: string; email: string; role: Role; displayName: string; needsPassword?: boolean };
export type AdminCtx = AdminIdentity & { ctx: RequestCtx };

export type AdminState =
  | { kind: "none" }
  | { kind: "mfa"; userId: string }
  | { kind: "ok"; admin: AdminIdentity };

export class AdminAuthError extends Error {
  constructor(public reason: "no_session" | "mfa_required" | "forbidden" | "bad_origin") {
    super(reason);
  }
}

function skipMfa(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.ADMIN_DEV_SKIP_MFA === "1";
}

/** Resolves the current admin session once per request. */
export const getAdminState = cache(async (): Promise<AdminState> => {
  if (process.env.NODE_ENV !== "production" && DEMO) {
    const r = process.env.ADMIN_DEMO_ROLE;
    return {
      kind: "ok",
      admin: { id: DEMO_ADMIN_ID, email: "demo@fitflow.local", role: isRole(r) ? r : "owner", displayName: "מצב הדגמה" },
    };
  }
  const { access_token } = await readTokens();
  if (!access_token) return { kind: "none" };
  let claims: Record<string, unknown>;
  try {
    const { data, error } = await anonAuth().auth.getClaims(access_token);
    if (error || !data) return { kind: "none" };
    claims = data.claims as Record<string, unknown>;
  } catch {
    return { kind: "none" };
  }
  const sub = typeof claims.sub === "string" ? claims.sub : null;
  const sessionId = typeof claims.session_id === "string" ? claims.session_id : null;
  if (!sub || !sessionId || claims.role !== "authenticated") return { kind: "none" };
  if (claims.aal !== "aal2" && !skipMfa()) return { kind: "mfa", userId: sub };
  let who: { user_id: string; role: string; display_name: string; email: string; needs_password?: boolean } | null;
  try {
    who = await rpc("admin_whoami", { p_actor: sub, p_session: sessionId, p_max_hours: sessionMaxHours() });
  } catch {
    return { kind: "none" };
  }
  if (!who || !isRole(who.role)) return { kind: "none" };
  return { kind: "ok", admin: { id: who.user_id, email: who.email, role: who.role, displayName: who.display_name, needsPassword: who.needs_password === true } };
});

export async function getAdmin(): Promise<AdminIdentity | null> {
  const s = await getAdminState();
  return s.kind === "ok" ? s.admin : null;
}

/**
 * The Origin of a state-changing request must be the admin origin (ADMIN_ORIGIN; in
 * development, or when it is unset, the request's own host). A missing Origin is rejected
 * (Next's built-in Server Action check lets it through).
 */
export async function assertSameOrigin(): Promise<void> {
  const h = await headers();
  const origin = h.get("origin");
  if (!origin) throw new AdminAuthError("bad_origin");
  let o: string;
  try {
    o = new URL(origin).origin;
  } catch {
    throw new AdminAuthError("bad_origin");
  }
  const configured = adminOrigin();
  if (configured && process.env.NODE_ENV === "production") {
    if (o !== configured) throw new AdminAuthError("bad_origin");
    return;
  }
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) throw new AdminAuthError("bad_origin");
  if (o !== `https://${host}` && o !== `http://${host}` && o !== configured) throw new AdminAuthError("bad_origin");
}

/**
 * Pages: redirects to /admin/login or /admin/mfa, or renders 403 via forbidden().
 * Actions and route handlers (`mutation` or `api`): throws AdminAuthError instead.
 */
export async function requireAdmin(perm: Permission, opts: { mutation?: boolean; api?: boolean } = {}): Promise<AdminCtx> {
  const throwing = Boolean(opts.mutation || opts.api);
  if (opts.mutation) await assertSameOrigin();
  const state = await getAdminState();
  if (state.kind === "none") {
    if (throwing) throw new AdminAuthError("no_session");
    redirect("/admin/login");
  }
  if (state.kind === "mfa") {
    if (throwing) throw new AdminAuthError("mfa_required");
    redirect("/admin/mfa");
  }
  if (!can(state.admin.role, perm)) {
    if (throwing) throw new AdminAuthError("forbidden");
    forbidden();
  }
  return { ...state.admin, ctx: await requestCtx() };
}
