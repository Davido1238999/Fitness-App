"use server";

import { ActionFailure, run, type ActionState } from "@/lib/admin/action";
import { getRepo } from "@/lib/admin/repo";
import { AddAdmin, ChangeRole, UserIdOnly } from "@/lib/admin/schemas";

/* Admin accounts (owner only). At least one active owner always remains (enforced in SQL). */

export async function addAdmin(_prev: ActionState, fd: FormData): Promise<ActionState<{ userId: string; invitePath: string | null }>> {
  return run(
    "admins.manage",
    AddAdmin,
    fd,
    async (admin, i) => (await getRepo()).upsertAdminByEmail(admin, i.email, i.role, i.displayName),
    { limits: [{ bucket: "admins", max: 20, windowSec: 3600 }] },
  );
}

export async function changeRole(_prev: ActionState, fd: FormData): Promise<ActionState<null>> {
  return run("admins.manage", ChangeRole, fd, async (admin, i) => {
    const repo = await getRepo();
    const current = (await repo.listAdmins(admin)).find((x) => x.user_id === i.userId);
    if (!current) throw new ActionFailure("not_found");
    await repo.upsertAdmin(admin, i.userId, i.role, i.displayName ?? current.display_name);
    return null;
  });
}

export async function disableAdmin(_prev: ActionState, fd: FormData): Promise<ActionState<null>> {
  return run("admins.manage", UserIdOnly, fd, async (admin, i) => {
    await (await getRepo()).disableAdmin(admin, i.userId);
    return null;
  });
}
