import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadSettings, loadUser } from "@/lib/admin/data";
import {
  ASSIGNMENT_STATUS_LABELS,
  formatDate,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatRelative,
  NOTIFICATION_LABELS,
  PRODUCT_LABELS,
  SUB_STATE_LABELS,
} from "@/lib/admin/format";
import { can } from "@/lib/admin/permissions";
import { AuditLine } from "../../../_ui/audit-text";
import { Bars, fillDays } from "../../../_ui/charts";
import { CopyButton } from "../../../_ui/client-bits";
import { InlineAction } from "../../../_ui/forms";
import { UUID_RE, requestTime } from "../../../_ui/params";
import { AccountBadge, Badge, Callout, Card, DescList, EmptyState, Ltr, PageHeader, PageSkeleton, ShortId, SubBadge } from "../../../_ui/ui";
import { resolveLinkConflict, retryBanSync, syncSubscription } from "../actions";
import { DeleteAccount, NoteForm, RevokeAssignmentButton, RevokeGrantButton, UserActionBar, type BatchOption } from "./user-controls";
import { isoToLocalDate } from "../../../_ui/time";

export const metadata: Metadata = { title: "פרטי משתמש" };

export default function UserPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<PageSkeleton title="פרטי משתמש" />}>
      <UserDetailView params={params} />
    </Suspense>
  );
}

const GOALS: Record<string, string> = { fat_loss: "ירידה בשומן", muscle_gain: "בניית שריר", recomp: "חיטוב", strength: "כוח", endurance: "סיבולת" };
const LEVELS: Record<string, string> = { beginner: "מתחילים", intermediate: "בינונית", advanced: "מתקדמת" };

function eventLabel(type: string, subtype: string | null) {
  if (type === "DID_CHANGE_RENEWAL_STATUS") return subtype === "AUTO_RENEW_DISABLED" ? "ביטול חידוש אוטומטי" : subtype === "AUTO_RENEW_ENABLED" ? "הפעלת חידוש אוטומטי" : NOTIFICATION_LABELS[type];
  if (type === "OFFER_REDEEMED") return "מימוש קוד הטבה";
  if (type === "SUBSCRIBED" && subtype === "RESUBSCRIBE") return "חידוש אחרי הפסקה";
  return NOTIFICATION_LABELS[type] ?? type;
}

