import { hhmmToMin, minToHHMM, nowMin, weekday } from "./dates";
import { mealsForDay, sumMacros } from "./nutrition";
import type { HHMM, ISODate, Meal, NutritionLog, Snapshot, WorkoutDay, WorkoutSession } from "./types";

export type ItemStatus = "done" | "skipped" | "snoozed" | "due" | "overdue" | "pending";

export interface TimelineItem {
  key: string; // "meal:<id>" | "workout:<id>"
  kind: "meal" | "workout";
  title: string;
  detail: string;
  time: HHMM | null;
  plannedTime: HHMM | null;
  status: ItemStatus;
  meal?: Meal;
  log?: NutritionLog;
  day?: WorkoutDay;
  session?: WorkoutSession;
}

const DUE_WINDOW = 45; // minutes an item stays "due" before it counts as overdue

export function activeNutritionPlan(s: Pick<Snapshot, "nutrition_plans">) {
  return s.nutrition_plans.find((p) => p.is_active) ?? null;
}
export function activeWorkoutPlan(s: Pick<Snapshot, "workout_plans">) {
  return s.workout_plans.find((p) => p.is_active && !p.is_template) ?? null;
}
export function workoutForDate(s: Pick<Snapshot, "workout_plans" | "workout_days">, date: ISODate): WorkoutDay | null {
  const plan = activeWorkoutPlan(s);
  if (!plan) return null;
  const wd = weekday(date);
  return s.workout_days.find((d) => d.plan_id === plan.id && d.weekday === wd) ?? null;
}
export function plannedMealsFor(s: Pick<Snapshot, "nutrition_plans" | "meals">, date: ISODate) {
  const plan = activeNutritionPlan(s);
  if (!plan) return [];
  return mealsForDay(s.meals.filter((m) => m.plan_id === plan.id), date);
}

export function mealLog(s: Pick<Snapshot, "nutrition_logs">, date: ISODate, mealId: string) {
  return s.nutrition_logs.find((l) => l.date === date && l.meal_id === mealId) ?? null;
}

export function buildTimeline(s: Snapshot, date: ISODate, now = new Date()): TimelineItem[] {
  const isToday = date === toISO(now);
  const nm = nowMin(now);
  const override = (key: string) => s.schedule_overrides.find((o) => o.date === date && o.item_key === key)?.new_time ?? null;

  const statusFor = (time: HHMM | null, done: boolean, skipped: boolean, snoozedUntil: string | null): ItemStatus => {
    if (done) return "done";
    if (skipped) return "skipped";
    if (snoozedUntil && new Date(snoozedUntil) > now) return "snoozed";
    if (!time) return "pending";
    if (!isToday) return date < toISO(now) ? "overdue" : "pending";
    const t = hhmmToMin(time);
    if (nm < t) return "pending";
    if (nm < t + DUE_WINDOW) return "due";
    return "overdue";
  };

  const items: TimelineItem[] = plannedMealsFor(s, date).map((meal) => {
    const key = `meal:${meal.id}`;
    const log = mealLog(s, date, meal.id) ?? undefined;
    const time = override(key) ?? meal.time;
    const foods = s.food_items.filter((f) => f.meal_id === meal.id).sort((a, b) => a.sort - b.sort);
    const kcal = Math.round(sumMacros(foods).calories);
    return {
      key, kind: "meal", title: meal.name, time, plannedTime: meal.time, meal, log,
      detail: foods.length ? `${foods.map((f) => f.name).slice(0, 3).join(", ")}${foods.length > 3 ? " ועוד" : ""}${kcal ? `, ${kcal} קק״ל` : ""}` : "אין מזונות בארוחה",
      status: statusFor(time, log?.status === "eaten", log?.status === "skipped", log?.status === "snoozed" ? log.snoozed_until : null),
    };
  });

  const day = workoutForDate(s, date);
  if (day && !day.is_rest) {
    const key = `workout:${day.id}`;
    const session = s.workout_sessions
      .filter((w) => w.date === date && w.workout_day_id === day.id)
      .sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
    const count = s.workout_day_exercises.filter((e) => e.workout_day_id === day.id).length;
    const time = override(key) ?? day.time;
    items.push({
      key, kind: "workout", title: day.name, time, plannedTime: day.time, day, session,
      detail: `${count} תרגילים, כ-${day.est_minutes} דק׳`,
      status: statusFor(time, session?.status === "completed", false, null),
    });
  }

  return items.sort((a, b) => (a.time ?? "99:99").localeCompare(b.time ?? "99:99"));
}

/** The item to highlight: the first one that still needs doing. */
export function nextItem(items: TimelineItem[]) {
  return items.find((i) => i.status === "due" || i.status === "overdue") ?? items.find((i) => i.status === "pending" || i.status === "snoozed") ?? null;
}

export interface RescheduleProposal {
  key: string;
  title: string;
  from: HHMM;
  to: HHMM;
}

/**
 * Suggest new times for the rest of the day after something was missed.
 * Proposals only: nothing changes until the user accepts them.
 */
export function proposeReschedule(items: TimelineItem[], now = new Date()): { proposals: RescheduleProposal[]; note: string | null } {
  const open = items.filter((i) => i.time && (i.status === "overdue" || i.status === "pending" || i.status === "due"));
  if (!open.some((i) => i.status === "overdue")) return { proposals: [], note: null };
  const MIN_GAP_MEAL = 150;
  const MIN_GAP_WORKOUT = 60;
  const LAST = hhmmToMin("23:00");
  let cursor = Math.ceil((nowMin(now) + 15) / 5) * 5;
  const proposals: RescheduleProposal[] = [];
  let note: string | null = null;
  for (const it of open) {
    const t = hhmmToMin(it.time!);
    const target = Math.max(t, cursor);
    if (target > LAST) {
      note = `לא נשאר מקום ל"${it.title}" לפני 23:00. אפשר לדלג עליו או לאחד אותו עם הארוחה הקודמת.`;
      continue;
    }
    if (target !== t) proposals.push({ key: it.key, title: it.title, from: it.time!, to: minToHHMM(target) });
    cursor = target + (it.kind === "workout" ? MIN_GAP_WORKOUT + 30 : MIN_GAP_MEAL);
  }
  return { proposals, note };
}

function toISO(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
