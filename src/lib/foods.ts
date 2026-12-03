import type { CatalogFood } from "./types";
import { fromCatalog, round1, type Macros } from "./nutrition";

/*
 * Reference values per 100 g from USDA FoodData Central (SR Legacy averages).
 * These are generic averages, so the app always marks them as estimates;
 * packaged products should use the label (or Open Food Facts, also marked).
 */
type Ref = Omit<CatalogFood, "user_id" | "brand" | "barcode" | "source" | "source_ref"> & { aliases: string[] };

const REF: Ref[] = [
  { id: "usda_egg", name: "ביצה", aliases: ["ביצה", "ביצים", "ביצה שלמה", "egg"], kcal_100g: 143, protein_100g: 12.6, carbs_100g: 0.7, fat_100g: 9.5, unit_grams: 50 },
  { id: "usda_egg_white", name: "חלבון ביצה", aliases: ["חלבון ביצה", "חלבונים", "חלבוני ביצה"], kcal_100g: 52, protein_100g: 10.9, carbs_100g: 0.7, fat_100g: 0.2, unit_grams: 33 },
  { id: "usda_chicken_breast_cooked", name: "חזה עוף מבושל", aliases: ["חזה עוף", "חזה עוף מבושל", "חזה עוף צלוי", "עוף"], kcal_100g: 165, protein_100g: 31, carbs_100g: 0, fat_100g: 3.6, unit_grams: null },
  { id: "usda_chicken_breast_raw", name: "חזה עוף נא", aliases: ["חזה עוף נא"], kcal_100g: 120, protein_100g: 22.5, carbs_100g: 0, fat_100g: 2.6, unit_grams: null },
  { id: "usda_beef_90", name: "בקר טחון 90% רזה (נא)", aliases: ["בשר טחון", "בקר טחון"], kcal_100g: 176, protein_100g: 20, carbs_100g: 0, fat_100g: 10, unit_grams: null },
  { id: "usda_salmon", name: "סלמון (נא)", aliases: ["סלמון"], kcal_100g: 208, protein_100g: 20.4, carbs_100g: 0, fat_100g: 13.4, unit_grams: null },
  { id: "usda_tuna_water", name: "טונה במים (מסוננת)", aliases: ["טונה", "טונה במים"], kcal_100g: 116, protein_100g: 25.5, carbs_100g: 0, fat_100g: 0.8, unit_grams: null },
  { id: "usda_tofu_firm", name: "טופו קשה", aliases: ["טופו"], kcal_100g: 144, protein_100g: 17.3, carbs_100g: 2.8, fat_100g: 8.7, unit_grams: null },
  { id: "usda_greek_yogurt_0", name: "יוגורט יווני 0%", aliases: ["יוגורט יווני", "יוגורט"], kcal_100g: 59, protein_100g: 10.2, carbs_100g: 3.6, fat_100g: 0.4, unit_grams: null },
  { id: "usda_milk_325", name: "חלב 3%", aliases: ["חלב"], kcal_100g: 61, protein_100g: 3.2, carbs_100g: 4.8, fat_100g: 3.3, unit_grams: null },
  { id: "usda_rice_white_cooked", name: "אורז לבן מבושל", aliases: ["אורז", "אורז לבן", "אורז מבושל"], kcal_100g: 130, protein_100g: 2.7, carbs_100g: 28.2, fat_100g: 0.3, unit_grams: null },
  { id: "usda_pasta_cooked", name: "פסטה מבושלת", aliases: ["פסטה", "פסטה מבושלת"], kcal_100g: 158, protein_100g: 5.8, carbs_100g: 30.9, fat_100g: 0.9, unit_grams: null },
  { id: "usda_oats", name: "שיבולת שועל", aliases: ["שיבולת שועל", "קוואקר", "שיבולת"], kcal_100g: 389, protein_100g: 16.9, carbs_100g: 66.3, fat_100g: 6.9, unit_grams: null },
  { id: "usda_bread_ww", name: "לחם מחיטה מלאה", aliases: ["לחם", "לחם מלא", "פרוסת לחם", "לחם מחיטה מלאה"], kcal_100g: 252, protein_100g: 12.5, carbs_100g: 42.7, fat_100g: 3.5, unit_grams: null },
  { id: "usda_potato_boiled", name: "תפוח אדמה מבושל", aliases: ["תפוח אדמה", "תפוחי אדמה"], kcal_100g: 87, protein_100g: 1.9, carbs_100g: 20.1, fat_100g: 0.1, unit_grams: null },
  { id: "usda_sweet_potato_baked", name: "בטטה אפויה", aliases: ["בטטה"], kcal_100g: 90, protein_100g: 2, carbs_100g: 20.7, fat_100g: 0.2, unit_grams: null },
  { id: "usda_lentils_cooked", name: "עדשים מבושלות", aliases: ["עדשים"], kcal_100g: 116, protein_100g: 9, carbs_100g: 20.1, fat_100g: 0.4, unit_grams: null },
  { id: "usda_chickpeas_cooked", name: "חומוס גרגירים מבושל", aliases: ["גרגירי חומוס", "חומוס מבושל"], kcal_100g: 164, protein_100g: 8.9, carbs_100g: 27.4, fat_100g: 2.6, unit_grams: null },
  { id: "usda_banana", name: "בננה", aliases: ["בננה", "בננות"], kcal_100g: 89, protein_100g: 1.1, carbs_100g: 22.8, fat_100g: 0.3, unit_grams: 118 },
  { id: "usda_apple", name: "תפוח עץ", aliases: ["תפוח", "תפוח עץ", "תפוחים"], kcal_100g: 52, protein_100g: 0.3, carbs_100g: 13.8, fat_100g: 0.2, unit_grams: 182 },
  { id: "usda_avocado", name: "אבוקדו", aliases: ["אבוקדו"], kcal_100g: 160, protein_100g: 2, carbs_100g: 8.5, fat_100g: 14.7, unit_grams: null },
  { id: "usda_cucumber", name: "מלפפון", aliases: ["מלפפון", "מלפפונים"], kcal_100g: 15, protein_100g: 0.7, carbs_100g: 3.6, fat_100g: 0.1, unit_grams: null },
  { id: "usda_tomato", name: "עגבנייה", aliases: ["עגבנייה", "עגבניה", "עגבניות"], kcal_100g: 18, protein_100g: 0.9, carbs_100g: 3.9, fat_100g: 0.2, unit_grams: null },
  { id: "usda_broccoli", name: "ברוקולי", aliases: ["ברוקולי"], kcal_100g: 34, protein_100g: 2.8, carbs_100g: 6.6, fat_100g: 0.4, unit_grams: null },
  { id: "usda_almonds", name: "שקדים", aliases: ["שקדים"], kcal_100g: 579, protein_100g: 21.2, carbs_100g: 21.6, fat_100g: 49.9, unit_grams: null },
  { id: "usda_peanut_butter", name: "חמאת בוטנים", aliases: ["חמאת בוטנים"], kcal_100g: 588, protein_100g: 25.1, carbs_100g: 19.6, fat_100g: 50.4, unit_grams: null },
  { id: "usda_olive_oil", name: "שמן זית", aliases: ["שמן זית", "שמן"], kcal_100g: 884, protein_100g: 0, carbs_100g: 0, fat_100g: 100, unit_grams: null },
];

export const REFERENCE_FOODS: CatalogFood[] = REF.map((f) => ({
  id: f.id, name: f.name, kcal_100g: f.kcal_100g, protein_100g: f.protein_100g, carbs_100g: f.carbs_100g, fat_100g: f.fat_100g, unit_grams: f.unit_grams, user_id: "", brand: null, barcode: null, source: "usda", source_ref: "USDA FoodData Central, SR Legacy",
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
  return [...catalog, ...REFERENCE_FOODS].filter((f) => norm(f.name).includes(n) || (f.brand && norm(f.brand).includes(n))).slice(0, limit);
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
