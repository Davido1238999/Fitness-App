import type { Profile, Snapshot, TableName, Tables } from "../types";

/**
 * Storage backend. The app keeps one in-memory copy of the signed-in user's
 * data (a personal app holds little), and every write goes through here.
 */
export interface DataAdapter {
  readonly kind: "local" | "supabase";
  loadAll(): Promise<Snapshot>;
  saveProfile(profile: Profile): Promise<void>;
  upsert<T extends TableName>(table: T, rows: Tables[T][]): Promise<void>;
  remove<T extends TableName>(table: T, ids: string[]): Promise<void>;
  uploadPhoto(file: Blob, path: string): Promise<string>;
  photoUrl(path: string): Promise<string>;
  deletePhoto(path: string): Promise<void>;
}

export function emptySnapshot(): Snapshot {
  return {
    profile: null,
    nutrition_plans: [], meals: [], food_items: [], food_catalog: [], nutrition_logs: [],
    workout_plans: [], workout_days: [], workout_day_exercises: [], exercises: [],
    workout_sessions: [], workout_sets: [], body_measurements: [], progress_photos: [],
    water_logs: [], reminders: [], daily_habits: [], personal_records: [], schedule_overrides: [],
  };
}
