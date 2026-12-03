"use client";

import { detectPRs } from "./analytics";
import { today } from "./dates";
import { nowISO, uid } from "./ids";
import { plannedItemToLogged } from "./nutrition";
import type { DraftDay, DraftMeal } from "./parsers";
import { useApp, userId } from "./store";
import type {
  CatalogFood, Exercise, FoodItem, HHMM, ISODate, LoggedItem, Meal, NutritionLog, NutritionPlan, PersonalRecord,
  PlanSource, WorkoutDay, WorkoutDayExercise, WorkoutPlan, WorkoutSession, WorkoutSet,
} from "./types";

const S = () => useApp.getState();

// ───────────── Nutrition plan

export async function createNutritionPlan(name: string, drafts: DraftMeal[], source: PlanSource, sourceText: string | null, makeActive = true) {
  const uidv = userId();
  const plan: NutritionPlan = { id: uid(), user_id: uidv, name, is_active: makeActive, source, source_text: sourceText, created_at: nowISO() };
  const meals: Meal[] = [];
  const foods: FoodItem[] = [];
  drafts.forEach((d, i) => {
    const meal: Meal = { id: uid(), user_id: uidv, plan_id: plan.id, name: d.name, time: d.time, days: [], sort: i, notes: null };
    meals.push(meal);
    d.items.forEach((it, j) => foods.push({ id: uid(), user_id: uidv, meal_id: meal.id, ...it, sort: j }));
  });
  if (makeActive) {
    const others = S().nutrition_plans.filter((p) => p.is_active).map((p) => ({ ...p, is_active: false }));
    if (others.length) await S().upsert("nutrition_plans", others);
  }
  const ok = (await S().upsert("nutrition_plans", plan)) && (await S().upsert("meals", meals)) && (await S().upsert("food_items", foods));
  return ok ? plan : null;
}

export async function setActiveNutritionPlan(id: string) {
  const rows = S().nutrition_plans.map((p) => ({ ...p, is_active: p.id === id }));
  await S().upsert("nutrition_plans", rows);
}

export async function deleteNutritionPlan(id: string) {
  const mealIds = S().meals.filter((m) => m.plan_id === id).map((m) => m.id);
  const foodIds = S().food_items.filter((f) => mealIds.includes(f.meal_id)).map((f) => f.id);
  await S().remove("food_items", foodIds);
  await S().remove("meals", mealIds);
  await S().remove("nutrition_plans", id);
}

export async function deleteMeal(mealId: string) {
  await S().remove("food_items", S().food_items.filter((f) => f.meal_id === mealId).map((f) => f.id));
  await S().remove("meals", mealId);
}

// ───────────── Meal tracking (actuals, never touching the plan)

function existingLog(date: ISODate, mealId: string) {
  return S().nutrition_logs.find((l) => l.date === date && l.meal_id === mealId);
}

export async function markMealEaten(meal: Meal, date: ISODate = today(), items?: LoggedItem[]) {
  const planned = S().food_items.filter((f) => f.meal_id === meal.id).sort((a, b) => a.sort - b.sort);
  const prev = existingLog(date, meal.id);
  const log: NutritionLog = {
    id: prev?.id ?? uid(), user_id: userId(), date, meal_id: meal.id, status: "eaten", snoozed_until: null,
    items: items ?? planned.map(plannedItemToLogged), notes: prev?.notes ?? null, logged_at: nowISO(),
  };
  const ok = await S().upsert("nutrition_logs", log);
  if (ok) S().toast({ kind: "success", text: `${meal.name} סומנה כנאכלה`, action: { label: "ביטול", run: () => void undoMealLog(log.id, prev) } });
  return ok;
}

async function undoMealLog(id: string, prev?: NutritionLog) {
  if (prev) await S().upsert("nutrition_logs", prev);
  else await S().remove("nutrition_logs", id);
}

export async function snoozeMeal(meal: Meal, minutes = 15, date: ISODate = today()) {
  const prev = existingLog(date, meal.id);
  const until = new Date(Date.now() + minutes * 60_000).toISOString();
  const log: NutritionLog = {
    id: prev?.id ?? uid(), user_id: userId(), date, meal_id: meal.id, status: "snoozed", snoozed_until: until,
    items: prev?.items ?? [], notes: prev?.notes ?? null, logged_at: nowISO(),
  };
  const ok = await S().upsert("nutrition_logs", log);
  if (ok) S().toast({ kind: "info", text: `תזכורת ל${meal.name} בעוד ${minutes} דקות` });
}

export async function skipMeal(meal: Meal, date: ISODate = today()) {
  const prev = existingLog(date, meal.id);
  const log: NutritionLog = {
    id: prev?.id ?? uid(), user_id: userId(), date, meal_id: meal.id, status: "skipped", snoozed_until: null,
    items: [], notes: prev?.notes ?? null, logged_at: nowISO(),
  };
  const ok = await S().upsert("nutrition_logs", log);
  if (ok) S().toast({ kind: "info", text: `${meal.name} סומנה כדילוג`, action: { label: "ביטול", run: () => void undoMealLog(log.id, prev) } });
}

