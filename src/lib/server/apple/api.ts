import "server-only";
import { AppStoreServerAPIClient, Environment } from "@apple/app-store-server-library";
import { BUNDLE_ID, type StoreEnv } from "./verifier";

/*
 * App Store Server API + In-App Purchase key.
 * Env: APPLE_IAP_KEY_ID, APPLE_IAP_ISSUER_ID, APPLE_IAP_PRIVATE_KEY (the .p8 PEM; may be
 * stored with literal "\n" escapes, normalized here). All optional: without them,
 * promotional-offer signing returns 501 and Apple API features are unavailable.
 */

export function iapConfigured(): boolean {
  return Boolean(process.env.APPLE_IAP_KEY_ID && process.env.APPLE_IAP_ISSUER_ID && process.env.APPLE_IAP_PRIVATE_KEY);
}

export function iapKey(): string {
  const raw = process.env.APPLE_IAP_PRIVATE_KEY ?? "";
  return raw.includes("\\n") ? raw.replace(/\\n/g, "\n") : raw;
}

export function iapKeyId(): string {
  return process.env.APPLE_IAP_KEY_ID ?? "";
}

export function iapIssuerId(): string {
  return process.env.APPLE_IAP_ISSUER_ID ?? "";
}

const clients = new Map<StoreEnv, AppStoreServerAPIClient>();

/** Server API client for an environment, or null when the IAP key is not configured. */
export function appStoreApi(env: StoreEnv): AppStoreServerAPIClient | null {
  if (!iapConfigured()) return null;
  let c = clients.get(env);
  if (!c) {
    c = new AppStoreServerAPIClient(
      iapKey(),
      iapKeyId(),
      iapIssuerId(),
      BUNDLE_ID,
      env === "Production" ? Environment.PRODUCTION : Environment.SANDBOX,
    );
    clients.set(env, c);
  }
  return c;
}
