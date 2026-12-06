import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/settings-schema";

/*
 * The AI cap is per subscription (originalTransactionId) with or without a bearer token, and a
 * bearer + unclaimed subscription is linked on the spot.
 */

const U1 = "3f1d2c4b-5a6e-4f70-8a9b-0c1d2e3f4a5b";
const U2 = "4f1d2c4b-5a6e-4f70-8a9b-0c1d2e3f4a5c";
const TX = { originalTransactionId: "1000001", transactionId: "1000009", productId: "com.davidfit.fitflow.pro.yearly", expiresDate: Date.now() + 86_400_000 };

const state = {
  user: null as null | { id: string; state: "active" | "suspended" | "blocked" },
  linked: null as string | null,
  link: "linked" as string,
  proSubject: null as string | null,
  counted: [] as string[],
  limited: [] as string[],
  rpcs: [] as { fn: string; args: Record<string, unknown> }[],
};

vi.mock("@/lib/server/settings", () => ({ getSettings: async () => structuredClone(DEFAULT_SETTINGS), invalidateSettings: () => {} }));
vi.mock("@/lib/server/rate-limit", () => ({
  RateLimitError: class extends Error {},
  limit: async (bucket: string) => {
    state.limited.push(bucket);
  },
}));
vi.mock("@/lib/server/apple/verifier", () => ({
  PRO_SET: new Set(["com.davidfit.fitflow.pro.yearly"]),
  VerifyError: class extends Error {},
  storeEnv: () => "Production",
  verifyTransactionAny: async () => ({ tx: TX, env: "Production" }),
}));
vi.mock("@/lib/server/app-user", async () => {
  const { AppApiError } = await import("@/lib/server/api-errors");
  return {
    AppApiError,
    getAppUser: async () => (state.user ? { id: state.user.id, email: null, sessionId: null, account: { state: state.user.state, until: null, message: null } } : null),
    accountInfo: async () => ({ state: "active", until: null, message: null }),
    assertAccount: (a: { state: string }) => {
      if (a.state === "blocked") throw new AppApiError("account_blocked");
      if (a.state === "suspended") throw new AppApiError("account_suspended");
    },
  };
});
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      state.rpcs.push({ fn, args });
      if (fn === "bump_ai_usage") {
        state.counted.push(String(args.p_subject));
        return { data: 1, error: null };
      }
      if (fn === "app_link_subscription") return { data: state.link, error: null };
      if (fn === "app_pro_subject") return { data: state.proSubject, error: null };
      return { data: null, error: null };
    },
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.linked ? { user_id: state.linked } : null, error: null }) }) }) }) }),
  }),
}));

const { requirePro, entitlementResponse, israelDay } = await import("@/lib/server/entitlement");

async function call(headers: Record<string, string>) {
  try {
    return { ok: await requirePro(new Request("https://x/api/coach", { method: "POST", headers })) };
  } catch (e) {
    const res = entitlementResponse(e);
    if (!res) throw e;
    return { res, body: await res.json() };
  }
}

describe("AI cap subject", () => {
  beforeEach(() => {
    Object.assign(state, { user: null, linked: null, link: "linked", proSubject: null, counted: [], limited: [], rpcs: [] });
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test");
  });

  it("counts the subscription, not the account, when a bearer token is sent", async () => {
    state.user = { id: U1, state: "active" };
    const r = await call({ "x-fitflow-entitlement": "jws", authorization: "Bearer t" });
    expect(r.ok).toEqual({ subject: "1000001", userId: U1 });
    expect(state.counted).toEqual(["1000001"]);
    expect(state.limited).toEqual(["ai:1000001"]);
  });

  it("uses the same subject without a bearer token", async () => {
    const r = await call({ "x-fitflow-entitlement": "jws" });
    expect(r.ok?.subject).toBe("1000001");
    expect(state.rpcs.some((x) => x.fn === "app_link_subscription")).toBe(false);
  });

  it("links an unclaimed subscription to the caller", async () => {
    state.user = { id: U1, state: "active" };
    await call({ "x-fitflow-entitlement": "jws", authorization: "Bearer t" });
    const link = state.rpcs.find((x) => x.fn === "app_link_subscription");
    expect(link?.args.p_user).toBe(U1);
    expect((link?.args.p_snapshot as Record<string, unknown>).original_transaction_id).toBe("1000001");
  });

  it("refuses a second account for the same subscription (link conflict or existing link)", async () => {
    state.user = { id: U2, state: "active" };
    state.link = "conflict";
    let r = await call({ "x-fitflow-entitlement": "jws", authorization: "Bearer t" });
    expect(r.res?.status).toBe(403);
    expect(r.body.code).toBe("subscription_linked_to_other_account");
    state.linked = U1;
    r = await call({ "x-fitflow-entitlement": "jws", authorization: "Bearer t" });
    expect(r.body.code).toBe("subscription_linked_to_other_account");
    expect(state.counted).toEqual([]);
  });

  it("a restricted account is refused, and its unclaimed subscription is attached to it first", async () => {
    state.user = { id: U1, state: "blocked" };
    const r = await call({ "x-fitflow-entitlement": "jws", authorization: "Bearer t" });
    expect(r.res?.status).toBe(403);
    expect(r.body.code).toBe("account_blocked");
    expect(state.rpcs.some((x) => x.fn === "app_link_subscription")).toBe(true);
    expect(state.counted).toEqual([]);
  });

  it("without a signed transaction, counts against the linked subscription", async () => {
    state.user = { id: U1, state: "active" };
    state.proSubject = "1000001";
    expect((await call({ authorization: "Bearer t" })).ok?.subject).toBe("1000001");
    state.proSubject = null;
    expect((await call({ authorization: "Bearer t" })).res?.status).toBe(402);
  });

  it("an owner key cannot be inherited from Object.prototype", async () => {
    (Object.prototype as Record<string, unknown>).FITFLOW_OWNER_KEY = "pwned";
    try {
      const r = await call({ "x-fitflow-owner": "pwned" });
      expect(r.res?.status).toBe(402);
    } finally {
      delete (Object.prototype as Record<string, unknown>).FITFLOW_OWNER_KEY;
    }
  });

  it("days are Israel days", () => {
    expect(israelDay(new Date("2026-12-05T22:30:00Z"))).toBe("2026-12-06");
    expect(israelDay(new Date("2026-12-05T21:30:00Z"))).toBe("2026-12-05");
  });
});
