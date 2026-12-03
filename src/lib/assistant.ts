import { dayGoals, exerciseById, streaks, trainingIntelligence, weeklyReport } from "./analytics";
import { addDays, rangeDays, today, weekStart, WEEKDAYS_HE } from "./dates";
import { consumedForDay, sumMacros } from "./nutrition";
import { GOAL_HE } from "./profile";
import { activeWorkoutPlan, plannedMealsFor, workoutForDate } from "./schedule";
import type { Snapshot } from "./types";

export interface AssistantAnswer {
  facts: string[];
  advice: string[];
  missing: string[];
  proposal: { summary: string; calorie_target: number | null; protein_target_g: number | null; carbs_target_g: number | null; fat_target_g: number | null } | null;
}

/** A compact, numbers-only summary of the user's data for the assistant. */
export function buildContext(s: Snapshot) {
  const t = today();
  const p = s.profile!;
  const eaten = consumedForDay(s.nutrition_logs, t);
  const last14 = rangeDays(addDays(t, -13), t).map((d) => ({ date: d, ...round(consumedForDay(s.nutrition_logs, d)) })).filter((d) => d.calories > 0);
  const wr = weeklyReport(s, weekStart(t));
  const plan = activeWorkoutPlan(s);
  const days = plan ? s.workout_days.filter((d) => d.plan_id === plan.id).map((d) => ({ day: d.weekday != null ? WEEKDAYS_HE[d.weekday] : null, name: d.name, rest: d.is_rest, exercises: s.workout_day_exercises.filter((e) => e.workout_day_id === d.id).map((e) => `${exerciseById(s, e.exercise_id)?.name_he} ${e.sets}x${e.reps}${e.weight_kg ? ` @${e.weight_kg}kg` : ""}`) })) : [];
  const weights = s.body_measurements.filter((m) => m.weight_kg != null).sort((a, b) => a.date.localeCompare(b.date)).slice(-12).map((m) => ({ date: m.date, kg: m.weight_kg }));
  const todayMeals = plannedMealsFor(s, t).map((m) => {
    const log = s.nutrition_logs.find((l) => l.date === t && l.meal_id === m.id);
    return { name: m.name, time: m.time, status: log?.status ?? "pending", planned_kcal: Math.round(sumMacros(s.food_items.filter((f) => f.meal_id === m.id)).calories) };
  });
  return {
    today: t,
    profile: { age: p.age, height_cm: p.height_cm, weight_kg: p.current_weight_kg, target_weight_kg: p.target_weight_kg, goal: p.goal ? GOAL_HE[p.goal] : null, activity: p.activity_level, experience: p.experience, limitations: p.limitations, equipment: p.equipment, diet_prefs: p.diet_prefs },
    targets: { calories: p.calorie_target, protein_g: p.protein_target_g, carbs_g: p.carbs_target_g, fat_g: p.fat_target_g, water_ml: p.water_goal_ml },
    today_eaten: round(eaten),
    today_meals: todayMeals,
    today_workout: workoutForDate(s, t)?.name ?? null,
    nutrition_last_14_days: last14,
    weights,
    this_week: { workouts_done: wr.workouts.done, workouts_planned: wr.workouts.planned, meals_done: wr.meals.done, meals_planned: wr.meals.total, avg_calories: Math.round(wr.avg.calories), avg_protein: Math.round(wr.avg.protein_g), days_goals_met: wr.daysMet },
    workout_plan: days,
    training_trends: trainingIntelligence(s, t).map((x) => ({ exercise: x.name, verdict: x.verdict, best_recent: x.bestRecent, best_before: x.bestBefore, change_pct: x.changePct, sessions: x.sessions })),
    recent_prs: s.personal_records.slice(-10).map((r) => ({ exercise: exerciseById(s, r.exercise_id)?.name_he, kind: r.kind, weight: r.weight_kg, reps: r.reps, date: r.date })),
    streak: streaks(s, t).current,
  };
}

function round(m: { calories: number; protein_g: number; carbs_g: number; fat_g: number }) {
  return { calories: Math.round(m.calories), protein_g: Math.round(m.protein_g), carbs_g: Math.round(m.carbs_g), fat_g: Math.round(m.fat_g) };
}

/**
 * Offline answers when no AI key is configured. Covers the common
 * data questions; anything else says plainly that it needs the AI.
 */
