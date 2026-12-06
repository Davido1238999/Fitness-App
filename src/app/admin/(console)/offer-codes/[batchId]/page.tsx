import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadOfferBatch, loadShell } from "@/lib/admin/data";
import { ASSIGNMENT_STATUS_LABELS, CODE_STATUS_LABELS, formatDate, formatDateTime, formatNumber, PRODUCT_LABELS } from "@/lib/admin/format";
import { can } from "@/lib/admin/permissions";
import type { CodeStatus } from "@/lib/admin/repo/types";
import { RevokeAssignmentButton } from "../../users/[id]/user-controls";
import { StackBar } from "../../../_ui/charts";
import { hrefWith, one, UUID_RE, type SP, requestTime } from "../../../_ui/params";
import { td, th } from "../../../_ui/styles";
import { Badge, Card, Chips, DescList, EmptyState, Ltr, PageHeader, PageSkeleton, TableWrap, cx } from "../../../_ui/ui";
import { CODE_COLORS } from "../colors";
import { AddCodesButton, ArchiveBatchButton, AssignButton, ExportButton, RedownloadButton, RevealCodeButton, VoidButton } from "./batch-controls";

export const metadata: Metadata = { title: "אצוות קודים" };

export default function BatchPage({ params, searchParams }: { params: Promise<{ batchId: string }>; searchParams: Promise<SP> }) {
  return (
    <Suspense fallback={<PageSkeleton title="אצוות קודים" />}>
      <Batch params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const STATUSES: CodeStatus[] = ["available", "assigned", "exported", "redeemed", "void"];
const BENEFIT: Record<string, string> = { free: "חינם", pay_as_you_go: "הנחה (תשלום מופחת)", pay_up_front: "הנחה (תשלום מראש)" };

async function Batch({ params, searchParams }: { params: Promise<{ batchId: string }>; searchParams: Promise<SP> }) {
  const { batchId } = await params;
  if (!UUID_RE.test(batchId)) notFound();
  const statusRaw = one(await searchParams, "status");
  const status = STATUSES.includes(statusRaw as CodeStatus) ? (statusRaw as CodeStatus) : null;
  const [b, { admin }] = await Promise.all([loadOfferBatch(batchId, status), loadShell()]);
  const now = await requestTime();
  // Totals come from the database for the whole batch; b.codes is only the page shown below.
  const counts = b.counts;
  const expired = Boolean(b.codes_expire_at && Date.parse(b.codes_expire_at) <= now);
  const open = !b.archived_at && !expired;
  const manage = can(admin.role, "codes.manage") && !b.archived_at;
  const assign = can(admin.role, "codes.assign") && open;
  const reveal = can(admin.role, "codes.reveal");
  const codes = b.codes;
  const shown = status ? counts[status] : counts.total;

  return (
    <>
      <PageHeader
        back={{ href: "/admin/offer-codes", label: "קודי הטבה" }}
        title={b.label}
        description={b.description ?? undefined}
        actions={
          <>
            {assign && <AssignButton batchId={b.id} isFree={b.is_free} disabled={b.kind === "one_time" && counts.available === 0} />}
            {manage && b.kind === "one_time" && <ExportButton batchId={b.id} available={counts.available} />}
            {manage && counts.exported > 0 && <RedownloadButton batchId={b.id} exported={counts.exported} />}
            {manage && b.kind === "one_time" && <AddCodesButton batchId={b.id} />}
            {manage && <VoidButton batchId={b.id} available={counts.available} />}
            {manage && <ArchiveBatchButton batchId={b.id} label={b.label} />}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {b.is_free ? <Badge tone="info">חשבון חינם</Badge> : <Badge>הנחה</Badge>}
        {b.archived_at && <Badge>בארכיון</Badge>}
        {expired && <Badge tone="danger">פג תוקף</Badge>}
        {b.environment === "Sandbox" && <Badge>Sandbox</Badge>}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="פרטים">
          <DescList
            items={[
              ["הצעה ב-App Store Connect", <Ltr key="r" className="font-mono">{b.offer_reference}</Ltr>],
              ["מוצר", PRODUCT_LABELS[b.product_id] ?? b.product_id],
              ["סוג הטבה", `${BENEFIT[b.benefit] ?? b.benefit}${b.offer_period ? ` · ${b.offer_period}` : ""}`],
              ["סוג קודים", b.kind === "one_time" ? "חד-פעמיים" : "קוד קבוע"],
              ["תוקף", b.codes_expire_at ? formatDate(b.codes_expire_at) : "ללא"],
              ["יובא", formatDateTime(b.created_at)],
            ]}
          />
        </Card>
        <Card title="מלאי">
          <StackBar label="מלאי" parts={STATUSES.map((s) => ({ n: counts[s], color: CODE_COLORS[s], label: CODE_STATUS_LABELS[s] }))} />
          <dl className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-5">
            {STATUSES.map((s) => (
              <div key={s}>
                <dt className="flex items-center gap-1.5 text-[12.5px] text-a-fg3">
                  <span aria-hidden className="size-2 rounded-full" style={{ background: CODE_COLORS[s] }} />
                  {CODE_STATUS_LABELS[s]}
                </dt>
                <dd className="num mt-1 text-[26px]">{formatNumber(counts[s])}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      <Card title="הקצאות" className="mt-4">
        {b.assignments.length === 0 ? (
          <EmptyState title="עוד לא הוקצו קודים מהאצווה." />
        ) : (
          <TableWrap label="הקצאות">
            <thead className="border-b border-a-line">
              <tr>
                <th scope="col" className={th}>משתמש</th>
                <th scope="col" className={th}>סטטוס</th>
                <th scope="col" className={th}>הוקצה</th>
                <th scope="col" className={th}>הערה</th>
                <th scope="col" className={th}><span className="sr-only">פעולות</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-a-line">
              {b.assignments.map((a) => (
                <tr key={a.id}>
                  <td className={td}>
                    {a.user_id ? (
                      <Link href={`/admin/users/${a.user_id}`} className="underline decoration-a-fg3 underline-offset-4 hover:decoration-crimson">
                        <Ltr>{a.email ?? a.user_id.slice(-8)}</Ltr>
                      </Link>
                    ) : (
                      <span className="text-a-fg3">חשבון שנמחק</span>
                    )}
                  </td>
                  <td className={td}>
                    <Badge tone={a.status === "redeemed" ? "ok" : a.status === "revoked" ? "neutral" : "info"}>{ASSIGNMENT_STATUS_LABELS[a.status]}</Badge>
                  </td>
                  <td className={cx(td, "whitespace-nowrap text-a-fg2")}>{formatDate(a.assigned_at)}</td>
                  <td className={cx(td, "max-w-[240px] truncate text-a-fg2")}>{a.note ?? "—"}</td>
                  <td className={cx(td, "text-end")}>
                    {can(admin.role, "codes.assign") && (a.status === "assigned" || a.status === "revealed") && <RevokeAssignmentButton id={a.id} label={b.label} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>

      <Card title="קודים" className="mt-4" description="הקודים מוצגים מוסתרים. הצגת קוד מלא נרשמת ביומן.">
        <div className="mb-4">
          <Chips
            label="סטטוס"
            items={[
              { label: `הכול (${counts.total})`, href: hrefWith(`/admin/offer-codes/${b.id}`, {}), active: !status },
              ...STATUSES.map((s) => ({ label: `${CODE_STATUS_LABELS[s]} (${counts[s]})`, href: hrefWith(`/admin/offer-codes/${b.id}`, { status: s }), active: status === s })),
            ]}
          />
        </div>
        {codes.length === 0 ? (
          <EmptyState title="אין קודים בסטטוס הזה." />
        ) : (
          <>
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {codes.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 rounded-xl border border-a-line bg-a-raised px-3 py-2">
                  <span>
                    <Ltr className="font-mono text-[14px] tracking-wider">{c.code_masked}</Ltr>
                    <span className="ms-2 text-[12px] text-a-fg3">{CODE_STATUS_LABELS[c.status]}</span>
                  </span>
                  {reveal && <RevealCodeButton codeId={c.id} masked={c.code_masked} />}
                </li>
              ))}
            </ul>
            {shown > codes.length && <p className="mt-3 text-[12.5px] text-a-fg3">מוצגים {codes.length} מתוך {shown}.</p>}
          </>
        )}
      </Card>
    </>
  );
}
