import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { loadUsers } from "@/lib/admin/data";
import { formatDate, formatNumber, formatRelative } from "@/lib/admin/format";
import type { AccountState, UserRow } from "@/lib/admin/repo/types";
import { DATE_RE, hrefWith, one, UUID_RE, type SP } from "../../_ui/params";
import { endOfLocalDayIso, localToIso } from "../../_ui/time";
import { btn, card, input, label as labelCls, td, th } from "../../_ui/styles";
import { AccountBadge, Badge, Chips, EmptyState, Ltr, PageHeader, PageSkeleton, Pagination, SubBadge, cx } from "../../_ui/ui";

export const metadata: Metadata = { title: "משתמשים" };

export default function UsersPage({ searchParams }: { searchParams: Promise<SP> }) {
  return (
    <Suspense fallback={<PageSkeleton title="משתמשים" />}>
      <Users searchParams={searchParams} />
    </Suspense>
  );
}

type Cursor = { created_at: string; id: string };
const enc = (c: Cursor) => Buffer.from(`${c.created_at}|${c.id}`).toString("base64url");
function dec(s: string | null): Cursor | null {
  if (!s) return null;
  try {
    const [created_at, id] = Buffer.from(s, "base64url").toString("utf8").split("|");
    return UUID_RE.test(id ?? "") && !Number.isNaN(Date.parse(created_at ?? "")) ? { created_at, id } : null;
  } catch {
    return null;
  }
}

