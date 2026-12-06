"use server";

import { ActionFailure, run, type ActionState } from "@/lib/admin/action";
import { getRepo } from "@/lib/admin/repo";
import {
  AddNote,
  AssignOfferCode,
  BlockUser,
  DeleteUser,
  FindUsers,
  GrantIdOnly,
  GrantPromoOffer,
  ReinstateUser,
  ResolveLinkConflict,
  RevokeAssignment,
  SuspendUser,
  SyncSubscription,
  UserIdOnly,
} from "@/lib/admin/schemas";

/*
 * User actions. Every export calls run(perm, schema, fd, fn) first. Blocking is committed in
 * the database first (RLS enforces it at once), then mirrored to Supabase Auth as a ban; a
 * failed mirror shows as "סנכרון החסימה נכשל" and can be retried with retryBanSync.
 */

type StateResult = { state: string; until: string | null; banSynced: boolean | null };

export async function suspendUser(_prev: ActionState, fd: FormData): Promise<ActionState<StateResult>> {
  return run("users.suspend", SuspendUser, fd, async (admin, i) => {
    const repo = await getRepo();
    const r = await repo.setAccountState(admin, i.userId, "suspended", i.until, i.reason, i.userMessage ?? null);
    const banSynced = r.ban_change ? await repo.syncBan(admin, i.userId, r.ban_change) : null;
    return { state: r.state, until: r.until, banSynced };
  });
}

/** Lifts a suspension or a block (the database requires users.block when the account is blocked). */
export async function reinstateUser(_prev: ActionState, fd: FormData): Promise<ActionState<StateResult>> {
  return run("users.suspend", ReinstateUser, fd, async (admin, i) => {
    const repo = await getRepo();
    const r = await repo.setAccountState(admin, i.userId, "active", null, i.reason, null);
    const banSynced = r.ban_change ? await repo.syncBan(admin, i.userId, r.ban_change) : null;
    return { state: r.state, until: r.until, banSynced };
  });
}

export async function blockUser(_prev: ActionState, fd: FormData): Promise<ActionState<StateResult>> {
  return run("users.block", BlockUser, fd, async (admin, i) => {
    const repo = await getRepo();
    const target = await repo.userDetail(admin, i.userId);
    if ((target.email ?? "").toLowerCase() !== i.confirmEmail) {
      throw new ActionFailure("email_mismatch", undefined, { confirmEmail: ["כתובת האימייל לא תואמת לחשבון."] });
    }
    const r = await repo.setAccountState(admin, i.userId, "blocked", null, i.reason, i.userMessage ?? null);
    const banSynced = r.ban_change ? await repo.syncBan(admin, i.userId, r.ban_change) : null;
    return { state: r.state, until: r.until, banSynced };
  });
}

/** Re-applies the Supabase Auth ban (or unban) for the current state. Idempotent. */
export async function retryBanSync(_prev: ActionState, fd: FormData): Promise<ActionState<{ banSynced: boolean }>> {
  return run("users.block", UserIdOnly, fd, async (admin, i) => {
    const repo = await getRepo();
    const d = await repo.userDetail(admin, i.userId);
    const banSynced = await repo.syncBan(admin, i.userId, d.status?.state === "blocked" ? "ban" : "unban");
    return { banSynced };
  });
}

export async function addNote(_prev: ActionState, fd: FormData): Promise<ActionState<{ id: string }>> {
  return run("users.note", AddNote, fd, async (admin, i) => ({ id: await (await getRepo()).addNote(admin, i.userId, i.body) }));
}

/** "מתן חשבון חינם" = assigning a code from a batch whose benefit is free. */
export async function assignOfferCode(
  _prev: ActionState,
  fd: FormData,
): Promise<ActionState<{ assignment_id: string; code_masked: string }>> {
  return run(
    "codes.assign",
    AssignOfferCode,
    fd,
    async (admin, i) => (await getRepo()).assignOfferCode(admin, i.userId, i.batchId, i.note ?? null),
    { limits: [{ bucket: "assign", max: 30, windowSec: 3600 }], successMessage: "הקוד הוקצה. הוא יוצג למשתמש בפתיחה הבאה של האפליקציה." },
  );
}

export async function revokeAssignment(_prev: ActionState, fd: FormData): Promise<ActionState<null>> {
  return run("codes.assign", RevokeAssignment, fd, async (admin, i) => {
    await (await getRepo()).revokeOfferAssignment(admin, i.assignmentId, i.reason);
    return null;
  });
}

export async function grantPromoOffer(_prev: ActionState, fd: FormData): Promise<ActionState<{ id: string }>> {
  return run("promo_offers.grant", GrantPromoOffer, fd, async (admin, i) => ({
    id: await (await getRepo()).grantPromoOffer(admin, {
      offerId: i.offerId,
      userId: i.target.kind === "user" ? i.target.userId : null,
      segment: i.target.kind === "segment" ? i.target.segment : null,
      startsAt: i.startsAt ?? null,
      expiresAt: i.expiresAt,
      max: i.maxRedemptions,
      note: i.note ?? null,
    }),
  }));
}

export async function revokePromoGrant(_prev: ActionState, fd: FormData): Promise<ActionState<null>> {
  return run("promo_offers.grant", GrantIdOnly, fd, async (admin, i) => {
    await (await getRepo()).revokePromoGrant(admin, i.grantId);
    return null;
  });
}

export async function syncSubscription(_prev: ActionState, fd: FormData): Promise<ActionState<{ outcomes: string[] }>> {
  return run(
    "subs.sync",
    SyncSubscription,
    fd,
    async (admin, i) => ({ outcomes: await (await getRepo()).syncSubscription(admin, i.environment, i.originalTransactionId) }),
    { limits: [{ bucket: "sync", max: 20, windowSec: 3600 }] },
  );
}

export async function resolveLinkConflict(_prev: ActionState, fd: FormData): Promise<ActionState<null>> {
  return run("subs.resolve_conflict", ResolveLinkConflict, fd, async (admin, i) => {
    await (await getRepo()).resolveLinkConflict(admin, i.environment, i.originalTransactionId, i.keepCurrent);
    return null;
  });
}

/** Deletes a customer account: audit, progress photos, then the auth user (cascade). Navigate away on success. */
export async function deleteUser(_prev: ActionState, fd: FormData): Promise<ActionState<{ deleted: true }>> {
  return run(
    "users.delete",
    DeleteUser,
    fd,
    async (admin, i) => {
      const repo = await getRepo();
      const target = await repo.userDetail(admin, i.userId);
      if ((target.email ?? "").toLowerCase() !== i.confirmEmail) {
        throw new ActionFailure("email_mismatch", undefined, { confirmEmail: ["כתובת האימייל לא תואמת לחשבון."] });
      }
      await repo.deleteUser(admin, i.userId, i.reason);
      return { deleted: true as const };
    },
    { noRefresh: true, limits: [{ bucket: "delete", max: 10, windowSec: 3600 }], successMessage: "החשבון נמחק." },
  );
}

export type PickedUser = { id: string; email: string | null; name: string | null; state: string };

/** Search for the user picker (read-only; no refresh). */
export async function findUsers(_prev: ActionState, fd: FormData): Promise<ActionState<PickedUser[]>> {
  return run(
    "users.view",
    FindUsers,
    fd,
    async (admin, i) => {
      const page = await (await getRepo()).searchUsers(admin, { q: i.q, limit: 8 });
      return page.rows.map((r) => ({ id: r.id, email: r.email, name: r.display_name, state: r.state }));
    },
    { noRefresh: true, successMessage: "" },
  );
}
