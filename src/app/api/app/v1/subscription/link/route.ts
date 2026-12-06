import { Environment } from "@apple/app-store-server-library";
import { after } from "next/server";
import { z } from "zod";
import { AppApiError, appError, json, readJson, requireAppUser } from "@/lib/server/app-user";
import { iapConfigured } from "@/lib/server/apple/api";
import { normalizeTx, snapshotState, type TxLike } from "@/lib/server/apple/state";
import { setAppAccountToken } from "@/lib/server/apple/sync";
import { PRO_SET, storeEnv, verifyTransactionAny, VerifyError } from "@/lib/server/apple/verifier";
import { limit } from "@/lib/server/rate-limit";
import { rpc } from "@/lib/server/supabase";

/*
 * POST /api/app/v1/subscription/link  { signed_transaction }
 * Links an App Store subscription to the signed-in account. Call after every verified
 * Transaction.updates / currentEntitlements item. Purchases made through Apple's offer-code
 * sheet carry no appAccountToken, so the token is set on Apple's side here as well.
 * Suspended accounts may link; blocked ones may not.
 */

const Body = z.object({ signed_transaction: z.string().min(20).max(20_000) });

export async function POST(req: Request) {
  try {
    const user = await requireAppUser(req, { mode: "not_blocked" });
    await limit(`app:link:${user.id}`, 10, 3600);
    const body = await readJson(req, Body, 24_000);
    let verified;
    try {
      verified = await verifyTransactionAny(body.signed_transaction);
    } catch (e) {
      if (e instanceof VerifyError) throw new AppApiError("entitlement_unverified");
      throw e;
    }
    const { tx, env } = verified;
    if (!tx.productId || !PRO_SET.has(tx.productId) || !tx.originalTransactionId) {
      throw new AppApiError("bad_request", { message: "המנוי לא מוכר." });
    }
    const se = storeEnv(env);
    const snapshot = { environment: se, state: snapshotState(tx as TxLike), ...normalizeTx(tx as TxLike) };
    const result = await rpc<"linked" | "already" | "conflict" | "blocked">("app_link_subscription", {
      p_user: user.id,
      p_snapshot: snapshot,
    });
    if (result === "blocked") throw new AppApiError("account_blocked", { extra: { account: user.account } });
    if (result === "conflict") throw new AppApiError("subscription_linked_to_other_account", { status: 409 });

    const otid = tx.originalTransactionId;
    if (result === "linked" && env !== Environment.XCODE && tx.appAccountToken?.toLowerCase() !== user.id && iapConfigured()) {
      after(async () => {
        try {
          await setAppAccountToken(se, otid, user.id);
        } catch (e) {
          console.warn("[link] setAppAccountToken failed", e instanceof Error ? e.message : e);
        }
      });
    }
    return json({ result });
  } catch (e) {
    return appError(e, "subscription-link");
  }
}
