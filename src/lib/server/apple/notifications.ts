import "server-only";
import type {
  Environment,
  JWSRenewalInfoDecodedPayload,
  JWSTransactionDecodedPayload,
  ResponseBodyV2DecodedPayload,
  SignedDataVerifier,
} from "@apple/app-store-server-library";
import { notificationEnvironments, storeEnv, verifier, VerifyError, type StoreEnv } from "./verifier";
import { normalize, type NormalizedNotification, type RenewalLike, type TxLike } from "./state";

export type VerifiedNotification = {
  env: StoreEnv;
  payload: ResponseBodyV2DecodedPayload;
  tx: JWSTransactionDecodedPayload | null;
  renewal: JWSRenewalInfoDecodedPayload | null;
  normalized: NormalizedNotification;
};

async function decodeWith(v: SignedDataVerifier, env: Environment, signedPayload: string): Promise<VerifiedNotification> {
  const payload = await v.verifyAndDecodeNotification(signedPayload);
  const data = payload.data;
  const tx = data?.signedTransactionInfo ? await v.verifyAndDecodeTransaction(data.signedTransactionInfo) : null;
  const renewal = data?.signedRenewalInfo ? await v.verifyAndDecodeRenewalInfo(data.signedRenewalInfo) : null;
  const se = storeEnv(data?.environment ?? payload.summary?.environment ?? env);
  if (!payload.notificationUUID || !payload.notificationType || !payload.signedDate) throw new VerifyError("incomplete_notification");
  const normalized = normalize({
    notificationUUID: payload.notificationUUID,
    notificationType: String(payload.notificationType),
    subtype: payload.subtype ? String(payload.subtype) : null,
    environment: se,
    signedDate: payload.signedDate,
    status: typeof data?.status === "number" ? data.status : null,
    tx: tx as TxLike | null,
    renewal: renewal as RenewalLike | null,
  });
  return { env: se, payload, tx, renewal, normalized };
}

/**
 * Verifies an App Store Server Notification V2 `signedPayload` (and its nested signed
 * transaction / renewal info) against Apple's roots. Throws VerifyError when no accepted
 * environment verifies it.
 */
export async function verifyNotification(signedPayload: string): Promise<VerifiedNotification> {
  let last: unknown;
  for (const env of notificationEnvironments()) {
    try {
      return await decodeWith(verifier(env), env, signedPayload);
    } catch (e) {
      last = e;
    }
  }
  throw new VerifyError(last instanceof Error ? last.message || "unverified" : "unverified");
}
