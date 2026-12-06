"use server";

import { run, type ActionState } from "@/lib/admin/action";
import { toCsv } from "@/lib/admin/csv";
import { getRepo } from "@/lib/admin/repo";
import { ExportAudit } from "@/lib/admin/schemas";

/** Audit log export (up to 10,000 rows) as CSV for the browser to download. */
export async function exportAuditCsv(_prev: ActionState, fd: FormData): Promise<ActionState<{ filename: string; csv: string; count: number }>> {
  return run(
    "audit.view",
    ExportAudit,
    fd,
    async (admin, i) => {
      const repo = await getRepo();
      const rows = [];
      let cursor: number | null = null;
      while (rows.length < 10_000) {
        const page = await repo.auditList(admin, { from: i.from, to: i.to }, cursor, 200);
        rows.push(...page);
        if (page.length < 200) break;
        cursor = page[page.length - 1].id;
      }
      const csv = toCsv([
        ["id", "at", "actor_email", "actor_role", "action", "target_type", "target_id", "reason", "ip", "before", "after"],
        ...rows.slice(0, 10_000).map((r) => [r.id, r.at, r.actor_email, r.actor_role, r.action, r.target_type, r.target_id, r.reason, r.ip ?? "", r.before, r.after]),
      ]);
      return { filename: `fitflow-audit-${i.from.slice(0, 10)}-${i.to.slice(0, 10)}.csv`, csv, count: Math.min(rows.length, 10_000) };
    },
    { noRefresh: true, limits: [{ bucket: "audit-export", max: 10, windowSec: 3600 }] },
  );
}
