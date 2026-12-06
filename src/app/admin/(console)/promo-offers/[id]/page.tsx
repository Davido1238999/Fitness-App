import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadPromoOffer, loadShell } from "@/lib/admin/data";
import { AUDIENCE_LABELS, formatDate, PRODUCT_LABELS } from "@/lib/admin/format";
import { can } from "@/lib/admin/permissions";
import { UUID_RE, requestTime } from "../../../_ui/params";
import { td, th } from "../../../_ui/styles";
import { Badge, Callout, Card, DescList, EmptyState, Ltr, PageHeader, PageSkeleton, TableWrap, cx } from "../../../_ui/ui";
import { EditOfferForm, GrantButton, RevokeGrant } from "../offer-forms";

export const metadata: Metadata = { title: "הצעת מנוי" };

export default function PromoOfferPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton title="הצעת מנוי" />}>
      <Offer params={params} />
    </Suspense>
  );
}

async function Offer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const [{ offer: o, iapConfigured }, { admin }] = await Promise.all([loadPromoOffer(id), loadShell()]);
  const now = await requestTime();
  const canGrant = can(admin.role, "promo_offers.grant");
  return (
    <>
      <PageHeader
        back={{ href: "/admin/promo-offers", label: "הצעות מנוי" }}
        title={o.label}
        description={o.description ?? undefined}
        actions={canGrant && o.active ? <GrantButton offerId={o.id} /> : undefined}
      />
      {!iapConfigured && (
        <div className="mb-4">
          <Callout tone="warn" title="חתימת הצעות לא פעילה עד שיוגדר מפתח In-App Purchase" />
        </div>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="פרטים">
          <DescList
            items={[
              ["מוצר", PRODUCT_LABELS[o.product_id] ?? o.product_id],
              ["מזהה ההצעה ב-Apple", <Ltr key="a" className="font-mono">{o.apple_offer_id}</Ltr>],
              ["מצב", o.active ? <Badge key="s" tone="ok">פעילה</Badge> : <Badge key="s">כבויה</Badge>],
              ["נוצרה", formatDate(o.created_at)],
            ]}
          />
        </Card>
        <Card title="עריכה">
          <EditOfferForm offer={o} canEdit={can(admin.role, "promo_offers.manage")} />
        </Card>
      </div>
      <Card title="זכאויות" className="mt-4" description="משתמש זכאי אם יש לו זכאות אישית, או אם הוא שייך לקבוצה שקיבלה זכאות.">
        {o.grants.length === 0 ? (
          <EmptyState title="עוד אין זכאויות." action={canGrant && o.active ? <GrantButton offerId={o.id} /> : undefined}>
            בלי זכאות ההצעה לא מוצגת לאף אחד.
          </EmptyState>
        ) : (
          <TableWrap label="זכאויות">
            <thead className="border-b border-a-line">
              <tr>
                <th scope="col" className={th}>למי</th>
                <th scope="col" className={th}>תקופה</th>
                <th scope="col" className={th}>מימושים</th>
                <th scope="col" className={th}>מצב</th>
                <th scope="col" className={th}>הערה</th>
                <th scope="col" className={th}><span className="sr-only">פעולות</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-a-line">
              {o.grants.map((g) => {
                const live = !g.revoked_at && Date.parse(g.expires_at) > now;
                return (
                  <tr key={g.id}>
                    <td className={td}>
                      {g.user_id ? (
                        <Link href={`/admin/users/${g.user_id}`} className="underline decoration-a-fg3 underline-offset-4 hover:decoration-crimson">
                          <Ltr>{g.email ?? g.user_id.slice(-8)}</Ltr>
                        </Link>
                      ) : (
                        <span>קבוצה: {g.segment ? AUDIENCE_LABELS[g.segment] : "—"}</span>
                      )}
                    </td>
                    <td className={cx(td, "whitespace-nowrap text-a-fg2")}>
                      {formatDate(g.starts_at)} – {formatDate(g.expires_at)}
                    </td>
                    <td className={cx(td, "text-a-fg2")}>
                      {g.redeemed} / {g.max_redemptions}
                    </td>
                    <td className={td}>{g.revoked_at ? <Badge>בוטלה</Badge> : live ? <Badge tone="ok">בתוקף</Badge> : <Badge>פגה</Badge>}</td>
                    <td className={cx(td, "max-w-[220px] truncate text-a-fg2")}>{g.note ?? "—"}</td>
                    <td className={cx(td, "text-end")}>{live && canGrant && <RevokeGrant id={g.id} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </Card>
    </>
  );
}
