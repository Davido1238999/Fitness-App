import { addDays, daysBetween, rangeDays, weekday } from "./dates";
import { LIBRARY_BY_ID } from "./exercises/library";
import { consumedForDay, sumMacros } from "./nutrition";
import { plannedMealsFor, workoutForDate } from "./schedule";
import type { Exercise, ISODate, MuscleGroup, PersonalRecord, Snapshot, WorkoutSet } from "./types";

export function exerciseById(s: Pick<Snapshot, "exercises">, id: string): Exercise | undefined {
  return LIBRARY_BY_ID.get(id) ?? s.exercises.find((e) => e.id === id);
}
export function allExercises(s: Pick<Snapshot, "exercises">): Exercise[] {
  return [...LIBRARY_BY_ID.values(), ...s.exercises];
}

/** Epley estimate of a one-rep max. Only meaningful for sets of roughly 1–12 reps. */
export function e1rm(weight: number, reps: number) {
  if (!weight || !reps) return 0;
  if (reps === 1) return weight;
  return weight * (1 + Math.min(reps, 12) / 30);
}

// ───────────── Personal records

export interface NewPR {
  exercise_id: string;
  kind: PersonalRecord["kind"];
  value: number;
  previous: number | null;
  set: WorkoutSet;
}

/** Compare a set with everything logged before it. */
export function detectPRs(set: WorkoutSet, history: WorkoutSet[]): NewPR[] {
  const prior = history.filter((h) => h.exercise_id === set.exercise_id && h.id !== set.id && h.completed_at < set.completed_at);
  const out: NewPR[] = [];
  if (!set.weight_kg && !set.reps) return out;
  const maxW = Math.max(0, ...prior.map((p) => p.weight_kg));
  if (set.weight_kg > 0 && set.weight_kg > maxW) out.push({ exercise_id: set.exercise_id, kind: "weight", value: set.weight_kg, previous: prior.length ? maxW : null, set });
  const est = e1rm(set.weight_kg, set.reps);
  const maxE = Math.max(0, ...prior.map((p) => e1rm(p.weight_kg, p.reps)));
  if (est > 0 && est > maxE + 0.01 && !out.some((o) => o.kind === "weight")) out.push({ exercise_id: set.exercise_id, kind: "e1rm", value: Math.round(est * 10) / 10, previous: prior.length ? Math.round(maxE * 10) / 10 : null, set });
  const sameW = prior.filter((p) => p.weight_kg === set.weight_kg);
  const maxReps = Math.max(0, ...sameW.map((p) => p.reps));
  if (sameW.length && set.reps > maxReps && !out.length) out.push({ exercise_id: set.exercise_id, kind: "reps_at_weight", value: set.reps, previous: maxReps, set });
  // Bodyweight movements: more reps than ever.
  if (!set.weight_kg && prior.length && set.reps > Math.max(...prior.map((p) => p.reps))) out.push({ exercise_id: set.exercise_id, kind: "reps_at_weight", value: set.reps, previous: Math.max(...prior.map((p) => p.reps)), set });
  return out;
}

// ───────────── Muscle load (heatmap)

/**
 * Working sets per muscle over a window. A primary muscle counts a full set,
 * a secondary one half. Common hypertrophy guidance puts productive weekly
 * volume at roughly 10–20 hard sets per muscle; the heatmap uses that band.
 */
export function muscleLoad(s: Snapshot, from: ISODate, to: ISODate): Record<MuscleGroup, number> {
  const out = {} as Record<MuscleGroup, number>;
  const sessions = new Set(s.workout_sessions.filter((w) => w.date >= from && w.date <= to).map((w) => w.id));
  for (const set of s.workout_sets) {
    if (!sessions.has(set.session_id)) continue;
    const ex = exerciseById(s, set.exercise_id);
    if (!ex) continue;
    for (const m of ex.primary) out[m] = (out[m] ?? 0) + 1;
    for (const m of ex.secondary) out[m] = (out[m] ?? 0) + 0.5;
  }
  return out;
}
export const VOLUME_BAND = { low: 6, target: 10, high: 20 };

// ───────────── Training intelligence

export type TrendVerdict = "progressing" | "plateau" | "regressing" | "stale" | "new";
export interface ExerciseTrend {
  exercise_id: string;
  name: string;
  verdict: TrendVerdict;
  sessions: number;
  bestRecent: number;
  bestBefore: number | null;
  changePct: number | null;
  lastDate: ISODate;
  advice: string;
}

