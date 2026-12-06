import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadPromotion, loadPromotionEditorOptions, loadShell } from "@/lib/admin/data";
import { AUDIENCE_LABELS, formatDateTime } from "@/lib/admin/format";
import { can } from "@/lib/admin/permissions";
import { UUID_RE, requestTime } from "../../../_ui/params";
import { Badge, Callout, PageHeader, PageSkeleton } from "../../../_ui/ui";
import { ArchiveButton, DuplicateButton, PromotionToggle } from "../promo-controls";
import { PromotionEditor } from "../promotion-editor";

export const metadata: Metadata = { title: "עריכת מבצע" };

export default function PromotionPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton title="מבצע" />}>
      <PromotionView params={params} />
    </Suspense>
  );
}

async function PromotionView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const [p, opts, { admin }] = await Promise.all([loadPromotion(id), loadPromotionEditorOptions(), loadShell()]);
  const manage = can(admin.role, "promotions.manage") && !p.archived_at;
  const now = await requestTime();
  const status = p.archived_at
    ? { t: "בארכיון", tone: "neutral" as const }
    : p.ends_at && Date.parse(p.ends_at) <= now
      ? { t: "הסתיים", tone: "neutral" as const }
      : !p.active
        ? { t: "טיוטה", tone: "neutral" as const }
        : Date.parse(p.starts_at) > now
          ? { t: "מתוזמן", tone: "warn" as const }
          : { t: "פעיל באפליקציה", tone: "ok" as const };

  // Keep the current offer/batch selectable even if it is no longer active.
  const offers = opts.offers.map((o) => ({ id: o.id, label: o.label }));
  if (p.promo_offer_id && !offers.some((o) => o.id === p.promo_offer_id)) offers.push({ id: p.promo_offer_id, label: "הצעה לא פעילה" });
  const batches = opts.batches.map((b) => ({ id: b.id, label: b.label }));
  if (p.offer_batch_id && !batches.some((b) => b.id === p.offer_batch_id)) batches.push({ id: p.offer_batch_id, label: "אצווה בארכיון" });

  return (
    <>
      <PageHeader
        back={{ href: "/admin/promotions", label: "מבצעים" }}
        title={p.internal_name}
        description={`עודכן ${formatDateTime(p.updated_at)}`}
        actions={
          manage ? (
            <>
              <span className="flex items-center gap-2 text-[13px] text-a-fg2">
                פעיל <PromotionToggle id={p.id} name={p.internal_name} active={p.active} />
              </span>
              <DuplicateButton id={p.id} />
              <ArchiveButton id={p.id} name={p.internal_name} />
            </>
          ) : undefined
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge tone={status.tone}>{status.t}</Badge>
        <Badge>{p.audience === "users" ? `${p.targets.length} משתמשים` : AUDIENCE_LABELS[p.audience]}</Badge>
      </div>
      {p.active && !p.archived_at && (
        <div className="mb-4">
          <Callout tone="warn">המבצע פעיל: שינויים שנשמרים יופיעו באפליקציה בפתיחה הבאה.</Callout>
        </div>
      )}
      <PromotionEditor
        canEdit={manage}
        offers={offers}
        batches={batches}
        allowlist={opts.urlAllowlist}
        initial={{ ...p, id: p.id, targets: p.targets }}
      />
    </>
  );
}
