import "server-only";
import { Environment, type JWSTransactionDecodedPayload } from "@apple/app-store-server-library";
import { createClient } from "@supabase/supabase-js";
import { AppApiError, API_ERRORS, type ApiErrorCode } from "./api-errors";
import { assertAccount, getAppUser, accountInfo, type AppUser } from "./app-user";
import { limit, RateLimitError } from "./rate-limit";
import { getSettings } from "./settings";
import { normalizeTx, snapshotState, type TxLike } from "./apple/state";
import { PRO_SET, storeEnv, verifyTransactionAny, VerifyError } from "./apple/verifier";

/*
 * AI features cost money per call, so they are for FITFLOW Pro members only.
 *
 * The iOS app sends the App Store's signed transaction for the active subscription
 * in the `x-fitflow-entitlement` header. It is verified here against Apple's root
 * certificates (signature chain, bundle ID, environment), then checked for product,
 * expiry and refunds. Newer builds also send `Authorization: Bearer <Supabase JWT>`;
 * then the account must be active, and a subscription linked to another account is refused.
 * Each SUBSCRIPTION has a daily cap on AI calls (keyed by originalTransactionId, with or without
 * a bearer token), and an unclaimed subscription sent together with a bearer token is linked to
 * that account on the spot, so creating more accounts never multiplies the allowance.
 *
 * Order: owner → maintenance → account → entitlement → cap.
 *
 * Env:
 *   APPLE_BUNDLE_ID           default com.davidfit.fitflow
 *   APPLE_APP_ID              numeric App Store app ID; required to accept Production purchases
 *   AI_DAILY_LIMIT            AI calls per subscriber per day, default 40 (app_settings.ai.daily_limit wins)
 *   SUPABASE_SERVICE_ROLE_KEY with NEXT_PUBLIC_SUPABASE_URL: keeps the daily count across
 *                             server instances (table ai_usage), and enables the account checks.
 *   REQUIRE_APP_ACCOUNT       "1" = a Bearer token is required (after the iOS release that sends it)
 *   FITFLOW_OWNER_KEY         optional secret for the owner's own tools; sent as `x-fitflow-owner`.
 */

export class EntitlementError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: ApiErrorCode | "pro_required" = status === 402 ? "pro_required" : "server_error",
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

function fromApi(e: AppApiError): EntitlementError {
  return new EntitlementError(e.message, e.status, e.code, e.extra);
}

function err(code: ApiErrorCode, message?: string): EntitlementError {
  return new EntitlementError(message ?? API_ERRORS[code].he, API_ERRORS[code].status, code);
}

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

async function verifyTransaction(jws: string) {
  try {
    return await verifyTransactionAny(jws);
  } catch (e) {
    if (e instanceof VerifyError) throw err("entitlement_unverified");
    throw e;
  }
}

/** Today's date in Israel ("YYYY-MM-DD"): the cap resets at midnight Israel time, and the console charts use the same days. */
export function israelDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

// Per-instance fallback when Supabase is not configured.
const memory = new Map<string, number>();

async function countUse(subject: string): Promise<number> {
  const day = israelDay();
  const client = db();
  if (client) {
    const { data, error } = await client.rpc("bump_ai_usage", { p_subject: subject, p_day: day });
    if (!error && typeof data === "number") return data;
  }
  const k = `${day}:${subject}`;
  const n = (memory.get(k) ?? 0) + 1;
  memory.set(k, n);
  if (memory.size > 5000) memory.clear();
  return n;
}

function checkTransaction(t: JWSTransactionDecodedPayload) {
  if (!t.productId || !PRO_SET.has(t.productId)) throw new EntitlementError("המנוי לא מוכר.", 402);
  if (t.revocationDate) throw new EntitlementError("המנוי בוטל.", 402);
  if (!t.expiresDate || t.expiresDate < Date.now()) {
    throw new EntitlementError("תוקף המנוי הסתיים. אפשר לחדש אותו באפליקציה.", 402);
  }
}

/** The account a subscription is linked to on our side, if any. Fails open on DB errors. */
async function linkedUser(env: "Production" | "Sandbox", otid: string): Promise<string | null> {
  const client = db();
  if (!client) return null;
  const { data, error } = await client
    .from("subscriptions")
    .select("user_id")
    .eq("environment", env)
    .eq("original_transaction_id", otid)
    .maybeSingle();
  if (error) {
    console.error("[entitlement] subscription lookup failed", error.message);
    return null;
  }
  return (data as { user_id: string | null } | null)?.user_id ?? null;
}

type LinkResult = "linked" | "already" | "conflict" | "blocked";

/**
 * Attaches a verified, still-unclaimed subscription to the signed-in account (same RPC as
 * POST /api/app/v1/subscription/link), so one subscription maps to one account and a later
 * suspension or block follows it. Returns null when the database is unavailable.
 */
