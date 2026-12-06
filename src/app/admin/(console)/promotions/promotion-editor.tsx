"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AUDIENCE_LABELS, CTA_LABELS, PLACEMENT_LABELS } from "@/lib/admin/format";
import { ActionForm, Actions, Check, DateTimeField, Field, Select, SubmitButton, TextArea } from "../../_ui/forms";
import { card } from "../../_ui/styles";
import { Callout, cx } from "../../_ui/ui";
import { UserPicker } from "../../_ui/user-picker";
import { savePromotion } from "./actions";

type Audience = keyof typeof AUDIENCE_LABELS;
type CtaKind = keyof typeof CTA_LABELS;
type Placement = keyof typeof PLACEMENT_LABELS;

export type EditorPromotion = {
  id: string | null;
  internal_name: string;
  title: string;
  body: string;
  cta_kind: CtaKind;
  cta_label: string | null;
  cta_url: string | null;
  promo_offer_id: string | null;
  offer_batch_id: string | null;
  audience: Audience;
  placement: Placement;
  starts_at: string | null;
  ends_at: string | null;
  priority: number;
  dismissible: boolean;
  min_app_version: string | null;
  targets: { id: string; email: string | null }[];
};

const opts = <K extends string>(labels: Record<K, string>) => (Object.keys(labels) as K[]).map((k) => ({ value: k, label: labels[k] }));

