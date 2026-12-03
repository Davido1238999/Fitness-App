// Data model. Field names are snake_case on purpose: they mirror the SQL
// columns in supabase/migrations, so rows move between the local store and
// Supabase without a mapping layer.

export type ID = string;
export type ISODate = string; // "2026-12-03"
export type ISODateTime = string; // full ISO timestamp
export type HHMM = string; // "07:30"

export type Goal = "fat_loss" | "muscle_gain" | "recomp" | "strength" | "endurance";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";
export type Experience = "beginner" | "intermediate" | "advanced";
export type Units = "metric" | "imperial";

export type ReminderType = "meal" | "workout" | "water" | "rest" | "weigh_in" | "photo";

export interface ReminderPrefs {
  enabled: Record<ReminderType, boolean>;
  quiet_start: HHMM; // e.g. "23:00"
  quiet_end: HHMM; // e.g. "06:30"
  water_interval_min: number;
  weigh_in_weekday: number; // 0 = Sunday
  weigh_in_time: HHMM;
  photo_every_days: number;
}

export interface Profile {
  id: ID; // = auth user id (or "local")
  display_name: string;
  age: number | null;
  height_cm: number | null;
  current_weight_kg: number | null;
  target_weight_kg: number | null;
  goal: Goal | null;
  activity_level: ActivityLevel | null;
  experience: Experience | null;
  diet_prefs: string[];
  equipment: string[]; // Equipment keys
  limitations: string[]; // Limitation keys
  units: Units;
  timezone: string;
  calorie_target: number | null;
  protein_target_g: number | null;
  carbs_target_g: number | null;
  fat_target_g: number | null;
  water_goal_ml: number;
  habit_targets: Partial<Record<HabitKey, number>>;
  reminder_prefs: ReminderPrefs;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export type PlanSource = "manual" | "text" | "pdf" | "image" | "ai";

export interface NutritionPlan {
  id: ID;
  user_id: ID;
  name: string;
  is_active: boolean;
  source: PlanSource;
  source_text: string | null;
  created_at: ISODateTime;
}

export interface Meal {
  id: ID;
  user_id: ID;
  plan_id: ID;
  name: string;
  time: HHMM;
  days: number[]; // weekdays 0-6; empty = every day
  sort: number;
  notes: string | null;
}

/** Where a nutrition value came from. Anything not "label"/"user" is shown as an estimate. */
export type NutritionSource = "user" | "label" | "usda" | "openfoodfacts" | "ai_estimate" | "missing";

export interface FoodItem {
  id: ID;
  user_id: ID;
  meal_id: ID;
  name: string;
  quantity: number;
  unit: string; // "g" | "ml" | "unit" | "slice" | "tbsp" | free text
  grams: number | null; // grams this quantity weighs, when known
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  source: NutritionSource;
  sort: number;
}

/** A food in the user's personal catalog, values per 100 g. Used for search and alternatives. */
export interface CatalogFood {
  id: ID;
  user_id: ID;
  name: string;
  brand: string | null;
  barcode: string | null;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
  unit_grams: number | null; // grams per one unit (egg, slice) when known
  source: NutritionSource;
  source_ref: string | null; // e.g. USDA FDC id or OFF code
}

/** What was actually eaten, kept apart from the plan. */
export interface LoggedItem {
  name: string;
  quantity: number;
  unit: string;
  grams: number | null;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  source: NutritionSource;
  planned_item_id: ID | null;
}

export type MealLogStatus = "eaten" | "skipped" | "snoozed";

export interface NutritionLog {
  id: ID;
  user_id: ID;
  date: ISODate;
  meal_id: ID | null; // null = extra food outside the plan
  status: MealLogStatus;
  snoozed_until: ISODateTime | null;
  items: LoggedItem[];
  notes: string | null;
  logged_at: ISODateTime;
}

export interface WorkoutPlan {
  id: ID;
  user_id: ID;
  name: string;
  is_active: boolean;
  is_template: boolean;
  source_text: string | null;
  created_at: ISODateTime;
}

export interface WorkoutDay {
  id: ID;
  user_id: ID;
  plan_id: ID;
  weekday: number | null; // 0-6, null = not scheduled (template / unassigned)
  name: string;
  muscle_groups: MuscleGroup[];
  est_minutes: number;
  time: HHMM | null;
  is_rest: boolean;
  sort: number;
}

export interface WorkoutDayExercise {
  id: ID;
  user_id: ID;
  workout_day_id: ID;
  exercise_id: ID;
  sets: number;
  reps: string; // "8-10" or "12"
  weight_kg: number | null;
  rest_sec: number;
  sort: number;
  notes: string | null;
}

export type MuscleGroup =
  | "chest" | "back" | "lats" | "traps" | "shoulders" | "biceps" | "triceps" | "forearms"
  | "abs" | "obliques" | "lower_back" | "glutes" | "quads" | "hamstrings" | "calves" | "adductors" | "cardio" | "mobility";

export type Difficulty = "beginner" | "intermediate" | "advanced";
export type MovementType = "push" | "pull" | "squat" | "hinge" | "lunge" | "carry" | "core" | "isolation" | "cardio" | "mobility";

export interface Exercise {
  id: ID;
  user_id: ID | null; // null = built-in library
  name_he: string;
  name_en: string;
  category: ExerciseCategory;
  primary: MuscleGroup[];
  secondary: MuscleGroup[];
  equipment: string[];
  difficulty: Difficulty;
  movement: MovementType;
  instructions: string[];
  breathing: string;
  mistakes: string[];
  tips: string[];
  range_of_motion: string;
  safety: string[];
  stresses: string[]; // Limitation keys this exercise loads heavily
  rig: string | null; // key into the animation library, null = no animation
}

export type ExerciseCategory =
  | "chest" | "back" | "shoulders" | "biceps" | "triceps" | "legs" | "glutes" | "abs" | "cardio" | "mobility";

export interface ExerciseMedia {
  id: ID;
  exercise_id: ID;
  kind: "svg_rig" | "image" | "video" | "lottie";
  ref: string;
  verified: boolean;
  notes: string | null;
}

export interface WorkoutSession {
  id: ID;
  user_id: ID;
  workout_day_id: ID | null;
  name: string;
  date: ISODate;
  started_at: ISODateTime;
  ended_at: ISODateTime | null;
  status: "in_progress" | "completed" | "abandoned";
  notes: string | null;
}

export interface WorkoutSet {
  id: ID;
  user_id: ID;
  session_id: ID;
  exercise_id: ID;
  set_index: number;
  reps: number;
  weight_kg: number;
  completed_at: ISODateTime;
  is_pr: boolean;
}

export interface BodyMeasurement {
  id: ID;
  user_id: ID;
  date: ISODate;
  weight_kg: number | null;
  body_fat_pct: number | null;
  waist_cm: number | null;
  chest_cm: number | null;
  arm_cm: number | null;
  thigh_cm: number | null;
  notes: string | null;
}

export interface ProgressPhoto {
  id: ID;
  user_id: ID;
  date: ISODate;
  storage_path: string;
  pose: "front" | "side" | "back";
  notes: string | null;
}

export interface WaterLog {
  id: ID;
  user_id: ID;
  date: ISODate;
  amount_ml: number;
  logged_at: ISODateTime;
}

export interface Reminder {
  id: ID;
  user_id: ID;
  type: ReminderType;
  title: string;
  time: HHMM;
  days: number[];
  enabled: boolean;
}

export type HabitKey =
  | "steps" | "sleep_h" | "walk_min" | "cardio_min" | "stretch_min" | "active_min"
  | "resting_hr" | "avg_hr" | "active_kcal";

export interface DailyHabit {
  id: ID;
  user_id: ID;
  date: ISODate;
  habit: HabitKey;
  value: number;
  source: "manual" | "apple_health";
}

export interface PersonalRecord {
  id: ID;
  user_id: ID;
  exercise_id: ID;
  kind: "weight" | "e1rm" | "reps_at_weight" | "volume";
  value: number;
  weight_kg: number;
  reps: number;
  date: ISODate;
  set_id: ID | null;
}

export interface ScheduleOverride {
  id: ID;
  user_id: ID;
  date: ISODate;
  item_key: string; // "meal:<id>" | "workout:<dayId>"
  new_time: HHMM;
}

export interface Tables {
  nutrition_plans: NutritionPlan;
  meals: Meal;
  food_items: FoodItem;
  food_catalog: CatalogFood;
  nutrition_logs: NutritionLog;
  workout_plans: WorkoutPlan;
  workout_days: WorkoutDay;
  workout_day_exercises: WorkoutDayExercise;
  exercises: Exercise;
  workout_sessions: WorkoutSession;
  workout_sets: WorkoutSet;
  body_measurements: BodyMeasurement;
  progress_photos: ProgressPhoto;
  water_logs: WaterLog;
  reminders: Reminder;
  daily_habits: DailyHabit;
  personal_records: PersonalRecord;
  schedule_overrides: ScheduleOverride;
}

export type TableName = keyof Tables;
export const TABLES: TableName[] = [
  "nutrition_plans", "meals", "food_items", "food_catalog", "nutrition_logs",
  "workout_plans", "workout_days", "workout_day_exercises", "exercises",
  "workout_sessions", "workout_sets", "body_measurements", "progress_photos",
  "water_logs", "reminders", "daily_habits", "personal_records", "schedule_overrides",
];

export type Snapshot = { [K in TableName]: Tables[K][] } & { profile: Profile | null };
