import { generateKeyPairSync, verify } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("signPromotionalOffer", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("produces a verifiable V1 signature and V2 JWS", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    vi.stubEnv("APPLE_IAP_KEY_ID", "KEY123");
    vi.stubEnv("APPLE_IAP_ISSUER_ID", "issuer-1");
    vi.stubEnv("APPLE_IAP_PRIVATE_KEY", pem.replace(/\n/g, "\\n"));
    vi.stubEnv("APPLE_BUNDLE_ID", "com.davidfit.fitflow");
    const { signPromotionalOffer } = await import("@/lib/server/apple/promo-signature");
    const userId = "3F1D2C4B-5A6E-4F70-8A9B-0C1D2E3F4A5B";
    const nonce = "A1B2C3D4-0000-4000-8000-000000000001";
    const s = signPromotionalOffer({ productId: "com.davidfit.fitflow.pro.yearly", offerId: "yearly_50", userId, nonce, transactionId: "123", timestamp: 1765000000000 });

    const sep = "⁣";
    const payload = ["com.davidfit.fitflow", "KEY123", "com.davidfit.fitflow.pro.yearly", "yearly_50", userId.toLowerCase(), nonce.toLowerCase(), "1765000000000"].join(sep);
    expect(verify("sha256", Buffer.from(payload, "utf8"), publicKey, Buffer.from(s.v1.signature, "base64"))).toBe(true);
    expect(s.v1).toMatchObject({ key_id: "KEY123", nonce: nonce.toLowerCase(), timestamp: 1765000000000 });

    const [h, p, sig] = s.jws!.split(".");
    const claims = JSON.parse(Buffer.from(p, "base64url").toString());
    expect(claims).toMatchObject({ productId: "com.davidfit.fitflow.pro.yearly", offerIdentifier: "yearly_50", transactionId: "123", bid: "com.davidfit.fitflow", iss: "issuer-1" });
    const ok = verify("sha256", Buffer.from(`${h}.${p}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"));
    expect(ok).toBe(true);
  });

  it("refuses without a key", async () => {
    vi.stubEnv("APPLE_IAP_KEY_ID", "");
    const { signPromotionalOffer, NotConfiguredError } = await import("@/lib/server/apple/promo-signature");
    expect(() => signPromotionalOffer({ productId: "p", offerId: "o", userId: "u", nonce: "n" })).toThrow(NotConfiguredError);
  });
});
