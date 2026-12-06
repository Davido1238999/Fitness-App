"use client";

import { matchReference } from "./foods";
import { fromCatalog } from "./nutrition";
import { matchExercise, parseMenuText, parseWorkoutText, type DraftDay, type DraftFood, type DraftMeal } from "./parsers";
import type { Exercise, HHMM } from "./types";

/*
 * Import pipeline for menus and workout plans.
 * With an AI key on the server: text, PDF and images go to /api/parse.
 * Without one: text and PDF (text layer) use the local parsers; images need AI.
 */

export interface ImportResult<T> {
  drafts: T[];
  notes: string[];
  via: "ai" | "local";
  warning?: string;
}

type AiMenu = { meals: { name: string; time: string | null; items: { name: string; quantity: number; unit: string; grams: number | null; calories: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null }[] }[]; notes: string[] };
type AiWorkout = { days: { name: string; weekday: number | null; time: string | null; is_rest: boolean; exercises: { name: string; name_en: string | null; sets: number; reps: string; weight_kg: number | null; rest_sec: number | null }[] }[]; notes: string[] };

export async function fileToBase64(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function pdfText(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const lines: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    // Group text runs into lines by their y position.
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const it of tc.items as { str: string; transform: number[] }[]) {
      if (!("str" in it) || !it.str.trim()) continue;
      const y = Math.round(it.transform[5]);
      (rows.get(y) ?? rows.set(y, []).get(y)!).push({ x: it.transform[4], s: it.str });
    }
    for (const y of [...rows.keys()].sort((a, b) => b - a)) lines.push(rows.get(y)!.sort((a, b) => b.x - a.x).map((r) => r.s).join(" "));
  }
  return lines.join("\n");
}

async function callAI<T>(kind: "menu" | "workout", input: { text?: string; file?: File }): Promise<T> {
  const body: Record<string, unknown> = { kind };
  if (input.text) body.text = input.text;
  if (input.file) body.file = { data: await fileToBase64(input.file), media_type: input.file.type || "application/pdf" };
  const res = await fetch("/api/parse", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json.error ?? `שגיאה ${res.status}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return json as T;
}

const count = <T,>(xs: T[], n: (x: T) => number) => xs.reduce((a, x) => a + n(x), 0);

function fillFood(f: AiMenu["meals"][number]["items"][number]): DraftFood {
  const base: DraftFood = { name: f.name, quantity: f.quantity, unit: f.unit, grams: f.grams ?? (f.unit === "g" || f.unit === "ml" ? f.quantity : null), calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, source: "missing" };
  if (f.calories != null || f.protein_g != null) {
    return { ...base, calories: f.calories ?? 0, protein_g: f.protein_g ?? 0, carbs_g: f.carbs_g ?? 0, fat_g: f.fat_g ?? 0, source: "user" };
  }
  const ref = matchReference(f.name);
  if (ref) {
    const grams = base.grams ?? ((f.unit === "unit" || f.unit === "slice") && ref.unit_grams ? f.quantity * ref.unit_grams : null);
    if (grams != null) return { ...base, grams, ...fromCatalog(ref, grams), source: "usda" };
  }
  return base;
}

export async function importMenu(input: { text?: string; file?: File }): Promise<ImportResult<DraftMeal>> {
  const isImage = input.file?.type.startsWith("image/");
  try {
    const out = await callAI<AiMenu>("menu", input);
    let snack = 0;
    const drafts = out.meals.map((m) => {
      let time = (m.time && /^\d{1,2}:\d{2}$/.test(m.time) ? m.time.padStart(5, "0") : "") as HHMM;
      if (!time) time = (/בוקר/.test(m.name) ? "07:30" : /צהר/.test(m.name) ? "13:30" : /ערב/.test(m.name) ? "20:00" : ++snack === 1 ? "10:30" : "16:30");
      return { name: m.name, time, items: m.items.map(fillFood) };
    });
    // Never accept fewer foods than the local parser finds in the same text.
    if (input.text) {
      const local = parseMenuText(input.text);
      if (count(local, (m) => m.items.length) > count(drafts, (m) => m.items.length)) {
        return { drafts: local, notes: [], via: "local", warning: "פענוח ה-AI החסיר פריטים, אז הוצג הפענוח המקומי. בדוק כל שורה לפני השמירה." };
      }
    }
    return { drafts, notes: out.notes, via: "ai" };
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status !== 501 && status !== 402) throw e; // no AI key, or not a Pro member: parse locally
    if (isImage) throw new Error(status === 402 ? "קריאת תמונה זמינה למנויי FITFLOW Pro באפליקציית האייפון. אפשר להדביק את הטקסט במקום." : "קריאת תמונה דורשת חיבור ל-AI (ANTHROPIC_API_KEY בשרת). אפשר להדביק את הטקסט במקום.");
    const text = input.file ? await pdfText(input.file) : input.text ?? "";
    if (!text.trim()) throw new Error("לא נמצא טקסט בקובץ. ייתכן שזה PDF סרוק; נסה להדביק את הטקסט.");
    return { drafts: parseMenuText(text), notes: [], via: "local", warning: "פוענח בלי AI. בדוק כל שורה לפני השמירה." };
  }
}

export async function importWorkout(input: { text?: string; file?: File }, library: Exercise[]): Promise<ImportResult<DraftDay>> {
  const isImage = input.file?.type.startsWith("image/");
  try {
    const out = await callAI<AiWorkout>("workout", input);
    const drafts: DraftDay[] = out.days.map((d) => {
      const exercises = d.exercises.map((e) => {
        const ex = matchExercise(e.name, library) ?? (e.name_en ? matchExercise(e.name_en, library) : null);
        return { raw: e.name, name: e.name, exercise_id: ex?.id ?? null, sets: e.sets, reps: e.reps, weight_kg: e.weight_kg, rest_sec: e.rest_sec ?? 90 };
      });
      const muscles = [...new Set(exercises.flatMap((e) => library.find((l) => l.id === e.exercise_id)?.primary ?? []))];
      return { name: d.name, weekday: d.weekday, time: d.time, is_rest: d.is_rest, muscle_groups: muscles, exercises };
    });
    if (input.text) {
      const local = parseWorkoutText(input.text, library);
      if (count(local, (d) => d.exercises.length) > count(drafts, (d) => d.exercises.length)) {
        return { drafts: local, notes: [], via: "local", warning: "פענוח ה-AI החסיר תרגילים, אז הוצג הפענוח המקומי. בדוק כל תרגיל לפני השמירה." };
      }
    }
    return { drafts, notes: out.notes, via: "ai" };
  } catch (e) {
    const status = (e as { status?: number }).status;
    if (status !== 501 && status !== 402) throw e; // no AI key, or not a Pro member: parse locally
    if (isImage) throw new Error(status === 402 ? "קריאת תמונה זמינה למנויי FITFLOW Pro באפליקציית האייפון. אפשר להדביק את הטקסט במקום." : "קריאת תמונה דורשת חיבור ל-AI (ANTHROPIC_API_KEY בשרת). אפשר להדביק את הטקסט במקום.");
    const text = input.file ? await pdfText(input.file) : input.text ?? "";
    if (!text.trim()) throw new Error("לא נמצא טקסט בקובץ.");
    return { drafts: parseWorkoutText(text, library), notes: [], via: "local", warning: "פוענח בלי AI. בדוק כל תרגיל לפני השמירה." };
  }
}
