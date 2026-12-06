import type { Metadata } from "next";
import { Suspense } from "react";
import { loadAdmins, loadShell } from "@/lib/admin/data";
import { formatDate, formatRelative } from "@/lib/admin/format";
import { ROLE_LABELS } from "@/lib/admin/permissions";
import { card, td, th } from "../../_ui/styles";
import { Badge, Callout, Ltr, PageHeader, PageSkeleton, cx } from "../../_ui/ui";
import { AddAdminButton, ChangeRoleButton, DisableAdminButton } from "./admin-forms";
import { requestTime } from "../../_ui/params";

export const metadata: Metadata = { title: "מנהלים" };

export default function AdminsPage() {
  return (
    <Suspense fallback={<PageSkeleton title="מנהלים" />}>
      <Admins />
    </Suspense>
  );
}

async function Admins() {
  const [rows, { admin: me }] = await Promise.all([loadAdmins(), loadShell()]);
  const active = rows.filter((r) => !r.disabled_at);
  const disabled = rows.filter((r) => r.disabled_at);
  const now = await requestTime();
  return (
    <>
      <PageHeader title="מנהלים" description="מי יכול להיכנס לניהול ומה מותר לכל תפקיד." actions={<AddAdminButton />} />
      <div className="mb-4">
        <Callout>חייב להישאר לפחות בעלים אחד. אי אפשר לשנות או להשבית את החשבון שלך מכאן.</Callout>
      </div>
      <section aria-label="מנהלים פעילים" className={cx(card, "p-0 sm:p-0")}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse">
            <thead className="border-b border-a-line">
              <tr>
                <th scope="col" className={th}>שם</th>
                <th scope="col" className={th}>אימייל</th>
                <th scope="col" className={th}>תפקיד</th>
                <th scope="col" className={th}>נוסף</th>
                <th scope="col" className={th}>כניסה אחרונה</th>
                <th scope="col" className={th}><span className="sr-only">פעולות</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-a-line">
              {active.map((a) => {
                const self = a.user_id === me.id;
                const name = a.display_name || a.email || a.user_id.slice(-8);
                return (
                  <tr key={a.user_id}>
                    <td className={cx(td, "font-medium")}>
                      {name}
                      {self && <span className="ms-2 text-[12px] text-a-fg3">(החשבון שלך)</span>}
                    </td>
                    <td className={cx(td, "text-a-fg2")}>
                      <Ltr>{a.email ?? "—"}</Ltr>
                    </td>
                    <td className={td}>
                      <Badge tone={a.role === "owner" ? "solid" : a.role === "admin" ? "info" : "neutral"}>{ROLE_LABELS[a.role]}</Badge>
                    </td>
                    <td className={cx(td, "text-a-fg2")}>{formatDate(a.created_at)}</td>
                    <td className={cx(td, "text-a-fg2")}>{a.last_sign_in_at ? formatRelative(a.last_sign_in_at, now) : "—"}</td>
                    <td className={cx(td, "text-end")}>
                      {!self && (
                        <span className="inline-flex gap-1">
                          <ChangeRoleButton userId={a.user_id} role={a.role} name={name} />
                          <DisableAdminButton userId={a.user_id} name={name} />
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      {disabled.length > 0 && (
        <section aria-labelledby="disabled-title" className={cx(card, "mt-4")}>
          <h2 id="disabled-title" className="mb-3 text-[16px] font-semibold">
            מנהלים שהושבתו
          </h2>
          <ul className="divide-y divide-a-line">
            {disabled.map((a) => (
              <li key={a.user_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[14px]">
                <span>
                  {a.display_name || "—"} · <Ltr className="text-a-fg2">{a.email}</Ltr>
                </span>
                <span className="flex items-center gap-2 text-[12.5px] text-a-fg3">
                  הושבת {formatDate(a.disabled_at)}
                  <ChangeRoleButton userId={a.user_id} role={a.role} name={a.display_name || a.email || ""} />
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[12.5px] text-a-fg3">שינוי תפקיד למנהל שהושבת מחזיר לו את הגישה.</p>
        </section>
      )}
    </>
  );
}
