"use server";

import { run, type ActionState } from "@/lib/admin/action";
import { getRepo } from "@/lib/admin/repo";
import { ReplayNotifications, ResolveLinkConflict, SendTestNotification, SyncSubscription } from "@/lib/admin/schemas";

/* App Store mirror tools: replay missed notifications, test the webhook, fix links. */

export async function replayNotifications(_prev: ActionState, fd: FormData): Promise<ActionState<Record<string, number>>> {
  return run(
    "subs.sync",
    ReplayNotifications,
    fd,
    async (admin, i) => (await getRepo()).replayNotifications(admin, i.environment, i.days),
    { limits: [{ bucket: "replay", max: 5, windowSec: 3600 }] },
  );
}

export async function sendTestNotification(_prev: ActionState, fd: FormData): Promise<ActionState<{ delivered: boolean }>> {
  return run(
    "settings.manage",
    SendTestNotification,
    fd,
    async (admin, i) => (await getRepo()).sendTestNotification(admin, i.environment),
    { limits: [{ bucket: "test-notification", max: 10, windowSec: 3600 }] },
  );
}

export async function syncSubscriptionNow(_prev: ActionState, fd: FormData): Promise<ActionState<{ outcomes: string[] }>> {
  return run(
    "subs.sync",
    SyncSubscription,
    fd,
    async (admin, i) => ({ outcomes: await (await getRepo()).syncSubscription(admin, i.environment, i.originalTransactionId) }),
    { limits: [{ bucket: "sync", max: 20, windowSec: 3600 }] },
  );
}

export async function resolveConflict(_prev: ActionState, fd: FormData): Promise<ActionState<null>> {
  return run("subs.resolve_conflict", ResolveLinkConflict, fd, async (admin, i) => {
    await (await getRepo()).resolveLinkConflict(admin, i.environment, i.originalTransactionId, i.keepCurrent);
    return null;
  });
}