async function Users({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const q = one(sp, "q");
  const stateRaw = one(sp, "state");
  const state = (["active", "suspended", "blocked"] as const).includes(stateRaw as AccountState) ? (stateRaw as AccountState) : null;
  const pro = one(sp, "pro") === "1" ? true : one(sp, "pro") === "0" ? false : null;
  const trial = one(sp, "trial") === "1" ? true : null;
  const from = DATE_RE.test(one(sp, "from") ?? "") ? one(sp, "from") : null;
  const to = DATE_RE.test(one(sp, "to") ?? "") ? one(sp, "to") : null;
  const c = one(sp, "c");
  const cursor = dec(c);
  const trail = (one(sp, "p") ?? "").split(".").filter((x) => dec(x) || x === "0");

  const ban = one(sp, "ban") === "problem" ? ("problem" as const) : null;

  // The date filter is in Israel days: [start of `from`, start of the day after `to`).
  const page = await loadUsers({ q, state, pro, trial, from: from ? localToIso(from) : null, to: to ? endOfLocalDayIso(to) : null, banSync: ban, cursor, limit: 50 });

  const base = { q, state, pro: pro === null ? null : pro ? "1" : "0", trial: trial ? "1" : null, from, to, ban };
  const filterHref = (changes: Record<string, string | null>) => hrefWith("/admin/users", base, changes);
  const nextHref = page.next ? hrefWith("/admin/users", base, { c: enc(page.next), p: [...trail, cursor ? c : "0"].join(".") }) : null;
  const prevTrail = trail.slice(0, -1);
  const prevCursor = trail.at(-1);
  const prevHref = cursor ? hrefWith("/admin/users", base, { c: prevCursor && prevCursor !== "0" ? prevCursor : null, p: prevTrail.length ? prevTrail.join(".") : null }) : null;
  const filtered = Boolean(q || state || pro !== null || trial || from || to || ban);

  return (
    <>
      <PageHeader title="משתמשים" description="חיפוש, סינון ומעבר לפרטי משתמש. כל שורה פותחת את דף המשתמש." />

      <section aria-label="סינון" className={cx(card, "mb-4 space-y-4")}>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <Chips
            label="סטטוס"
            items={[
              { label: "הכול", href: filterHref({ state: null }), active: !state },
              { label: "פעיל", href: filterHref({ state: "active" }), active: state === "active" },
              { label: "מושעה", href: filterHref({ state: "suspended" }), active: state === "suspended" },
              { label: "חסום", href: filterHref({ state: "blocked" }), active: state === "blocked" },
              ...(ban ? [{ label: "סנכרון חסימה לא הושלם", href: filterHref({ ban: null }), active: true }] : []),
            ]}
          />
          <Chips
            label="מנוי"
            items={[
              { label: "הכול", href: filterHref({ pro: null }), active: pro === null },
              { label: "Pro", href: filterHref({ pro: "1" }), active: pro === true },
              { label: "ללא", href: filterHref({ pro: "0" }), active: pro === false },
            ]}
          />
          <Chips label="ניסיון" items={[{ label: "בתקופת ניסיון", href: filterHref({ trial: trial ? null : "1" }), active: Boolean(trial) }]} />
        </div>
        <form action="/admin/users" method="get" className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
          {state && <input type="hidden" name="state" value={state} />}
          {pro !== null && <input type="hidden" name="pro" value={pro ? "1" : "0"} />}
          {trial && <input type="hidden" name="trial" value="1" />}
          <div>
            <label htmlFor="uq" className={labelCls}>
              חיפוש
            </label>
            <input id="uq" name="q" type="search" defaultValue={q ?? ""} placeholder="אימייל, שם, מזהה או מזהה עסקה" className={input} />
          </div>
          <div>
            <label htmlFor="ufrom" className={labelCls}>
              נרשמו מ-
            </label>
            <input id="ufrom" name="from" type="date" defaultValue={from ?? ""} dir="ltr" className={cx(input, "text-left [color-scheme:dark]")} />
          </div>
          <div>
            <label htmlFor="uto" className={labelCls}>
              עד
            </label>
            <input id="uto" name="to" type="date" defaultValue={to ?? ""} dir="ltr" className={cx(input, "text-left [color-scheme:dark]")} />
          </div>
          <div className="flex gap-2">
            <button type="submit" className={btn.primary}>
              סינון
            </button>
            {filtered && (
              <Link href="/admin/users" className={btn.ghost}>
                ניקוי
              </Link>
            )}
          </div>
        </form>
      </section>

      <section aria-label="רשימת משתמשים" className={cx(card, "p-0 sm:p-0")}>
        {page.rows.length === 0 ? (
          <div className="p-5">
            <EmptyState title="לא נמצאו משתמשים שתואמים את החיפוש." />
          </div>
        ) : (
          <>
            <table className="hidden w-full border-collapse md:table">
              <caption className="sr-only">משתמשים{cursor ? " (המשך)" : ""}</caption>
              <thead className="border-b border-a-line">
                <tr>
                  <th scope="col" className={th}>
                    משתמש
                  </th>
                  <th scope="col" className={th}>
                    הרשמה
                  </th>
                  <th scope="col" className={th}>
                    כניסה אחרונה
                  </th>
                  <th scope="col" className={th}>
                    מנוי
                  </th>
                  <th scope="col" className={th}>
                    סטטוס
                  </th>
                  <th scope="col" className={cx(th, "text-end")}>
                    AI ב-7 ימים
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-a-line">
                {page.rows.map((u) => (
                  <Row key={u.id} u={u} />
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-a-line md:hidden">
              {page.rows.map((u) => (
                <li key={u.id}>
                  <Link href={`/admin/users/${u.id}`} className="block px-4 py-3.5 hover:bg-a-raised/60">
                    <div className="flex items-start justify-between gap-3">
                      <Who u={u} />
                      <AccountBadge state={u.state} until={u.suspended_until} />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px] text-a-fg3">
                      <SubBadge isPro={u.is_pro} inTrial={u.in_trial} productId={u.product_id} />
                      <span>הרשמה: {formatDate(u.created_at)}</span>
                      <span>· AI {formatNumber(u.ai_7d)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <Pagination prevHref={prevHref} nextHref={nextHref} label="דפדוף ברשימת המשתמשים" />
    </>
  );
}

function Who({ u }: { u: UserRow }) {
  return (
    <span className="block min-w-0">
      <span className="flex items-center gap-2">
        <span className="truncate font-medium">{u.display_name || "ללא שם"}</span>
        {u.is_admin && <Badge tone="solid">הרשאת ניהול</Badge>}
      </span>
      <Ltr className="block truncate text-[13px] text-a-fg2">{u.email ?? u.id}</Ltr>
    </span>
  );
}

function Row({ u }: { u: UserRow }) {
  return (
    <tr className="relative transition-colors hover:bg-a-raised/60 [&:has(a:focus-visible)]:bg-a-raised/60">
      <td className={td}>
        <Link href={`/admin/users/${u.id}`} className="outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-crimson">
          <Who u={u} />
        </Link>
      </td>
      <td className={cx(td, "text-a-fg2")}>{formatDate(u.created_at)}</td>
      <td className={cx(td, "text-a-fg2")}>{u.last_sign_in_at ? formatRelative(u.last_sign_in_at) : "—"}</td>
      <td className={td}>
        <SubBadge isPro={u.is_pro} inTrial={u.in_trial} productId={u.product_id} />
      </td>
      <td className={td}>
        <AccountBadge state={u.state} until={u.suspended_until} />
      </td>
      <td className={cx(td, "num text-end text-[18px]")}>{formatNumber(u.ai_7d)}</td>
    </tr>
  );
}
