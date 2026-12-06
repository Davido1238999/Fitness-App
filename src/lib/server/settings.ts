import "server-only";
import { DEFAULT_SETTINGS, parseSetting, SETTING_SCHEMAS, type SettingKey, type Settings } from "@/lib/settings-schema";
import { serviceConfigured, serviceDb } from "./supabase";

export { compareVersions } from "@/lib/versions";

const TTL_MS = 30_000;
let cached: { at: number; value: Settings } | null = null;

/** App settings with a 30s in-process cache. Falls back to defaults if the DB is unreachable. */
export async function getSettings(): Promise<Settings> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.value;
  if (!serviceConfigured()) return DEFAULT_SETTINGS;
  const { data, error } = await serviceDb().from("app_settings").select("key, value");
  if (error || !data) return cached?.value ?? DEFAULT_SETTINGS;
  const value = { ...DEFAULT_SETTINGS } as Record<SettingKey, unknown>;
  for (const row of data as { key: string; value: unknown }[]) {
    if (row.key in SETTING_SCHEMAS) value[row.key as SettingKey] = parseSetting(row.key as SettingKey, row.value);
  }
  cached = { at: Date.now(), value: value as Settings };
  return cached.value;
}

/** Drop the cache in this instance (after an admin saves a setting). Other instances catch up within 30s. */
export function invalidateSettings() {
  cached = null;
}
