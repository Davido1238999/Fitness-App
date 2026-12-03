"use client";

import clsx from "clsx";
import { Check, ChevronDown, Info, Plus, Trash2, Trophy } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ExerciseAnimation } from "@/components/exercises/ExerciseAnimation";
import { ExerciseBrowser } from "@/components/exercises/ExerciseBrowser";
import { ExerciseDetail } from "@/components/exercises/ExerciseDetail";
import { Button, Card, EmptyState, Sheet, TextArea } from "@/components/ui";
import { RestTimer, startRest } from "@/components/workouts/RestTimer";
import { SessionSummary } from "@/components/workouts/SessionSummary";
import { abandonWorkout, deleteSet, finishWorkout, logSet } from "@/lib/actions";
import { e1rm, exerciseById } from "@/lib/analytics";
import { formatDateHe, formatDuration } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { useApp } from "@/lib/store";
import type { Exercise, WorkoutDayExercise } from "@/lib/types";

type Slot = { exercise_id: string; plan: WorkoutDayExercise | null };
const PR_HE = { weight: "שיא משקל!", e1rm: "שיא 1RM משוער!", reps_at_weight: "שיא חזרות!", volume: "שיא נפח!" };

export default function LivePage() {
  const s = useApp();
  const router = useRouter();
  const now = useNow(1000);
  const session = s.workout_sessions.find((w) => w.status === "in_progress");
  const [extra, setExtra] = useState<string[]>([]);
  const [idx, setIdx] = useState(0);
  const [adding, setAdding] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [quitting, setQuitting] = useState(false);
  const [notes, setNotes] = useState("");
  const [info, setInfo] = useState<Exercise | null>(null);
  const [showAnim, setShowAnim] = useState(false);

  const extraKey = session ? `fitflow:extra:${session.id}` : "";
  useEffect(() => {
    if (!extraKey) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from the URL/browser on mount
    try { setExtra(JSON.parse(localStorage.getItem(extraKey) ?? "[]")); } catch { setExtra([]); }
  }, [extraKey]);
  const saveExtra = (v: string[]) => { setExtra(v); localStorage.setItem(extraKey, JSON.stringify(v)); };

  const slots: Slot[] = useMemo(() => {
    if (!session) return [];
    const planned = session.workout_day_id ? s.workout_day_exercises.filter((e) => e.workout_day_id === session.workout_day_id).sort((a, b) => a.sort - b.sort) : [];
    const out: Slot[] = planned.map((p) => ({ exercise_id: p.exercise_id, plan: p }));
    const logged = [...new Set(s.workout_sets.filter((x) => x.session_id === session.id).map((x) => x.exercise_id))];
    for (const id of [...logged, ...extra]) if (!out.some((o) => o.exercise_id === id)) out.push({ exercise_id: id, plan: null });
    return out;
  }, [session, s.workout_day_exercises, s.workout_sets, extra]);

  if (!session) {
    return (
      <div className="pt-6">
        <EmptyState title="אין אימון פעיל" text="מתחילים אימון מלוח הזמנים בדף הבית או מדף האימונים." action={<Link href="/workouts" className="text-lime">לדף האימונים</Link>} />
      </div>
    );
  }

  const cur = slots[Math.min(idx, slots.length - 1)];
  const sets = s.workout_sets.filter((x) => x.session_id === session.id);
  const elapsed = (now.getTime() - new Date(session.started_at).getTime()) / 1000;
  const doneSets = (id: string) => sets.filter((x) => x.exercise_id === id).sort((a, b) => a.set_index - b.set_index);

  return (
    <div className="pb-40">
      <header className="sticky top-0 z-30 -mx-4 mb-4 flex items-center gap-3 bg-black/85 px-4 py-3 backdrop-blur-xl md:-mx-10 md:px-10">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{session.name}</p>
          <p className="num text-[26px] text-lime">{formatDuration(elapsed)}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setQuitting(true)}>יציאה</Button>
        <Button variant="primary" size="sm" onClick={() => setFinishing(true)}>סיום אימון</Button>
      </header>

      <div className="scrollbar-none -mx-1 mb-4 flex gap-2 overflow-x-auto px-1">
        {slots.map((sl, i) => {
          const ex = exerciseById(s, sl.exercise_id);
          const n = doneSets(sl.exercise_id).length;
          const full = sl.plan ? n >= sl.plan.sets : n > 0;
          return (
            <button key={sl.exercise_id} onClick={() => setIdx(i)} className={clsx("flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm transition", i === idx ? "bg-fg text-bg" : full ? "bg-lime/15 text-lime" : "bg-s2 text-fg2")}>
              {full ? <Check size={14} /> : null}
              {ex?.name_he ?? "?"}
            </button>
          );
        })}
        <button onClick={() => setAdding(true)} className="flex h-10 shrink-0 items-center gap-1 rounded-full bg-s2 px-3.5 text-sm text-lime"><Plus size={14} /> תרגיל</button>
      </div>

      {!cur ? (
        <EmptyState title="האימון ריק" text="הוסף את התרגיל הראשון." action={<Button variant="primary" onClick={() => setAdding(true)}>הוסף תרגיל</Button>} />
      ) : (
        <ExerciseCard
          key={cur.exercise_id}
          slot={cur}
          sessionId={session.id}
          showAnim={showAnim}
          onToggleAnim={() => setShowAnim(!showAnim)}
          onInfo={(e) => setInfo(e)}
          onNext={() => setIdx(Math.min(idx + 1, slots.length - 1))}
          isLast={idx >= slots.length - 1}
        />
      )}

      <RestTimer />
      <ExerciseDetail exercise={info} onClose={() => setInfo(null)} />
      <Sheet open={adding} onClose={() => setAdding(false)} title="הוספת תרגיל" wide>
        <ExerciseBrowser actionLabel="הוסף" onSelect={(e) => { if (!slots.some((x) => x.exercise_id === e.id)) saveExtra([...extra, e.id]); setIdx(slots.findIndex((x) => x.exercise_id === e.id) >= 0 ? slots.findIndex((x) => x.exercise_id === e.id) : slots.length); setAdding(false); }} />
      </Sheet>
      <Sheet open={finishing} onClose={() => setFinishing(false)} title="סיכום האימון" wide>
        <SessionSummary session={session} />
        <TextArea label="הערות (לא חובה)" className="mt-4" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="איך הרגשת, כאבים, מה לשנות בפעם הבאה" />
        <Button variant="primary" size="lg" className="mt-4 w-full" disabled={!sets.length} onClick={async () => {
          await finishWorkout(session.id, notes.trim() || null);
          localStorage.removeItem(extraKey);
          localStorage.removeItem("fitflow:rest");
          s.toast({ kind: "success", text: "האימון נשמר" });
          router.push("/workouts?tab=history");
        }}>שמור וסיים</Button>
        {!sets.length ? <p className="mt-2 text-center text-xs text-fg3">לא נרשמו סטים. כדי לצאת בלי לשמור, השתמש ב״יציאה״.</p> : null}
      </Sheet>
      <Sheet open={quitting} onClose={() => setQuitting(false)} title="לצאת מהאימון?">
        <p className="text-sm text-fg2">{sets.length ? "הסטים שנרשמו יישמרו והאימון יסומן כלא הושלם." : "לא נרשמו סטים, האימון יימחק."}</p>
        <div className="mt-5 flex gap-2">
          <Button onClick={() => setQuitting(false)}>המשך להתאמן</Button>
          <Button variant="danger" className="flex-1" onClick={async () => { await abandonWorkout(session.id); localStorage.removeItem(extraKey); router.push("/"); }}>יציאה</Button>
        </div>
      </Sheet>
    </div>
  );
}

