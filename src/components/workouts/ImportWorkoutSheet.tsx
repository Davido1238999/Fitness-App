"use client";

import { FileText, ImageIcon, Trash2, Type } from "lucide-react";
import { useRef, useState } from "react";
import { createWorkoutPlan } from "@/lib/actions";
import { allExercises } from "@/lib/analytics";
import { WEEKDAYS_HE } from "@/lib/dates";
import { importWorkout } from "@/lib/importer";
import type { DraftDay } from "@/lib/parsers";
import { useApp } from "@/lib/store";
import { Badge, Button, Field, Sheet, TextArea } from "../ui";

export function ImportWorkoutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useApp();
  const [mode, setMode] = useState<"choose" | "text" | "review">("choose");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [days, setDays] = useState<DraftDay[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [warning, setWarning] = useState("");
  const [name, setName] = useState("תוכנית האימונים שלי");
  const fileRef = useRef<HTMLInputElement>(null);
  function choose(kind: string) {
    if (kind === "text") return setMode("text");
    const input = fileRef.current;
    if (!input) return;
    input.accept = kind;
    input.click();
  }
  const lib = allExercises(s);

  const close = () => { setMode("choose"); setText(""); setErr(""); setDays([]); setNotes([]); setWarning(""); onClose(); };

  async function run(input: { text?: string; file?: File }) {
    setBusy(true);
    setErr("");
    try {
      const r = await importWorkout(input, lib);
      if (!r.drafts.length) throw new Error("לא זוהו אימונים. נסה כותרת לכל יום (למשל \"יום ראשון: חזה\") ושורה לכל תרגיל.");
      setDays(r.drafts);
      setNotes(r.notes);
      setWarning(r.warning ?? "");
      setMode("review");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "הייבוא נכשל");
    } finally {
      setBusy(false);
    }
  }
  const setDay = (i: number, p: Partial<DraftDay>) => setDays(days.map((d, j) => (j === i ? { ...d, ...p } : d)));
  const unmatched = days.flatMap((d) => d.exercises).filter((e) => !e.exercise_id).length;

  return (
    <Sheet open={open} onClose={close} title="ייבוא תוכנית אימונים" wide>
      {mode === "choose" ? (
        <div className="grid gap-2 pb-2">
          {[
            { icon: <Type size={20} />, t: "הדבקת טקסט", d: "מהודעה של המאמן או ממסמך", on: "text" },
            { icon: <FileText size={20} />, t: "קובץ PDF", d: "תוכנית שמורה", on: "application/pdf" },
            { icon: <ImageIcon size={20} />, t: "תמונה", d: "צילום של דף או מסך (דורש AI)", on: "image/*" },
          ].map((o) => (
            <button key={o.t} onClick={() => choose(o.on)} className="flex items-center gap-4 rounded-2xl bg-s2 p-4 text-start hover:bg-s3">
              <span className="grid size-11 place-items-center rounded-full bg-s3 text-lime">{o.icon}</span>
              <span><span className="block font-semibold">{o.t}</span><span className="block text-sm text-fg2">{o.d}</span></span>
            </button>
          ))}
          <input ref={fileRef} type="file" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void run({ file: f }); }} />
          {busy ? <p className="py-3 text-center text-sm text-fg2">קורא את הקובץ…</p> : null}
          {err ? <p className="text-sm text-danger">{err}</p> : null}
        </div>
      ) : mode === "text" ? (
        <div className="space-y-3 pb-2">
          <TextArea label="התוכנית" rows={12} value={text} onChange={(e) => setText(e.target.value)} placeholder={"יום ראשון: חזה וכתפיים\nלחיצת חזה במוט 4x8 60 ק\"ג\nלחיצת כתפיים 3x10\n\nיום שלישי: רגליים\nסקוואט 4x6-8\nדדליפט רומני 3x10"} />
          {err ? <p className="text-sm text-danger">{err}</p> : null}
          <div className="flex gap-2">
            <Button onClick={() => setMode("choose")}>חזרה</Button>
            <Button variant="primary" className="flex-1" loading={busy} disabled={!text.trim()} onClick={() => run({ text })}>פענח</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4 pb-2">
          <p className="text-sm text-fg2">בדוק לפני השמירה. תרגילים שלא זוהו בספרייה יישמרו כתרגילים אישיים בשם שכתבת.</p>
          {warning ? <p className="rounded-xl bg-carbs/10 p-3 text-sm text-carbs">{warning}</p> : null}
          {unmatched ? <p className="text-sm text-carbs">{unmatched} תרגילים לא זוהו בספרייה.</p> : null}
          <Field label="שם התוכנית" value={name} onChange={(e) => setName(e.target.value)} />
          {days.map((d, i) => (
            <div key={i} className="rounded-2xl bg-s2 p-3">
              <div className="flex gap-2">
                <input aria-label="שם היום" value={d.name} onChange={(e) => setDay(i, { name: e.target.value })} className="h-10 min-w-0 flex-1 rounded-lg bg-s3 px-3 font-semibold outline-none" />
                <select aria-label="יום בשבוע" value={d.weekday ?? ""} onChange={(e) => setDay(i, { weekday: e.target.value === "" ? null : Number(e.target.value) })} className="h-10 rounded-lg bg-s3 px-2 outline-none">
                  <option value="">ללא יום</option>
                  {WEEKDAYS_HE.map((w, k) => <option key={k} value={k}>{w}</option>)}
                </select>
                <input type="time" dir="ltr" aria-label="שעה" value={d.time ?? ""} onChange={(e) => setDay(i, { time: e.target.value || null })} className="h-10 w-32 rounded-lg bg-s3 px-2 outline-none" />
                <button aria-label="מחק יום" className="text-fg3 hover:text-danger" onClick={() => setDays(days.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
              </div>
              {d.is_rest ? <p className="mt-2 text-sm text-fg2">יום מנוחה</p> : (
                <ul className="mt-2 space-y-1.5">
                  {d.exercises.map((e, k) => (
                    <li key={k} className="flex flex-wrap items-center gap-2 rounded-xl bg-s1 px-2.5 py-2 text-sm">
                      <select
                        aria-label="תרגיל"
                        value={e.exercise_id ?? ""}
                        onChange={(ev) => setDay(i, { exercises: d.exercises.map((x, j) => (j === k ? { ...x, exercise_id: ev.target.value || null } : x)) })}
                        className="h-8 min-w-0 flex-1 rounded-md bg-s2 px-1 outline-none"
                      >
                        <option value="">{`חדש: ${e.name}`}</option>
                        {lib.map((l) => <option key={l.id} value={l.id}>{l.name_he}</option>)}
                      </select>
                      <span className="tabular-nums text-fg2">{e.sets}×{e.reps}{e.weight_kg ? ` @ ${e.weight_kg}` : ""}</span>
                      {!e.exercise_id ? <Badge tone="warn">לא זוהה</Badge> : null}
                      <button aria-label="מחק תרגיל" className="text-fg3 hover:text-danger" onClick={() => setDay(i, { exercises: d.exercises.filter((_, j) => j !== k) })}><Trash2 size={14} /></button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          {notes.length ? <div className="rounded-xl bg-s2 p-3 text-sm"><p className="font-semibold">הערות</p><ul className="list-disc ps-5 text-fg2">{notes.map((n, i) => <li key={i}>{n}</li>)}</ul></div> : null}
          <div className="flex gap-2">
            <Button onClick={() => setMode("choose")}>ביטול</Button>
            <Button variant="primary" className="flex-1" loading={busy} onClick={async () => {
              setBusy(true);
              const p = await createWorkoutPlan(name.trim() || "תוכנית אימונים", days, { sourceText: text || null });
              setBusy(false);
              if (p) close();
            }}>שמור כתוכנית פעילה</Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