/** Best estimated 1RM per session date for one exercise. */
export function sessionBests(s: Snapshot, exerciseId: string) {
  const dateOf = new Map(s.workout_sessions.map((w) => [w.id, w.date]));
  const byDate = new Map<ISODate, { e1rm: number; topWeight: number; volume: number; reps: number }>();
  for (const set of s.workout_sets) {
    if (set.exercise_id !== exerciseId) continue;
    const d = dateOf.get(set.session_id);
    if (!d) continue;
    const cur = byDate.get(d) ?? { e1rm: 0, topWeight: 0, volume: 0, reps: 0 };
    cur.e1rm = Math.max(cur.e1rm, e1rm(set.weight_kg, set.reps));
    cur.topWeight = Math.max(cur.topWeight, set.weight_kg);
    cur.volume += set.weight_kg * set.reps;
    cur.reps += set.reps;
    byDate.set(d, cur);
  }
  return [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, v]) => ({ date, ...v }));
}

export function trainingIntelligence(s: Snapshot, today: ISODate): ExerciseTrend[] {
  const ids = new Set(s.workout_sets.map((x) => x.exercise_id));
  const out: ExerciseTrend[] = [];
  for (const id of ids) {
    const ex = exerciseById(s, id);
    const hist = sessionBests(s, id);
    if (!hist.length) continue;
    // Bodyweight work: track reps instead of load.
    const metric = (h: (typeof hist)[number]) => (h.topWeight > 0 ? h.e1rm : h.reps);
    const last = hist[hist.length - 1];
    const name = ex?.name_he ?? id;
    const base = { exercise_id: id, name, sessions: hist.length, lastDate: last.date };
    if (daysBetween(last.date, today) > 21) {
      out.push({ ...base, verdict: "stale", bestRecent: metric(last), bestBefore: null, changePct: null, advice: "לא בוצע יותר משלושה שבועות. כדאי לבדוק אם הוא עדיין בתוכנית." });
      continue;
    }
    if (hist.length < 4) {
      out.push({ ...base, verdict: "new", bestRecent: metric(last), bestBefore: null, changePct: null, advice: `צריך לפחות 4 אימונים כדי לזהות מגמה (יש ${hist.length}).` });
      continue;
    }
    const recent = hist.slice(-3);
    const before = hist.slice(-6, -3);
    const r = Math.max(...recent.map(metric));
    const b = Math.max(...before.map(metric));
    const change = b ? ((r - b) / b) * 100 : 0;
    let verdict: TrendVerdict;
    let advice: string;
    if (change > 1.5) {
      verdict = "progressing";
      advice = "מתקדם. אפשר להמשיך באותה שיטה.";
    } else if (change < -3) {
      verdict = "regressing";
      advice = "ירידה בביצועים. כדאי לבדוק שינה, תזונה ועומס כללי, ולשקול שבוע הורדת עומס.";
    } else {
      verdict = "plateau";
      advice = "דריכה במקום בשלושת האימונים האחרונים. אפשר לשנות טווח חזרות, להוסיף סט, או להחליף לתרגיל דומה לתקופה.";
    }
    out.push({ ...base, verdict, bestRecent: Math.round(r * 10) / 10, bestBefore: Math.round(b * 10) / 10, changePct: Math.round(change * 10) / 10, advice });
  }
  const order: Record<TrendVerdict, number> = { regressing: 0, plateau: 1, stale: 2, progressing: 3, new: 4 };
  return out.sort((a, b) => order[a.verdict] - order[b.verdict]);
}

// ───────────── Daily goals and streaks

export interface DayGoals {
  date: ISODate;
  meals: { done: number; total: number };
  workout: { scheduled: boolean; done: boolean };
  water: { ml: number; goal: number };
  calories: { eaten: number; target: number | null; ok: boolean | null };
  met: boolean;
  tracked: boolean; // anything at all was planned or logged
}

export function dayGoals(s: Snapshot, date: ISODate): DayGoals {
  const meals = plannedMealsFor(s, date);
  const done = meals.filter((m) => s.nutrition_logs.some((l) => l.date === date && l.meal_id === m.id && l.status === "eaten")).length;
  const wd = workoutForDate(s, date);
  const scheduled = !!wd && !wd.is_rest;
  const wdone = scheduled && s.workout_sessions.some((w) => w.date === date && w.workout_day_id === wd!.id && w.status === "completed");
  const anyWorkout = s.workout_sessions.some((w) => w.date === date && w.status === "completed");
  const water = s.water_logs.filter((w) => w.date === date).reduce((a, b) => a + b.amount_ml, 0);
  const goal = s.profile?.water_goal_ml ?? 2500;
  const eaten = consumedForDay(s.nutrition_logs, date).calories;
  const target = s.profile?.calorie_target ?? null;
  const calOk = target ? Math.abs(eaten - target) <= target * 0.1 : null;
  const tracked = meals.length > 0 || scheduled || water > 0 || eaten > 0;
  const met = tracked && done === meals.length && (!scheduled || wdone || anyWorkout) && water >= goal && calOk !== false;
  return {
    date,
    meals: { done, total: meals.length },
    workout: { scheduled, done: wdone || (scheduled && anyWorkout) },
    water: { ml: water, goal },
    calories: { eaten: Math.round(eaten), target, ok: calOk },
    met,
    tracked,
  };
}