export async function clearMealLog(meal: Meal, date: ISODate = today()) {
  const prev = existingLog(date, meal.id);
  if (prev) await S().remove("nutrition_logs", prev.id);
}

export async function logExtraFood(item: LoggedItem, date: ISODate = today()) {
  const log: NutritionLog = { id: uid(), user_id: userId(), date, meal_id: null, status: "eaten", snoozed_until: null, items: [item], notes: null, logged_at: nowISO() };
  const ok = await S().upsert("nutrition_logs", log);
  if (ok) S().toast({ kind: "success", text: `${item.name} נוסף ליומן` });
  return ok;
}

export async function saveCatalogFood(food: Omit<CatalogFood, "id" | "user_id"> & { id?: string }) {
  const row: CatalogFood = { ...food, id: food.id && !food.id.startsWith("off_") && !food.id.startsWith("usda_") ? food.id : uid(), user_id: userId() };
  const dup = S().food_catalog.find((f) => f.name === row.name && f.brand === row.brand);
  if (dup) return dup;
  await S().upsert("food_catalog", row);
  return row;
}

// ───────────── Water and habits

export async function addWater(ml: number, date: ISODate = today()) {
  const row = { id: uid(), user_id: userId(), date, amount_ml: ml, logged_at: nowISO() };
  const ok = await S().upsert("water_logs", row);
  if (ok) S().toast({ kind: "success", text: `נוספו ${ml} מ״ל`, action: { label: "ביטול", run: () => void S().remove("water_logs", row.id) } });
}

export async function setHabit(habit: import("./types").HabitKey, value: number, date: ISODate = today(), source: "manual" | "apple_health" = "manual") {
  const prev = S().daily_habits.find((h) => h.date === date && h.habit === habit);
  await S().upsert("daily_habits", { id: prev?.id ?? uid(), user_id: userId(), date, habit, value, source });
}

// ───────────── Schedule

export async function setOverride(date: ISODate, itemKey: string, time: HHMM) {
  const prev = S().schedule_overrides.find((o) => o.date === date && o.item_key === itemKey);
  await S().upsert("schedule_overrides", { id: prev?.id ?? uid(), user_id: userId(), date, item_key: itemKey, new_time: time });
}

// ───────────── Workout plan

export async function createWorkoutPlan(name: string, drafts: DraftDay[], opts: { sourceText?: string | null; template?: boolean; active?: boolean } = {}) {
  const u = userId();
  const plan: WorkoutPlan = { id: uid(), user_id: u, name, is_active: opts.active ?? !opts.template, is_template: !!opts.template, source_text: opts.sourceText ?? null, created_at: nowISO() };
  const days: WorkoutDay[] = [];
  const exs: WorkoutDayExercise[] = [];
  const customExercises: Exercise[] = [];
  drafts.forEach((d, i) => {
    const day: WorkoutDay = {
      id: uid(), user_id: u, plan_id: plan.id, weekday: d.weekday, name: d.name, muscle_groups: d.muscle_groups,
      est_minutes: d.is_rest ? 0 : estimateMinutes(d.exercises.map((e) => ({ sets: e.sets, rest_sec: e.rest_sec }))), time: d.is_rest ? null : d.time ?? null,
      is_rest: d.is_rest, sort: i,
    };
    days.push(day);
    d.exercises.forEach((e, j) => {
      let exerciseId = e.exercise_id;
      if (!exerciseId) {
        const custom = makeCustomExercise(e.name);
        customExercises.push(custom);
        exerciseId = custom.id;
      }
      exs.push({ id: uid(), user_id: u, workout_day_id: day.id, exercise_id: exerciseId, sets: e.sets, reps: e.reps, weight_kg: e.weight_kg, rest_sec: e.rest_sec, sort: j, notes: null });
    });
  });
  if (plan.is_active) {
    const others = S().workout_plans.filter((p) => p.is_active && !p.is_template).map((p) => ({ ...p, is_active: false }));
    if (others.length) await S().upsert("workout_plans", others);
  }
  if (customExercises.length) await S().upsert("exercises", customExercises);
  const ok = (await S().upsert("workout_plans", plan)) && (await S().upsert("workout_days", days)) && (await S().upsert("workout_day_exercises", exs));
  return ok ? plan : null;
}

export function makeCustomExercise(name: string) {
  return {
    id: uid(), user_id: userId(), name_he: name, name_en: "", category: "legs" as const, primary: [], secondary: [], equipment: [],
    difficulty: "intermediate" as const, movement: "isolation" as const, instructions: [], breathing: "", mistakes: [], tips: [],
    range_of_motion: "", safety: [], stresses: [], rig: null,
  };
}

export function estimateMinutes(items: { sets: number; rest_sec: number }[]) {
  // ~45 s of work per set plus the planned rest, plus 10 minutes of warm-up.
  const sec = items.reduce((a, e) => a + e.sets * (45 + e.rest_sec), 0);
  return Math.max(10, Math.round(sec / 60 + 10));
}

