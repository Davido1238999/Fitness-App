/*
 * Pure helpers for App Store Server Notifications V2 (no I/O, unit-tested).
 * deriveState() maps a notification to the mirrored subscription state;
 * normalize() builds the jsonb argument of public.apple_apply_notification.
 */

export type SubState = "active" | "grace" | "billing_retry" | "expired" | "revoked" | "refunded";

export type TxLike = {
  originalTransactionId?: string;
  transactionId?: string;
  productId?: string;
  purchaseDate?: number;
  originalPurchaseDate?: number;
  expiresDate?: number;
  appAccountToken?: string;
  inAppOwnershipType?: string;
  revocationReason?: number;
  revocationDate?: number;
  offerType?: number;
  offerIdentifier?: string;
  offerDiscountType?: string;
  offerPeriod?: string;
  storefront?: string;
  currency?: string;
  price?: number;
};

export type RenewalLike = {
  autoRenewStatus?: number;
  autoRenewProductId?: string;
  isInBillingRetryPeriod?: boolean;
  gracePeriodExpiresDate?: number;
  expirationIntent?: number;
  appAccountToken?: string;
};

const RECORD_ONLY = new Set(["TEST", "CONSUMPTION_REQUEST", "EXTERNAL_PURCHASE_TOKEN", "RESCIND_CONSENT"]);

const STATUS_MAP: Record<number, SubState> = { 1: "active", 2: "expired", 3: "billing_retry", 4: "grace", 5: "revoked" };

function isEntitledStatus(status: number): boolean {
  return status === 1 || status === 4;
}

/**
 * True when the notification's transaction is not the subscription's current one, so the
 * mirror must keep its product, expiry and offer: a REFUND while the subscription stays entitled.
 */
export function isHistoricalTransaction(type: string, status: number | null | undefined): boolean {
  return type === "REFUND" && status != null && isEntitledStatus(status);
}

export function deriveState(
  type: string,
  subtype: string | null | undefined,
  status: number | null | undefined,
  tx: TxLike | null | undefined,
  renewal: RenewalLike | null | undefined,
  now: number = Date.now(),
): SubState | null {
  if (RECORD_ONLY.has(type)) return null;
  if (type === "RENEWAL_EXTENSION" && (subtype === "SUMMARY" || subtype === "FAILURE")) return null;
  if (!tx || !tx.originalTransactionId) return null;
  if (type === "REFUND") {
    // Apple sends REFUND for any refunded purchase of the subscription. When the subscription
    // is still entitled (status 1 active, 4 grace), an older purchase was refunded: keep the live state.
    return status != null && isEntitledStatus(status) ? STATUS_MAP[status] : "refunded";
  }
  if (type === "REVOKE" || tx.revocationDate) return "revoked";
  if (status != null && STATUS_MAP[status]) return STATUS_MAP[status];
  switch (type) {
    case "EXPIRED":
      return "expired";
    case "GRACE_PERIOD_EXPIRED":
      return renewal?.isInBillingRetryPeriod ? "billing_retry" : "expired";
    case "DID_FAIL_TO_RENEW":
      return subtype === "GRACE_PERIOD" ? "grace" : "billing_retry";
  }
  return tx.expiresDate && tx.expiresDate > now ? "active" : "expired";
}

const iso = (ms: number | undefined | null) => (typeof ms === "number" && Number.isFinite(ms) ? new Date(ms).toISOString() : null);
const str = (v: unknown) => (v === undefined || v === null || v === "" ? null : String(v));

export type NormalizedNotification = {
  notification_uuid: string;
  type: string;
  subtype: string | null;
  environment: "Production" | "Sandbox";
  signed_at_ms: number;
  state: SubState | null;
  /** The transaction is an older one (see isHistoricalTransaction): only state and renewal info apply. */
  partial?: boolean;
  /** How it reached us; only "webhook" rows count for webhook health. */
  source?: "webhook" | "sync" | "replay";
  tx: Record<string, unknown> | null;
  renewal: Record<string, unknown> | null;
};

export function normalizeTx(tx: TxLike) {
  return {
    original_transaction_id: str(tx.originalTransactionId),
    transaction_id: str(tx.transactionId),
    product_id: str(tx.productId),
    expires_at: iso(tx.expiresDate),
    purchased_at: iso(tx.purchaseDate),
    original_purchased_at: iso(tx.originalPurchaseDate),
    app_account_token: str(tx.appAccountToken)?.toLowerCase() ?? null,
    offer_type: tx.offerType ?? null,
    offer_identifier: str(tx.offerIdentifier),
    offer_discount_type: str(tx.offerDiscountType),
    offer_period: str(tx.offerPeriod),
    price_milli: typeof tx.price === "number" ? tx.price : null,
    currency: str(tx.currency),
    storefront: str(tx.storefront),
    ownership: str(tx.inAppOwnershipType),
    revoked_at: iso(tx.revocationDate),
    revocation_reason: tx.revocationReason ?? null,
  };
}

export function normalizeRenewal(r: RenewalLike) {
  return {
    auto_renew: r.autoRenewStatus === undefined ? null : r.autoRenewStatus === 1,
    auto_renew_product_id: str(r.autoRenewProductId),
    grace_expires_at: iso(r.gracePeriodExpiresDate),
    expiration_intent: r.expirationIntent ?? null,
    app_account_token: str(r.appAccountToken)?.toLowerCase() ?? null,
  };
}

export function normalize(input: {
  notificationUUID: string;
  notificationType: string;
  subtype?: string | null;
  environment: "Production" | "Sandbox";
  signedDate: number;
  status?: number | null;
  tx?: TxLike | null;
  renewal?: RenewalLike | null;
  now?: number;
  source?: "webhook" | "sync" | "replay";
}): NormalizedNotification {
  const state = deriveState(input.notificationType, input.subtype, input.status, input.tx, input.renewal, input.now);
  return {
    notification_uuid: input.notificationUUID,
    type: input.notificationType,
    subtype: input.subtype ?? null,
    environment: input.environment,
    signed_at_ms: input.signedDate,
    state,
    ...(state && isHistoricalTransaction(input.notificationType, input.status) ? { partial: true } : {}),
    ...(input.source && input.source !== "webhook" ? { source: input.source } : {}),
    tx: input.tx ? normalizeTx(input.tx) : null,
    renewal: input.renewal ? normalizeRenewal(input.renewal) : null,
  };
}

/** Snapshot state for a transaction seen through the app (no renewal info). */
export function snapshotState(tx: TxLike, now: number = Date.now()): SubState {
  if (tx.revocationDate) return "revoked";
  return tx.expiresDate && tx.expiresDate > now ? "active" : "expired";
}
