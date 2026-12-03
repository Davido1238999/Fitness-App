"use client";

import { ArrowDown, ArrowUp, Copy, Dumbbell, Plus, Repeat, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { duplicateDay, recomputeDayEstimate, startWorkout } from "@/lib/actions";
import { exerciseById } from "@/lib/analytics";
import { WEEKDAYS_HE } from "@/lib/dates";
import { MUSCLE_HE } from "@/lib/exercises/meta";
import { uid } from "@/lib/ids";
import { useApp, userId } from "@/lib/store";
import type { Exercise, MuscleGroup, WorkoutDay, WorkoutDayExercise } from "@/lib/types";
import { ExerciseBrowser } from "../exercises/ExerciseBrowser";
import { ExerciseDetail } from "../exercises/ExerciseDetail";
import { Button, Field, Select, Sheet, Toggle } from "../ui";

export function DayEditor({ day, onClose }: { day: WorkoutDay; onClose: () => void }) {
  const s = useApp();
  const router = useRouter();
  const [d, setD] = useState(day);
  const [picking, setPicking] = useState(false);
  const [swapFor, setSwapFor] = useState<WorkoutDayExercise | null>(null);
  const [tplName, setTplName] = useState<string | null>(null);
  const items = s.workout_day_exercises.filter((e) => e.workout_day_id === day.id).sort((a, b) => a.sort - b.sort);

  const saveDay = async (patch: Partial<WorkoutDay>) => {
    const next = { ...d, ...patch };
    setD(next);
    await s.upsert("workout_days", next);
  };
  const saveItem = async (it: WorkoutDayExercise) => {
    await s.upsert("workout_day_exercises", it);
    await recomputeDayEstimate(day.id);
  };
  const muscles = (list: WorkoutDayExercise[]) => [...new Set(list.flatMap((e) => exerciseById(s, e.exercise_id)?.primary ?? []))] as MuscleGroup[];

  async function addExercise(ex: Exercise) {
    const row: WorkoutDayExercise = { id: uid(), user_id: userId(), workout_day_id: day.id, exercise_id: ex.id, sets: 3, reps: "8-12", weight_kg: null, rest_sec: 90, sort: items.length, notes: null };
    await s.upsert("workout_day_exercises", row);
    await recomputeDayEstimate(day.id);
    await saveDay({ muscle_groups: muscles([...items, row]) });
    setPicking(false);
  }
  async function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    await s.upsert("workout_day_exercises", [{ ...items[i], sort: items[j].sort }, { ...items[j], sort: items[i].sort }]);
  }

  return (
    <Sheet open onClose={onClose} title={d.name || "אימון"} wide>
      {picking ? (
        <>
          <ExerciseBrowser onSelect={addExercise} actionLabel="הוסף" />
          <Button className="mt-3" onClick={() => setPicking(false)}>חזרה</Button>
        </>
      ) : (
        <div className="space-y-4 pb-2">
          <div className="grid grid-cols-2 gap-3">
            <Field label="שם" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} onBlur={() => saveDay({})} />
            <Select label="יום בשבוע" value={d.weekday ?? ""} onChange={(e) => saveDay({ weekday: e.target.value === "" ? null : Number(e.target.value) })}>
              <option value="">לא משויך</option>
              {WEEKDAYS_HE.map((w, i) => <option key={i} value={i}>{w}</option>)}
            </Select>
            <Field label="שעה" type="time" dir="ltr" value={d.time ?? ""} onChange={(e) => saveDay({ time: e.target.value || null })} />
            <div className="self-end"><Toggle label="יום מנוחה" checked={d.is_rest} onChange={(v) => saveDay({ is_rest: v })} /></div>
          </div>

          {!d.is_rest ? (
            <>
              <ul className="space-y-2">
                {items.map((it, i) => {
                  const ex = exerciseById(s, it.exercise_id);
                  return (
                    <li key={it.id} className="rounded-2xl bg-s2 p-3">
                      <div className="flex items-center gap-1">
                        <span className="min-w-0 flex-1 truncate font-semibold">{ex?.name_he ?? "תרגיל שנמחק"}</span>
                        <IconMini label="למעלה" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp size={15} /></IconMini>
                        <IconMini label="למטה" onClick={() => move(i, 1)} disabled={i === items.length - 1}><ArrowDown size={15} /></IconMini>
                        <IconMini label="החלפה" onClick={() => setSwapFor(it)}><Repeat size={15} /></IconMini>
                        <IconMini label="מחק" onClick={async () => { await s.remove("workout_day_exercises", it.id); await recomputeDayEstimate(day.id); }}><Trash2 size={15} /></IconMini>
                      </div>
                      <div className="mt-2 grid grid-cols-4 gap-2">
                        <Num label="סטים" value={it.sets} onChange={(v) => saveItem({ ...it, sets: Math.max(1, Math.round(v)) })} />
                        <label className="text-[11px] text-fg3">חזרות
                          <input defaultValue={it.reps} onBlur={(e) => e.target.value !== it.reps && saveItem({ ...it, reps: e.target.value.trim() || "10" })} className="mt-0.5 h-9 w-full rounded-lg bg-s3 px-2 text-center text-sm text-fg outline-none ring-lime/60 focus:ring-2" />
                        </label>
                        <Num label="משקל ק״ג" value={it.weight_kg ?? ""} onChange={(v) => saveItem({ ...it, weight_kg: Number.isFinite(v) && v > 0 ? v : null })} />
                        <Num label="מנוחה שנ׳" value={it.rest_sec} onChange={(v) => saveItem({ ...it, rest_sec: Math.max(0, Math.round(v)) })} />
                      </div>
                    </li>
                  );
                })}
              </ul>
              {!items.length ? <p className="text-sm text-fg2">עוד אין תרגילים באימון הזה.</p> : null}
              <p className="text-xs text-fg3">
                משך משוער: כ-{s.workout_days.find((x) => x.id === day.id)?.est_minutes ?? d.est_minutes} דקות. שרירים: {muscles(items).map((m) => MUSCLE_HE[m]).join(", ") || "—"}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setPicking(true)}><Plus size={16} /> תרגיל</Button>
                <Button onClick={() => setTplName(d.name)}><Copy size={16} /> שמור כתבנית</Button>
                <Button variant="primary" className="ms-auto" disabled={!items.length} onClick={async () => { const x = await startWorkout(day); if (x) router.push("/workouts/live"); }}>
                  <Dumbbell size={16} /> התחל עכשיו
                </Button>
              </div>
            </>
          ) : null}
          <Button variant="ghost" className="text-danger" onClick={async () => {
            await s.remove("workout_day_exercises", items.map((x) => x.id));
            await s.remove("workout_days", day.id);
            onClose();
          }}>
            <Trash2 size={16} /> מחק את יום האימון
          </Button>
        </div>
      )}
      {swapFor ? (
        <ExerciseDetail
          exercise={exerciseById(s, swapFor.exercise_id) ?? null}
          onClose={() => setSwapFor(null)}
          onPick={async (ex) => { await saveItem({ ...swapFor, exercise_id: ex.id }); await saveDay({ muscle_groups: muscles(items.map((x) => (x.id === swapFor.id ? { ...x, exercise_id: ex.id } : x))) }); setSwapFor(null); }}
        />
      ) : null}
      <Sheet open={tplName != null} onClose={() => setTplName(null)} title="שמירה כתבנית">
        <Field label="שם התבנית" value={tplName ?? ""} onChange={(e) => setTplName(e.target.value)} />
        <Button variant="primary" className="mt-4 w-full" disabled={!tplName?.trim()} onClick={async () => {
          await duplicateDay(day.id, { planId: "", weekday: null, asTemplateName: tplName!.trim() });
          s.toast({ kind: "success", text: "התבנית נשמרה" });
          setTplName(null);
        }}>שמור</Button>
      </Sheet>
    </Sheet>
  );
}

function IconMini({ label, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button aria-label={label} title={label} {...rest} className="grid size-8 place-items-center rounded-full text-fg2 hover:bg-s3 hover:text-fg disabled:opacity-30">{children}</button>;
}

function Num({ label, value, onChange }: { label: string; value: number | string; onChange: (v: number) => void }) {
  return (
    <label className="text-[11px] text-fg3">
      {label}
      <input type="number" inputMode="decimal" step="any" defaultValue={value} onBlur={(e) => String(value) !== e.target.value && onChange(Number(e.target.value))} className="mt-0.5 h-9 w-full rounded-lg bg-s3 px-2 text-center text-sm text-fg outline-none ring-lime/60 focus:ring-2" />
    </label>
  );
}
