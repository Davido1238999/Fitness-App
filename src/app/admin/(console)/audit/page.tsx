import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { loadAudit } from "@/lib/admin/data";
import { AUDIT_ACTION_LABELS } from "@/lib/admin/format";
import { AuditLine } from "../../_ui/audit-text";
import { DATE_RE, hrefWith, one, UUID_RE, type SP, requestTime } from "../../_ui/params";
import { endOfLocalDayIso, localToIso } from "../../_ui/time";
import { btn, card, input, label as labelCls } from "../../_ui/styles";
import { Callout, EmptyState, Ltr, PageHeader, PageSkeleton, Pagination, cx } from "../../_ui/ui";
import { AuditExport } from "./audit-export";

export const metadata: Metadata = { title: "יומן פעולות" };

export default function AuditPage({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <Suspense fallback={<PageSkeleton title="יומן פעולות" />}>
      <Audit searchParams={searchParams} />
    </Suspense>
  );
}

const TARGETS: Record<string, string> = {
  user: "משתמש",
  promotion: "מבצע",
  offer_batch: "אצוות קודים",
  offer_code: "קוד",
  promo_offer: "הצעת מנוי",
  promo_grant: "זכאות",
  setting: "הגדרה",
  admin: "מנהל",
  subscription: "מנוי",
};

function fmtVal(v: unknown): string {
  if (v === undefined) return "";
  if (v === null) return "null";
  return typeof v === "string" ? v : JSON.stringify(v);
}

