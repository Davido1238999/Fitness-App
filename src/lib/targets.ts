import type { ActivityLevel, Goal, Profile } from "./types";

/*
 * Optional calculator the user can run from settings. Nothing is applied
 * automatically: the result is shown as a suggestion with its formula.
 * BMR: Mifflin-St Jeor (1990). Activity multipliers: standard factors.
 * Sex is not stored in the profile, so the user picks it for the calculation.
 */
const ACTIVITY: Record<ActivityLevel, number> = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 };
export const ACTIVITY_HE: Record<ActivityLevel, string> = {
  sedentary: "יושבני", light: "פעילות קלה (1–3 אימונים)", moderate: "בינונית (3–5 אימונים)", active: "גבוהה (6–7 אימונים)", very_active: "גבוהה מאוד (עבודה פיזית + אימונים)",
};
const GOAL_ADJ: Record<Goal, number> = { fat_loss: -0.18, muscle_gain: 0.1, recomp: -0.05, strength: 0.05, endurance: 0 };

export function suggestTargets(p: Profile, sex: "male" | "female") {
  if (!p.current_weight_kg || !p.height_cm || !p.age || !p.activity_level || !p.goal) return null;
  const bmr = 10 * p.current_weight_kg + 6.25 * p.height_cm - 5 * p.age + (sex === "male" ? 5 : -161);
  const tdee = bmr * ACTIVITY[p.activity_level];
  const calories = Math.round((tdee * (1 + GOAL_ADJ[p.goal])) / 10) * 10;
  // Protein 1.6–2.2 g/kg is the commonly cited range for people who lift; use the middle.
  const protein = Math.round(p.current_weight_kg * (p.goal === "fat_loss" || p.goal === "recomp" ? 2.0 : 1.8));
  const fat = Math.round((calories * 0.27) / 9);
  const carbs = Math.max(0, Math.round((calories - protein * 4 - fat * 9) / 4));
  return { bmr: Math.round(bmr), tdee: Math.round(tdee), calories, protein, carbs, fat };
}
