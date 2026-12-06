"use server";

import { run, type ActionState } from "@/lib/admin/action";
import { getRepo } from "@/lib/admin/repo";
import { SaveSetting } from "@/lib/admin/schemas";
import type { SettingKey, Settings } from "@/lib/settings-schema";

/*
 * Settings. The form posts `key` plus `value` (a JSON string of the whole setting object).
 * Pricing and the AI limit need settings.pricing (owner); the rest settings.manage.
 */

export async function saveSetting(_prev: ActionState, fd: FormData): Promise<ActionState<null>> {
  const key = fd.get("key");
  const perm = key === "pricing" || key === "ai" ? "settings.pricing" : "settings.manage";
  return run(perm, SaveSetting, fd, async (admin, i) => {
    await (await getRepo()).setSetting(admin, i.key as SettingKey, i.value as Settings[SettingKey]);
    return null;
  });
}
