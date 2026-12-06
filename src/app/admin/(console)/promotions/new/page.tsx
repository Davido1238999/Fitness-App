import type { Metadata } from "next";
import { Suspense } from "react";
import { loadPromotionEditorOptions, loadShell } from "@/lib/admin/data";
import { can } from "@/lib/admin/permissions";
import { forbidden } from "next/navigation";
import { PageHeader, PageSkeleton } from "../../../_ui/ui";
import { PromotionEditor } from "../promotion-editor";

export const metadata: Metadata = { title: "מבצע חדש" };

export default function NewPromotionPage() {
  return (
    <Suspense fallback={<PageSkeleton title="מבצע חדש" />}>
      <NewPromotion />
    </Suspense>
  );
}

async function NewPromotion() {
  const [opts, { admin }] = await Promise.all([loadPromotionEditorOptions(), loadShell()]);
  if (!can(admin.role, "promotions.manage")) forbidden();
  return (
    <>
      <PageHeader back={{ href: "/admin/promotions", label: "מבצעים" }} title="מבצע חדש" description="המבצע נשמר כטיוטה. ההפעלה נעשית אחר כך במתג ברשימה." />
      <PromotionEditor
        canEdit
        offers={opts.offers.map((o) => ({ id: o.id, label: o.label }))}
        batches={opts.batches.map((b) => ({ id: b.id, label: b.label }))}
        allowlist={opts.urlAllowlist}
        initial={{
          id: null,
          internal_name: "",
          title: "",
          body: "",
          cta_kind: "paywall",
          cta_label: "לפרטים",
          cta_url: null,
          promo_offer_id: null,
          offer_batch_id: null,
          audience: "non_pro",
          placement: "home_banner",
          starts_at: null,
          ends_at: null,
          priority: 0,
          dismissible: true,
          min_app_version: null,
          targets: [],
        }}
      />
    </>
  );
}
