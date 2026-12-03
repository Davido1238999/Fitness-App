"use client";

import { HeartPulse } from "lucide-react";
import { useRef, useState } from "react";
import { HEALTH_HABITS, parseHealthExport, type HealthDay } from "@/lib/health";
import { uid } from "@/lib/ids";
import { useApp, userId } from "@/lib/store";
import type { BodyMeasurement, DailyHabit } from "@/lib/types";
import { Button } from "../ui";

export function HealthImport() {
  const s = useApp();
  const ref = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<HealthDay[] | null>(null);
  const [err, setErr] = useState("");

  async function run(f: File) {
    setErr("");
    setResult(null);
    setProgress(0);
    try {
      setResult(await parseHealthExport(f, 120, setProgress));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "הקריאה נכשלה");
    } finally {
      setProgress(null);
    }
  }

  async function save() {
    if (!result) return;
    const habits: DailyHabit[] = [];
    const bodies: BodyMeasurement[] = [];
    for (const d of result) {
      for (const h of HEALTH_HABITS) {
        const v = d[h as keyof HealthDay] as number | undefined;
        if (v == null) continue;
        const prev = s.daily_habits.find((x) => x.date === d.date && x.habit === h);
        if (prev?.source === "manual") continue; // never overwrite what the user typed
        habits.push({ id: prev?.id ?? uid(), user_id: userId(), date: d.date, habit: h, value: v, source: "apple_health" });
      }
      if (d.weight_kg != null || d.body_fat_pct != null) {
        const prev = s.body_measurements.find((m) => m.date === d.date);
        if (!prev) bodies.push({ id: uid(), user_id: userId(), date: d.date, weight_kg: d.weight_kg ?? null, body_fat_pct: d.body_fat_pct ?? null, waist_cm: null, chest_cm: null, arm_cm: null, thigh_cm: null, notes: "Apple Health" });
      }
    }
    const ok = (await s.upsert("daily_habits", habits)) && (await s.upsert("body_measurements", bodies));
    if (ok) {
      s.toast({ kind: "success", text: `יובאו ${result.length} ימים מ-Apple Health` });
      setResult(null);
    }
  }

  return (
    <div className="rounded-[20px] bg-s1 p-4">
      <p className="flex items-center gap-2 font-semibold"><HeartPulse size={18} className="text-fat" /> ייבוא מ-Apple Health</p>
      <p className="mt-1 text-sm leading-relaxed text-fg2">
        דפדפנים לא יכולים לגשת ישירות ל-HealthKit. באייפון: אפליקציית בריאות ← תמונת הפרופיל ← ״ייצוא כל נתוני הבריאות״, ואז לבחור כאן את הקובץ export.zip. הקובץ נקרא במכשיר בלבד ולא נשלח לשום שרת. מיובאים 120 הימים האחרונים: צעדים, קלוריות פעילות, דופק, שינה, משקל ואחוז שומן.
      </p>
      <input ref={ref} type="file" accept=".zip,.xml,application/zip,text/xml" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void run(f); }} />
      {progress != null ? (
        <div className="mt-3">
          <div className="h-1.5 overflow-hidden rounded-full bg-s3"><div className="h-full bg-lime transition-all" style={{ width: `${progress * 100}%` }} /></div>
          <p className="mt-1 text-xs text-fg3">קורא… {Math.round(progress * 100)}%</p>
        </div>
      ) : result ? (
        <div className="mt-3 rounded-xl bg-s2 p-3 text-sm">
          <p>נמצאו נתונים ל-{result.length} ימים.</p>
          <p className="text-fg2">
            צעדים: {result.filter((d) => d.steps != null).length} ימים, שינה: {result.filter((d) => d.sleep_h != null).length}, דופק במנוחה: {result.filter((d) => d.resting_hr != null).length}, שקילות: {result.filter((d) => d.weight_kg != null).length}
          </p>
          <p className="mt-1 text-xs text-fg3">ערכים שהזנת ידנית לא יידרסו.</p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" onClick={() => setResult(null)}>ביטול</Button>
            <Button size="sm" variant="primary" onClick={save}>ייבא</Button>
          </div>
        </div>
      ) : (
        <Button className="mt-3" onClick={() => ref.current?.click()}>בחירת קובץ ייצוא</Button>
      )}
      {err ? <p className="mt-2 text-sm text-danger">{err}</p> : null}
    </div>
  );
}
