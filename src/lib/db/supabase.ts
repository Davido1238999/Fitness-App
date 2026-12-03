import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { TABLES, type Profile, type Snapshot, type TableName, type Tables } from "../types";
import { emptySnapshot, type DataAdapter } from "./adapter";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const supabaseConfigured = Boolean(url && anon);

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (!url || !anon) throw new Error("Supabase is not configured");
  client ??= createClient(url, anon, { auth: { persistSession: true, autoRefreshToken: true } });
  return client;
}

const PHOTO_BUCKET = "progress-photos";

/**
 * Reads and writes the signed-in user's rows. Row Level Security in the
 * migrations restricts every table to `user_id = auth.uid()`, so the
 * filters here are for efficiency, not for access control.
 */
export class SupabaseAdapter implements DataAdapter {
  readonly kind = "supabase" as const;
  constructor(private userId: string) {}

  async loadAll(): Promise<Snapshot> {
    const sb = supabase();
    const snap = emptySnapshot();
    await Promise.all(
      TABLES.map(async (t) => {
        // The built-in exercise library ships with the app; this table holds only the user's own exercises.
        const { data, error } = await sb.from(t).select("*").eq("user_id", this.userId).limit(10000);
        if (error) throw new Error(`טעינת ${t} נכשלה: ${error.message}`);
        (snap as Record<string, unknown>)[t] = data ?? [];
      }),
    );
    const { data: prof, error } = await sb.from("users_profiles").select("*").eq("id", this.userId).maybeSingle();
    if (error) throw new Error(`טעינת הפרופיל נכשלה: ${error.message}`);
    snap.profile = (prof as Profile | null) ?? null;
    return snap;
  }

  async saveProfile(profile: Profile) {
    const { error } = await supabase().from("users_profiles").upsert({ ...profile, id: this.userId });
    if (error) throw new Error(error.message);
  }

  async upsert<T extends TableName>(table: T, rows: Tables[T][]) {
    if (!rows.length) return;
    const { error } = await supabase().from(table).upsert(rows as object[]);
    if (error) throw new Error(error.message);
  }

  async remove<T extends TableName>(table: T, ids: string[]) {
    if (!ids.length) return;
    const { error } = await supabase().from(table).delete().in("id", ids);
    if (error) throw new Error(error.message);
  }

  async uploadPhoto(file: Blob, path: string) {
    const full = `${this.userId}/${path}`;
    const { error } = await supabase().storage.from(PHOTO_BUCKET).upload(full, file, { upsert: false });
    if (error) throw new Error(error.message);
    return full;
  }

  async photoUrl(path: string) {
    // Private bucket: short-lived signed URL, never a public link.
    const { data, error } = await supabase().storage.from(PHOTO_BUCKET).createSignedUrl(path, 60 * 30);
    if (error || !data) throw new Error(error?.message ?? "לא ניתן לטעון את התמונה");
    return data.signedUrl;
  }

  async deletePhoto(path: string) {
    const { error } = await supabase().storage.from(PHOTO_BUCKET).remove([path]);
    if (error) throw new Error(error.message);
  }
}
