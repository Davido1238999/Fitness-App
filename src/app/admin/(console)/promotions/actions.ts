"use server";

import { ActionFailure, run, type ActionState } from "@/lib/admin/action";
import { getRepo } from "@/lib/admin/repo";
import { IdOnly, SavePromotion, SetPromotionActive } from "@/lib/admin/schemas";
import { urlAllowed } from "@/lib/settings-schema";

/*
 * In-app promotions (מבצעים). Saving never activates; activation is a separate, audited
 * step. Links must be https and on the allowlist in Settings (checked here and in SQL),
 * and must never lead to a purchase outside the App Store (guideline 3.1.1).
 */

export async function savePromotion(_prev: ActionState, fd: FormData): Promise<ActionState<{ id: string }>> {
  return run("promotions.manage", SavePromotion, fd, async (admin, i) => {
    const repo = await getRepo();
    if (i.ctaUrl) {
      const settings = await repo.getSettings(admin);
      if (!urlAllowed(i.ctaUrl, settings.promotions.value.url_allowlist)) {
        throw new ActionFailure("url_not_allowed", undefined, { ctaUrl: ["הקישור לא ברשימת הכתובות המותרות בהגדרות."] });
      }
    }
    const id = await repo.upsertPromotion(
      admin,
      i.id ?? null,
      {
        internal_name: i.internalName,
        title: i.title,
        body: i.body,
        cta_kind: i.ctaKind,
        cta_label: i.ctaKind === "none" ? null : (i.ctaLabel ?? null),
        cta_url: i.ctaUrl ?? null,
        promo_offer_id: i.promoOfferId ?? null,
        offer_batch_id: i.offerBatchId ?? null,
        audience: i.audience,
        placement: i.placement,
        starts_at: i.startsAt ?? null,
        ends_at: i.endsAt ?? null,
        priority: i.priority,
        dismissible: i.dismissible,
        min_app_version: i.minAppVersion ?? null,
      },
      i.audience === "users" ? i.targetUserIds : [],
    );
    return { id };
  });
}

export async function setPromotionActive(_prev: ActionState, fd: FormData): Promise<ActionState<null>> {
  return run("promotions.manage", SetPromotionActive, fd, async (admin, i) => {
    await (await getRepo()).setPromotionActive(admin, i.id, i.active);
    return null;
  });
}

/** Copies a promotion into a new inactive draft. */
export async function duplicatePromotion(_prev: ActionState, fd: FormData): Promise<ActionState<{ id: string }>> {
  return run("promotions.manage", IdOnly, fd, async (admin, i) => {
    const repo = await getRepo();
    const p = await repo.getPromotion(admin, i.id);
    const now = Date.now();
    const startsAt = Date.parse(p.starts_at) > now ? p.starts_at : null;
    const endsAt = p.ends_at && Date.parse(p.ends_at) > (startsAt ? Date.parse(startsAt) : now) ? p.ends_at : null;
    const id = await repo.upsertPromotion(
      admin,
      null,
      {
        internal_name: `${p.internal_name} (עותק)`.slice(0, 80),
        title: p.title,
        body: p.body,
        cta_kind: p.cta_kind,
        cta_label: p.cta_label,
        cta_url: p.cta_url,
        promo_offer_id: p.promo_offer_id,
        offer_batch_id: p.offer_batch_id,
        audience: p.audience,
        placement: p.placement,
        starts_at: startsAt,
        ends_at: endsAt,
        priority: p.priority,
        dismissible: p.dismissible,
        min_app_version: p.min_app_version,
      },
      p.targets.map((t) => t.id),
    );
    return { id };
  });
}

export async function archivePromotion(_prev: ActionState, fd: FormData): Promise<ActionState<null>> {
  return run("promotions.manage", IdOnly, fd, async (admin, i) => {
    await (await getRepo()).archivePromotion(admin, i.id);
    return null;
  });
}
