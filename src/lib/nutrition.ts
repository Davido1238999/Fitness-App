import type { CatalogFood, FoodItem, LoggedItem, Meal, NutritionLog, NutritionSource, ISODate } from "./types";
import { weekday } from "./dates";

export interface Macros {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}
export const ZERO: Macros = { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };

export function sumMacros(items: Macros[]): Macros {
  return items.reduce(
    (a, b) => ({
      calories: a.calories + (b.calories || 0),
      protein_g: a.protein_g + (b.protein_g || 0),
      carbs_g: a.carbs_g + (b.carbs_g || 0),
      fat_g: a.fat_g + (b.fat_g || 0),
    }),
    { ...ZERO },
  );
}

export function round1(n: number) {
  return Math.round(n * 10) / 10;
}

/** Scale an item's values when the eaten quantity differs from the planned one. */
export function scaleItem<T extends Macros & { quantity: number; grams: number | null }>(item: T, newQty: number): T {
  if (!item.quantity) return { ...item, quantity: newQty };
  const f = newQty / item.quantity;
  return {
    ...item,
    quantity: newQty,
    grams: item.grams == null ? null : round1(item.grams * f),
    calories: Math.round(item.calories * f),
    protein_g: round1(item.protein_g * f),
    carbs_g: round1(item.carbs_g * f),
    fat_g: round1(item.fat_g * f),
  };
}

export function fromCatalog(food: CatalogFood, grams: number): Macros {
  const f = grams / 100;
  return {
    calories: Math.round(food.kcal_100g * f),
    protein_g: round1(food.protein_100g * f),
    carbs_g: round1(food.carbs_100g * f),
    fat_g: round1(food.fat_100g * f),
  };
}

export function isEstimate(source: NutritionSource) {
  return source === "usda" || source === "ai_estimate" || source === "openfoodfacts";
}
export const SOURCE_LABEL: Record<NutritionSource, string> = {
  user: "הוזן ידנית",
  label: "לפי תווית",
  usda: "ערך ממוצע ממאגר, משוער",
  openfoodfacts: "Open Food Facts, לאמת מול תווית",
  ai_estimate: "הערכת AI, לא מאומת",
  missing: "חסרים ערכים",
};

export function mealsForDay(meals: Meal[], date: ISODate): Meal[] {
  const wd = weekday(date);
  return meals.filter((m) => m.days.length === 0 || m.days.includes(wd)).sort((a, b) => a.time.localeCompare(b.time));
}

export function plannedItemToLogged(i: FoodItem): LoggedItem {
  return {
    name: i.name, quantity: i.quantity, unit: i.unit, grams: i.grams,
    calories: i.calories, protein_g: i.protein_g, carbs_g: i.carbs_g, fat_g: i.fat_g,
    source: i.source, planned_item_id: i.id,
  };
}

export function consumedForDay(logs: NutritionLog[], date: ISODate): Macros {
  return sumMacros(logs.filter((l) => l.date === date && l.status === "eaten").flatMap((l) => l.items));
}

export function unitLabel(unit: string, qty: number) {
  const map: Record<string, [string, string]> = {
    g: ["גרם", "גרם"], ml: ["מ״ל", "מ״ל"], unit: ["יחידה", "יחידות"], slice: ["פרוסה", "פרוסות"],
    tbsp: ["כף", "כפות"], tsp: ["כפית", "כפיות"], cup: ["כוס", "כוסות"],
  };
  const m = map[unit];
  if (!m) return unit;
  return qty === 1 ? m[0] : m[1];
}
export function formatQty(qty: number, unit: string) {
  return `${round1(qty)} ${unitLabel(unit, qty)}`;
}