export function streaks(s: Snapshot, today: ISODate) {
  const start = earliestDate(s) ?? today;
  const days = rangeDays(start, today);
  const met = new Map(days.map((d) => [d, dayGoals(s, d).met]));
  // Today still counts as "in progress": the streak doesn't break before the day ends.
  let current = 0;
  for (let d = met.get(today) ? today : addDays(today, -1); d >= start; d = addDays(d, -1)) {
    if (met.get(d)) current++;
    else break;
  }
  let best = 0;
  let run = 0;
  for (const d of days) {
    run = met.get(d) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  const last7 = rangeDays(addDays(today, -6), today).filter((d) => met.get(d)).length;
  const last30 = rangeDays(addDays(today, -29), today).filter((d) => met.get(d)).length;
  return { current, best, last7, last30, met };
}

function earliestDate(s: Snapshot): ISODate | null {
  const all = [
    ...s.nutrition_logs.map((x) => x.date),
    ...s.water_logs.map((x) => x.date),
    ...s.workout_sessions.map((x) => x.date),
  ].sort();
  return all[0] ?? null;
}

// ───────────── Weekly report

export function weeklyReport(s: Snapshot, weekStartDate: ISODate) {
  const days = rangeDays(weekStartDate, addDays(weekStartDate, 6));
  const goals = days.map((d) => dayGoals(s, d));
  const sessions = s.workout_sessions.filter((w) => w.status === "completed" && days.includes(w.date));
  const plannedWorkouts = goals.filter((g) => g.workout.scheduled).length;
  const mealsDone = goals.reduce((a, g) => a + g.meals.done, 0);
  const mealsTotal = goals.reduce((a, g) => a + g.meals.total, 0);
  const daily = days.map((d) => ({ date: d, ...consumedForDay(s.nutrition_logs, d) }));
  const loggedDays = daily.filter((d) => d.calories > 0);
  const avg = (k: "calories" | "protein_g" | "carbs_g" | "fat_g") => (loggedDays.length ? loggedDays.reduce((a, d) => a + d[k], 0) / loggedDays.length : 0);
  const weights = s.body_measurements.filter((m) => m.weight_kg != null).sort((a, b) => a.date.localeCompare(b.date));
  const inWeek = weights.filter((m) => days.includes(m.date));
  const beforeWeek = weights.filter((m) => m.date < weekStartDate);
  const startW = beforeWeek[beforeWeek.length - 1]?.weight_kg ?? inWeek[0]?.weight_kg ?? null;
  const endW = inWeek[inWeek.length - 1]?.weight_kg ?? null;
  const sessionIds = new Set(sessions.map((x) => x.id));
  const exIds = new Set(s.workout_sets.filter((x) => sessionIds.has(x.session_id)).map((x) => x.exercise_id));
  const lifts = [...exIds].map((id) => {
    const hist = sessionBests(s, id);
    const thisWeek = hist.filter((h) => days.includes(h.date));
    const prev = hist.filter((h) => h.date < weekStartDate);
    const now = Math.max(...thisWeek.map((h) => h.topWeight));
    const before = prev.length ? prev[prev.length - 1].topWeight : null;
    return { exercise_id: id, name: exerciseById(s, id)?.name_he ?? id, now, before };
  });
  const prs = s.personal_records.filter((p) => days.includes(p.date));
  return {
    days,
    goals,
    workouts: { done: sessions.length, planned: plannedWorkouts },
    meals: { done: mealsDone, total: mealsTotal },
    avg: { calories: avg("calories"), protein_g: avg("protein_g"), carbs_g: avg("carbs_g"), fat_g: avg("fat_g") },
    loggedDays: loggedDays.length,
    daysMet: goals.filter((g) => g.met).length,
    weight: { start: startW, end: endW, change: startW != null && endW != null ? Math.round((endW - startW) * 10) / 10 : null },
    lifts,
    prs,
    water: goals.reduce((a, g) => a + g.water.ml, 0) / 7,
    volume: s.workout_sets.filter((x) => sessionIds.has(x.session_id)).reduce((a, x) => a + x.weight_kg * x.reps, 0),
  };
}

export function sessionVolume(sets: WorkoutSet[]) {
  return sets.reduce((a, x) => a + x.weight_kg * x.reps, 0);
}

export function weekdayCount(s: Snapshot, muscle: MuscleGroup, from: ISODate, to: ISODate) {
  const sessions = s.workout_sessions.filter((w) => w.date >= from && w.date <= to && w.status === "completed");
  return sessions.filter((w) =>
    s.workout_sets.some((x) => x.session_id === w.id && (exerciseById(s, x.exercise_id)?.primary.includes(muscle) ?? false)),
  ).length;
}
export { weekday, sumMacros };
