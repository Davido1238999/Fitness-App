import "server-only";
import { PromotionalOfferSignatureCreator, PromotionalOfferV2SignatureCreator } from "@apple/app-store-server-library";
import { iapConfigured, iapIssuerId, iapKey, iapKeyId } from "./api";
import { BUNDLE_ID } from "./verifier";

export class NotConfiguredError extends Error {
  constructor() {
    super("iap_not_configured");
  }
}

export type PromoSignature = {
  /**
   * Compact JWS for newer StoreKit versions (promotional offer V2). It carries no account and no
   * expiry, only the transaction it is bound to, so it is created only for a transactionId the
   * caller has verified as belonging to this user. Otherwise null (use V1).
   */
  jws: string | null;
  /** Legacy signature, required on iOS 17 (Product.PurchaseOption.promotionalOffer(offerID:keyID:nonce:signature:timestamp:)). */
  v1: { key_id: string; nonce: string; timestamp: number; signature: string };
};

/**
 * Signs a promotional offer for one user. The app must purchase with
 * `.appAccountToken(userId)` for the V1 signature to validate.
 */
export function signPromotionalOffer(input: {
  productId: string;
  offerId: string;
  userId: string;
  nonce: string;
  transactionId?: string;
  timestamp?: number;
}): PromoSignature {
  if (!iapConfigured()) throw new NotConfiguredError();
  const key = iapKey();
  const keyId = iapKeyId();
  const timestamp = input.timestamp ?? Date.now();
  const nonce = input.nonce.toLowerCase();
  const signature = new PromotionalOfferSignatureCreator(key, keyId, BUNDLE_ID).createSignature(
    input.productId,
    input.offerId,
    input.userId.toLowerCase(),
    nonce,
    timestamp,
  );
  const jws = input.transactionId
    ? new PromotionalOfferV2SignatureCreator(key, keyId, iapIssuerId(), BUNDLE_ID).createSignature(input.productId, input.offerId, input.transactionId)
    : null;
  return { jws, v1: { key_id: keyId, nonce, timestamp, signature } };
}