export function PromotionEditor({
  initial,
  offers,
  batches,
  allowlist,
  canEdit,
}: {
  initial: EditorPromotion;
  offers: { id: string; label: string }[];
  batches: { id: string; label: string }[];
  allowlist: string[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initial.title);
  const [body, setBody] = useState(initial.body);
  const [cta, setCta] = useState<CtaKind>(initial.cta_kind);
  const [ctaLabel, setCtaLabel] = useState(initial.cta_label ?? "");
  const [audience, setAudience] = useState<Audience>(initial.audience);
  const [placement, setPlacement] = useState<Placement>(initial.placement);
  const [dismissible, setDismissible] = useState(initial.dismissible);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <ActionForm<{ id: string }>
        action={savePromotion}
        successMessage={initial.id ? "המבצע נשמר." : "הטיוטה נשמרה. אפשר להפעיל אותה מהרשימה."}
        onDone={(s) => {
          if (s.ok && !initial.id && s.data?.id) router.push(`/admin/promotions/${s.data.id}`);
        }}
        className={cx(card, "space-y-5")}
        aria-label="פרטי המבצע"
      >
        {initial.id && <input type="hidden" name="id" value={initial.id} />}
        <fieldset disabled={!canEdit} className="space-y-5">
          <Field name="internalName" label="שם פנימי" hint="מוצג רק כאן, בניהול." defaultValue={initial.internal_name} required maxLength={80} />
          <Field name="title" label="כותרת" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={80} />
          <TextArea name="body" label="טקסט" value={body} onChange={(e) => setBody(e.target.value)} maxLength={400} optional />

          <div className="grid gap-4 sm:grid-cols-2">
            <Select name="ctaKind" label="כפתור" value={cta} onChange={(e) => setCta(e.target.value as CtaKind)} options={opts(CTA_LABELS)} />
            {cta !== "none" && <Field name="ctaLabel" label="טקסט הכפתור" value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} maxLength={30} required />}
          </div>
          {cta === "url" && (
            <div className="space-y-2">
              <Field name="ctaUrl" label="קישור" type="url" defaultValue={initial.cta_url ?? ""} placeholder="https://" ltr required />
              <Callout tone="warn">
                קישורים מותרים רק לכתובות https מהרשימה בהגדרות{allowlist.length ? ` (${allowlist.join(", ")})` : " (הרשימה ריקה כרגע)"}. אסור לקשר לרכישה מחוץ ל-App Store.
              </Callout>
            </div>
          )}
          {cta === "promo_offer" && (
            <Select
              name="promoOfferId"
              label="הצעת מנוי"
              defaultValue={initial.promo_offer_id ?? ""}
              options={[{ value: "", label: offers.length ? "בחירה…" : "אין הצעות פעילות" }, ...offers.map((o) => ({ value: o.id, label: o.label }))]}
              hint="המבצע יוצג רק למי שזכאי להצעה."
              required
            />
          )}
          {cta === "offer_code" && (
            <Select
              name="offerBatchId"
              label="אצוות קודים"
              defaultValue={initial.offer_batch_id ?? ""}
              options={[{ value: "", label: batches.length ? "בחירה…" : "אין אצוות פתוחות" }, ...batches.map((b) => ({ value: b.id, label: b.label }))]}
              hint="המבצע יוצג רק למי שהוקצה לו קוד מהאצווה."
              required
            />
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Select name="audience" label="קהל יעד" value={audience} onChange={(e) => setAudience(e.target.value as Audience)} options={opts(AUDIENCE_LABELS)} />
            <Select name="placement" label="מיקום" value={placement} onChange={(e) => setPlacement(e.target.value as Placement)} options={opts(PLACEMENT_LABELS)} />
          </div>
          {audience === "users" && <UserPicker name="targetUserIds" label="משתמשים" multiple initial={initial.targets} hint="עד 500 משתמשים." />}

          <div className="grid gap-4 sm:grid-cols-2">
            <DateTimeField name="startsAt" label="התחלה" defaultIso={initial.starts_at} optional hint="ריק = מיד. שעון ישראל." />
            <DateTimeField name="endsAt" label="סיום" defaultIso={initial.ends_at} optional hint="ריק = בלי תאריך סיום." />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="priority" label="עדיפות" type="number" min={-100} max={100} defaultValue={initial.priority} hint="גבוה יותר מוצג קודם (‎-100 עד 100)." ltr />
            <Field name="minAppVersion" label="גרסה מינימלית" defaultValue={initial.min_app_version ?? ""} placeholder="1.6.0" optional ltr />
          </div>
          <Check name="dismissible" label="אפשר לסגור" hint="משתמש שסגר את המבצע לא יראה אותו שוב." checked={dismissible} onChange={setDismissible} />
        </fieldset>
        {canEdit && (
          <Actions>
            <SubmitButton pendingLabel="שומרים…">{initial.id ? "שמירה" : "שמירת טיוטה"}</SubmitButton>
          </Actions>
        )}
        <p className="text-[12.5px] text-a-fg3">שמירה לא מפעילה את המבצע. ההפעלה נעשית במתג ברשימה.</p>
      </ActionForm>

      <aside aria-label="תצוגה מקדימה" className="lg:sticky lg:top-24 lg:self-start">
        <p className="mb-2 text-[13px] text-a-fg2">תצוגה מקדימה · {PLACEMENT_LABELS[placement]}</p>
        <PhonePreview title={title} body={body} cta={cta === "none" ? null : ctaLabel || CTA_LABELS[cta]} placement={placement} dismissible={dismissible} />
      </aside>
    </div>
  );
}

export function PhonePreview({ title, body, cta, placement, dismissible }: { title: string; body: string; cta: string | null; placement: Placement; dismissible: boolean }) {
  const promo = (
    <div className="relative rounded-2xl border border-white/10 bg-gradient-to-b from-[#2a0d12] to-[#16090b] p-3.5">
      {dismissible && (
        <span aria-hidden className="absolute end-2.5 top-2.5 grid size-5 place-items-center rounded-full bg-white/10 text-[10px] text-white/70">
          ✕
        </span>
      )}
      <p className="pe-6 text-[13.5px] font-semibold leading-5">{title || "כותרת המבצע"}</p>
      {body && <p className="mt-1 text-[11.5px] leading-[17px] text-white/70">{body}</p>}
      {cta && <span className="mt-3 inline-flex rounded-full bg-crimson px-3.5 py-1.5 text-[11.5px] font-semibold">{cta}</span>}
    </div>
  );
  return (
    <div className="mx-auto w-[280px] rounded-[44px] border border-[#2c2c33] bg-black p-3 shadow-2xl shadow-black">
      <div className="relative h-[540px] overflow-hidden rounded-[34px] bg-[#0c0c0e]">
        <div aria-hidden className="mx-auto mt-2 h-6 w-24 rounded-full bg-black" />
        {placement === "paywall_banner" ? (
          <div className="px-4 pt-6">
            <p className="num text-center text-[24px]">FITFLOW PRO</p>
            <div className="mt-4">{promo}</div>
            <div className="mt-4 space-y-2" aria-hidden>
              <div className="h-14 rounded-2xl border border-crimson bg-crimson/10" />
              <div className="h-14 rounded-2xl border border-white/10" />
              <div className="mt-4 h-11 rounded-full bg-crimson" />
            </div>
          </div>
        ) : (
          <div className="px-4 pt-6">
            <p className="text-[12px] text-white/50">בוקר טוב</p>
            <p className="text-[19px] font-semibold">היום שלך</p>
            {placement === "home_banner" && <div className="mt-4">{promo}</div>}
            <div className="mt-4 grid grid-cols-2 gap-2" aria-hidden>
              <div className="h-24 rounded-2xl bg-white/[0.06]" />
              <div className="h-24 rounded-2xl bg-white/[0.06]" />
              <div className="col-span-2 h-28 rounded-2xl bg-white/[0.06]" />
            </div>
            {placement === "sheet" && (
              <div className="absolute inset-0 flex items-end bg-black/55">
                <div className="w-full rounded-t-[28px] bg-[#17171b] p-4 pb-8">
                  <div aria-hidden className="mx-auto mb-3 h-1 w-9 rounded-full bg-white/20" />
                  {promo}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
