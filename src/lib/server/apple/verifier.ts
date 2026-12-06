import "server-only";
import { Environment, SignedDataVerifier, type JWSTransactionDecodedPayload } from "@apple/app-store-server-library";
import { APPLE_ROOT_CA_G2, APPLE_ROOT_CA_G3 } from "../apple-roots";
import { PRO_PRODUCTS } from "@/lib/settings-schema";

/*
 * Verifies data signed by the App Store against Apple's root certificates (G3, G2),
 * with online revocation checks, bundle ID and (for Production) the App Store app ID.
 *
 * Env: APPLE_BUNDLE_ID (default com.davidfit.fitflow), APPLE_APP_ID (numeric; required
 * to accept Production data).
 */

export const BUNDLE_ID = process.env.APPLE_BUNDLE_ID || "com.davidfit.fitflow";
export const PRO_SET: ReadonlySet<string> = new Set(PRO_PRODUCTS);

const roots = () => [Buffer.from(APPLE_ROOT_CA_G3, "base64"), Buffer.from(APPLE_ROOT_CA_G2, "base64")];
const verifiers = new Map<Environment, SignedDataVerifier>();

export function verifier(env: Environment): SignedDataVerifier {
  let v = verifiers.get(env);
  if (!v) {
    const appId = process.env.APPLE_APP_ID ? Number(process.env.APPLE_APP_ID) : undefined;
    v = new SignedDataVerifier(roots(), true, env, BUNDLE_ID, appId);
    verifiers.set(env, v);
  }
  return v;
}

/** Environments a transaction from the app may come from. Xcode's local test store signs
 *  with a certificate Apple does not issue, so it is accepted only outside production. */
export function environments(): Environment[] {
  const envs = [Environment.SANDBOX];
  if (process.env.APPLE_APP_ID) envs.unshift(Environment.PRODUCTION);
  if (process.env.NODE_ENV !== "production") envs.push(Environment.XCODE);
  return envs;
}

/** Environments Apple's server notifications may come from (never Xcode). */
export function notificationEnvironments(): Environment[] {
  const envs = [Environment.SANDBOX];
  if (process.env.APPLE_APP_ID) envs.unshift(Environment.PRODUCTION);
  return envs;
}

/** The value stored in subscriptions.environment. Xcode transactions are kept with Sandbox. */
export type StoreEnv = "Production" | "Sandbox";
export function storeEnv(env: Environment | string | undefined): StoreEnv {
  return env === Environment.PRODUCTION ? "Production" : "Sandbox";
}

export class VerifyError extends Error {}

/** Verifies a signed transaction from the app against every accepted environment. */
export async function verifyTransactionAny(jws: string): Promise<{ tx: JWSTransactionDecodedPayload; env: Environment }> {
  for (const env of environments()) {
    try {
      return { tx: await verifier(env).verifyAndDecodeTransaction(jws), env };
    } catch {
      // Wrong environment or bad signature: try the next one.
    }
  }
  throw new VerifyError("transaction_unverified");
}