function JsonDiff({ before, after }: { before: unknown; after: unknown }) {
  const b = before && typeof before === "object" ? (before as Record<string, unknown>) : null;
  const a = after && typeof after === "object" ? (after as Record<string, unknown>) : null;
  if (!b && !a) return <p className="text-[13px] text-a-fg3">אין פרטים נוספים.</p>;
  const keys = Array.from(new Set([...Object.keys(b ?? {}), ...Object.keys(a ?? {})]));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] border-collapse text-[12.5px]">
        <thead>
          <tr className="text-a-fg3">
            <th scope="col" className="py-1.5 pe-3 text-start font-medium">שדה</th>
            <th scope="col" className="py-1.5 pe-3 text-start font-medium">לפני</th>
            <th scope="col" className="py-1.5 text-start font-medium">אחרי</th>
          </tr>
        </thead>
        <tbody>
          {keys.map((k) => {
            const bv = b ? fmtVal(b[k]) : "";
            const av = a ? fmtVal(a[k]) : "";
            const changed = b && a ? bv !== av : true;
            return (
              <tr key={k} className={cx("border-t border-a-line align-top", changed ? "text-white" : "text-a-fg3")}>
                <td className="py-1.5 pe-3 font-mono" dir="ltr">
                  {k}
                </td>
                <td className={cx("max-w-[280px] break-all py-1.5 pe-3 font-mono", changed && b && "text-crimson-soft")} dir="ltr">
                  {bv}
                </td>
                <td className={cx("max-w-[280px] break-all py-1.5 font-mono", changed && a && "text-[#5fdc7f]")} dir="ltr">
                  {av}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

async function Audit({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const actor = UUID_RE.test(one(sp, "actor") ?? "") ? one(sp, "actor") : null;
  const action = one(sp, "action") && /^[a-z_.]{2,60}$/.test(one(sp, "action")!) ? one(sp, "action") : null;
  const targetType = one(sp, "target_type") && one(sp, "target_type")! in TARGETS ? one(sp, "target_type") : null;
  const targetId = one(sp, "target_id")?.slice(0, 120) ?? null;
  const from = DATE_RE.test(one(sp, "from") ?? "") ? one(sp, "from") : null;
  const to = DATE_RE.test(one(sp, "to") ?? "") ? one(sp, "to") : null;
  const cRaw = one(sp, "c");
  const cursor = cRaw && /^\d{1,18}$/.test(cRaw) ? Number(cRaw) : null;
  const trail = (one(sp, "p") ?? "").split(".").filter((x) => /^\d{1,18}$/.test(x) || x === "0");

  const { rows, next, full } = await loadAudit(
    {
      actor_id: actor,
      action,
      target_type: targetType,
      target_id: targetId,
      from: from ? localToIso(from) : null,
      to: to ? endOfLocalDayIso(to) : null,
    },
    cursor,
  );
  const now = await requestTime();
  const base = { actor, action, target_type: targetType, target_id: targetId, from, to };
  const nextHref = next ? hrefWith("/admin/audit", base, { c: String(next), p: [...trail, cursor ? String(cursor) : "0"].join(".") }) : null;
  const prev = trail.at(-1);
  const prevHref = cursor ? hrefWith("/admin/audit", base, { c: prev && prev !== "0" ? prev : null, p: trail.slice(0, -1).join(".") || null }) : null;
  const filtered = Boolean(actor || action || targetType || targetId || from || to);

  return (
    <>
      <PageHeader
        title="יומן פעולות"
        description="כל פעולה של מנהל נרשמת כאן, כולל מה השתנה. אי אפשר לערוך או למחוק רשומות."
        actions={full ? <AuditExport defaultFrom={new Date(now - 30 * 86_400_000).toISOString()} defaultTo={new Date(now).toISOString()} /> : undefined}
      />
      {!full && (
        <div className="mb-4">
          <Callout>בתפקיד תמיכה מוצגות רק פעולות על משתמשים.</Callout>
        </div>
      )}
      <form method="get" action="/admin/audit" className={cx(card, "mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto] lg:items-end")}>
        {actor && <input type="hidden" name="actor" value={actor} />}
        <div>
          <label htmlFor="aact" className={labelCls}>
            סוג פעולה
          </label>
          <select id="aact" name="action" defaultValue={action ?? ""} className={input}>
            <option value="">הכול</option>
            {Object.entries(AUDIT_ACTION_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="atype" className={labelCls}>
            יעד
          </label>
          <select id="atype" name="target_type" defaultValue={targetType ?? ""} className={input}>
            <option value="">הכול</option>
            {Object.entries(TARGETS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="afrom" className={labelCls}>
            מתאריך
          </label>
          <input id="afrom" name="from" type="date" defaultValue={from ?? ""} dir="ltr" className={cx(input, "text-left [color-scheme:dark]")} />
        </div>
        <div>
          <label htmlFor="ato" className={labelCls}>
            עד תאריך
          </label>
          <input id="ato" name="to" type="date" defaultValue={to ?? ""} dir="ltr" className={cx(input, "text-left [color-scheme:dark]")} />
        </div>
        {targetId && <input type="hidden" name="target_id" value={targetId} />}
        <div className="flex gap-2">
          <button type="submit" className={btn.secondary}>
            סינון
          </button>
          {filtered && (
            <Link href="/admin/audit" className={btn.ghost}>
              ניקוי
            </Link>
          )}
        </div>
      </form>
      {(actor || targetId) && (
        <p className="mb-3 text-[13px] text-a-fg2">
          {actor && (
            <>
              מבצע הפעולה: <Ltr className="font-mono">{actor.slice(-8)}</Ltr>{" "}
            </>
          )}
          {targetId && (
            <>
              יעד: <Ltr className="font-mono">{targetId.slice(0, 36)}</Ltr>
            </>
          )}
        </p>
      )}

      <section aria-label="רשומות" className={cx(card, "p-0 sm:p-0")}>
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState title={filtered ? "אין רשומות שתואמות את הסינון." : "עוד לא נרשמו פעולות."} />
          </div>
        ) : (
          <ul className="divide-y divide-a-line">
            {rows.map((r) => (
              <li key={r.id}>
                <details className="group">
                  <summary className="flex cursor-pointer items-start justify-between gap-3 px-4 py-3 hover:bg-a-raised/50 sm:px-6">
                    <AuditLine row={r} />
                    <span aria-hidden className="mt-1 text-a-fg3 transition-transform group-open:rotate-90">
                      ‹
                    </span>
                  </summary>
                  <div className="space-y-3 border-t border-a-line bg-[#111114] px-4 py-4 sm:px-6">
                    <JsonDiff before={r.before} after={r.after} />
                    <p className="text-[12px] text-a-fg3">
                      {r.ip && (
                        <>
                          IP <Ltr className="font-mono">{r.ip}</Ltr> ·{" "}
                        </>
                      )}
                      {r.actor_id && (
                        <Link href={hrefWith("/admin/audit", { actor: r.actor_id })} className="underline underline-offset-4">
                          כל הפעולות של מבצע הפעולה
                        </Link>
                      )}
                      {r.user_agent && (
                        <span className="mt-1 block truncate" dir="ltr">
                          {r.user_agent}
                        </span>
                      )}
                    </p>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Pagination prevHref={prevHref} nextHref={nextHref} label="דפדוף ביומן" />
    </>
  );
}