function ExerciseCard({ slot, sessionId, showAnim, onToggleAnim, onInfo, onNext, isLast }: { slot: Slot; sessionId: string; showAnim: boolean; onToggleAnim: () => void; onInfo: (e: Exercise) => void; onNext: () => void; isLast: boolean }) {
  const s = useApp();
  const ex = exerciseById(s, slot.exercise_id);
  const sets = s.workout_sets.filter((x) => x.session_id === sessionId && x.exercise_id === slot.exercise_id).sort((a, b) => a.set_index - b.set_index);
  // Last time this exercise was done, in another session.
  const prevSession = s.workout_sessions
    .filter((w) => w.id !== sessionId && w.status !== "in_progress" && s.workout_sets.some((x) => x.session_id === w.id && x.exercise_id === slot.exercise_id))
    .sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
  const prevSets = prevSession ? s.workout_sets.filter((x) => x.session_id === prevSession.id && x.exercise_id === slot.exercise_id).sort((a, b) => a.set_index - b.set_index) : [];
  const best = s.workout_sets.filter((x) => x.exercise_id === slot.exercise_id && x.session_id !== sessionId).reduce((m, x) => Math.max(m, e1rm(x.weight_kg, x.reps)), 0);

  const lastW = sets[sets.length - 1]?.weight_kg ?? slot.plan?.weight_kg ?? prevSets[sets.length]?.weight_kg ?? prevSets[0]?.weight_kg ?? 0;
  const planReps = slot.plan ? parseInt(slot.plan.reps, 10) || 10 : prevSets[sets.length]?.reps ?? 10;
  const [w, setW] = useState(String(lastW || ""));
  const [r, setR] = useState(String(sets[sets.length - 1]?.reps ?? planReps));
  const [busy, setBusy] = useState(false);
  const target = slot.plan?.sets ?? null;

  if (!ex) return <Card>התרגיל לא נמצא.</Card>;

  async function done() {
    setBusy(true);
    const res = await logSet(sessionId, slot.exercise_id, sets.length + 1, Number(r) || 0, Number(w) || 0);
    setBusy(false);
    if (!res.set) return;
    if (res.prs.length) {
      s.toast({ kind: "success", text: `${PR_HE[res.prs[0].kind]} ${ex!.name_he}` });
      navigator.vibrate?.([60, 40, 60, 40, 120]);
    }
    const finished = target != null && sets.length + 1 >= target;
    startRest(slot.plan?.rest_sec ?? 90);
    if (finished && !isLast) setTimeout(onNext, 400);
  }

  return (
    <Card className="p-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-bold leading-tight">{ex.name_he}</h1>
          <p className="mt-0.5 text-sm text-fg2">
            {slot.plan ? `${slot.plan.sets} סטים × ${slot.plan.reps} חזרות${slot.plan.weight_kg ? `, ${slot.plan.weight_kg} ק״ג` : ""}, מנוחה ${slot.plan.rest_sec} שנ׳` : "ללא יעד מתוכנן"}
          </p>
        </div>
        <button aria-label="פרטי התרגיל" onClick={() => onInfo(ex)} className="grid size-10 place-items-center rounded-full bg-s2 text-fg2 hover:text-fg"><Info size={18} /></button>
      </div>
      <button onClick={onToggleAnim} className="mt-3 flex items-center gap-1 text-sm text-fg2">
        <ChevronDown size={16} className={clsx("transition", showAnim && "rotate-180")} /> {showAnim ? "הסתר הדגמה" : "הצג הדגמה"}
      </button>
      {showAnim ? <div className="mt-2"><ExerciseAnimation exercise={ex} compact /></div> : null}

      {prevSets.length ? (
        <p className="mt-3 text-xs text-fg3">
          בפעם הקודמת ({formatDateHe(prevSession!.date)}): {prevSets.map((x) => `${x.weight_kg ? `${x.weight_kg}×` : ""}${x.reps}`).join(", ")}
          {best ? `. 1RM משוער הטוב ביותר: ${Math.round(best)} ק״ג` : ""}
        </p>
      ) : null}

      <ol className="mt-4 space-y-1.5">
        {sets.map((x) => (
          <li key={x.id} className="flex items-center gap-3 rounded-xl bg-s2 px-3 py-2">
            <span className="grid size-7 place-items-center rounded-full bg-lime text-xs font-bold text-lime-ink">{x.set_index}</span>
            <span className="flex-1 tabular-nums">{x.weight_kg ? `${x.weight_kg} ק״ג × ` : ""}{x.reps} חזרות</span>
            {x.is_pr ? <Trophy size={15} className="text-lime" aria-label="שיא" /> : null}
            <button aria-label={`מחק סט ${x.set_index}`} onClick={() => deleteSet(x.id)} className="text-fg3 hover:text-danger"><Trash2 size={15} /></button>
          </li>
        ))}
      </ol>

      <div className="mt-4 rounded-2xl bg-s2 p-3">
        <p className="mb-2 text-sm text-fg2">סט {sets.length + 1}{target ? ` מתוך ${target}` : ""}</p>
        <div className="flex items-end gap-2">
          <Stepper label="משקל (ק״ג)" value={w} onChange={setW} step={2.5} />
          <Stepper label="חזרות" value={r} onChange={setR} step={1} />
        </div>
        <Button variant="primary" size="lg" className="mt-3 w-full" loading={busy} disabled={!Number(r)} onClick={done}>
          <Check size={18} /> סיימתי סט
        </Button>
      </div>
      {target != null && sets.length >= target && !isLast ? <Button className="mt-3 w-full" onClick={onNext}>לתרגיל הבא</Button> : null}
    </Card>
  );
}

function Stepper({ label, value, onChange, step }: { label: string; value: string; onChange: (v: string) => void; step: number }) {
  const n = Number(value) || 0;
  return (
    <label className="flex-1 text-xs text-fg3">
      {label}
      <div className="mt-1 flex h-14 items-center rounded-xl bg-s3">
        <button type="button" aria-label={`הפחת ${label}`} onClick={() => onChange(String(Math.max(0, Math.round((n - step) * 100) / 100)))} className="h-full w-12 text-xl text-fg2">−</button>
        <input type="number" inputMode="decimal" step="any" value={value} onChange={(e) => onChange(e.target.value)} className="num h-full w-0 flex-1 bg-transparent text-center text-[30px] text-fg outline-none" />
        <button type="button" aria-label={`הוסף ${label}`} onClick={() => onChange(String(Math.round((n + step) * 100) / 100))} className="h-full w-12 text-xl text-fg2">+</button>
      </div>
    </label>
  );
}