export function localAnswer(q: string, s: Snapshot): AssistantAnswer {
  const t = today();
  const p = s.profile!;
  const out: AssistantAnswer = { facts: [], advice: [], missing: [], proposal: null };
  const eaten = consumedForDay(s.nutrition_logs, t);
  if (/חלבון|קלורי|אכלתי|נשאר|מאקרו|פחמ|שומן/.test(q)) {
    out.facts.push(`היום נרשמו ${Math.round(eaten.calories)} קק״ל: ${Math.round(eaten.protein_g)} ג׳ חלבון, ${Math.round(eaten.carbs_g)} ג׳ פחמימות, ${Math.round(eaten.fat_g)} ג׳ שומן.`);
    if (p.calorie_target) out.facts.push(`היעד היומי ${p.calorie_target} קק״ל, ${eaten.calories <= p.calorie_target ? `נשארו ${Math.round(p.calorie_target - eaten.calories)}` : `חריגה של ${Math.round(eaten.calories - p.calorie_target)}`}.`);
    if (p.protein_target_g) out.facts.push(`חסרים ${Math.max(0, Math.round(p.protein_target_g - eaten.protein_g))} ג׳ חלבון ליעד של ${p.protein_target_g} ג׳.`);
    else out.missing.push("לא הוגדר יעד חלבון בפרופיל.");
    const left = plannedMealsFor(s, t).filter((m) => !s.nutrition_logs.some((l) => l.date === t && l.meal_id === m.id));
    if (left.length) out.facts.push(`נותרו בתפריט היום: ${left.map((m) => `${m.name} (${m.time})`).join(", ")}.`);
  }
  if (/אימון|תרגיל|כוח|תקוע|מתקדם|שיא/.test(q)) {
    const tr = trainingIntelligence(s, t);
    const wd = workoutForDate(s, t);
    out.facts.push(wd ? (wd.is_rest ? "היום יום מנוחה לפי התוכנית." : `האימון של היום: ${wd.name}.`) : "אין אימון מתוכנן להיום.");
    for (const x of tr.filter((x) => x.verdict === "plateau" || x.verdict === "regressing").slice(0, 4)) out.facts.push(`${x.name}: ${x.verdict === "plateau" ? "דריכה במקום" : "ירידה"} (${x.bestBefore} ← ${x.bestRecent}).`);
    for (const x of tr.filter((x) => x.verdict === "progressing").slice(0, 3)) out.facts.push(`${x.name}: מתקדם, +${x.changePct}%.`);
    if (!tr.length) out.missing.push("אין עדיין מספיק אימונים רשומים לניתוח מגמות.");
    if (tr.some((x) => x.verdict === "plateau")) out.advice.push("בדריכה במקום אפשר לשנות טווח חזרות, להוסיף סט, או להחליף לווריאציה דומה לכמה שבועות.");
  }
  if (/משקל|ירידה|עלייה|שקיל/.test(q)) {
    const w = s.body_measurements.filter((m) => m.weight_kg != null).sort((a, b) => a.date.localeCompare(b.date));
    if (w.length >= 2) out.facts.push(`מ-${w[0].date} ועד ${w[w.length - 1].date} המשקל השתנה ב-${(w[w.length - 1].weight_kg! - w[0].weight_kg!).toFixed(1)} ק״ג (${w.length} שקילות).`);
    else out.missing.push("צריך לפחות שתי שקילות כדי לחשב מגמה.");
  }
  if (/שבוע|סיכום|דוח/.test(q)) {
    const wr = weeklyReport(s, weekStart(t));
    out.facts.push(`השבוע: ${wr.workouts.done}/${wr.workouts.planned} אימונים, ${wr.meals.done}/${wr.meals.total} ארוחות, ממוצע ${Math.round(wr.avg.calories)} קק״ל ו-${Math.round(wr.avg.protein_g)} ג׳ חלבון בימים עם רישום.`);
    const g = dayGoals(s, t);
    out.facts.push(`היום: ${g.meals.done}/${g.meals.total} ארוחות, ${g.water.ml}/${g.water.goal} מ״ל מים.`);
  }
  if (!out.facts.length && !out.missing.length) {
    out.missing.push("בלי חיבור ל-AI אני עונה רק על שאלות נתונים: קלוריות וחלבון היום, אימון היום ומגמות כוח, שינוי במשקל וסיכום שבועי. כדי לשאול כל שאלה, יש להגדיר ANTHROPIC_API_KEY בשרת.");
  }
  return out;
}