async function UserDetailView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const [{ detail: d, activity, ai, batches, offers, role, selfId }, settings] = await Promise.all([loadUser(id), loadSettings()]);
  const support = settings.settings.support.value.email;
  const state = d.status?.effective ?? "active";
  const name = d.profile?.display_name || "ללא שם";
  const now = await requestTime();

  const batchOpts: BatchOption[] = batches.map((b) => ({
    id: b.id,
    label: b.label,
    available: b.available,
    kind: b.kind,
    is_free: b.is_free,
    product: PRODUCT_LABELS[b.product_id] ?? b.product_id,
    expired: Boolean(b.codes_expire_at && Date.parse(b.codes_expire_at) <= now),
  }));

  const banProblem = d.status && (d.status.ban_sync === "failed" || (d.status.ban_sync === "pending" && now - Date.parse(d.status.changed_at) > 5 * 60_000));
  const aiSeries = fillDays(ai, 30, isoToLocalDate(new Date(now).toISOString()));
  const isSelf = selfId === d.id;

  return (
    <>
      <PageHeader
        back={{ href: "/admin/users", label: "משתמשים" }}
        title={name}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {d.email && <Ltr className="text-white">{d.email}</Ltr>}
            <span className="inline-flex items-center gap-1">
              <ShortId id={d.id} />
              <CopyButton value={d.id} label="העתקת מזהה" />
            </span>
          </span>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <AccountBadge state={state} until={d.status?.suspended_until} />
        <SubBadge isPro={d.flags.is_pro} inTrial={d.flags.in_trial} billingIssue={d.flags.billing_issue} productId={d.flags.product_id} />
        {d.is_admin && <Badge tone="solid">הרשאת ניהול</Badge>}
        {d.flags.is_pro && d.flags.auto_renew === false && <Badge tone="warn">החידוש האוטומטי כבוי</Badge>}
      </div>

      <div className="mb-6 rounded-[20px] border border-a-line bg-a-card p-4">
        <UserActionBar
          user={{ id: d.id, email: d.email, name, state, until: d.status?.suspended_until ?? null, isAdmin: d.is_admin }}
          perms={{
            suspend: can(role, "users.suspend"),
            block: can(role, "users.block"),
            del: can(role, "users.delete"),
            note: can(role, "users.note"),
            assign: can(role, "codes.assign"),
            grant: can(role, "promo_offers.grant"),
          }}
          freeBatches={batchOpts.filter((b) => b.is_free)}
          batches={batchOpts.filter((b) => !b.is_free)}
          offers={offers.map((o) => ({ id: o.id, label: o.label, product: PRODUCT_LABELS[o.product_id] ?? o.product_id }))}
          support={support}
          isSelf={isSelf}
          canTouchAdmin={role === "owner"}
        />
      </div>

      <div className="space-y-3">
        {banProblem && (
          <Callout
            tone="danger"
            title={d.status?.state === "blocked" ? "החסימה נשמרה, אבל הניתוק מהמערכת לא הושלם" : "ביטול החסימה נשמר, אבל לא הושלם במערכת הכניסה"}
            action={
              can(role, "users.block") ? (
                <InlineAction action={retryBanSync} hidden={{ userId: d.id }} successMessage="הסנכרון הושלם." pendingLabel="מנסים…">
                  לנסות שוב
                </InlineAction>
              ) : undefined
            }
          >
            {d.status?.ban_error ? <Ltr className="text-[12.5px]">{d.status.ban_error}</Ltr> : "החשבון כבר חסום לנתונים. הניתוק מהמכשירים ממתין."}
          </Callout>
        )}
        {state !== "active" && d.status && (
          <Callout tone="warn" title={state === "blocked" ? "החשבון חסום" : `החשבון מושעה עד ${formatDateTime(d.status.suspended_until)}`}>
            {d.status.reason && <span className="block">סיבה פנימית: {d.status.reason}</span>}
            {d.status.user_message && <span className="block">הודעה באפליקציה: {d.status.user_message}</span>}
          </Callout>
        )}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card title="פרטים">
          <DescList
            items={[
              ["הרשמה", formatDateTime(d.created_at)],
              ["כניסה אחרונה", d.last_sign_in_at ? `${formatDateTime(d.last_sign_in_at)} (${formatRelative(d.last_sign_in_at, now)})` : "—"],
              ["אימות אימייל", d.confirmed_at ? formatDate(d.confirmed_at) : "לא אומת"],
              ["מטרה", d.profile?.goal ? (GOALS[d.profile.goal] ?? d.profile.goal) : "—"],
              ["רמה", d.profile?.experience ? (LEVELS[d.profile.experience] ?? d.profile.experience) : "—"],
              ["אזור זמן", d.profile?.timezone ? <Ltr>{d.profile.timezone}</Ltr> : "—"],
            ]}
          />
        </Card>

        <Card title="פעילות" description="ספירות ותאריכים בלבד. תוכן האימונים והתזונה לא מוצג.">
          <DescList
            items={[
              ["אימונים שהושלמו", `${formatNumber(activity.workouts_completed_total)} · ב-30 יום: ${formatNumber(activity.workouts_30d)}`],
              ["אימון אחרון", formatDate(activity.last_workout_date)],
              ["סטים ב-30 יום", formatNumber(activity.sets_30d)],
              ["ימי תזונה / מים / הרגלים (30 יום)", `${activity.nutrition_days_30d} / ${activity.water_days_30d} / ${activity.habit_days_30d}`],
              ["מדידות · תמונות · תוכניות", `${activity.measurements_total} · ${activity.photos_total} · ${activity.plans_total}`],
              ["פעילות אחרונה", formatDate(activity.last_activity_date)],
            ]}
          />
        </Card>

        <Card title="מנוי" className="xl:col-span-2">
          {d.subscriptions.length === 0 ? (
            <EmptyState title="אין מנוי משויך">לא נרכש מנוי, או שהמנוי עוד לא שויך לחשבון מהאפליקציה.</EmptyState>
          ) : (
            <div className="space-y-4">
              {d.subscriptions.map((s) => (
                <div key={s.environment + s.original_transaction_id} className="rounded-2xl border border-a-line bg-a-raised p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">
                        {PRODUCT_LABELS[s.product_id] ?? s.product_id}
                        <Badge tone={s.state === "active" ? "ok" : s.state === "grace" || s.state === "billing_retry" ? "warn" : "neutral"}>{SUB_STATE_LABELS[s.state]}</Badge>
                        {s.environment === "Sandbox" && <Badge>Sandbox</Badge>}
                        {s.offer_discount_type === "FREE_TRIAL" && <Badge tone="info">{s.offer_type === 1 ? "תקופת ניסיון" : "הטבה חינם"}</Badge>}
                      </p>
                      <p className="mt-1 text-[13px] text-a-fg2">
                        {s.expires_at ? `${s.state === "active" ? "מתחדש או מסתיים" : "הסתיים"} ב-${formatDate(s.expires_at)}` : "—"}
                        {s.auto_renew === false && " · החידוש האוטומטי כבוי"}
                        {s.price_milli ? ` · ${formatMoney(s.price_milli / 1000, s.currency)}` : ""}
                      </p>
                      <p className="mt-1 text-[12.5px] text-a-fg3">
                        מזהה עסקה מקורי: <Ltr className="font-mono">{s.original_transaction_id}</Ltr>
                      </p>
                    </div>
                    {can(role, "subs.sync") && (
                      <InlineAction
                        action={syncSubscription}
                        hidden={{ environment: s.environment, originalTransactionId: s.original_transaction_id }}
                        successMessage="המנוי סונכרן מול Apple."
                        pendingLabel="מסנכרנים…"
                      >
                        סנכרון מול Apple
                      </InlineAction>
                    )}
                  </div>
                  {s.link_conflict_user_id && (
                    <div className="mt-3">
                      <Callout
                        tone="warn"
                        title="המנוי משויך לשני חשבונות"
                        action={
                          can(role, "subs.resolve_conflict") ? (
                            <div className="flex flex-wrap gap-2">
                              <InlineAction action={resolveLinkConflict} hidden={{ environment: s.environment, originalTransactionId: s.original_transaction_id, keepCurrent: "true" }} successMessage="השיוך נשאר בחשבון הזה.">
                                להשאיר כאן
                              </InlineAction>
                              <InlineAction action={resolveLinkConflict} hidden={{ environment: s.environment, originalTransactionId: s.original_transaction_id, keepCurrent: "false" }} successMessage="המנוי הועבר לחשבון השני.">
                                להעביר לחשבון השני
                              </InlineAction>
                            </div>
                          ) : undefined
                        }
                      >
                        חשבון נוסף ניסה לשייך את המנוי:{" "}
                        <Link className="underline underline-offset-4" href={`/admin/users/${s.link_conflict_user_id}`}>
                          <ShortId id={s.link_conflict_user_id} />
                        </Link>
                      </Callout>
                    </div>
                  )}
                </div>
              ))}
              {d.events.length > 0 && (
                <div>
                  <h3 className="mb-2 text-[13px] font-medium text-a-fg2">ציר זמן</h3>
                  <ol className="relative space-y-3 border-s border-a-line ps-5">
                    {d.events.map((e) => (
                      <li key={e.id} className="relative">
                        <span aria-hidden className="absolute -start-[25px] top-1.5 size-2.5 rounded-full border-2 border-a-card bg-a-fg3" />
                        <p className="text-[14px]">
                          <span className="font-medium">{eventLabel(e.type, e.subtype)}</span>
                          {e.product_id && <span className="text-a-fg2"> · {PRODUCT_LABELS[e.product_id] ?? e.product_id}</span>}
                          {e.offer_identifier && <span className="text-a-fg2"> · <Ltr>{e.offer_identifier}</Ltr></span>}
                        </p>
                        <p className="text-[12.5px] text-a-fg3">
                          {formatDateTime(e.signed_at)}
                          {e.environment === "Sandbox" ? " · Sandbox" : ""}
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}
        </Card>

        <Card title="הטבות">
          <h3 className="mb-2 text-[13px] font-medium text-a-fg2">קודי הטבה</h3>
          {d.assignments.length === 0 ? (
            <p className="text-[14px] text-a-fg3">לא הוקצו קודים.</p>
          ) : (
            <ul className="divide-y divide-a-line">
              {d.assignments.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[14px]">
                      <Link href={`/admin/offer-codes/${a.batch_id}`} className="font-medium underline decoration-a-fg3 underline-offset-4 hover:decoration-crimson">
                        {a.batch}
                      </Link>{" "}
                      {a.is_free && <Badge tone="info">חינם</Badge>}
                    </p>
                    <p className="text-[12.5px] text-a-fg3">
                      <Ltr className="font-mono">{a.code_masked}</Ltr> · {ASSIGNMENT_STATUS_LABELS[a.status]} · {formatDate(a.redeemed_at ?? a.revealed_at ?? a.assigned_at)}
                    </p>
                  </div>
                  {can(role, "codes.assign") && (a.status === "assigned" || a.status === "revealed") && <RevokeAssignmentButton id={a.id} label={a.batch} />}
                </li>
              ))}
            </ul>
          )}
          <h3 className="mb-2 mt-5 text-[13px] font-medium text-a-fg2">הצעות מנוי</h3>
          {d.grants.length === 0 ? (
            <p className="text-[14px] text-a-fg3">אין זכאויות אישיות.</p>
          ) : (
            <ul className="divide-y divide-a-line">
              {d.grants.map((g) => {
                const live = !g.revoked_at && Date.parse(g.expires_at) > now;
                return (
                  <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="text-[14px] font-medium">
                        <Link href={`/admin/promo-offers/${g.offer_id}`} className="underline decoration-a-fg3 underline-offset-4 hover:decoration-crimson">
                          {g.offer}
                        </Link>
                      </p>
                      <p className="text-[12.5px] text-a-fg3">
                        {g.revoked_at ? `בוטל ${formatDate(g.revoked_at)}` : live ? `בתוקף עד ${formatDate(g.expires_at)}` : `פג ${formatDate(g.expires_at)}`} · עד {g.max} מימושים
                      </p>
                    </div>
                    {live && can(role, "promo_offers.grant") && <RevokeGrantButton id={g.id} label={g.offer} />}
                  </li>
                );
              })}
            </ul>
          )}
          {d.signatures.length > 0 && (
            <p className="mt-3 text-[12.5px] text-a-fg3">
              {d.signatures.length} בקשות חתימה מהאפליקציה, {d.signatures.filter((s) => s.redeemed_at).length} מומשו.
            </p>
          )}
        </Card>

        <Card title="שימוש ב-AI" description="30 ימים אחרונים">
          <Bars data={aiSeries} label="פעולות ביום" />
        </Card>

        <Card title="הערות">
          {can(role, "users.note") && <NoteForm userId={d.id} />}
          {d.notes.length === 0 ? (
            <p className="mt-4 text-[14px] text-a-fg3">אין הערות.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {d.notes.map((n) => (
                <li key={n.id} className="rounded-xl border border-a-line bg-a-raised px-4 py-3">
                  <p className="whitespace-pre-line text-[14px] leading-6">{n.body}</p>
                  <p className="mt-1 text-[12px] text-a-fg3">
                    {formatDateTime(n.created_at)} · {n.author ? <Ltr>{n.author}</Ltr> : "—"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="היסטוריית פעולות" actions={<Link href={`/admin/audit?target_type=user&target_id=${d.id}`} className="text-[13px] text-a-fg2 hover:text-white">ביומן</Link>}>
          {d.audit.length === 0 ? (
            <p className="text-[14px] text-a-fg3">לא בוצעו פעולות על החשבון.</p>
          ) : (
            <ul className="divide-y divide-a-line">
              {d.audit.slice(0, 15).map((r) => (
                <li key={r.id} className="py-2.5 first:pt-0">
                  <AuditLine row={r} showTarget={false} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        {can(role, "users.delete") && !d.is_admin && !isSelf && (
          <Card title="אזור מסוכן" tone="danger" className="xl:col-span-2" description="מחיקת החשבון מוחקת את כל הנתונים של המשתמש ולא ניתנת לביטול.">
            <DeleteAccount user={{ id: d.id, email: d.email, name, state, until: null, isAdmin: d.is_admin }} />
          </Card>
        )}
      </div>
    </>
  );
}
