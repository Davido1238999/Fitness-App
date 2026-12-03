import type { Goal, Profile, ReminderPrefs } from "./types";
import { nowISO } from "./ids";

export const DEFAULT_REMINDERS: ReminderPrefs = {
  enabled: { meal: true, workout: true, water: true, rest: true, weigh_in: true, photo: true },
  quiet_start: "23:00",
  quiet_end: "06:30",
  water_interval_min: 120,
  weigh_in_weekday: 5,
  weigh_in_time: "07:00",
  photo_every_days: 14,
};

export function defaultProfile(id: string, name = ""): Profile {
  const ts = nowISO();
  return {
    id,
    display_name: name,
    age: null,
    height_cm: null,
    current_weight_kg: null,
    target_weight_kg: null,
    goal: null,
    activity_level: null,
    experience: null,
    diet_prefs: [],
    equipment: ["barbell", "dumbbell", "bench", "cable", "machine", "pullup_bar", "bodyweight", "mat"],
    limitations: [],
    units: "metric",
    timezone: typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "Asia/Jerusalem",
    calorie_target: null,
    protein_target_g: null,
    carbs_target_g: null,
    fat_target_g: null,
    water_goal_ml: 2500,
    habit_targets: { steps: 8000, sleep_h: 7 },
    reminder_prefs: DEFAULT_REMINDERS,
    created_at: ts,
    updated_at: ts,
  };
}

export const GOAL_HE: Record<Goal, string> = {
  fat_loss: "ירידה באחוזי שומן",
  muscle_gain: "עלייה במסת שריר",
  recomp: "Recomposition",
  strength: "שיפור כוח",
  endurance: "שיפור סיבולת",
};

const LB = 2.20462;
export function fmtWeight(kg: number | null | undefined, units: Profile["units"] = "metric", digits = 1) {
  if (kg == null) return "—";
  return units === "imperial" ? `${(kg * LB).toFixed(digits)} lb` : `${kg.toFixed(digits)} ק״ג`;
}
export function weightUnit(units: Profile["units"]) {
  return units === "imperial" ? "lb" : "ק״ג";
}
export function toDisplayWeight(kg: number, units: Profile["units"]) {
  return units === "imperial" ? Math.round(kg * LB * 10) / 10 : kg;
}
export function fromDisplayWeight(v: number, units: Profile["units"]) {
  return units === "imperial" ? v / LB : v;
}
