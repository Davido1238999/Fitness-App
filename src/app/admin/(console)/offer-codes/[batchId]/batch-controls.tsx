"use client";

import { useRouter } from "next/navigation";
import { CopyButton, downloadText } from "../../../_ui/client-bits";
import { ActionDialog } from "../../../_ui/dialog";
import { Field, TextArea } from "../../../_ui/forms";
import { useToast } from "../../../_ui/toast";
import { Callout } from "../../../_ui/ui";
import { UserPicker } from "../../../_ui/user-picker";
import { addCodes, archiveBatch, assignFromBatch, exportCodes, redownloadExported, revealCode, voidRemaining } from "../actions";

export function AssignButton({ batchId, isFree, disabled }: { batchId: string; isFree: boolean; disabled?: boolean }) {
  return (
    <ActionDialog
      trigger="הקצאה למשתמש"
      triggerVariant="primary"
      title={isFree ? "מתן חשבון חינם" : "הקצאת קוד למשתמש"}
      description="הקוד יוצג למשתמש באפליקציה עם כפתור מימוש."
      action={assignFromBatch}
      submitLabel="הקצאה"
      hidden={{ batchId }}
      disabled={disabled}
    >
      <UserPicker name="userId" label="משתמש" />
      <TextArea name="note" label="הערה פנימית" optional maxLength={300} />
    </ActionDialog>
  );
}

export function ExportButton({ batchId, available }: { batchId: string; available: number }) {
  const toast = useToast();
  return (
    <ActionDialog<{ filename: string; csv: string; count: number }>
      trigger="ייצוא קודים זמינים"
      title="ייצוא קודים זמינים"
      description="הקודים שמיוצאים מסומנים כ'יוצאו' ולא יוקצו יותר דרך המערכת. מתאים לחלוקה ידנית (למשל באירוע). הפעולה נרשמת ביומן. אם הקובץ לא ירד, אפשר להוריד שוב את כל הקודים שיוצאו בכפתור 'הורדה חוזרת'."
      action={exportCodes}
      submitLabel="ייצוא והורדה"
      toastOnSuccess={false}
      hidden={{ batchId }}
      disabled={available === 0}
      onDone={(s) => {
        if (!s.ok || !s.data) return;
        downloadText(s.data.filename, s.data.csv);
        toast(`יוצאו ${s.data.count} קודים. הקובץ ירד למחשב.`, "ok");
      }}
    >
      <Field name="count" label={`כמה קודים (זמינים: ${available})`} type="number" min={1} max={Math.min(available, 10000)} defaultValue={Math.min(available, 10)} required ltr />
    </ActionDialog>
  );
}

export function RedownloadButton({ batchId, exported }: { batchId: string; exported: number }) {
  const toast = useToast();
  return (
    <ActionDialog<{ filename: string; csv: string; count: number }>
      trigger="הורדה חוזרת"
      triggerVariant="ghost"
      title="הורדה חוזרת של קודים שיוצאו"
      description={`קובץ עם כל ${exported} הקודים שסומנו כ'יוצאו' באצווה הזו, כולל קודים שהוצגו כאן באופן ידני. הפעולה נרשמת ביומן.`}
      action={redownloadExported}
      submitLabel="הורדה"
      toastOnSuccess={false}
      hidden={{ batchId }}
      onDone={(s) => {
        if (!s.ok || !s.data) return;
        downloadText(s.data.filename, s.data.csv);
        toast(`הקובץ ירד למחשב (${s.data.count} קודים).`, "ok");
      }}
    />
  );
}

export function AddCodesButton({ batchId }: { batchId: string }) {
  const toast = useToast();
  return (
    <ActionDialog<{ inserted: number; duplicates: number }>
      trigger="הוספת קודים"
      title="הוספת קודים לאצווה"
      description="קובץ CSV נוסף מאותה הצעה ב-App Store Connect."
      action={addCodes}
      submitLabel="הוספה"
      toastOnSuccess={false}
      hidden={{ batchId }}
      onDone={(s) => {
        if (s.ok && s.data) toast(`נוספו ${s.data.inserted} קודים${s.data.duplicates ? ` (${s.data.duplicates} כבר היו במערכת)` : ""}.`, "ok");
      }}
    >
      <Field name="file" label="קובץ קודים" type="file" accept=".csv,.txt,text/csv,text/plain" required />
    </ActionDialog>
  );
}

export function VoidButton({ batchId, available }: { batchId: string; available: number }) {
  return (
    <ActionDialog<{ count: number }>
      trigger="ביטול הקודים שנותרו"
      triggerVariant="danger"
      title="ביטול הקודים שנותרו"
      description={`${available} הקודים הזמינים יסומנו כמבוטלים ולא יוקצו יותר. קודים שכבר הוקצו או מומשו לא מושפעים. כדאי לבטל גם ב-App Store Connect.`}
      action={voidRemaining}
      submitLabel="ביטול הקודים"
      submitVariant="danger"
      hidden={{ batchId }}
      disabled={available === 0}
      successMessage="הקודים בוטלו."
    >
      <TextArea name="reason" label="סיבה" required minLength={3} maxLength={1000} />
    </ActionDialog>
  );
}

export function ArchiveBatchButton({ batchId, label }: { batchId: string; label: string }) {
  const router = useRouter();
  return (
    <ActionDialog
      trigger="העברה לארכיון"
      triggerVariant="ghost"
      title="העברת אצווה לארכיון"
      description={`"${label}" לא תופיע יותר בבחירת אצוות. הקצאות קיימות נשארות.`}
      action={archiveBatch}
      submitLabel="העברה לארכיון"
      submitVariant="danger"
      hidden={{ batchId }}
      successMessage="האצווה הועברה לארכיון."
      onDone={(s) => {
        if (s.ok) router.push("/admin/offer-codes");
      }}
    />
  );
}

export function RevealCodeButton({ codeId, masked }: { codeId: string; masked: string }) {
  return (
    <ActionDialog<{ code: string }>
      trigger="הצגת הקוד"
      triggerSmall
      triggerVariant="ghost"
      title="הצגת הקוד"
      description="הפעולה נרשמת ביומן. קוד זמין שמוצג כאן מסומן כ'יוצא' ולא יוקצה יותר למשתמשים דרך המערכת."
      action={revealCode}
      submitLabel="הצגה"
      keepOpen
      hidden={{ codeId }}
    >
      {(state) =>
        state.ok && state.data ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-a-line bg-a-raised px-4 py-3">
            <code dir="ltr" className="font-mono text-[18px] tracking-widest">
              {state.data.code}
            </code>
            <CopyButton value={state.data.code} />
          </div>
        ) : (
          <Callout>
            קוד: <span dir="ltr" className="font-mono">{masked}</span>
          </Callout>
        )
      }
    </ActionDialog>
  );
}
