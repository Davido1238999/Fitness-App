import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { loadPromoOffers, loadShell } from "@/lib/admin/data";
import { formatNumber, PRODUCT_LABELS } from "@/lib/admin/format";
import { can } from "@/lib/admin/permissions";
import { card, td, th } from "../../_ui/styles";
import { Badge, Callout, EmptyState, Ltr, PageHeader, PageSkeleton, cx } from "../../_ui/ui";
import { NewOfferButton } from "./offer-forms";

export const metadata: Metadata = { title: "הצעות מנוי" };

export default function PromoOffersPage() {
  return (
    <Suspense fallback={<PageSkeleton title="הצעות מנוי" />}>
      <Offers />
    </Suspense>
  );
}

async function Offers() {
  const [{ offers, iapConfigured }, { admin }] = await Promise.all([loadPromoOffers(), loadShell()]);
  const manage = can(admin.role, "promo_offers.manage");
  return (
    <>
      <PageHeader
        title="הצעות מנוי"
        description="הנחות למנויים קיימים או קודמים (Promotional Offers). ההצעה מוגדרת ב-App Store Connect, וכאן קובעים מי זכאי לה."
        actions={manage ? <NewOfferButton /> : undefined}
      />
      <div className="mb-4 space-y-3">
        {!iapConfigured && (
          <Callout tone="warn" title="חתימת הצעות לא פעילה עד שיוגדר מפתח In-App Purchase">
            בלי המפתח האפליקציה לא יכולה לממש הצעות. ההגדרה נעשית במשתני הסביבה בשרת.
          </Callout>
        )}
        <Callout>ההצעה עצמה מוגדרת ב-App Store Connect. כאן קובעים מי זכאי לקבל אותה. Apple מאפשרת הצעות כאלה רק למנויים קיימים או קודמים.</Callout>
      </div>
      <section aria-label="הצעות" className={cx(card, "p-0 sm:p-0")}>
        {offers.length === 0 ? (
          <div className="p-5">
            <EmptyState title="עוד אין הצעות מנוי." action={manage ? <NewOfferButton /> : undefined}>
              יוצרים הצעה ב-App Store Connect (מנויים ← המנוי ← הצעות קידום) ורושמים כאן את המזהה שלה.
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse">
              <thead className="border-b border-a-line">
                <tr>
                  <th scope="col" className={th}>תווית</th>
                  <th scope="col" className={th}>מוצר</th>
                  <th scope="col" className={th}>מזהה ההצעה ב-Apple</th>
                  <th scope="col" className={th}>פעיל</th>
                  <th scope="col" className={th}>זכאויות</th>
                  <th scope="col" className={th}>חתימות</th>
                  <th scope="col" className={th}>מומשו</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-a-line">
                {offers.map((o) => (
                  <tr key={o.id} className="hover:bg-a-raised/50">
                    <td className={td}>
                      <Link href={`/admin/promo-offers/${o.id}`} className="font-medium underline decoration-transparent underline-offset-4 hover:decoration-crimson">
                        {o.label}
                      </Link>
                    </td>
                    <td className={cx(td, "text-a-fg2")}>{PRODUCT_LABELS[o.product_id] ?? o.product_id}</td>
                    <td className={cx(td, "text-a-fg2")}>
                      <Ltr className="font-mono text-[13px]">{o.apple_offer_id}</Ltr>
                    </td>
                    <td className={td}>{o.active ? <Badge tone="ok">פעילה</Badge> : <Badge>כבויה</Badge>}</td>
                    <td className={cx(td, "num text-[18px]")}>{formatNumber(o.grants_active)}</td>
                    <td className={cx(td, "num text-[18px]")}>{formatNumber(o.signatures)}</td>
                    <td className={cx(td, "num text-[18px]")}>{formatNumber(o.redeemed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
