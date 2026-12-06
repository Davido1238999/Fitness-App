import "server-only";
import { createHash } from "node:crypto";
import { Environment } from "@apple/app-store-server-library";
import { rpc } from "../supabase";
import { appStoreApi } from "./api";
import { verifyNotification } from "./notifications";
import { normalize, type NormalizedNotification, type RenewalLike, type TxLike } from "./state";
import { verifier, type StoreEnv } from "./verifier";

export type ApplyOutcome = "applied" | "duplicate" | "stale" | "recorded";

/** Applies a verified, normalized notification (idempotent by notification_uuid). */
export async function applyNotification(n: NormalizedNotification): Promise<ApplyOutcome> {
  return rpc<ApplyOutcome>("apple_apply_notification", { p: n });
}

/** Records a failed attempt so the dashboard shows it; Apple retries on our 5xx. */
export async function recordNotificationFailure(n: NormalizedNotification, error: string): Promise<void> {
  await rpc("apple_record_notification_failure", {
    p_uuid: n.notification_uuid,
    p_type: n.type,
    p_env: n.environment,
    p_signed_ms: n.signed_at_ms,
    p_error: error.slice(0, 500),
  });
}

/** RFC 4122 version-5 UUID (SHA-1, URL namespace) for synthetic notifications. */
export function uuidv5(name: string): string {
  const ns = Buffer.from("6ba7b8119dad11d180b400c04fd430c8", "hex");
  const h = createHash("sha1").update(Buffer.concat([ns, Buffer.from(name, "utf8")])).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}

export class AppleUnavailableError extends Error {
  constructor() {
    super("iap_not_configured");
  }
}

/**
 * Pulls the current status of a subscription from the App Store Server API and applies it
 * as a synthetic notification (type APP_STORE_SYNC). Returns the outcome per subscription group.
 */
export async function refreshFromApple(env: StoreEnv, originalTransactionId: string): Promise<ApplyOutcome[]> {
  const api = appStoreApi(env);
  if (!api) throw new AppleUnavailableError();
  const v = verifier(env === "Production" ? Environment.PRODUCTION : Environment.SANDBOX);
  const res = await api.getAllSubscriptionStatuses(originalTransactionId);
  const out: ApplyOutcome[] = [];
  for (const group of res.data ?? []) {
    for (const item of group.lastTransactions ?? []) {
      if (!item.signedTransactionInfo) continue;
      const tx = await v.verifyAndDecodeTransaction(item.signedTransactionInfo);
      const renewal = item.signedRenewalInfo ? await v.verifyAndDecodeRenewalInfo(item.signedRenewalInfo) : null;
      const signed = Math.max(tx.signedDate ?? 0, renewal?.signedDate ?? 0) || Date.now();
      const n = normalize({
        notificationUUID: uuidv5(`${env}:${item.originalTransactionId ?? tx.originalTransactionId}:${signed}`),
        notificationType: "APP_STORE_SYNC",
        source: "sync",
        environment: env,
        signedDate: signed,
        status: typeof item.status === "number" ? item.status : null,
        tx: tx as TxLike,
        renewal: renewal as RenewalLike | null,
      });
      out.push(await applyNotification(n));
    }
  }
  return out;
}

export type ReplayCounts = Record<ApplyOutcome | "failed", number> & {
  /** 1 when the run stopped before the end of Apple's history (page or time budget): run it again. */
  truncated: number;
};

const REPLAY_MAX_PAGES = 50;
const REPLAY_BUDGET_MS = 40_000;

/**
 * Replays the last `days` days of notification history from Apple (fills gaps after downtime).
 * Idempotent: already-processed notifications come back as "duplicate". Stops at a page and
 * time budget (the function has a time limit) and says so in `truncated`.
 */
export async function replayNotificationHistory(env: StoreEnv, days: number): Promise<ReplayCounts> {
  const api = appStoreApi(env);
  if (!api) throw new AppleUnavailableError();
  const counts: ReplayCounts = { applied: 0, duplicate: 0, stale: 0, recorded: 0, failed: 0, truncated: 0 };
  const started = Date.now();
  const endDate = started;
  const startDate = endDate - Math.min(Math.max(days, 1), 180) * 86_400_000;
  let token: string | null = null;
  for (let page = 0; ; page++) {
    if (page >= REPLAY_MAX_PAGES || Date.now() - started > REPLAY_BUDGET_MS) {
      counts.truncated = 1;
      break;
    }
    const res = await api.getNotificationHistory(token, { startDate, endDate });
    for (const item of res.notificationHistory ?? []) {
      if (!item.signedPayload) continue;
      try {
        const vn = await verifyNotification(item.signedPayload);
        counts[await applyNotification({ ...vn.normalized, source: "replay" })]++;
      } catch {
        counts.failed++;
      }
    }
    if (!res.hasMore || !res.paginationToken) break;
    token = res.paginationToken;
  }
  return counts;
}

/** Sets appAccountToken on an Apple subscription so future notifications link to the user. */
export async function setAppAccountToken(env: StoreEnv, originalTransactionId: string, userId: string): Promise<boolean> {
  const api = appStoreApi(env);
  if (!api) return false;
  await api.setAppAccountToken(originalTransactionId, { appAccountToken: userId.toLowerCase() });
  return true;
}

/** Asks Apple to send a TEST notification; returns the token to poll. */
export async function requestTestNotification(env: StoreEnv): Promise<string | null> {
  const api = appStoreApi(env);
  if (!api) throw new AppleUnavailableError();
  const r = await api.requestTestNotification();
  return r.testNotificationToken ?? null;
}

/** True once Apple reports the TEST notification as delivered successfully. */
export async function testNotificationDelivered(env: StoreEnv, token: string): Promise<boolean> {
  const api = appStoreApi(env);
  if (!api) throw new AppleUnavailableError();
  const r = await api.getTestNotificationStatus(token);
  return (r.sendAttempts ?? []).some((a) => String(a.sendAttemptResult) === "SUCCESS");
}