async function linkSubscription(userId: string, tx: JWSTransactionDecodedPayload, env: "Production" | "Sandbox"): Promise<LinkResult | null> {
  const client = db();
  if (!client) return null;
  const snapshot = { environment: env, state: snapshotState(tx as TxLike), ...normalizeTx(tx as TxLike) };
  const { data, error } = await client.rpc("app_link_subscription", { p_user: userId, p_snapshot: snapshot });
  if (error) {
    console.error("[entitlement] subscription link failed", error.message);
    return null;
  }
  return data as LinkResult;
}

/** The originalTransactionId of the user's active subscription on our side (server truth), if any. */
async function serverProSubject(userId: string): Promise<string | null> {
  const client = db();
  if (!client) return null;
  const { data, error } = await client.rpc("app_pro_subject", { p_user: userId });
  if (error || typeof data !== "string" || !data) return null;
  return data;
}

/** An environment variable that is really set (never a value inherited from Object.prototype). */
function ownEnv(name: string): string | undefined {
  return Object.hasOwn(process.env, name) ? process.env[name] : undefined;
}

/**
 * Throws EntitlementError (401/402/403/429/503) unless the request may use a paid AI
 * feature now. Returns the usage subject and, when known, the FITFLOW user id.
 *
 * The daily cap and the burst limit are per SUBSCRIPTION (originalTransactionId), whether or
 * not a bearer token is sent, so extra accounts never multiply one subscription's allowance.
 */
export async function requirePro(req: Request): Promise<{ subject: string; userId?: string }> {
  const owner = ownEnv("FITFLOW_OWNER_KEY");
  if (owner && req.headers.get("x-fitflow-owner") === owner) return { subject: "owner" };

  const settings = await getSettings();
  if (settings.maintenance.active && settings.maintenance.blocks_ai) {
    throw err("maintenance", settings.maintenance.message || undefined);
  }

  const jws = req.headers.get("x-fitflow-entitlement");
  let user: AppUser | null = null;
  try {
    user = await getAppUser(req);
  } catch (e) {
    if (e instanceof AppApiError) throw fromApi(e);
    throw e;
  }
  if (user && user.account.state !== "active") {
    // Refused either way. If the request also carries a valid, unclaimed subscription, attach it
    // to this account first, so the restriction also holds when the bearer token is left out.
    if (jws) {
      try {
        const { tx, env } = await verifyTransactionAny(jws);
        if (tx.originalTransactionId && tx.productId && PRO_SET.has(tx.productId) && env !== Environment.XCODE) {
          await linkSubscription(user.id, tx, storeEnv(env));
        }
      } catch {
        // best effort
      }
    }
    try {
      assertAccount(user.account, "active");
    } catch (e) {
      if (e instanceof AppApiError) throw fromApi(e);
      throw e;
    }
  }
  if (!user && ownEnv("REQUIRE_APP_ACCOUNT") === "1") throw err("account_required");

  let subject: string | null = null;
  if (jws) {
    const { tx, env } = await verifyTransaction(jws);
    checkTransaction(tx);
    const otid = tx.originalTransactionId ?? tx.transactionId ?? null;
    if (otid) {
      const se = storeEnv(env);
      const linked = await linkedUser(se, otid);
      if (linked) {
        if (user && linked !== user.id) throw err("subscription_linked_to_other_account");
        if (!user) {
          const acct = await accountInfo(linked).catch(() => null);
          if (acct && acct.state !== "active") {
            throw err(acct.state === "blocked" ? "account_blocked" : "account_suspended");
          }
        }
      } else if (user && tx.originalTransactionId && env !== Environment.XCODE) {
        // First request with both an account and this subscription: link them now.
        const r = await linkSubscription(user.id, tx, se);
        if (r === "conflict") throw err("subscription_linked_to_other_account");
        if (r === "blocked") throw err("account_blocked");
      }
    }
    subject = otid;
  } else if (user) {
    subject = await serverProSubject(user.id);
    if (!subject) throw new EntitlementError(API_ERRORS.pro_required.he, 402);
  } else {
    throw new EntitlementError(API_ERRORS.pro_required.he, 402);
  }
  subject ??= user ? `user:${user.id}` : "unknown";

  try {
    await limit(`ai:${subject}`, 20, 60);
  } catch (e) {
    if (e instanceof RateLimitError) throw err("rate_limited");
    // Limiter unavailable: the daily cap below still applies.
  }
  const dailyLimit = settings.ai.daily_limit ?? (Number(process.env.AI_DAILY_LIMIT) || 40);
  if ((await countUse(subject)) > dailyLimit) {
    throw new EntitlementError(`הגעת למכסה היומית של ${dailyLimit} פעולות AI. היא מתאפסת בחצות.`, 429, "rate_limited");
  }
  return { subject, userId: user?.id };
}

export function entitlementResponse(e: unknown): Response | null {
  if (!(e instanceof EntitlementError)) return null;
  return Response.json(
    { error: e.message, code: e.code, pro_required: e.status === 402, ...e.extra },
    { status: e.status, headers: { "Cache-Control": "private, no-store" } },
  );
}
