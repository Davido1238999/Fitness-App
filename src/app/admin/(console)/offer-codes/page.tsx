import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { loadOfferBatches, loadShell } from "@/lib/admin/data";
import { formatDate, formatNumber, PRODUCT_LABELS } from "@/lib/admin/format";
import { can } from "@/lib/admin/permissions";
import { StackBar } from "../../_ui/charts";
import { CODE_COLORS } from "./colors";
import { one, type SP, requestTime } from "../../_ui/params";
import { card, td, th } from "../../_ui/styles";
import { Badge, Callout, EmptyState, Ltr, LinkButton, PageHeader, PageSkeleton, Segmented, cx } from "../../_ui/ui";

export const metadata: Metadata = { title: "קודי הטבה" };

export default function OfferCodesPage({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <Suspense fallback={<PageSkeleton title="קודי הטבה" />}>
      <Batches searchParams={searchParams} />
    </Suspense>
  );
}

async function Batches({ searchParams }: { searchParams: Promise<SP> }) {
  const archived = one(await searchParams, "archived") === "1";
  const [rows, { admin }] = await Promise.all([loadOfferBatches(), loadShell()]);
  const manage = can(admin.role, "codes.manage");
  const list = rows.filter((b) => Boolean(b.archived_at) === archived);
  const now = await requestTime();

  return (
    <>
      <PageHeader
        title="קודי הטבה"
        description="קודים שנוצרו ב-App Store Connect ומיובאים לכאן. מכאן נותנים חשבון חינם או הנחה למשתמשים."
        actions={manage ? <LinkButton href="/admin/offer-codes/import" variant="primary">ייבוא אצווה</LinkButton> : undefined}
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="תצוגה"
          items={[
            { label: "פעילות", href: "/admin/offer-codes", active: !archived },
            { label: "בארכיון", href: "/admin/offer-codes?archived=1", active: archived },
          ]}
        />
        <ul className="flex flex-wrap gap-3 text-[12px] text-a-fg2" aria-label="מקרא">
          {[
            ["available", "זמינים"],
            ["assigned", "הוקצו"],
            ["exported", "יוצאו"],
            ["redeemed", "מומשו"],
          ].map(([k, l]) => (
            <li key={k} className="flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-full" style={{ background: CODE_COLORS[k as keyof typeof CODE_COLORS] }} />
              {l}
            </li>
          ))}
        </ul>
      </div>

      <section aria-label="אצוות" className={cx(card, "p-0 sm:p-0")}>
        {list.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title={archived ? "אין אצוות בארכיון." : "עוד אין אצוות קודים."}
              action={manage && !archived ? <LinkButton href="/admin/offer-codes/import" variant="primary">ייבוא אצווה</LinkButton> : undefined}
            >
              {archived ? null : "יוצרים קודי הטבה ב-App Store Connect (מנויים ← קודי הטבה), מורידים את קובץ ה-CSV ומייבאים אותו כאן."}
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse">
              <thead className="border-b border-a-line">
                <tr>
                  <th scope="col" className={th}>שם</th>
                  <th scope="col" className={th}>הצעה ב-App Store Connect</th>
                  <th scope="col" className={th}>מוצר</th>
                  <th scope="col" className={th}>סוג</th>
                  <th scope="col" className={cx(th, "w-[220px]")}>מלאי</th>
                  <th scope="col" className={th}>תוקף</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-a-line">
                {list.map((b) => {
                  const expired = b.codes_expire_at && Date.parse(b.codes_expire_at) <= now;
                  return (
                    <tr key={b.id} className="hover:bg-a-raised/50">
                      <td className={td}>
                        <Link href={`/admin/offer-codes/${b.id}`} className="font-medium underline decoration-transparent underline-offset-4 hover:decoration-crimson">
                          {b.label}
                        </Link>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {b.is_free ? <Badge tone="info">חשבון חינם</Badge> : <Badge>הנחה</Badge>}
                          {b.environment === "Sandbox" && <Badge>Sandbox</Badge>}
                        </div>
                      </td>
                      <td className={cx(td, "text-a-fg2")}>
                        <Ltr className="font-mono text-[13px]">{b.offer_reference}</Ltr>
                      </td>
                      <td className={cx(td, "text-a-fg2")}>{PRODUCT_LABELS[b.product_id] ?? b.product_id}</td>
                      <td className={cx(td, "text-a-fg2")}>{b.kind === "one_time" ? "חד-פעמיים" : "קוד קבוע"}</td>
                      <td className={td}>
                        <StackBar
                          label={b.label}
                          parts={[
                            { n: b.available, color: CODE_COLORS.available, label: "זמינים" },
                            { n: b.assigned, color: CODE_COLORS.assigned, label: "הוקצו" },
                            { n: b.exported, color: CODE_COLORS.exported, label: "יוצאו" },
                            { n: b.redeemed, color: CODE_COLORS.redeemed, label: "מומשו" },
                            { n: b.void, color: CODE_COLORS.void, label: "בוטלו" },
                          ]}
                        />
                        <p className="mt-1.5 text-[12px] text-a-fg3">
                          {b.kind === "custom" ? `${formatNumber(b.open_assignments)} הקצאות פתוחות` : `${formatNumber(b.available)} זמינים מתוך ${formatNumber(b.total)}`}
                        </p>
                      </td>
                      <td className={cx(td, expired ? "text-crimson-soft" : "text-a-fg2")}>{b.codes_expire_at ? `${expired ? "פג " : ""}${formatDate(b.codes_expire_at)}` : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <div className="mt-4">
        <Callout title="איך נותנים חשבון חינם?">
          Apple מאפשרת לתת מנוי בחינם או בהנחה רק דרך קודי הטבה או הצעות מנוי שמוגדרים ב-App Store Connect. מייבאים כאן אצווה של קודים מסוג &quot;חינם&quot;, ואז בדף המשתמש בוחרים &quot;מתן חשבון חינם&quot;.
        </Callout>
      </div>
    </>
  );
}
