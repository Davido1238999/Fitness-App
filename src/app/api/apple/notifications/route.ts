import { z } from "zod";
import { verifyNotification } from "@/lib/server/apple/notifications";
import { applyNotification, recordNotificationFailure } from "@/lib/server/apple/sync";
import { VerifyError } from "@/lib/server/apple/verifier";
import { ConfigError } from "@/lib/server/supabase";

/*
 * App Store Server Notifications V2 webhook. Set this URL for both Production and Sandbox
 * in App Store Connect. The signed payload is verified against Apple's roots (with online
 * revocation checks, bundle ID and app ID) before anything is stored. Processing is
 * idempotent by notificationUUID; a 5xx makes Apple retry.
 *
 * Env: APPLE_NOTIFICATIONS_ACCEPT_SANDBOX ("0" ignores Sandbox; default accepts, since
 * App Review and TestFlight use Sandbox), plus the Apple and Supabase variables.
 * Logs carry only the notification uuid, type and outcome: no emails, no JWS.
 */

export const maxDuration = 20;

const MAX_BYTES = 256 * 1024;
const Body = z.object({ signedPayload: z.string().min(1).max(200_000) });

export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return new Response(null, { status: 413 });
  const text = await req.text();
  if (text.length > MAX_BYTES) return new Response(null, { status: 413 });

  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(JSON.parse(text));
  } catch {
    return new Response(null, { status: 400 });
  }

  let verified;
  try {
    verified = await verifyNotification(body.signedPayload);
  } catch (e) {
    console.warn("[apple-webhook] rejected:", e instanceof VerifyError ? e.message : "verification error");
    return new Response(null, { status: 400 });
  }

  const n = verified.normalized;
  if (n.environment === "Sandbox" && process.env.APPLE_NOTIFICATIONS_ACCEPT_SANDBOX === "0") {
    console.info(`[apple-webhook] ${n.notification_uuid} ${n.type} sandbox ignored`);
    return new Response(null, { status: 200 });
  }

  try {
    const outcome = await applyNotification(n);
    console.info(`[apple-webhook] ${n.notification_uuid} ${n.type}${n.subtype ? "/" + n.subtype : ""} ${outcome}`);
    return new Response(null, { status: 200 });
  } catch (e) {
    const message = e instanceof ConfigError ? `config:${e.missing}` : e instanceof Error ? e.message : "unknown";
    console.error(`[apple-webhook] ${n.notification_uuid} ${n.type} failed: ${message}`);
    await recordNotificationFailure(n, message).catch(() => undefined);
    return new Response(null, { status: 500 });
  }
}
