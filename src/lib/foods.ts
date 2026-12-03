import type { CatalogFood } from "./types";
import { fromCatalog, round1, type Macros } from "./nutrition";
import { FOOD_DB } from "./food-db";

/*
 * Reference values per 100 g from USDA FoodData Central (SR Legacy averages).
 * These are generic averages, so the app always marks them as estimates;
 * packaged products should use the label (or Open Food Facts, also marked).
 */
type Ref = Omit<CatalogFood, "user_id" | "brand" | "barcode" | "source" | "source_ref"> & { aliases: string[]; source_ref: string };

const REF_NOTE = {
  usda: "USDA FoodData Central, ערך ממוצע",
  dish: "ממוצע מתכונים ותוויות נפוצים, משוער",
} as const;

export const REF: Ref[] = FOOD_DB.map(([id, name, aliases, kcal, p, c, f, unit, kind]) => ({
  id: `usda_${id}`, name, aliases: aliases.split("|"), kcal_100g: kcal, protein_100g: p, carbs_100g: c, fat_100g: f, unit_grams: unit, source_ref: REF_NOTE[kind],
}));

export const REFERENCE_FOODS: CatalogFood[] = REF.map((f) => ({
  id: f.id, name: f.name, kcal_100g: f.kcal_100g, protein_100g: f.protein_100g, carbs_100g: f.carbs_100g, fat_100g: f.fat_100g, unit_grams: f.unit_grams, user_id: "", brand: null, barcode: null, source: "usda", source_ref: f.source_ref,
}));
const ALIASES = REF.map((r) => ({ id: r.id, aliases: r.aliases.map(norm) }));

export function norm(s: string) {
  return s.trim().toLowerCase().replace(/[״"'׳.,()]/g, "").replace(/\s+/g, " ");
}

/** Find a reference food whose alias appears in the given name. Longest alias wins. */
export function matchReference(name: string): CatalogFood | null {
  const n = norm(name);
  let best: { id: string; len: number } | null = null;
  for (const a of ALIASES) for (const al of a.aliases) if (n.includes(al) && (!best || al.length > best.len)) best = { id: a.id, len: al.length };
  return best ? REFERENCE_FOODS.find((f) => f.id === best!.id)! : null;
}

export function searchFoods(catalog: CatalogFood[], q: string, limit = 20): CatalogFood[] {
  const n = norm(q);
  if (!n) return [...catalog, ...REFERENCE_FOODS].slice(0, limit);
  const aliasHit = new Set(ALIASES.filter((a) => a.aliases.some((al) => al.includes(n))).map((a) => a.id));
  return [...catalog, ...REFERENCE_FOODS].filter((f) => norm(f.name).includes(n) || aliasHit.has(f.id) || (f.brand && norm(f.brand).includes(n))).slice(0, limit);
}

// ───────────── Open Food Facts (packaged products, crowd-sourced label data)

export async function searchOpenFoodFacts(q: string, signal?: AbortSignal): Promise<CatalogFood[]> {
  const fields = "code,product_name,product_name_he,brands,nutriments";
  const isBarcode = /^\d{8,14}$/.test(q.trim());
  const url = isBarcode
    ? `https://world.openfoodfacts.org/api/v2/product/${q.trim()}.json?fields=${fields}`
    : `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=15&fields=${fields}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Open Food Facts החזיר ${res.status}`);
  const data = await res.json();
  const products = isBarcode ? (data.product ? [data.product] : []) : (data.products ?? []);
  return products
    .map((p: OFFProduct): CatalogFood | null => {
      const n = p.nutriments ?? {};
      const kcal = n["energy-kcal_100g"] ?? (n.energy_100g ? n.energy_100g / 4.184 : undefined);
      if (kcal == null || n.proteins_100g == null) return null;
      return {
        id: `off_${p.code}`, user_id: "", name: p.product_name_he || p.product_name || "מוצר ללא שם", brand: p.brands ?? null, barcode: p.code ?? null,
        kcal_100g: round1(kcal), protein_100g: round1(n.proteins_100g ?? 0), carbs_100g: round1(n.carbohydrates_100g ?? 0), fat_100g: round1(n.fat_100g ?? 0),
        unit_grams: null, source: "openfoodfacts", source_ref: `openfoodfacts.org/product/${p.code}`,
      };
    })
    .filter(Boolean) as CatalogFood[];
}
interface OFFProduct {
  code?: string;
  product_name?: string;
  product_name_he?: string;
  brands?: string;
  nutriments?: Record<string, number | undefined>;
}

// ───────────── Smart alternatives

export interface Alternative {
  food: CatalogFood;
  grams: number;
  macros: Macros;
  similarity: number; // 0..1
  delta: Macros; // relative to the original item
}

/**
 * Suggest replacements for a missing food. Candidates are matched on macro
 * profile (share of calories from protein/carbs/fat), then sized to match
 * the original's protein — or calories, for low-protein foods.
 */
export function alternativesFor(original: Macros, catalog: CatalogFood[], excludeName: string, limit = 6): Alternative[] {
  const prof = (p: number, c: number, f: number) => {
    const t = p * 4 + c * 4 + f * 9 || 1;
    return [(p * 4) / t, (c * 4) / t, (f * 9) / t];
  };
  const target = prof(original.protein_g, original.carbs_g, original.fat_g);
  const byProtein = original.protein_g >= 8 && (original.protein_g * 4) / Math.max(1, original.calories) > 0.25;
  const seen = new Set<string>();
  const out: Alternative[] = [];
  for (const food of [...catalog, ...REFERENCE_FOODS]) {
    const key = norm(food.name);
    if (seen.has(key) || key === norm(excludeName) || !food.kcal_100g) continue;
    seen.add(key);
    const p = prof(food.protein_100g, food.carbs_100g, food.fat_100g);
    const d = Math.hypot(p[0] - target[0], p[1] - target[1], p[2] - target[2]);
    const similarity = Math.max(0, 1 - d / Math.SQRT2);
    const grams = byProtein
      ? food.protein_100g > 0 ? (original.protein_g / food.protein_100g) * 100 : Infinity
      : (original.calories / food.kcal_100g) * 100;
    if (!Number.isFinite(grams) || grams <= 0 || grams > 600) continue;
    const g = Math.round(grams / 5) * 5 || 5;
    const macros = fromCatalog(food, g);
    out.push({
      food, grams: g, macros, similarity,
      delta: {
        calories: macros.calories - original.calories,
        protein_g: round1(macros.protein_g - original.protein_g),
        carbs_g: round1(macros.carbs_g - original.carbs_g),
        fat_g: round1(macros.fat_g - original.fat_g),
      },
    });
  }
  return out.sort((a, b) => b.similarity - a.similarity).slice(0, limit);
}
