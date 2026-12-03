"use client";

import { Droplet, Dumbbell, Flame, Moon, Footprints } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Timeline } from "@/components/dashboard/Timeline";
import { Button, Card, MacroBar, Ring, SectionTitle } from "@/components/ui";
import { addWater, startWorkout } from "@/lib/actions";
import { dayGoals, streaks } from "@/lib/analytics";
import { formatDateHe } from "@/lib/dates";
import { useNow, useSnapshot, useToday } from "@/lib/hooks";
import { consumedForDay } from "@/lib/nutrition";
import { fmtWeight, GOAL_HE } from "@/lib/profile";
import { workoutForDate } from "@/lib/schedule";

function greeting(h: number) {
  if (h < 5) return "לילה טוב";
  if (h < 12) return "בוקר טוב";
  if (h < 17) return "צהריים טובים";
  if (h < 21) return "ערב טוב";
  return "לילה טוב";
}

export default function Dashboard() {
  const s = useSnapshot();
  const now = useNow(60_000);
  const date = useToday();
  const router = useRouter();
  const p = s.profile!;
  const goals = dayGoals(s, date);
  const st = streaks(s, date);
  const eaten = consumedForDay(s.nutrition_logs, date);
  const day = workoutForDate(s, date);
  const session = s.workout_sessions.find((w) => w.date === date && (w.workout_day_id === day?.id || !day) && w.status !== "abandoned");
  const weights = s.body_measurements.filter((m) => m.weight_kg != null).sort((a, b) => a.date.localeCompare(b.date));
  const currentW = weights[weights.length - 1]?.weight_kg ?? p.current_weight_kg;
  const firstW = weights[0]?.weight_kg ?? null;
  const steps = s.daily_habits.find((h) => h.date === date && h.habit === "steps")?.value;
  const sleep = s.daily_habits.find((h) => h.date === date && h.habit === "sleep_h")?.value;

  // Overall day progress: share of today's planned items that are done.
  const parts = [
    goals.meals.total ? goals.meals.done / goals.meals.total : null,
    goals.workout.scheduled ? (goals.workout.done ? 1 : 0) : null,
    Math.min(1, goals.water.ml / goals.water.goal),
  ].filter((x): x is number => x != null);
  const dayPct = parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0;

  return (
    <div className="space-y-6">
      <header className="pt-2">
        <p className="text-sm text-fg2">{formatDateHe(date, { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1 className="mt-1 text-[30px] font-bold leading-tight tracking-tight">
          {greeting(now.getHours())}{p.display_name ? `, ${p.display_name}` : ""}
        </h1>
      </header>

      {/* Hero: the day at a glance */}
      <Card className="flex items-center gap-5 p-5">
        <Ring value={dayPct} max={1} size={132} stroke={12}>
          <div>
            <span className="num block text-[44px]">{Math.round(dayPct * 100)}</span>
            <span className="text-[11px] text-fg3">אחוז מהיום</span>
          </div>
        </Ring>
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <p className="text-xs text-fg3">משקל</p>
            <p className="text-[17px] font-semibold">
              {fmtWeight(currentW, p.units)}
              {p.target_weight_kg ? <span className="block text-sm font-normal text-fg2">יעד {fmtWeight(p.target_weight_kg, p.units)}</span> : null}
            </p>
            {firstW != null && currentW != null && weights.length > 1 ? (
              <p className="text-xs text-fg3">
                {currentW - firstW <= 0 ? "ירידה" : "עלייה"} של {Math.abs(currentW - firstW).toFixed(1)} מאז {formatDateHe(weights[0].date)}
              </p>
            ) : null}
          </div>
          <div className="flex items-center gap-2 text-sm">
            <Flame size={16} className={st.current ? "text-lime" : "text-fg3"} />
            <span>
              {st.current ? <><b>{st.current}</b> ימים ברצף של עמידה ביעדים</> : "רצף חדש מתחיל היום"}
            </span>
          </div>
          {p.goal ? <p className="text-xs text-fg3">מטרה: {GOAL_HE[p.goal]}</p> : null}
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        {/* Nutrition */}
        <Card>
          <Link href="/nutrition" className="block">
            <SectionTitle>תזונה</SectionTitle>
            <div className="flex items-baseline gap-1.5">
              <span className="num text-[40px]">{Math.round(eaten.calories)}</span>
              <span className="text-sm text-fg2">{p.calorie_target ? `/ ${p.calorie_target} קק״ל` : "קק״ל"}</span>
            </div>
            <p className="mb-3 text-xs text-fg3">
              {goals.meals.done} מתוך {goals.meals.total} ארוחות
            </p>
            <div className="space-y-2.5">
              <MacroBar label="חלבון" value={eaten.protein_g} target={p.protein_target_g} color="var(--color-protein)" />
              <MacroBar label="פחמימות" value={eaten.carbs_g} target={p.carbs_target_g} color="var(--color-carbs)" />
              <MacroBar label="שומן" value={eaten.fat_g} target={p.fat_target_g} color="var(--color-fat)" />
            </div>
            {!p.calorie_target ? <p className="mt-3 text-xs text-fg3">לא הוגדרו יעדים. אפשר להגדיר בפרופיל.</p> : null}
          </Link>
        </Card>

        {/* Workout */}
        <Card className="flex flex-col">
          <SectionTitle>אימון היום</SectionTitle>
          {!day ? (
            <>
              <p className="text-sm text-fg2">{s.workout_plans.some((w) => w.is_active) ? "לא מתוכנן אימון להיום." : "עוד אין תוכנית אימונים."}</p>
              <div className="mt-auto flex gap-2 pt-4">
                <Button size="sm" onClick={async () => { const x = await startWorkout(null); if (x) router.push("/workouts/live"); }}>אימון חופשי</Button>
                {!s.workout_plans.length ? <Button size="sm" variant="ghost" onClick={() => router.push("/workouts")}>בניית תוכנית</Button> : null}
              </div>
            </>
          ) : day.is_rest ? (
            <div className="flex flex-1 items-center gap-3">
              <Moon size={28} className="text-fg3" />
              <p className="text-sm text-fg2">יום מנוחה. התאוששות היא חלק מהאימון.</p>
            </div>
          ) : (
            <>
              <p className="text-[19px] font-semibold">{day.name}</p>
              <p className="text-sm text-fg2">
                {s.workout_day_exercises.filter((e) => e.workout_day_id === day.id).length} תרגילים, כ-{day.est_minutes} דקות{day.time ? `, ב-${day.time}` : ""}
              </p>
              <div className="mt-auto pt-4">
                {session?.status === "completed" ? (
                  <p className="font-semibold text-lime">האימון הושלם</p>
                ) : (
                  <Button variant="primary" className="w-full" onClick={async () => { const x = session?.status === "in_progress" ? session : await startWorkout(day); if (x) router.push("/workouts/live"); }}>
                    <Dumbbell size={17} /> {session?.status === "in_progress" ? "המשך אימון" : "התחל אימון"}
                  </Button>
                )}
              </div>
            </>
          )}
        </Card>

        {/* Water */}
        <Card>
          <SectionTitle>מים</SectionTitle>
          <div className="flex items-center gap-4">
            <Ring value={goals.water.ml} max={goals.water.goal} size={84} stroke={8} color="var(--color-water)">
              <Droplet size={20} className="text-water" />
            </Ring>
            <div>
              <p>
                <span className="num text-[34px]">{(goals.water.ml / 1000).toFixed(1)}</span>
                <span className="text-sm text-fg2"> / {(goals.water.goal / 1000).toFixed(1)} ליטר</span>
              </p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" onClick={() => addWater(250)}>+250</Button>
                <Button size="sm" onClick={() => addWater(500)}>+500</Button>
              </div>
            </div>
          </div>
        </Card>

        {/* Daily goals */}
        <Card>
          <SectionTitle>יעדי היום</SectionTitle>
          <ul className="space-y-2 text-sm">
            <Goal ok={goals.meals.total > 0 && goals.meals.done >= goals.meals.total} label={`ארוחות (${goals.meals.done}/${goals.meals.total})`} na={!goals.meals.total} />
            <Goal ok={goals.workout.done} label="אימון" na={!goals.workout.scheduled} />
            <Goal ok={goals.water.ml >= goals.water.goal} label="שתייה" />
            <Goal ok={goals.calories.ok === true} label="קלוריות בטווח היעד (±10%)" na={goals.calories.ok == null} />
          </ul>
          <div className="mt-3 flex gap-4 text-xs text-fg3">
            {steps != null ? <span className="flex items-center gap-1"><Footprints size={13} /> {steps.toLocaleString("he-IL")} צעדים</span> : null}
            {sleep != null ? <span className="flex items-center gap-1"><Moon size={13} /> {sleep} שעות שינה</span> : null}
            <Link href="/progress?tab=habits" className="ms-auto text-lime">הרגלים</Link>
          </div>
        </Card>
      </div>

      <Timeline />
    </div>
  );
}

function Goal({ ok, label, na }: { ok: boolean; label: string; na?: boolean }) {
  return (
    <li className={`flex items-center gap-2 ${na ? "text-fg3" : ""}`}>
      <span className={`grid size-5 place-items-center rounded-full text-[11px] ${ok ? "bg-lime text-lime-ink" : "border border-line"}`}>{ok ? "✓" : ""}</span>
      {label}
      {na ? <span className="text-xs">(לא מתוכנן)</span> : null}
    </li>
  );
}
