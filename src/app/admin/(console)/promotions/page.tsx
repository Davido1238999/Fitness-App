import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { loadPromotions, loadShell } from "@/lib/admin/data";
import { AUDIENCE_LABELS, formatDate, formatNumber, PLACEMENT_LABELS } from "@/lib/admin/format";
import { can } from "@/lib/admin/permissions";
import type { PromotionRow } from "@/lib/admin/repo/types";
import { one, type SP, requestTime } from "../../_ui/params";
import { card, td, th } from "../../_ui/styles";
import { Badge, EmptyState, LinkButton, PageHeader, PageSkeleton, Segmented, cx } from "../../_ui/ui";
import { PromotionToggle } from "./promo-controls";

export const metadata: Metadata = { title: "מבצעים" };

export default function PromotionsPage({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <Suspense fallback={<PageSkeleton title="מבצעים" />}>
      <Promotions searchParams={searchParams} />
    </Suspense>
  );
}

type Tab = "live" | "scheduled" | "drafts" | "ended";
const TABS: { key: Tab; label: string }[] = [
  { key: "live", label: "פעילים" },
  { key: "scheduled", label: "מתוזמנים" },
  { key: "drafts", label: "טיוטות" },
  { key: "ended", label: "הסתיימו" },
];

function tabOf(p: PromotionRow, now: number): Tab {
  if (p.archived_at || (p.ends_at && Date.parse(p.ends_at) <= now)) return "ended";
  if (!p.active) return "drafts";
  return Date.parse(p.starts_at) > now ? "scheduled" : "live";
}

function when(p: PromotionRow) {
  return `${formatDate(p.starts_at)} – ${p.ends_at ? formatDate(p.ends_at) : "ללא סיום"}`;
}

async function Promotions({ searchParams }: { searchParams: Promise<SP> }) {
  const tabRaw = one(await searchParams, "tab");
  const tab: Tab = TABS.some((t) => t.key === tabRaw) ? (tabRaw as Tab) : "live";
  const [rows, { admin }] = await Promise.all([loadPromotions(), loadShell()]);
  const now = await requestTime();
  const manage = can(admin.role, "promotions.manage");
  const counts = Object.fromEntries(TABS.map((t) => [t.key, rows.filter((r) => tabOf(r, now) === t.key).length])) as Record<Tab, number>;
  const list = rows.filter((r) => tabOf(r, now) === tab).sort((a, b) => b.priority - a.priority || Date.parse(b.starts_at) - Date.parse(a.starts_at));

  return (
    <>
      <PageHeader
        title="מבצעים"
        description="באנרים וחלונות באפליקציה, עם כפתור פעולה וקהל יעד."
        actions={manage ? <LinkButton href="/admin/promotions/new" variant="primary">מבצע חדש</LinkButton> : undefined}
      />
      <div className="mb-4">
        <Segmented label="סינון מבצעים" items={TABS.map((t) => ({ label: `${t.label} (${counts[t.key]})`, href: t.key === "live" ? "/admin/promotions" : `/admin/promotions?tab=${t.key}`, active: t.key === tab }))} />
      </div>

      <section aria-label={TABS.find((t) => t.key === tab)!.label} className={cx(card, "p-0 sm:p-0")}>
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="עוד אין מבצעים."
              action={manage ? <LinkButton href="/admin/promotions/new" variant="primary">מבצע חדש</LinkButton> : undefined}
            >
              מבצע הוא באנר או חלון באפליקציה עם כפתור פעולה.
            </EmptyState>
          </div>
        ) : list.length === 0 ? (
          <div className="p-5">
            <EmptyState title="אין מבצעים בלשונית הזו." />
          </div>
        ) : (
          <>
            <table className="hidden w-full border-collapse md:table">
              <thead className="border-b border-a-line">
                <tr>
                  <th scope="col" className={th}>שם</th>
                  <th scope="col" className={th}>קהל</th>
                  <th scope="col" className={th}>מתי</th>
                  <th scope="col" className={th}>עדיפות</th>
                  <th scope="col" className={th}>צפיות / לחיצות / סגירות</th>
                  <th scope="col" className={th}>פעיל</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-a-line">
                {list.map((p) => (
                  <tr key={p.id} className="hover:bg-a-raised/50">
                    <td className={td}>
                      <Link href={`/admin/promotions/${p.id}`} className="font-medium underline decoration-transparent underline-offset-4 hover:decoration-crimson">
                        {p.internal_name}
                      </Link>
                      <p className="text-[12.5px] text-a-fg3">
                        {p.title} · {PLACEMENT_LABELS[p.placement]}
                      </p>
                    </td>
                    <td className={cx(td, "text-a-fg2")}>
                      {AUDIENCE_LABELS[p.audience]}
                      {p.audience === "users" && ` (${p.target_count})`}
                    </td>
                    <td className={cx(td, "whitespace-nowrap text-a-fg2")}>{when(p)}</td>
                    <td className={cx(td, "num text-[18px]")}>{p.priority}</td>
                    <td className={cx(td, "whitespace-nowrap text-a-fg2")} dir="ltr">
                      <span className="text-white">{formatNumber(p.impressions)}</span> / {formatNumber(p.clicks)} / {formatNumber(p.dismissals)}
                    </td>
                    <td className={td}>{p.archived_at ? <Badge>בארכיון</Badge> : <PromotionToggle id={p.id} name={p.internal_name} active={p.active} disabled={!manage} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-a-line md:hidden">
              {list.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3.5">
                  <Link href={`/admin/promotions/${p.id}`} className="min-w-0">
                    <p className="truncate font-medium">{p.internal_name}</p>
                    <p className="truncate text-[12.5px] text-a-fg3">
                      {AUDIENCE_LABELS[p.audience]} · {when(p)}
                    </p>
                    <p className="text-[12.5px] text-a-fg3">
                      {formatNumber(p.impressions)} צפיות · {formatNumber(p.clicks)} לחיצות
                    </p>
                  </Link>
                  {!p.archived_at && <PromotionToggle id={p.id} name={p.internal_name} active={p.active} disabled={!manage} />}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  );
}
