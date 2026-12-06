"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { parseAppleCodes, type ParsedCodes } from "@/lib/admin/csv";
import { PRODUCT_LABELS } from "@/lib/admin/format";
import { PRO_MONTHLY, PRO_YEARLY } from "@/lib/settings-schema";
import { ActionForm, DateTimeField, Field, Select, SubmitButton, TextArea } from "../../../_ui/forms";
import { btn, card } from "../../../_ui/styles";
import { useToast } from "../../../_ui/toast";
import { Callout, cx } from "../../../_ui/ui";
import { importBatch } from "../actions";

const STEPS = ["פרטים", "קובץ", "ייבוא"] as const;

const REASONS: Record<string, string> = {
  empty: "לא נמצאו קודים בקובץ.",
  too_many: "יותר מ-50,000 קודים בקובץ אחד.",
  too_large: "הקובץ גדול מ-3MB.",
  too_many_invalid: "יותר מ-2% מהשורות לא תקינות.",
};

export function ImportForm() {
  const router = useRouter();
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [benefit, setBenefit] = useState<"free" | "pay_as_you_go" | "pay_up_front">("free");
  const [kind, setKind] = useState<"one_time" | "custom">("one_time");
  const [file, setFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedCodes | null>(null);
  const [drag, setDrag] = useState(false);
  const detailsRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function takeFile(f: File | null) {
    setFile(f);
    setParsed(null);
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) {
      setParsed({ ok: false, reason: "too_large", total: 0, invalid: 0, invalidLines: [] });
      return;
    }
    setParsed(parseAppleCodes(await f.text()));
  }

  function next() {
    if (step === 0) {
      const fields = Array.from(detailsRef.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input,select,textarea") ?? []);
      const bad = fields.find((el) => !el.checkValidity());
      if (bad) {
        bad.reportValidity();
        return;
      }
    }
    setStep((s) => Math.min(s + 1, 2));
  }

  const fileOk = Boolean(file && parsed?.ok && (kind === "one_time" || parsed.codes.length === 1));

  return (
    <ActionForm<{ batch_id: string; inserted: number; duplicates: number }>
      action={importBatch}
      toastOnSuccess={false}
      onDone={(s) => {
        if (!s.ok || !s.data) return;
        toast(`יובאו ${s.data.inserted} קודים${s.data.duplicates ? ` (${s.data.duplicates} כבר היו במערכת)` : ""}.`, "ok");
        router.push(`/admin/offer-codes/${s.data.batch_id}`);
      }}
      className={cx(card, "max-w-3xl")}
      aria-label="ייבוא אצוות קודים"
    >
      <ol className="mb-6 flex items-center gap-2" aria-label="שלבים">
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-2" aria-current={i === step ? "step" : undefined}>
            <span className={cx("grid size-7 place-items-center rounded-full text-[13px] font-semibold", i < step ? "bg-crimson-deep text-white" : i === step ? "bg-crimson text-white" : "bg-a-raised text-a-fg3")}>
              {i < step ? "✓" : i + 1}
            </span>
            <span className={cx("text-[14px]", i === step ? "font-semibold" : "text-a-fg2")}>{s}</span>
            {i < STEPS.length - 1 && <span aria-hidden className="mx-1 h-px w-6 bg-a-line sm:w-10" />}
          </li>
        ))}
      </ol>

      <div ref={detailsRef} hidden={step !== 0} className="space-y-4">
        <Field name="label" label="שם האצווה" placeholder="3 חודשים חינם" required maxLength={60} hint="השם שיוצג למשתמש באפליקציה." />
        <Field name="offerReference" label="שם ההפניה של ההצעה ב-App Store Connect" required maxLength={64} ltr hint="Offer Reference Name, בדיוק כמו ב-App Store Connect." />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select name="productId" label="מוצר" options={[PRO_MONTHLY, PRO_YEARLY].map((p) => ({ value: p, label: PRODUCT_LABELS[p] }))} />
          <Select
            name="benefit"
            label="סוג הטבה"
            value={benefit}
            onChange={(e) => setBenefit(e.target.value as typeof benefit)}
            options={[
              { value: "free", label: "חינם" },
              { value: "pay_as_you_go", label: "הנחה (תשלום מופחת כל תקופה)" },
              { value: "pay_up_front", label: "הנחה (תשלום אחד מראש)" },
            ]}
          />
          <Select
            name="kind"
            label="סוג קודים"
            value={kind}
            onChange={(e) => setKind(e.target.value as typeof kind)}
            options={[
              { value: "one_time", label: "חד-פעמיים (קוד לכל משתמש)" },
              { value: "custom", label: "קוד קבוע (אותו קוד לכולם)" },
            ]}
          />
          <Field name="offerPeriod" label="משך ההטבה" placeholder="P3M" pattern="P\d+[DWMY]" optional ltr hint="P1M = חודש, P3M = 3 חודשים, P1Y = שנה." />
          <Select
            name="environment"
            label="סביבה"
            options={[
              { value: "Production", label: "ייצור" },
              { value: "Sandbox", label: "Sandbox (בדיקות)" },
            ]}
          />
          <DateTimeField name="codesExpireAt" label="תוקף הקודים" optional hint="כמו ב-App Store Connect. שעון ישראל." />
        </div>
        <TextArea name="description" label="תיאור" optional maxLength={300} hint="מוצג למשתמש מתחת לשם." />
      </div>

      <div hidden={step !== 1} className="space-y-4">
        <label
          htmlFor="codes-file"
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            const f = e.dataTransfer.files[0];
            if (f && fileRef.current) {
              const dt = new DataTransfer();
              dt.items.add(f);
              fileRef.current.files = dt.files;
              void takeFile(f);
            }
          }}
          className={cx(
            "flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-crimson",
            drag ? "border-crimson bg-crimson/10" : "border-a-line bg-a-raised/50 hover:border-[#3a3a44]",
          )}
        >
          <svg viewBox="0 0 24 24" className="mb-3 size-8 text-a-fg3" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="text-[15px] font-medium">גרירת קובץ ה-CSV מ-App Store Connect לכאן</span>
          <span className="mt-1 text-[13px] text-a-fg2">או לחיצה לבחירת קובץ (csv או txt, עד 3MB)</span>
          {file && (
            <span dir="ltr" className="mt-3 rounded-full bg-a-card px-3 py-1 font-mono text-[12.5px]">
              {file.name}
            </span>
          )}
          <input
            ref={fileRef}
            id="codes-file"
            name="file"
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            className="sr-only"
            onChange={(e) => void takeFile(e.target.files?.[0] ?? null)}
          />
        </label>
        <div aria-live="polite">
          {parsed &&
            (parsed.ok ? (
              <Callout tone={kind === "custom" && parsed.codes.length !== 1 ? "danger" : "neutral"} title={`נמצאו ${parsed.codes.length} קודים, ${parsed.invalid} שגויים, ${parsed.duplicates} כפולים`}>
                {kind === "custom" && parsed.codes.length !== 1
                  ? "בקוד קבוע צריך בדיוק קוד אחד בקובץ."
                  : parsed.invalid > 0
                    ? `שורות שגויות שידולגו: ${parsed.invalidLines.join(", ")}`
                    : "הקובץ תקין."}
              </Callout>
            ) : (
              <Callout tone="danger" title={REASONS[parsed.reason] ?? "הקובץ לא תקין."}>
                {parsed.invalidLines.length > 0 && `שורות: ${parsed.invalidLines.join(", ")}`}
              </Callout>
            ))}
        </div>
      </div>

      <div hidden={step !== 2} className="space-y-3 text-[14.5px] leading-7">
        <p>
          {parsed?.ok ? `ייובאו ${parsed.codes.length} קודים` : "אין קודים לייבוא"} {benefit === "free" ? "כאצוות קודי חינם" : "כאצוות קודי הנחה"}.
        </p>
        <p className="text-a-fg2">אחרי הייבוא אפשר להקצות קודים למשתמשים, והם יראו אותם באפליקציה עם כפתור מימוש.</p>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-a-line pt-5">
        <button type="button" className={btn.ghost} disabled={step === 0} onClick={() => setStep((s) => Math.max(s - 1, 0))}>
          הקודם
        </button>
        {step < 2 ? (
          <button type="button" className={btn.primary} onClick={next} disabled={step === 1 && !fileOk}>
            המשך
          </button>
        ) : (
          <SubmitButton disabled={!fileOk} pendingLabel="מייבאים…">
            ייבוא
          </SubmitButton>
        )}
      </div>
    </ActionForm>
  );
}
