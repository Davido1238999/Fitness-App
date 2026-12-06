"use server";

import { run, type ActionState } from "@/lib/admin/action";
import { getRepo } from "@/lib/admin/repo";
import { GrantIdOnly, GrantPromoOffer, SaveOffer } from "@/lib/admin/schemas";

/*
 * Promotional offers: the offer itself is configured in App Store Connect; here the admin
 * records it and decides who is eligible. Apple lets only current or lapsed subscribers
 * of the group redeem them.
 */

export async function saveOffer(_prev: ActionState, fd: FormData): Promise<ActionState<{ id: string }>> {
  return run("promo_offers.manage", SaveOffer, fd, async (admin, i) => ({
    id: await (await getRepo()).upsertPromoOffer(admin, i.id ?? null, {
      product_id: i.productId,
      apple_offer_id: i.appleOfferId,
      label: i.label,
      description: i.description ?? null,
      active: i.active,
    }),
  }));
}

export async function grant(_prev: ActionState, fd: FormData): Promise<ActionState<{ id: string }>> {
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

export async function revokeGrant(_prev: ActionState, fd: FormData): Promise<ActionState<null>> {
  return run("promo_offers.grant", GrantIdOnly, fd, async (admin, i) => {
    await (await getRepo()).revokePromoGrant(admin, i.grantId);
    return null;
  });
}
