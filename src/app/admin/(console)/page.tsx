import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { loadOverview } from "@/lib/admin/data";
import { formatMoney, formatNumber, formatPercent, formatRelative } from "@/lib/admin/format";
import { PRO_MONTHLY, PRO_YEARLY } from "@/lib/settings-schema";
import { AuditLine } from "../_ui/audit-text";
import { Bars, fillDays } from "../_ui/charts";
import { one, type SP, requestTime } from "../_ui/params";
import { Ltr, Badge, Card, EmptyState, KpiCard, LinkButton, PageHeader, PageSkeleton, Segmented, ShortId } from "../_ui/ui";
import { isoToLocalDate } from "../_ui/time";

export const metadata: Metadata = { title: "סקירה" };

export default function OverviewPage({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <Suspense fallback={<PageSkeleton title="סקירה" />}>
      <Overview searchParams={searchParams} />
    </Suspense>
  );
}

type Attention = { key: string; text: string; href: string; tone: "danger" | "warn" | "neutral" };

async function Overview({ searchParams }: { searchParams: Promise<SP> }) {
  const env = one(await searchParams, "env") === "Sandbox" ? "Sandbox" : "Production";
  const { kpis: k, recent } = await loadOverview(env);
  const now = await requestTime();
  const cur = k.currency ?? "ILS";

  const att: Attention[] = [];
  const a = k.attention;
  if (a.ban_sync > 0)
    att.push({ key: "ban", tone: "danger", href: "/admin/users?ban=problem", text: a.ban_sync === 1 ? "שינוי חסימה אחד לא סונכרן" : `${a.ban_sync} שינויי חסימה לא סונכרנו` });
  if (a.failed_notifications_24h > 0)
    att.push({
      key: "fail",
      tone: "danger",
      href: "/admin/subscriptions",
      text: a.failed_notifications_24h === 1 ? "התראת App Store נכשלה ב-24 השעות האחרונות" : `${a.failed_notifications_24h} התראות App Store נכשלו ב-24 השעות האחרונות`,
    });
  if (!a.last_notification_at || now - Date.parse(a.last_notification_at) > 48 * 3_600_000)
    att.push({ key: "silent", tone: "warn", href: "/admin/subscriptions", text: "לא התקבלו התראות מ-Apple יותר מ-48 שעות" });
  for (const b of a.low_batches)
    att.push({ key: `b-${b.id}`, tone: "warn", href: `/admin/offer-codes/${b.id}`, text: `באצווה '${b.label}' ${b.available === 1 ? "נשאר קוד אחד" : `נשארו ${b.available} קודים`}` });
  for (const p of a.promotions_ending_48h)
    att.push({ key: `p-${p.id}`, tone: "neutral", href: `/admin/promotions/${p.id}`, text: `המבצע '${p.name}' מסתיים ${formatRelative(p.ends_at, now)}` });
  if (a.link_conflicts > 0)
    att.push({ key: "conf", tone: "warn", href: "/admin/subscriptions#conflicts", text: a.link_conflicts === 1 ? "מנוי משויך לשני חשבונות" : `${a.link_conflicts} מנויים משויכים לשני חשבונות` });
  if (a.unmatched_redemptions_30d > 0)
    att.push({
      key: "unm",
      tone: "neutral",
      href: "/admin/subscriptions#unmatched",
      text: a.unmatched_redemptions_30d === 1 ? "מימוש קוד שלא זוהה" : `${a.unmatched_redemptions_30d} מימושי קודים שלא זוהו`,
    });
  if (a.suspensions_ending_7d > 0)
    att.push({
      key: "susp",
      tone: "neutral",
      href: "/admin/users?state=suspended",
      text: a.suspensions_ending_7d === 1 ? "השעיה אחת מסתיימת השבוע" : `${a.suspensions_ending_7d} השעיות מסתיימות השבוע`,
    });

  const endDay = k.signups_by_day.at(-1)?.day.slice(0, 10) ?? isoToLocalDate(new Date(now).toISOString());

  return (
    <>
      <PageHeader
        title="סקירה"
        description={env === "Sandbox" ? "נתוני Sandbox (רכישות בדיקה מ-TestFlight ו-Xcode)." : "מצב העסק היום, מתוך נתוני App Store ופעילות המשתמשים."}
        actions={
          <Segmented
            label="סביבת App Store"
            items={[
              { label: "ייצור", href: "/admin", active: env === "Production" },
              { label: "Sandbox", href: "/admin?env=Sandbox", active: env === "Sandbox" },
            ]}
          />
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard label="משתמשים רשומים" value={formatNumber(k.users_total)} sub={`+${formatNumber(k.users_new_7d)} השבוע · +${formatNumber(k.users_new_30d)} ב-30 יום`} href="/admin/users" />
        <KpiCard
          label="מנויי Pro פעילים"
          value={formatNumber(k.pro_active)}
          sub={`חודשי ${formatNumber(k.pro_by_product[PRO_MONTHLY] ?? 0)} · שנתי ${formatNumber(k.pro_by_product[PRO_YEARLY] ?? 0)}`}
          href="/admin/users?pro=1"
        />
        <KpiCard label="בתקופת ניסיון" value={formatNumber(k.trials_active)} sub={`בהטבה חינם (קוד או הצעה): ${formatNumber(k.free_offer_active)}`} href="/admin/users?trial=1" />
        <KpiCard
          label="הכנסה חודשית משוערת"
          value={formatMoney(k.mrr_gross, cur)}
          sub={`ברוטו · נטו ${formatMoney(k.mrr_net, cur)}`}
          note="לפי המחירים בהגדרות. הנתון המדויק ב-App Store Connect."
        />
        <KpiCard
          label="נטישה ב-30 יום (משוער)"
          value={formatPercent(k.churn_rate_30d)}
          sub={`${formatNumber(k.churn_30d)} מנויים הסתיימו · ${formatNumber(k.billing_issues)} בבעיית חיוב · ${formatNumber(k.auto_renew_off)} כיבו חידוש`}
        />
        <KpiCard label="פעולות AI היום" value={formatNumber(k.ai_today)} sub={`${formatNumber(k.ai_7d)} ב-7 ימים`} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card title="הרשמות ושימוש ב-AI, 30 יום">
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
            <Bars data={fillDays(k.signups_by_day, 30, endDay)} label="הרשמות חדשות" color="#e0303f" />
            <Bars data={fillDays(k.ai_by_day, 30, endDay)} label="פעולות AI" color="#a1a1aa" />
          </div>
        </Card>
        <Card title="5 המשתמשים הפעילים ביותר ב-AI" description="7 ימים אחרונים">
          {k.top_ai_users.length === 0 ? (
            <p className="text-[14px] text-a-fg2">עוד אין שימוש ב-AI השבוע.</p>
          ) : (
            <ol className="divide-y divide-a-line">
              {k.top_ai_users.map((u, i) => (
                <li key={(u.user_id ?? u.original_transaction_id ?? "anon") + i} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="flex items-center gap-3">
                    <span className="num w-4 text-[18px] text-a-fg3">{i + 1}</span>
                    {u.user_id ? (
                      <Link href={`/admin/users/${u.user_id}`} className="underline decoration-a-fg3 underline-offset-4 hover:decoration-crimson">
                        <ShortId id={u.user_id} />
                      </Link>
                    ) : (
                      <span className="text-[13px] text-a-fg2">
                        מנוי לא משויך
                        {u.original_transaction_id && !u.original_transaction_id.startsWith("user:") && (
                          <Ltr className="ms-2 font-mono text-[12px] text-a-fg3">{u.original_transaction_id}</Ltr>
                        )}
                      </span>
                    )}
                  </span>
                  <span className="num text-[20px]">{formatNumber(Number(u.n))}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card title="דורש תשומת לב">
          {att.length === 0 ? (
            <EmptyState title="אין כרגע משהו שדורש טיפול" />
          ) : (
            <ul className="space-y-2">
              {att.map((x) => (
                <li key={x.key}>
                  <Link
                    href={x.href}
                    className="flex items-center justify-between gap-3 rounded-xl border border-a-line bg-a-raised px-4 py-3 text-[14px] transition-colors hover:border-[#3a3a44]"
                  >
                    <span className="flex items-center gap-3">
                      <span aria-hidden className={`size-2 shrink-0 rounded-full ${x.tone === "danger" ? "bg-crimson" : x.tone === "warn" ? "bg-a-warn" : "bg-a-fg3"}`} />
                      {x.text}
                    </span>
                    <span aria-hidden className="text-a-fg3">←</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="פעולות אחרונות" actions={<LinkButton href="/admin/audit" small variant="ghost">ליומן המלא</LinkButton>}>
          {recent.length === 0 ? (
            <p className="text-[14px] text-a-fg2">עוד לא בוצעו פעולות.</p>
          ) : (
            <ul className="divide-y divide-a-line">
              {recent.map((r) => (
                <li key={r.id} className="py-2.5 first:pt-0">
                  <AuditLine row={r} />
                </li>
              ))}
            </ul>
          )}
          {(k.suspended > 0 || k.blocked > 0) && (
            <div className="mt-4 flex flex-wrap gap-2 border-t border-a-line pt-4">
              <Badge tone="warn">{formatNumber(k.suspended)} מושעים</Badge>
              <Badge tone="danger">{formatNumber(k.blocked)} חסומים</Badge>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
