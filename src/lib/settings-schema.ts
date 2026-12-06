import { z } from "zod";
import { compareVersions, VERSION_RE } from "./versions";

/*
 * Shapes of public.app_settings values. Shared by the server (reading) and the admin
 * console (editing). No secrets here; safe to import anywhere.
 */

export const PRO_MONTHLY = "com.davidfit.fitflow.pro.monthly";
export const PRO_YEARLY = "com.davidfit.fitflow.pro.yearly";
export const PRO_PRODUCTS = [PRO_MONTHLY, PRO_YEARLY] as const;
export type ProProduct = (typeof PRO_PRODUCTS)[number];

const semver = z.string().trim().regex(VERSION_RE, "גרסה בפורמט 1.6 או 1.6.0");
const hostname = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/, "שם מתחם לא תקין");

export const PricingSettings = z.object({
  currency: z.enum(["ILS", "USD", "EUR"]),
  vat_rate: z.number().min(0).max(0.3),
  commission_rate: z.number().min(0).max(0.3),
  products: z.object({
    [PRO_MONTHLY]: z.object({ price: z.number().min(0).max(10000), months: z.literal(1) }),
    [PRO_YEARLY]: z.object({ price: z.number().min(0).max(10000), months: z.literal(12) }),
  }),
});

export const MaintenanceSettings = z.object({
  active: z.boolean(),
  message: z.string().trim().max(300).nullable(),
  blocks_app: z.boolean(),
  blocks_ai: z.boolean(),
});

export const AppVersionSettings = z
  .object({
    minimum: semver.nullable(),
    latest: semver.nullable(),
    message: z.string().trim().max(300).nullable(),
    store_url: z
      .url()
      .refine((u) => /^https:\/\/apps\.apple\.com\//.test(u), "קישור ל-apps.apple.com בלבד")
      .nullable(),
  })
  .refine((v) => !v.minimum || !v.latest || compareVersions(v.minimum, v.latest) <= 0, {
    message: "הגרסה המינימלית לא יכולה להיות חדשה מהגרסה האחרונה",
    path: ["minimum"],
  });

export const SupportSettings = z.object({ email: z.email().nullable() });

export const PromotionsSettings = z.object({ url_allowlist: z.array(hostname).max(20) });

export const AiSettings = z.object({ daily_limit: z.number().int().min(1).max(1000).nullable() });

export const SETTING_SCHEMAS = {
  pricing: PricingSettings,
  maintenance: MaintenanceSettings,
  app_version: AppVersionSettings,
  support: SupportSettings,
  promotions: PromotionsSettings,
  ai: AiSettings,
} as const;

export type SettingKey = keyof typeof SETTING_SCHEMAS;
export type Settings = { [K in SettingKey]: z.infer<(typeof SETTING_SCHEMAS)[K]> };

export const DEFAULT_SETTINGS: Settings = {
  pricing: {
    currency: "ILS",
    vat_rate: 0.18,
    commission_rate: 0.15,
    products: { [PRO_MONTHLY]: { price: 0, months: 1 }, [PRO_YEARLY]: { price: 0, months: 12 } },
  },
  maintenance: { active: false, message: null, blocks_app: false, blocks_ai: true },
  app_version: { minimum: null, latest: null, message: null, store_url: null },
  support: { email: null },
  promotions: { url_allowlist: [] },
  ai: { daily_limit: null },
};

/** Parses a stored value, falling back to the default when it does not match (never throws). */
export function parseSetting<K extends SettingKey>(key: K, value: unknown): Settings[K] {
  const r = SETTING_SCHEMAS[key].safeParse(value);
  return (r.success ? r.data : DEFAULT_SETTINGS[key]) as Settings[K];
}

/** True when the URL is https and its host is in the allowlist (exact or subdomain). */
export function urlAllowed(url: string, allowlist: string[]): boolean {
  let host: string;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    host = u.hostname.toLowerCase();
  } catch {
    return false;
  }
  return allowlist.some((h) => host === h.toLowerCase() || host.endsWith("." + h.toLowerCase()));
}
