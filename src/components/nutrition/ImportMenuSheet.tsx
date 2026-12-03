"use client";

import { FileText, ImageIcon, Plus, Trash2, Type } from "lucide-react";
import { useRef, useState } from "react";
import { createNutritionPlan } from "@/lib/actions";
import { importMenu } from "@/lib/importer";
import { SOURCE_LABEL, isEstimate, sumMacros } from "@/lib/nutrition";
import type { DraftFood, DraftMeal } from "@/lib/parsers";
import type { PlanSource } from "@/lib/types";
import { Badge, Button, Field, Sheet, TextArea } from "../ui";
import { MacroLine } from "./FoodPicker";

type Mode = "choose" | "text" | "review";

export function ImportMenuSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>("choose");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [drafts, setDrafts] = useState<DraftMeal[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [warning, setWarning] = useState("");
  const [source, setSource] = useState<PlanSource>("text");
  const [name, setName] = useState("התפריט שלי");
  const fileRef = useRef<HTMLInputElement>(null);

  const reset = () => { setMode("choose"); setText(""); setErr(""); setDrafts([]); setNotes([]); setWarning(""); setBusy(false); };
  const close = () => { reset(); onClose(); };

  async function run(input: { text?: string; file?: File }, src: PlanSource) {
    setBusy(true);
    setErr("");
    try {
      const r = await importMenu(input);
      if (!r.drafts.length) throw new Error("לא זוהו ארוחות. נסה להוסיף כותרות כמו \"ארוחת בוקר\" לפני כל ארוחה.");
      setDrafts(r.drafts);
      setNotes(r.notes);
      setWarning(r.warning ?? "");
      setSource(r.via === "ai" ? (src === "text" ? "ai" : src) : src);
      setMode("review");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "הייבוא נכשל");
    } finally {
      setBusy(false);
    }
  }

  const setMeal = (i: number, m: Partial<DraftMeal>) => setDrafts(drafts.map((d, j) => (j === i ? { ...d, ...m } : d)));
  const setItem = (i: number, k: number, f: Partial<DraftFood>) => setMeal(i, { items: drafts[i].items.map((x, j) => (j === k ? { ...x, ...f, ...(isMacroEdit(f) ? { source: "user" as const } : {}) } : x)) });
  const missing = drafts.flatMap((d) => d.items).filter((i) => i.source === "missing").length;

  return (
    <Sheet open={open} onClose={close} title="ייבוא תפריט" wide>
      {mode === "choose" ? (
        <div className="grid gap-2 pb-2">
          <Option icon={<Type size={20} />} title="הדבקת טקסט" text="מעתיקים את התפריט מהודעה, מסמך או מייל" onClick={() => setMode("text")} />
          <Option icon={<FileText size={20} />} title="קובץ PDF" text="תפריט מדיאטנית או מסמך שמור" onClick={() => { fileRef.current!.accept = "application/pdf"; fileRef.current!.click(); }} />
          <Option icon={<ImageIcon size={20} />} title="תמונה" text="צילום מסך או צילום של דף (דורש AI)" onClick={() => { fileRef.current!.accept = "image/*"; fileRef.current!.click(); }} />
          <input
            ref={fileRef}
            type="file"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void run({ file: f }, f.type === "application/pdf" ? "pdf" : "image");
            }}
          />
          {busy ? <p className="py-3 text-center text-sm text-fg2">קורא את הקובץ…</p> : null}
          {err ? <p className="text-sm text-danger">{err}</p> : null}
        </div>
      ) : mode === "text" ? (
        <div className="space-y-3 pb-2">
          <TextArea label="התפריט" rows={12} value={text} onChange={(e) => setText(e.target.value)} placeholder={"ארוחת בוקר 07:30\n2 ביצים\n2 פרוסות לחם מלא\n\nארוחת צהריים 13:00\n150 גרם חזה עוף\n100 גרם אורז"} />
          {err ? <p className="text-sm text-danger">{err}</p> : null}
          <div className="flex gap-2">
            <Button onClick={() => setMode("choose")}>חזרה</Button>
            <Button variant="primary" className="flex-1" loading={busy} disabled={!text.trim()} onClick={() => run({ text }, "text")}>פענח</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4 pb-2">
          <p className="text-sm text-fg2">בדוק ותקן לפני השמירה. שום דבר לא נשמר עד שתלחץ על שמירה.</p>
          {warning ? <p className="rounded-xl bg-carbs/10 p-3 text-sm text-carbs">{warning}</p> : null}
          {missing ? <p className="rounded-xl bg-danger/10 p-3 text-sm text-danger">ל-{missing} פריטים אין ערכים תזונתיים. אפשר להשלים אותם כאן או אחר כך.</p> : null}
          <Field label="שם התפריט" value={name} onChange={(e) => setName(e.target.value)} />
          {drafts.map((m, i) => (
            <div key={i} className="rounded-2xl bg-s2 p-3">
              <div className="flex gap-2">
                <input aria-label="שם הארוחה" value={m.name} onChange={(e) => setMeal(i, { name: e.target.value })} className="h-10 min-w-0 flex-1 rounded-lg bg-s3 px-3 font-semibold outline-none ring-lime/60 focus:ring-2" />
                <input aria-label="שעה" type="time" dir="ltr" value={m.time} onChange={(e) => setMeal(i, { time: e.target.value })} className="h-10 w-28 rounded-lg bg-s3 px-2 outline-none ring-lime/60 focus:ring-2" />
                <button aria-label="מחק ארוחה" className="grid size-10 place-items-center text-fg3 hover:text-danger" onClick={() => setDrafts(drafts.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
              </div>
              <ul className="mt-2 space-y-2">
                {m.items.map((it, k) => (
                  <li key={k} className="rounded-xl bg-s1 p-2.5">
                    <div className="flex items-center gap-2">
                      <input aria-label="שם המזון" value={it.name} onChange={(e) => setItem(i, k, { name: e.target.value })} className="h-9 min-w-0 flex-1 rounded-lg bg-s2 px-2 outline-none ring-lime/60 focus:ring-2" />
                      <input aria-label="כמות" type="number" step="any" value={it.quantity} onChange={(e) => setItem(i, k, { quantity: Number(e.target.value) })} className="h-9 w-16 rounded-lg bg-s2 px-2 text-center outline-none" />
                      <select aria-label="יחידה" value={it.unit} onChange={(e) => setItem(i, k, { unit: e.target.value })} className="h-9 rounded-lg bg-s2 px-1 text-sm outline-none">
                        {["g", "ml", "unit", "slice", "tbsp", "tsp", "cup"].map((u) => <option key={u} value={u}>{({ g: "גרם", ml: "מ״ל", unit: "יח׳", slice: "פרוסה", tbsp: "כף", tsp: "כפית", cup: "כוס" } as Record<string, string>)[u]}</option>)}
                      </select>
                      <button aria-label="מחק פריט" className="text-fg3 hover:text-danger" onClick={() => setMeal(i, { items: m.items.filter((_, j) => j !== k) })}><Trash2 size={15} /></button>
                    </div>
                    <div className="mt-2 grid grid-cols-4 gap-1.5">
                      {(["calories", "protein_g", "carbs_g", "fat_g"] as const).map((key) => (
                        <label key={key} className="text-[11px] text-fg3">
                          {({ calories: "קק״ל", protein_g: "חלבון", carbs_g: "פחמ׳", fat_g: "שומן" })[key]}
                          <input type="number" step="any" value={it[key]} onChange={(e) => setItem(i, k, { [key]: Number(e.target.value) })} className="mt-0.5 h-8 w-full rounded-md bg-s2 px-1.5 text-sm text-fg outline-none" />
                        </label>
                      ))}
                    </div>
                    <div className="mt-1.5"><Badge tone={it.source === "missing" ? "danger" : isEstimate(it.source) ? "warn" : "neutral"}>{SOURCE_LABEL[it.source]}</Badge></div>
                  </li>
                ))}
              </ul>
              <button className="mt-2 flex items-center gap-1 text-sm text-lime" onClick={() => setMeal(i, { items: [...m.items, { name: "", quantity: 1, unit: "unit", grams: null, calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, source: "missing" }] })}>
                <Plus size={14} /> פריט
              </button>
              <MacroLine m={sumMacros(m.items)} className="text-[13px]" />
            </div>
          ))}
          {notes.length ? (
            <div className="rounded-xl bg-s2 p-3 text-sm">
              <p className="font-semibold">הערות מהמקור</p>
              <ul className="mt-1 list-disc ps-5 text-fg2">{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
            </div>
          ) : null}
          <div className="rounded-2xl bg-s2 p-3">
            <p className="text-sm text-fg2">סה״כ יומי מתוכנן</p>
            <MacroLine m={sumMacros(drafts.flatMap((d) => d.items))} className="mt-1" />
          </div>
          <div className="flex gap-2">
            <Button onClick={reset}>ביטול</Button>
            <Button
              variant="primary"
              className="flex-1"
              loading={busy}
              disabled={!drafts.length || drafts.some((d) => !d.time || d.items.some((x) => !x.name.trim()))}
              onClick={async () => {
                setBusy(true);
                const plan = await createNutritionPlan(name.trim() || "התפריט שלי", drafts, source, text || null);
                setBusy(false);
                if (plan) close();
              }}
            >
              שמור כתפריט פעיל
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function isMacroEdit(f: Partial<DraftFood>) {
  return "calories" in f || "protein_g" in f || "carbs_g" in f || "fat_g" in f;
}

function Option({ icon, title, text, onClick }: { icon: React.ReactNode; title: string; text: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex items-center gap-4 rounded-2xl bg-s2 p-4 text-start transition hover:bg-s3">
      <span className="grid size-11 place-items-center rounded-full bg-s3 text-lime">{icon}</span>
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-fg2">{text}</span>
      </span>
    </button>
  );
}