export async function recomputeDayEstimate(dayId: string) {
  const day = S().workout_days.find((d) => d.id === dayId);
  if (!day) return;
  const items = S().workout_day_exercises.filter((e) => e.workout_day_id === dayId);
  await S().upsert("workout_days", { ...day, est_minutes: day.is_rest ? 0 : estimateMinutes(items) });
}

export async function setActiveWorkoutPlan(id: string) {
  await S().upsert("workout_plans", S().workout_plans.map((p) => ({ ...p, is_active: p.id === id && !p.is_template })));
}

export async function deleteWorkoutPlan(id: string) {
  const dayIds = S().workout_days.filter((d) => d.plan_id === id).map((d) => d.id);
  await S().remove("workout_day_exercises", S().workout_day_exercises.filter((e) => dayIds.includes(e.workout_day_id)).map((e) => e.id));
  await S().remove("workout_days", dayIds);
  await S().remove("workout_plans", id);
}

/** Move a workout to another weekday. If that day is taken, the two swap. */
export async function moveWorkoutDay(dayId: string, toWeekday: number) {
  const day = S().workout_days.find((d) => d.id === dayId);
  if (!day) return;
  const other = S().workout_days.find((d) => d.plan_id === day.plan_id && d.weekday === toWeekday && d.id !== dayId);
  const rows: WorkoutDay[] = [{ ...day, weekday: toWeekday }];
  if (other) rows.push({ ...other, weekday: day.weekday });
  await S().upsert("workout_days", rows);
}

/** Save a day (with its exercises) as a reusable template, or copy a template into the active plan. */
export async function duplicateDay(dayId: string, target: { planId: string; weekday: number | null; asTemplateName?: string }) {
  const day = S().workout_days.find((d) => d.id === dayId);
  if (!day) return null;
  const u = userId();
  let planId = target.planId;
  if (target.asTemplateName) {
    const tpl: WorkoutPlan = { id: uid(), user_id: u, name: target.asTemplateName, is_active: false, is_template: true, source_text: null, created_at: nowISO() };
    await S().upsert("workout_plans", tpl);
    planId = tpl.id;
  }
  const copy: WorkoutDay = { ...day, id: uid(), plan_id: planId, weekday: target.weekday };
  const exs = S().workout_day_exercises.filter((e) => e.workout_day_id === dayId).map((e) => ({ ...e, id: uid(), workout_day_id: copy.id }));
  if (target.weekday != null) {
    const clash = S().workout_days.find((d) => d.plan_id === planId && d.weekday === target.weekday);
    if (clash) await S().upsert("workout_days", { ...clash, weekday: null });
  }
  await S().upsert("workout_days", copy);
  await S().upsert("workout_day_exercises", exs);
  return copy;
}

// ───────────── Live workout

export async function startWorkout(day: WorkoutDay | null, name?: string): Promise<WorkoutSession | null> {
  const open = S().workout_sessions.find((w) => w.status === "in_progress");
  if (open) return open;
  const session: WorkoutSession = {
    id: uid(), user_id: userId(), workout_day_id: day?.id ?? null, name: name ?? day?.name ?? "אימון חופשי",
    date: today(), started_at: nowISO(), ended_at: null, status: "in_progress", notes: null,
  };
  return (await S().upsert("workout_sessions", session)) ? session : null;
}

export async function logSet(sessionId: string, exerciseId: string, setIndex: number, reps: number, weight: number) {
  const set: WorkoutSet = { id: uid(), user_id: userId(), session_id: sessionId, exercise_id: exerciseId, set_index: setIndex, reps, weight_kg: weight, completed_at: nowISO(), is_pr: false };
  const prs = detectPRs(set, S().workout_sets);
  if (prs.length) set.is_pr = true;
  const ok = await S().upsert("workout_sets", set);
  if (!ok) return { set: null, prs: [] };
  if (prs.length) {
    const date = today();
    const rows: PersonalRecord[] = prs.map((p) => ({ id: uid(), user_id: userId(), exercise_id: p.exercise_id, kind: p.kind, value: p.value, weight_kg: set.weight_kg, reps: set.reps, date, set_id: set.id }));
    await S().upsert("personal_records", rows);
  }
  return { set, prs };
}

export async function deleteSet(setId: string) {
  await S().remove("personal_records", S().personal_records.filter((p) => p.set_id === setId).map((p) => p.id));
  await S().remove("workout_sets", setId);
}

export async function finishWorkout(sessionId: string, notes: string | null) {
  const s = S().workout_sessions.find((w) => w.id === sessionId);
  if (!s) return;
  await S().upsert("workout_sessions", { ...s, status: "completed", ended_at: nowISO(), notes });
}

export async function abandonWorkout(sessionId: string) {
  const s = S().workout_sessions.find((w) => w.id === sessionId);
  if (!s) return;
  const sets = S().workout_sets.filter((x) => x.session_id === sessionId);
  if (!sets.length) {
    await S().remove("workout_sessions", sessionId);
    return;
  }
  await S().upsert("workout_sessions", { ...s, status: "abandoned", ended_at: nowISO() });
}
