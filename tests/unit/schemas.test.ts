import { describe, expect, it } from "vitest";
import { BlockUser, GrantPromoOffer, SavePromotion, SaveSetting, SuspendUser } from "@/lib/admin/schemas";
import { urlAllowed } from "@/lib/settings-schema";
import { compareVersions } from "@/lib/versions";
import { maskCode } from "@/lib/admin/format";

const U = "3f1d2c4b-5a6e-4f70-8a9b-0c1d2e3f4a5b";
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

describe("account schemas", () => {
  it("suspension needs a future date within a year and a reason", () => {
    expect(SuspendUser.safeParse({ userId: U, until: inDays(7), reason: "abuse" }).success).toBe(true);
    expect(SuspendUser.safeParse({ userId: U, until: inDays(400), reason: "abuse" }).success).toBe(false);
    expect(SuspendUser.safeParse({ userId: U, until: inDays(-1), reason: "abuse" }).success).toBe(false);
    expect(SuspendUser.safeParse({ userId: U, until: inDays(7), reason: "ab" }).success).toBe(false);
    expect(SuspendUser.safeParse({ userId: "x", until: inDays(7), reason: "abuse" }).success).toBe(false);
  });
  it("block needs a confirmation email", () => {
    expect(BlockUser.safeParse({ userId: U, reason: "fraud", confirmEmail: "A@B.com" }).data?.confirmEmail).toBe("a@b.com");
    expect(BlockUser.safeParse({ userId: U, reason: "fraud", confirmEmail: "nope" }).success).toBe(false);
  });
  it("grants take a user or a segment", () => {
    const base = { offerId: U, expiresAt: inDays(30), maxRedemptions: "2" };
    expect(GrantPromoOffer.safeParse({ ...base, target: { kind: "user", userId: U } }).success).toBe(true);
    expect(GrantPromoOffer.safeParse({ ...base, target: { kind: "segment", segment: "lapsed" } }).success).toBe(true);
    expect(GrantPromoOffer.safeParse({ ...base, target: { kind: "segment", segment: "users" } }).success).toBe(false);
    expect(GrantPromoOffer.safeParse({ ...base, maxRedemptions: "13", target: { kind: "user", userId: U } }).success).toBe(false);
  });
});

describe("promotion schema", () => {
  const base = { internalName: "n", title: "t", audience: "all", placement: "home_banner", dismissible: "on" };
  it("ties the CTA kind to its field", () => {
    expect(SavePromotion.safeParse({ ...base, ctaKind: "none" }).success).toBe(true);
    expect(SavePromotion.safeParse({ ...base, ctaKind: "url", ctaLabel: "go", ctaUrl: "https://fitflow.app/x" }).success).toBe(true);
    expect(SavePromotion.safeParse({ ...base, ctaKind: "url", ctaLabel: "go", ctaUrl: "http://fitflow.app/x" }).success).toBe(false);
    expect(SavePromotion.safeParse({ ...base, ctaKind: "url", ctaLabel: "go", ctaUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(SavePromotion.safeParse({ ...base, ctaKind: "url", ctaUrl: "https://fitflow.app" }).success).toBe(false);
    expect(SavePromotion.safeParse({ ...base, ctaKind: "promo_offer", ctaLabel: "go" }).success).toBe(false);
    expect(SavePromotion.safeParse({ ...base, ctaKind: "none", audience: "users" }).success).toBe(false);
    expect(SavePromotion.safeParse({ ...base, ctaKind: "none", audience: "users", targetUserIds: U }).success).toBe(true);
    expect(SavePromotion.safeParse({ ...base, ctaKind: "none", startsAt: inDays(2), endsAt: inDays(1) }).success).toBe(false);
  });
  it("checks the URL allowlist", () => {
    expect(urlAllowed("https://www.fitflow.app/a", ["fitflow.app"])).toBe(true);
    expect(urlAllowed("https://evilfitflow.app/a", ["fitflow.app"])).toBe(false);
    expect(urlAllowed("http://fitflow.app", ["fitflow.app"])).toBe(false);
  });
});

describe("settings schema", () => {
  it("validates by key and rejects minimum > latest", () => {
    const ok = SaveSetting.safeParse({ key: "app_version", value: JSON.stringify({ minimum: "1.5", latest: "1.6.0", message: null, store_url: null }) });
    expect(ok.success).toBe(true);
    const bad = SaveSetting.safeParse({ key: "app_version", value: JSON.stringify({ minimum: "1.7", latest: "1.6.0", message: null, store_url: null }) });
    expect(bad.success).toBe(false);
    expect(SaveSetting.safeParse({ key: "ai", value: '{"daily_limit":0}' }).success).toBe(false);
    expect(SaveSetting.safeParse({ key: "promotions", value: '{"url_allowlist":["javascript:"]}' }).success).toBe(false);
    expect(SaveSetting.safeParse({ key: "nope", value: "{}" }).success).toBe(false);
  });
});

describe("helpers", () => {
  it("compareVersions and maskCode", () => {
    expect(compareVersions("1.6", "1.6.0")).toBe(0);
    expect(compareVersions("1.10", "1.9")).toBe(1);
    expect(compareVersions("1.5.9", "1.6")).toBe(-1);
    expect(maskCode("ABCD1234")).toBe("ABCD••••");
    expect(maskCode("AB")).toBe("AB");
  });
});
