import { matchReference, norm } from "./foods";
import { fromCatalog } from "./nutrition";
import type { Exercise, HHMM, MuscleGroup, NutritionSource } from "./types";

// ───────────── Shared

const NUM_WORDS: Record<string, number> = {
  חצי: 0.5, רבע: 0.25, אחד: 1, אחת: 1, שני: 2, שתי: 2, שניים: 2, שתיים: 2, שלוש: 3, שלושה: 3, ארבע: 4, ארבעה: 4, חמש: 5, חמישה: 5, שש: 6, שישה: 6,
};
const UNIT_WORDS: [RegExp, string][] = [
  [/^(גרם|גר|ג'|ג׳|g|gr|gram|grams)$/i, "g"],
  [/^(מ"ל|מ״ל|מל|ml)$/i, "ml"],
  [/^(פרוסה|פרוסות|slice|slices)$/i, "slice"],
  [/^(כף|כפות|tbsp)$/i, "tbsp"],
  [/^(כפית|כפיות|tsp)$/i, "tsp"],
  [/^(כוס|כוסות|cup|cups)$/i, "cup"],
  [/^(יחידה|יחידות|יח'|יח׳|unit|units)$/i, "unit"],
];
const unitOf = (w: string) => UNIT_WORDS.find(([re]) => re.test(w))?.[1] ?? null;

function parseNumber(tok: string): number | null {
  const t = tok.replace("½", "0.5").replace("¼", "0.25");
  if (/^\d+\/\d+$/.test(t)) {
    const [a, b] = t.split("/").map(Number);
    return b ? a / b : null;
  }
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  return NUM_WORDS[t] ?? null;
}
const TIME_RE = /(\d{1,2})[:.](\d{2})/;
const pad = (n: number) => String(n).padStart(2, "0");
const BULLET_RE = /^\s*(?:[-–•*·]|\d+[.)])\s*/;

// ───────────── Nutrition menu

export interface DraftFood {
  name: string;
  quantity: number;
  unit: string;
  grams: number | null;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  source: NutritionSource;
}
export interface DraftMeal {
  name: string;
  time: HHMM;
  items: DraftFood[];
}

const MEAL_KEYWORDS: [RegExp, string, HHMM][] = [
  [/בוקר/, "ארוחת בוקר", "07:30"],
  [/צהר/, "ארוחת צהריים", "13:30"],
  [/ערב/, "ארוחת ערב", "20:00"],
  [/לילה|לפני השינה/, "לפני השינה", "22:30"],
  [/לפני אימון|טרום אימון/, "לפני אימון", "17:00"],
  [/אחרי אימון|אחרי האימון|פוסט/, "אחרי אימון", "19:30"],
  [/ביני|נשנוש|snack/i, "ארוחת ביניים", ""],
  [/breakfast/i, "ארוחת בוקר", "07:30"],
  [/lunch/i, "ארוחת צהריים", "13:30"],
  [/dinner/i, "ארוחת ערב", "20:00"],
];

function isMealHeader(line: string): boolean {
  const l = line.replace(BULLET_RE, "").trim();
  if (!l) return false;
  if (/^ארוח/.test(l)) return true;
  if (l.endsWith(":") && l.split(/\s+/).length <= 5) return true;
  if (MEAL_KEYWORDS.some(([re]) => re.test(l)) && l.split(/\s+/).length <= 4 && !/\d+\s*(גרם|ג׳|ג'|פרוס|כפ)/.test(l)) return true;
  return false;
}

function parseInlineMacros(line: string) {
  const grab = (re: RegExp) => {
    const m = line.match(re);
    return m ? Number(m[1]) : null;
  };
  return {
    calories: grab(/(\d+(?:\.\d+)?)\s*(?:קק"ל|קק״ל|קלוריות|kcal|cal)/i),
    protein: grab(/(\d+(?:\.\d+)?)\s*(?:ג['׳]?\s*)?חלבון|חלבון\s*(\d+(?:\.\d+)?)/),
    carbs: grab(/(\d+(?:\.\d+)?)\s*(?:ג['׳]?\s*)?פחמ/),
    fat: grab(/(\d+(?:\.\d+)?)\s*(?:ג['׳]?\s*)?שומן/),
  };
}

export function parseFoodLine(raw: string): DraftFood | null {
  let line = raw.replace(BULLET_RE, "").trim();
  if (!line) return null;
  const macros = parseInlineMacros(line);
  line = line.replace(/\(.*?\)/g, "").trim();
  const words = line.split(/\s+/);
  let qty: number | null = null;
  let unit: string | null = null;
  let nameWords: string[] = words;

  // Leading quantity: "2 ביצים", "100 גרם גבינה", "חצי כוס אורז", "100ג חזה עוף"
  const lead = words[0].match(/^(\d+(?:\.\d+)?|\d+\/\d+|[½¼])(גרם|ג|g|גר)?$/);
  const leadNum = lead ? parseNumber(lead[1]) : parseNumber(words[0]);
  if (leadNum != null) {
    qty = leadNum;
    nameWords = words.slice(1);
    if (lead?.[2]) unit = "g";
    else if (nameWords[0] && unitOf(nameWords[0])) {
      unit = unitOf(nameWords[0]);
      nameWords = nameWords.slice(1);
    }
  } else {
    // Trailing quantity: "גבינה לבנה 100 גרם"
    const m = line.match(/^(.*?)\s+(\d+(?:\.\d+)?)\s*(גרם|ג['׳]?|g|גר|מ"ל|מ״ל|ml|יחידות|יחידה|פרוסות|פרוסה|כפות|כף)?\s*$/);
    if (m) {
      nameWords = m[1].split(/\s+/);
      qty = Number(m[2]);
      unit = m[3] ? unitOf(m[3].replace(/['׳]$/, "")) ?? "g" : "unit";
    }
  }
  if (nameWords[0] === "של") nameWords = nameWords.slice(1);
  const name = nameWords.join(" ").replace(/[,:;]+$/, "").trim();
  if (!name) return null;
  qty ??= 1;
  unit ??= "unit";

  const draft: DraftFood = { name, quantity: qty, unit, grams: null, calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, source: "missing" };
  if (macros.calories != null || macros.protein != null) {
    return { ...draft, calories: macros.calories ?? 0, protein_g: macros.protein ?? 0, carbs_g: macros.carbs ?? 0, fat_g: macros.fat ?? 0, source: "user" };
  }
  const ref = matchReference(name);
  if (ref) {
    let grams: number | null = null;
    if (unit === "g" || unit === "ml") grams = qty;
    else if ((unit === "unit" || unit === "slice") && ref.unit_grams) grams = qty * ref.unit_grams;
    if (grams != null) {
      const m = fromCatalog(ref, grams);
      return { ...draft, grams, ...m, source: "usda" };
    }
  }
  return draft;
}

export function parseMenuText(text: string): DraftMeal[] {
  const meals: DraftMeal[] = [];
  let current: DraftMeal | null = null;
  let snackCount = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (isMealHeader(line)) {
      const clean = line.replace(BULLET_RE, "").replace(/:$/, "").trim();
      const tm = clean.match(TIME_RE);
      const kw = MEAL_KEYWORDS.find(([re]) => re.test(clean));
      let time: HHMM = tm ? `${pad(Number(tm[1]))}:${tm[2]}` : kw?.[2] ?? "";
      if (!time) {
        snackCount++;
        time = snackCount === 1 ? "10:30" : "16:30";
      }
      const name = clean.replace(TIME_RE, "").replace(/[-–|]\s*$/, "").replace(/^\s*[-–|]/, "").trim() || kw?.[1] || "ארוחה";
      current = { name, time, items: [] };
      meals.push(current);
      continue;
    }
    const food = parseFoodLine(line);
    if (!food) continue;
    if (!current) {
      current = { name: "ארוחה", time: "08:00", items: [] };
      meals.push(current);
    }
    current.items.push(food);
  }
  return meals.filter((m) => m.items.length).sort((a, b) => a.time.localeCompare(b.time));
}

// ───────────── Workout plan

export interface DraftExercise {
  raw: string;
  name: string;
  exercise_id: string | null; // matched library id
  sets: number;
  reps: string;
  weight_kg: number | null;
  rest_sec: number;
}
export interface DraftDay {
  name: string;
  weekday: number | null;
  time?: string | null; // HH:MM only when the source states it
  is_rest: boolean;
  muscle_groups: MuscleGroup[];
  exercises: DraftExercise[];
}

const WEEKDAY_WORDS: [RegExp, number][] = [
  [/ראשון|יום א['׳]?(?:\s|:|$)|sunday/i, 0],
  [/שני|יום ב['׳]?(?:\s|:|$)|monday/i, 1],
  [/שלישי|יום ג['׳]?(?:\s|:|$)|tuesday/i, 2],
  [/רביעי|יום ד['׳]?(?:\s|:|$)|wednesday/i, 3],
  [/חמישי|יום ה['׳]?(?:\s|:|$)|thursday/i, 4],
  [/שישי|יום ו['׳]?(?:\s|:|$)|friday/i, 5],
  [/שבת|saturday/i, 6],
];
const MUSCLE_WORDS: [RegExp, MuscleGroup][] = [
  [/חזה/, "chest"], [/גב/, "back"], [/כתפ/, "shoulders"], [/יד קדמית|ביספס/, "biceps"], [/יד אחורית|טרייספס/, "triceps"],
  [/רגל|ירכ/, "quads"], [/ישבן/, "glutes"], [/בטן/, "abs"], [/אירובי|קרדיו/, "cardio"],
];

const SETS_RE = /(\d+)\s*[xX×*]\s*(\d+(?:\s*-\s*\d+)?)/;
const SETS_WORDS_RE = /(\d+)\s*סטים?\s*(?:של\s*)?(\d+(?:\s*-\s*\d+)?)/;
const WEIGHT_RE = /(\d+(?:\.\d+)?)\s*(?:ק"ג|ק״ג|קג|kg)/i;
const REST_RE = /(\d+)\s*(?:שנ['׳]?|שניות|sec|s)\b|מנוחה\s*(\d+)/i;

export function matchExercise(name: string, library: Exercise[]): Exercise | null {
  const n = norm(name);
  if (!n) return null;
  let best: { ex: Exercise; score: number } | null = null;
  for (const ex of library) {
    for (const cand of [ex.name_he, ex.name_en]) {
      const c = norm(cand);
      let score = 0;
      if (c === n) score = 100;
      else if (n.includes(c)) score = 60 + c.length;
      else if (c.includes(n) && n.length >= 4) score = 40 + n.length;
      else {
        const tokens = n.split(" ").filter((t) => t.length > 2);
        const hits = tokens.filter((t) => c.includes(t)).length;
        if (tokens.length && hits / tokens.length >= 0.6) score = 20 + hits * 5;
      }
      if (score && (!best || score > best.score)) best = { ex, score };
    }
  }
  return best?.ex ?? null;
}

export function parseWorkoutText(text: string, library: Exercise[]): DraftDay[] {
  const days: DraftDay[] = [];
  let cur: DraftDay | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(BULLET_RE, "").trim();
    if (!line) continue;
    const hasSets = SETS_RE.test(line) || SETS_WORDS_RE.test(line);
    const wd = WEEKDAY_WORDS.find(([re]) => re.test(line));
    const looksHeader = !hasSets && (wd || /^אימון|^יום|:$/.test(line) || /^[A-Za-zא-ת]{1,2}[:.)]?$/.test(line));
    if (looksHeader) {
      const rest = /מנוחה|rest|off/i.test(line);
      const tm = line.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
      const name = line.replace(tm?.[0] ?? "\u0000", "").replace(/\s+/g, " ").trim().replace(/:$/, "").replace(/^(יום\s+)?(ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת)\s*[:\-–]?\s*/, "").trim();
      cur = {
        name: rest ? "מנוחה" : name || "אימון",
        weekday: wd ? wd[1] : null,
        time: tm && !rest ? `${tm[1].padStart(2, "0")}:${tm[2]}` : null,
        is_rest: rest,
        muscle_groups: MUSCLE_WORDS.filter(([re]) => re.test(line)).map(([, m]) => m),
        exercises: [],
      };
      days.push(cur);
      continue;
    }
    if (!cur) {
      cur = { name: "אימון", weekday: null, is_rest: false, muscle_groups: [], exercises: [] };
      days.push(cur);
    }
    const sm = line.match(SETS_RE) ?? line.match(SETS_WORDS_RE);
    const wm = line.match(WEIGHT_RE);
    const rm = line.match(REST_RE);
    const name = line
      .replace(SETS_RE, "").replace(SETS_WORDS_RE, "").replace(WEIGHT_RE, "").replace(REST_RE, "")
      .replace(/[-–:|,]+\s*$/, "").replace(/\s+[-–:|,]\s+/g, " ").trim();
    if (!name) continue;
    const ex = matchExercise(name, library);
    cur.exercises.push({
      raw: line,
      name,
      exercise_id: ex?.id ?? null,
      sets: sm ? Number(sm[1]) : 3,
      reps: sm ? sm[2].replace(/\s/g, "") : "10",
      weight_kg: wm ? Number(wm[1]) : null,
      rest_sec: rm ? Number(rm[1] ?? rm[2]) : 90,
    });
    if (ex) for (const m of ex.primary) if (!cur.muscle_groups.includes(m)) cur.muscle_groups.push(m);
  }
  return days;
}
