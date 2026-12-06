import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { loadShell, loadSubscriptions } from "@/lib/admin/data";
import { formatDateTime, formatRelative, NOTIFICATION_LABELS, PRODUCT_LABELS, SUB_STATE_LABELS } from "@/lib/admin/format";
import type { StoreEnv } from "@/lib/admin/repo/types";
import { InlineAction } from "../../_ui/forms";
import { hrefWith, one, type SP, requestTime } from "../../_ui/params";
import { btn, card, input, label as labelCls, td, th } from "../../_ui/styles";
import { Badge, Callout, Card, EmptyState, Ltr, PageHeader, PageSkeleton, Pagination, ShortId, TableWrap, cx } from "../../_ui/ui";
import { resolveConflict } from "./actions";
import { ReplayButton, TestNotificationButton } from "./sub-tools";
import { can } from "@/lib/admin/permissions";

export const metadata: Metadata = { title: "מנויים" };

export default function SubscriptionsPage({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <Suspense fallback={<PageSkeleton title="מנויים" />}>
      <Subscriptions searchParams={searchParams} />
    </Suspense>
  );
}

const TYPES = Object.keys(NOTIFICATION_LABELS).filter((t) => !["APP_STORE_SYNC", "APP_LINK"].includes(t));

async function Subscriptions({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const envRaw = one(sp, "env");
  const env: StoreEnv | null = envRaw === "Production" || envRaw === "Sandbox" ? envRaw : null;
  const typeRaw = one(sp, "type");
  const type = typeRaw && /^[A-Z_]{2,40}$/.test(typeRaw) ? typeRaw : null;
  const cRaw = one(sp, "c");
  const cursor = cRaw && /^\d{1,18}$/.test(cRaw) ? Number(cRaw) : null;
  const trail = (one(sp, "p") ?? "").split(".").filter((x) => /^\d{1,18}$/.test(x) || x === "0");

  const [{ overview: o, apple }, { admin }] = await Promise.all([loadSubscriptions({ env, type, cursor }), loadShell()]);
  const now = await requestTime();
  const h = o.health;
  const stale = !h.last_notification_at || now - Date.parse(h.last_notification_at) > 48 * 3_600_000;

  const base = { env, type };
  const nextHref = o.events.length >= 50 ? hrefWith("/admin/subscriptions", base, { c: String(o.events.at(-1)!.id), p: [...trail, cursor ? String(cursor) : "0"].join(".") }) : null;
  const prev = trail.at(-1);
  const prevHref = cursor ? hrefWith("/admin/subscriptions", base, { c: prev && prev !== "0" ? prev : null, p: trail.slice(0, -1).join(".") || null }) : null;

  return (
    <>
      <PageHeader
        title="מנויים"
        description="תמונת מצב של נתוני App Store: התראות שהתקבלו מ-Apple, שיוך מנויים לחשבונות ומימושי קודים."
        actions={
          <>
            {can(admin.role, "settings.manage") && <TestNotificationButton />}
            {can(admin.role, "subs.sync") && <ReplayButton />}
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        <div className={card}>
          <p className="text-[13px] text-a-fg2">התראה אחרונה</p>
          <p className="mt-2 text-[20px] font-semibold">{h.last_notification_at ? `התקבלה ${formatRelative(h.last_notification_at, now)}` : "עוד לא התקבלו התראות"}</p>
          {stale && <p className="mt-1 text-[13px] text-a-warn">לא התקבלו התראות מ-Apple יותר מ-48 שעות.</p>}
          {h.last_test_at && <p className="mt-1 text-[12.5px] text-a-fg3">התראת בדיקה אחרונה: {formatRelative(h.last_test_at, now)}</p>}
        </div>
        <div className={card}>
          <p className="text-[13px] text-a-fg2">ב-24 השעות האחרונות</p>
          <p className="num mt-2 text-[40px]">{h.received_24h}</p>
          <p className="text-[13px] text-a-fg2">התראות התקבלו</p>
        </div>
        <div className={cx(card, h.failed_24h > 0 && "border-crimson/50")}>
          <p className="text-[13px] text-a-fg2">כשלים ב-24 השעות האחרונות</p>
          <p className={cx("num mt-2 text-[40px]", h.failed_24h > 0 && "text-crimson-soft")}>{h.failed_24h}</p>
          <p className="text-[13px] text-a-fg2">{h.failed_24h > 0 ? "Apple תנסה לשלוח שוב. אפשר גם להשלים ידנית." : "הכול תקין"}</p>
        </div>
      </div>

      {!apple.iapConfigured && (
        <div className="mt-4">
          <Callout tone="warn" title="מפתח In-App Purchase לא מוגדר">
            בלי המפתח אי אפשר לסנכרן מנויים מול Apple, להשלים התראות או לחתום הצעות מנוי. ההגדרה נעשית במשתני הסביבה בשרת.
          </Callout>
        </div>
      )}

      {h.recent_failures.length > 0 && (
        <Card title="התראות שנכשלו" className="mt-4">
          <ul className="divide-y divide-a-line">
            {h.recent_failures.map((f) => (
              <li key={f.notification_uuid} className="py-2.5 text-[14px]">
                <span className="font-medium">{NOTIFICATION_LABELS[f.notification_type] ?? f.notification_type}</span>
                <span className="text-a-fg2"> · {formatDateTime(f.received_at)} · {f.attempts} ניסיונות</span>
                {f.last_error && <Ltr className="mt-0.5 block text-[12.5px] text-crimson-soft">{f.last_error}</Ltr>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card id="conflicts" title="מנויים משויכים לשני חשבונות" description="שני חשבונות ניסו לשייך את אותו מנוי. צריך להחליט למי הוא שייך.">
          {o.conflicts.length === 0 ? (
            <p className="text-[14px] text-a-fg3">אין התנגשויות.</p>
          ) : (
            <ul className="space-y-3">
              {o.conflicts.map((c) => (
                <li key={c.environment + c.original_transaction_id} className="rounded-xl border border-a-line bg-a-raised p-3.5 text-[14px]">
                  <p>
                    {PRODUCT_LABELS[c.product_id] ?? c.product_id} · {SUB_STATE_LABELS[c.state]} · <Ltr className="font-mono text-[12.5px]">{c.original_transaction_id}</Ltr>
                  </p>
                  <p className="mt-1 text-a-fg2">
                    משויך ל:{" "}
                    {c.user_id ? (
                      <Link href={`/admin/users/${c.user_id}`} className="underline underline-offset-4">
                        <Ltr>{c.user_email ?? c.user_id.slice(-8)}</Ltr>
                      </Link>
                    ) : (
                      "—"
                    )}{" "}
                    · ניסיון שיוך מ:{" "}
                    <Link href={`/admin/users/${c.conflict_user_id}`} className="underline underline-offset-4">
                      <Ltr>{c.conflict_email ?? c.conflict_user_id.slice(-8)}</Ltr>
                    </Link>
                  </p>
                  {can(admin.role, "subs.resolve_conflict") && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <InlineAction action={resolveConflict} hidden={{ environment: c.environment, originalTransactionId: c.original_transaction_id, keepCurrent: "true" }} successMessage="השיוך הנוכחי נשאר.">
                        להשאיר בחשבון הנוכחי
                      </InlineAction>
                      <InlineAction action={resolveConflict} hidden={{ environment: c.environment, originalTransactionId: c.original_transaction_id, keepCurrent: "false" }} successMessage="המנוי הועבר.">
                        להעביר לחשבון השני
                      </InlineAction>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card id="unmatched" title="מימושי קודים שלא זוהו" description="קוד הטבה מומש ב-Apple, אבל לא נמצאה הקצאה מתאימה. בדרך כלל קוד שחולק מחוץ למערכת.">
          {o.unmatched.length === 0 ? (
            <p className="text-[14px] text-a-fg3">אין מימושים לא מזוהים.</p>
          ) : (
            <ul className="divide-y divide-a-line">
              {o.unmatched.map((u) => (
                <li key={u.id} className="py-2.5 text-[14px]">
                  <Ltr className="font-mono">{u.offer_identifier ?? "—"}</Ltr>
                  <span className="text-a-fg2"> · {formatDateTime(u.received_at)}</span>
                  {u.user_id && (
                    <>
                      {" · "}
                      <Link href={`/admin/users/${u.user_id}`} className="underline underline-offset-4">
                        <Ltr>{u.email ?? u.user_id.slice(-8)}</Ltr>
                      </Link>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="אירועי מנוי" className="mt-4">
        <form method="get" action="/admin/subscriptions" className="mb-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <label htmlFor="senv" className={labelCls}>
              סביבה
            </label>
            <select id="senv" name="env" defaultValue={env ?? ""} className={input}>
              <option value="">הכול</option>
              <option value="Production">ייצור</option>
              <option value="Sandbox">Sandbox</option>
            </select>
          </div>
          <div>
            <label htmlFor="stype" className={labelCls}>
              סוג
            </label>
            <select id="stype" name="type" defaultValue={type ?? ""} className={input}>
              <option value="">הכול</option>
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {NOTIFICATION_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className={btn.secondary}>
            סינון
          </button>
        </form>
        {o.events.length === 0 ? (
          <EmptyState title="אין אירועים להצגה">אירועים מגיעים מ-Apple אחרי רכישה, חידוש, ביטול או החזר.</EmptyState>
        ) : (
          <TableWrap label="אירועי מנוי">
            <thead className="border-b border-a-line">
              <tr>
                <th scope="col" className={th}>מתי</th>
                <th scope="col" className={th}>אירוע</th>
                <th scope="col" className={th}>מוצר</th>
                <th scope="col" className={th}>משתמש</th>
                <th scope="col" className={th}>מצב אחרי</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-a-line">
              {o.events.map((e) => (
                <tr key={e.id}>
                  <td className={cx(td, "whitespace-nowrap text-a-fg2")}>{formatDateTime(e.signed_at)}</td>
                  <td className={td}>
                    {NOTIFICATION_LABELS[e.type] ?? e.type}
                    {e.environment === "Sandbox" && <Badge className="ms-2">Sandbox</Badge>}
                  </td>
                  <td className={cx(td, "text-a-fg2")}>{e.product_id ? (PRODUCT_LABELS[e.product_id] ?? e.product_id) : "—"}</td>
                  <td className={td}>
                    {e.user_id ? (
                      <Link href={`/admin/users/${e.user_id}`} className="underline decoration-a-fg3 underline-offset-4 hover:decoration-crimson">
                        {e.email ? <Ltr>{e.email}</Ltr> : <ShortId id={e.user_id} />}
                      </Link>
                    ) : (
                      <span className="text-a-fg3">
                        לא משויך · <Ltr className="font-mono text-[12.5px]">{e.original_transaction_id}</Ltr>
                      </span>
                    )}
                  </td>
                  <td className={td}>{e.state_after ? <Badge tone={e.state_after === "active" ? "ok" : e.state_after === "grace" || e.state_after === "billing_retry" ? "warn" : "neutral"}>{SUB_STATE_LABELS[e.state_after]}</Badge> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
        <Pagination prevHref={prevHref} nextHref={nextHref} label="דפדוף באירועים" />
      </Card>
    </>
  );
}
