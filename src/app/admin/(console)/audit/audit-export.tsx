"use client";

import { downloadText } from "../../_ui/client-bits";
import { ActionDialog } from "../../_ui/dialog";
import { DateTimeField } from "../../_ui/forms";
import { useToast } from "../../_ui/toast";
import { exportAuditCsv } from "./actions";

export function AuditExport({ defaultFrom, defaultTo }: { defaultFrom: string; defaultTo: string }) {
  const toast = useToast();
  return (
    <ActionDialog<{ filename: string; csv: string; count: number }>
      trigger="ייצוא CSV"
      title="ייצוא יומן הפעולות"
      description="עד 10,000 שורות. הייצוא עצמו נרשם ביומן."
      action={exportAuditCsv}
      submitLabel="ייצוא והורדה"
      toastOnSuccess={false}
      onDone={(s) => {
        if (!s.ok || !s.data) return;
        downloadText(s.data.filename, s.data.csv);
        toast(`יוצאו ${s.data.count} שורות.`, "ok");
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <DateTimeField name="from" label="מתאריך" defaultIso={defaultFrom} />
        <DateTimeField name="to" label="עד תאריך" defaultIso={defaultTo} />
      </div>
    </ActionDialog>
  );
}
