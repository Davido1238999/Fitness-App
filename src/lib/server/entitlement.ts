import { Environment, SignedDataVerifier, type JWSTransactionDecodedPayload } from "@apple/app-store-server-library";
import { createClient } from "@supabase/supabase-js";
import { APPLE_ROOT_CA_G2, APPLE_ROOT_CA_G3 } from "./apple-roots";

/*
 * AI features cost money per call, so they are for FITFLOW Pro members only.
 *
 * The iOS app sends the App Store's signed transaction for the active subscription
 * in the `x-fitflow-entitlement` header. It is verified here against Apple's root
 * certificates (signature chain, bundle ID, environment), then checked for product,
 * expiry and refunds. Each subscriber also has a daily cap on AI calls so one
 * account cannot run up the bill.
 *
 * Env:
 *   APPLE_BUNDLE_ID           default com.davidfit.fitflow
 *   APPLE_APP_ID              numeric App Store app ID; required to accept Production purchases
 *   AI_DAILY_LIMIT            AI calls per subscriber per day, default 40
 *   SUPABASE_SERVICE_ROLE_KEY with NEXT_PUBLIC_SUPABASE_URL: keeps the daily count across
 *                             server instances (table ai_usage). Without it, counts are per instance.
 *   FITFLOW_OWNER_KEY         optional secret for the owner's own tools; sent as `x-fitflow-owner`.
 */

const BUNDLE_ID = process.env.APPLE_BUNDLE_ID || "com.davidfit.fitflow";
const PRODUCTS = new Set(["com.davidfit.fitflow.pro.monthly", "com.davidfit.fitflow.pro.yearly"]);
const DAILY_LIMIT = Number(process.env.AI_DAILY_LIMIT) || 40;
const roots = [Buffer.from(APPLE_ROOT_CA_G3, "base64"), Buffer.from(APPLE_ROOT_CA_G2, "base64")];

const verifiers = new Map<Environment, SignedDataVerifier>();
function verifier(env: Environment) {
  let v = verifiers.get(env);
  if (!v) {
    const appId = process.env.APPLE_APP_ID ? Number(process.env.APPLE_APP_ID) : undefined;
    v = new SignedDataVerifier(roots, true, env, BUNDLE_ID, appId);
    verifiers.set(env, v);
  }
  return v;
}

/** Environments a transaction may come from. Xcode's local test store signs with a
 *  certificate Apple does not issue, so it is accepted only outside production. */
function environments(): Environment[] {
  const envs = [Environment.SANDBOX];
  if (process.env.APPLE_APP_ID) envs.unshift(Environment.PRODUCTION);
  if (process.env.NODE_ENV !== "production") envs.push(Environment.XCODE);
  return envs;
}

export class EntitlementError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function verifyTransaction(jws: string): Promise<JWSTransactionDecodedPayload> {
  for (const env of environments()) {
    try {
      return await verifier(env).verifyAndDecodeTransaction(jws);
    } catch {
      // Wrong environment or bad signature: try the next one.
    }
  }
  throw new EntitlementError("לא הצלחנו לאמת את המנוי. פתחו את האפליקציה ונסו שוב.", 401);
}

// Per-instance fallback when Supabase is not configured.
const memory = new Map<string, number>();

async function countUse(subject: string): Promise<number> {
  const day = new Date().toISOString().slice(0, 10);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) {
    const db = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await db.rpc("bump_ai_usage", { p_subject: subject, p_day: day });
    if (!error && typeof data === "number") return data;
  }
  const k = `${day}:${subject}`;
  const n = (memory.get(k) ?? 0) + 1;
  memory.set(k, n);
  if (memory.size > 5000) memory.clear();
  return n;
}

/**
 * Throws EntitlementError (401/402/429) unless the request carries an active
 * FITFLOW Pro subscription with AI calls left today.
 */
export async function requirePro(req: Request): Promise<{ subject: string }> {
  const owner = process.env.FITFLOW_OWNER_KEY;
  if (owner && req.headers.get("x-fitflow-owner") === owner) return { subject: "owner" };

  const jws = req.headers.get("x-fitflow-entitlement");
  if (!jws) throw new EntitlementError("הפיצ'ר הזה זמין למנויי FITFLOW Pro באפליקציית האייפון.", 402);

  const t = await verifyTransaction(jws);
  const now = Date.now();
  if (!t.productId || !PRODUCTS.has(t.productId)) throw new EntitlementError("המנוי לא מוכר.", 402);
  if (t.revocationDate) throw new EntitlementError("המנוי בוטל.", 402);
  if (!t.expiresDate || t.expiresDate < now) throw new EntitlementError("תוקף המנוי הסתיים. אפשר לחדש אותו באפליקציה.", 402);

  const subject = t.originalTransactionId ?? t.transactionId ?? "unknown";
  if ((await countUse(subject)) > DAILY_LIMIT) {
    throw new EntitlementError(`הגעת למכסה היומית של ${DAILY_LIMIT} פעולות AI. היא מתאפסת בחצות.`, 429);
  }
  return { subject };
}

export function entitlementResponse(e: unknown): Response | null {
  return e instanceof EntitlementError ? Response.json({ error: e.message, pro_required: e.status === 402 }, { status: e.status }) : null;
}
