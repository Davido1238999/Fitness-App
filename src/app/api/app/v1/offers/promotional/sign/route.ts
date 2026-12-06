import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AppApiError, appError, json, readJson, requireAppUser } from "@/lib/server/app-user";
import { iapConfigured } from "@/lib/server/apple/api";
import { NotConfiguredError, signPromotionalOffer } from "@/lib/server/apple/promo-signature";
import { limit } from "@/lib/server/rate-limit";
import { DbError, rpc } from "@/lib/server/supabase";

/*
 * POST /api/app/v1/offers/promotional/sign  { promo_offer_id, transaction_id? }
 * Signs a promotional offer the caller is eligible for, right before purchase. Always returns
 * the V1 signature (required on iOS 17; bound to appAccountToken = the caller's user id, valid
 * for 24 hours). The V2 JWS is bound only to a transaction, so `jws` is returned only when
 * transaction_id is a transaction of a subscription linked to the caller (call
 * /subscription/link first); otherwise `jws` is null. Purchase with .appAccountToken(app_account_token).
 */

const Body = z.object({
  promo_offer_id: z.uuid(),
  transaction_id: z.string().regex(/^\d{1,32}$/).optional(),
});

export async function POST(req: Request) {
  try {
    const user = await requireAppUser(req, { mode: "active" });
    const body = await readJson(req, Body, 2048);
    if (!iapConfigured()) throw new AppApiError("not_configured");
    await limit(`app:sign:${user.id}`, 10, 3600);
    await limit(`app:sign:${user.id}:${body.promo_offer_id}`, 3, 3600);
    const nonce = randomUUID();
    let prepared: { product_id: string; apple_offer_id: string };
    try {
      prepared = await rpc("app_prepare_promo_signature", { p_user: user.id, p_offer: body.promo_offer_id, p_nonce: nonce });
    } catch (e) {
      if (e instanceof DbError && e.code === "42501") throw new AppApiError("not_eligible");
      if (e instanceof DbError && e.code === "53400") throw new AppApiError("rate_limited"); // too many signatures still outstanding
      throw e;
    }
    const ownsTx = body.transaction_id
      ? await rpc<boolean>("app_user_owns_transaction", { p_user: user.id, p_txid: body.transaction_id })
      : false;
    let sig;
    try {
      sig = signPromotionalOffer({
        productId: prepared.product_id,
        offerId: prepared.apple_offer_id,
        userId: user.id,
        nonce,
        transactionId: ownsTx === true ? body.transaction_id : undefined,
      });
    } catch (e) {
      if (e instanceof NotConfiguredError) throw new AppApiError("not_configured");
      throw e;
    }
    return json({
      product_id: prepared.product_id,
      offer_id: prepared.apple_offer_id,
      app_account_token: user.id,
      jws: sig.jws,
      v1: sig.v1,
    });
  } catch (e) {
    return appError(e, "promo-sign");
  }
}
