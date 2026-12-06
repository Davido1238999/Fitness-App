"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AUDIENCE_LABELS, PRODUCT_LABELS } from "@/lib/admin/format";
import { PRO_MONTHLY, PRO_YEARLY } from "@/lib/settings-schema";
import { ActionDialog } from "../../_ui/dialog";
import { ActionForm, Actions, Check, DateTimeField, Field, Select, SubmitButton, TextArea } from "../../_ui/forms";
import { cx } from "../../_ui/ui";
import { UserPicker } from "../../_ui/user-picker";
import { grant, revokeGrant, saveOffer } from "./actions";

const PRODUCTS = [PRO_MONTHLY, PRO_YEARLY].map((p) => ({ value: p, label: PRODUCT_LABELS[p] }));
const SEGMENTS = (["all", "non_pro", "pro", "trial", "lapsed", "billing_issue"] as const).map((k) => ({ value: k, label: AUDIENCE_LABELS[k] }));

export function NewOfferButton() {
  const router = useRouter();
  return (
    <ActionDialog<{ id: string }>
      trigger="הצעה חדשה"
      triggerVariant="primary"
      title="הוספת הצעת מנוי"
      description="ההצעה עצמה מוגדרת ב-App Store Connect. כאן רושמים אותה כדי לקבוע מי זכאי לקבל אותה."
      action={saveOffer}
      submitLabel="שמירה"
      successMessage="ההצעה נשמרה."
      onDone={(s) => {
        if (s.ok && s.data?.id) router.push(`/admin/promo-offers/${s.data.id}`);
      }}
    >
      <Select name="productId" label="מוצר" options={PRODUCTS} />
      <Field name="appleOfferId" label="מזהה ההצעה ב-Apple" required ltr pattern="[A-Za-z0-9._\-]{1,64}" hint="Promotional Offer Identifier, בדיוק כמו ב-App Store Connect. אי אפשר לשנות אחרי השמירה." />
      <Field name="label" label="תווית" required maxLength={60} placeholder="50% לשנה" />
      <TextArea name="description" label="תיאור" optional maxLength={300} />
      <Check name="active" label="פעילה" defaultChecked />
    </ActionDialog>
  );
}

export function EditOfferForm({ offer, canEdit }: { offer: { id: string; product_id: string; apple_offer_id: string; label: string; description: string | null; active: boolean }; canEdit: boolean }) {
  return (
    <ActionForm action={saveOffer} successMessage="ההצעה נשמרה." className="space-y-4" aria-label="פרטי ההצעה">
      <input type="hidden" name="id" value={offer.id} />
      <input type="hidden" name="productId" value={offer.product_id} />
      <input type="hidden" name="appleOfferId" value={offer.apple_offer_id} />
      <fieldset disabled={!canEdit} className="space-y-4">
        <Field name="label" label="תווית" required maxLength={60} defaultValue={offer.label} />
        <TextArea name="description" label="תיאור" optional maxLength={300} defaultValue={offer.description ?? ""} />
        <Check name="active" label="פעילה" hint="הצעה לא פעילה לא מוצגת לאף אחד, גם לזכאים." defaultChecked={offer.active} />
      </fieldset>
      {canEdit && (
        <Actions>
          <SubmitButton variant="secondary">שמירה</SubmitButton>
        </Actions>
      )}
    </ActionForm>
  );
}

export function GrantButton({ offerId }: { offerId: string }) {
  const [kind, setKind] = useState<"user" | "segment">("user");
  return (
    <ActionDialog
      trigger="הענקת זכאות"
      triggerVariant="primary"
      title="הענקת זכאות"
      description="Apple מאפשרת הצעות כאלה רק למנויים קיימים או קודמים."
      action={grant}
      submitLabel="הענקה"
      successMessage="הזכאות נשמרה."
      hidden={{ offerId, "target.kind": kind }}
    >
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium text-a-fg2">למי</legend>
        <div className="flex gap-2">
          {(
            [
              ["user", "משתמש מסוים"],
              ["segment", "קבוצה"],
            ] as const
          ).map(([k, l]) => (
            <label
              key={k}
              className={cx(
                "cursor-pointer rounded-xl border px-3 py-2 text-[13.5px] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-crimson",
                kind === k ? "border-crimson bg-crimson/15" : "border-a-line bg-a-raised text-a-fg2",
              )}
            >
              <input type="radio" name="_kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
              {l}
            </label>
          ))}
        </div>
      </fieldset>
      {kind === "user" ? (
        <UserPicker name="target.userId" label="משתמש" />
      ) : (
        <Select name="target.segment" label="קבוצה" options={SEGMENTS} defaultValue="lapsed" />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <DateTimeField name="expiresAt" label="בתוקף עד" hint="שעון ישראל. עד שנה קדימה." />
        <Field name="maxRedemptions" label="מספר מימושים" type="number" min={1} max={12} defaultValue={1} required ltr />
      </div>
      <DateTimeField name="startsAt" label="התחלה" optional hint="ריק = מיד." />
      <TextArea name="note" label="הערה פנימית" optional maxLength={300} />
    </ActionDialog>
  );
}

export function RevokeGrant({ id }: { id: string }) {
  return (
    <ActionDialog
      trigger="ביטול"
      triggerSmall
      triggerVariant="ghost"
      title="ביטול זכאות"
      description="הזכאות תבוטל מיד. מימוש שכבר בוצע ב-Apple לא מתבטל."
      action={revokeGrant}
      submitLabel="ביטול הזכאות"
      submitVariant="danger"
      successMessage="הזכאות בוטלה."
      hidden={{ grantId: id }}
    />
  );
}
