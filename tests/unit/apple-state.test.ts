import { describe, expect, it } from "vitest";
import { deriveState, normalize, snapshotState } from "@/lib/server/apple/state";

const NOW = Date.parse("2026-12-06T00:00:00Z");
const tx = { originalTransactionId: "1", productId: "com.davidfit.fitflow.pro.yearly", expiresDate: NOW + 86_400_000 };

describe("deriveState", () => {
  it("records only for TEST, consumption and summaries", () => {
    for (const t of ["TEST", "CONSUMPTION_REQUEST", "EXTERNAL_PURCHASE_TOKEN", "RESCIND_CONSENT"]) {
      expect(deriveState(t, null, 1, tx, null, NOW)).toBeNull();
    }
    expect(deriveState("RENEWAL_EXTENSION", "SUMMARY", null, null, null, NOW)).toBeNull();
    expect(deriveState("DID_RENEW", null, 1, null, null, NOW)).toBeNull();
  });

  it("refund and revoke win over status", () => {
    expect(deriveState("REFUND", null, 2, tx, null, NOW)).toBe("refunded");
    expect(deriveState("REFUND", null, 5, tx, null, NOW)).toBe("refunded");
    expect(deriveState("REFUND", null, null, tx, null, NOW)).toBe("refunded");
    // A refund of an older purchase while the subscription is still entitled keeps the live state,
    // even though the refunded transaction carries a revocationDate.
    expect(deriveState("REFUND", null, 1, { ...tx, revocationDate: NOW }, null, NOW)).toBe("active");
    expect(deriveState("REFUND", null, 4, tx, null, NOW)).toBe("grace");
    expect(deriveState("REVOKE", null, 1, tx, null, NOW)).toBe("revoked");
    expect(deriveState("DID_RENEW", null, 1, { ...tx, revocationDate: NOW }, null, NOW)).toBe("revoked");
  });

  it("maps Apple status 1..5 first", () => {
    const types = ["SUBSCRIBED", "DID_RENEW", "OFFER_REDEEMED", "DID_CHANGE_RENEWAL_STATUS", "DID_FAIL_TO_RENEW", "GRACE_PERIOD_EXPIRED", "EXPIRED", "REFUND_REVERSED", "RENEWAL_EXTENDED", "PRICE_INCREASE", "METADATA_UPDATE", "MIGRATION", "REFUND_DECLINED"];
    const expected = { 1: "active", 2: "expired", 3: "billing_retry", 4: "grace", 5: "revoked" } as const;
    for (const t of types) {
      for (const [s, want] of Object.entries(expected)) {
        expect(deriveState(t, null, Number(s), tx, null, NOW)).toBe(want);
      }
    }
    expect(deriveState("DID_RENEW", "BILLING_RECOVERY", 1, tx, null, NOW)).toBe("active");
  });

  it("falls back without status", () => {
    expect(deriveState("EXPIRED", "VOLUNTARY", null, tx, null, NOW)).toBe("expired");
    expect(deriveState("GRACE_PERIOD_EXPIRED", null, null, tx, { isInBillingRetryPeriod: true }, NOW)).toBe("billing_retry");
    expect(deriveState("GRACE_PERIOD_EXPIRED", null, null, tx, { isInBillingRetryPeriod: false }, NOW)).toBe("expired");
    expect(deriveState("DID_FAIL_TO_RENEW", "GRACE_PERIOD", null, tx, null, NOW)).toBe("grace");
    expect(deriveState("DID_FAIL_TO_RENEW", null, null, tx, null, NOW)).toBe("billing_retry");
    expect(deriveState("SUBSCRIBED", "INITIAL_BUY", null, tx, null, NOW)).toBe("active");
    expect(deriveState("SUBSCRIBED", null, null, { ...tx, expiresDate: NOW - 1 }, null, NOW)).toBe("expired");
  });
});

describe("normalize flags", () => {
  const base = { notificationUUID: "u", environment: "Production" as const, signedDate: NOW, tx, now: NOW };
  it("marks a refund of an older purchase as partial, and nothing else", () => {
    expect(normalize({ ...base, notificationType: "REFUND", status: 1 })).toMatchObject({ state: "active", partial: true });
    expect(normalize({ ...base, notificationType: "REFUND", status: 2 }).partial).toBeUndefined();
    expect(normalize({ ...base, notificationType: "DID_RENEW", status: 1 }).partial).toBeUndefined();
  });
  it("carries the source only when it is not the webhook", () => {
    expect(normalize({ ...base, notificationType: "DID_RENEW", status: 1 }).source).toBeUndefined();
    expect(normalize({ ...base, notificationType: "APP_STORE_SYNC", status: 1, source: "sync" }).source).toBe("sync");
  });
});

describe("normalize", () => {
  it("builds the apple_apply_notification payload", () => {
    const n = normalize({
      notificationUUID: "u",
      notificationType: "SUBSCRIBED",
      subtype: "INITIAL_BUY",
      environment: "Sandbox",
      signedDate: NOW,
      status: 1,
      tx: { ...tx, transactionId: "2", appAccountToken: "ABC", price: 199900, currency: "ILS", offerType: 1, offerDiscountType: "FREE_TRIAL", inAppOwnershipType: "PURCHASED" },
      renewal: { autoRenewStatus: 0, gracePeriodExpiresDate: NOW },
      now: NOW,
    });
    expect(n.state).toBe("active");
    expect(n.tx).toMatchObject({ original_transaction_id: "1", transaction_id: "2", app_account_token: "abc", price_milli: 199900, offer_type: 1, ownership: "PURCHASED" });
    expect(n.renewal).toMatchObject({ auto_renew: false, grace_expires_at: new Date(NOW).toISOString() });
    expect(n.signed_at_ms).toBe(NOW);
  });

  it("snapshots app transactions", () => {
    expect(snapshotState(tx, NOW)).toBe("active");
    expect(snapshotState({ ...tx, revocationDate: 1 }, NOW)).toBe("revoked");
  });
});
