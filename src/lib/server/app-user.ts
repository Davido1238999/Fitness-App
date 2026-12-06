import "server-only";
import { z } from "zod";
import { compareVersions, VERSION_RE } from "@/lib/versions";
import { AppApiError, apiErrorResponse, NO_STORE } from "./api-errors";
import { RateLimitError } from "./rate-limit";
import { getSettings } from "./settings";
import { anonAuth, ConfigError, serviceDb } from "./supabase";

export { AppApiError } from "./api-errors";

/*
 * Identity for the iOS app's calls: `Authorization: Bearer <Supabase access token>`.
 * The token is verified with GoTrue (getClaims); the account state comes from
 * public.account_status (server truth), never from the token.
 */

export type AccountState = "active" | "suspended" | "blocked";
export type AccountInfo = { state: AccountState; until: string | null; message: string | null };
export type AppUser = { id: string; email: string | null; sessionId: string | null; account: AccountInfo };

function bearer(req: Request): string | null {
  const h = req.headers.get("authorization");
  if (!h) return null;
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1].trim() : null;
}

export function hasBearer(req: Request): boolean {
  return bearer(req) !== null;
}

/** Effective account state; an elapsed suspension counts as active. Missing row = active. */
export async function accountInfo(userId: string): Promise<AccountInfo> {
  const { data, error } = await serviceDb()
    .from("account_status")
    .select("state, suspended_until, user_message")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new AppApiError("server_error");
  if (!data) return { state: "active", until: null, message: null };
  const row = data as { state: AccountState; suspended_until: string | null; user_message: string | null };
  if (row.state === "suspended" && (!row.suspended_until || Date.parse(row.suspended_until) <= Date.now())) {
    return { state: "active", until: null, message: null };
  }
  return {
    state: row.state,
    until: row.state === "suspended" ? row.suspended_until : null,
    message: row.state === "active" ? null : row.user_message,
  };
}

/** Verifies the bearer token. Returns null when there is no bearer; throws 401 when it is invalid. */
export async function getAppUser(req: Request): Promise<AppUser | null> {
  const token = bearer(req);
  if (!token) return null;
  if (token.length > 8192) throw new AppApiError("unauthenticated");
  let claims: Record<string, unknown> | undefined;
  try {
    const { data, error } = await anonAuth().auth.getClaims(token);
    if (error || !data) throw new AppApiError("unauthenticated");
    claims = data.claims as Record<string, unknown>;
  } catch (e) {
    if (e instanceof AppApiError) throw e;
    if (e instanceof ConfigError) throw new AppApiError("not_configured");
    throw new AppApiError("unauthenticated");
  }
  const sub = typeof claims?.sub === "string" ? claims.sub : null;
  if (!sub || claims?.role !== "authenticated" || !z.uuid().safeParse(sub).success) throw new AppApiError("unauthenticated");
  return {
    id: sub.toLowerCase(),
    email: typeof claims.email === "string" ? claims.email : null,
    sessionId: typeof claims.session_id === "string" ? claims.session_id : null,
    account: await accountInfo(sub.toLowerCase()),
  };
}

export type AccessMode = "active" | "not_blocked";

export function assertAccount(account: AccountInfo, mode: AccessMode) {
  const extra = { account };
  if (account.state === "blocked") throw new AppApiError("account_blocked", { extra });
  if (mode === "active" && account.state === "suspended") throw new AppApiError("account_suspended", { extra });
}

/** Parsed X-App-Version (null when absent or malformed). */
export function appVersion(req: Request): string | null {
  const v = req.headers.get("x-app-version")?.trim();
  return v && VERSION_RE.test(v) ? v : null;
}

/**
 * Authenticates an app request and applies the common gates:
 * maintenance (when it blocks the app), minimum app version (426), account state.
 * `skipGates` is for /bootstrap, which reports those flags instead of failing.
 */
export async function requireAppUser(
  req: Request,
  opts: { mode: AccessMode; skipGates?: boolean } = { mode: "active" },
): Promise<AppUser> {
  if (!opts.skipGates) {
    const s = await getSettings();
    if (s.maintenance.active && s.maintenance.blocks_app) {
      throw new AppApiError("maintenance", { message: s.maintenance.message || undefined });
    }
    const v = appVersion(req);
    if (s.app_version.minimum && v && compareVersions(v, s.app_version.minimum) < 0) {
      throw new AppApiError("update_required", {
        message: s.app_version.message || undefined,
        extra: { store_url: s.app_version.store_url },
      });
    }
  }
  const user = await getAppUser(req);
  if (!user) throw new AppApiError("unauthenticated");
  assertAccount(user.account, opts.mode);
  return user;
}

/** Maps any thrown value to the API error JSON. Unknown errors are logged without details. */
export function appError(e: unknown, where = "app-api"): Response {
  if (e instanceof AppApiError) return apiErrorResponse(e);
  if (e instanceof RateLimitError) return apiErrorResponse(new AppApiError("rate_limited"));
  if (e instanceof ConfigError) {
    console.error(`[${where}] missing configuration: ${e.missing}`);
    return apiErrorResponse(new AppApiError("not_configured"));
  }
  console.error(`[${where}] unexpected error`, e instanceof Error ? e.message : e);
  return apiErrorResponse(new AppApiError("server_error"));
}

export function json(body: unknown, init: ResponseInit = {}): Response {
  return Response.json(body, { ...init, headers: { ...NO_STORE, ...(init.headers ?? {}) } });
}

/** Reads and validates a JSON body (max bytes), throwing 400/413 as AppApiError. */
export async function readJson<S extends z.ZodType>(req: Request, schema: S, maxBytes = 32_768): Promise<z.infer<S>> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new AppApiError("payload_too_large");
  const text = await req.text();
  if (text.length > maxBytes) throw new AppApiError("payload_too_large");
  let raw: unknown;
  try {
    raw = text ? JSON.parse(text) : {};
  } catch {
    throw new AppApiError("bad_request");
  }
  const r = schema.safeParse(raw);
  if (!r.success) throw new AppApiError("bad_request");
  return r.data;
}
