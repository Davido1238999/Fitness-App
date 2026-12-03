"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { addDays, rangeDays, today } from "@/lib/dates";
import { consumedForDay } from "@/lib/nutrition";
import { plannedMealsFor } from "@/lib/schedule";
import { useApp } from "@/lib/store";
import { axis, ChartFrame, grid, shortDate, tooltip } from "../charts";
import { Card, EmptyState, SectionTitle, Segmented, Stat } from "../ui";

export function NutritionAnalytics() {
  const s = useApp();
  const [range, setRange] = useState<"7" | "14" | "30">("14");
  const days = rangeDays(addDays(today(), -(Number(range) - 1)), today());
  const p = s.profile!;
  const data = days.map((d) => {
    const m = consumedForDay(s.nutrition_logs, d);
    const planned = plannedMealsFor(s, d);
    const eatenMeals = planned.filter((x) => s.nutrition_logs.some((l) => l.date === d && l.meal_id === x.id && l.status === "eaten")).length;
    return { date: d, calories: Math.round(m.calories), protein: Math.round(m.protein_g), carbs: Math.round(m.carbs_g), fat: Math.round(m.fat_g), planned: planned.length, eatenMeals };
  });
  const logged = data.filter((d) => d.calories > 0);
  const avg = (k: "calories" | "protein" | "carbs" | "fat") => (logged.length ? Math.round(logged.reduce((a, d) => a + d[k], 0) / logged.length) : 0);
  const plannedTotal = data.reduce((a, d) => a + d.planned, 0);
  const adherence = plannedTotal ? Math.round((data.reduce((a, d) => a + d.eatenMeals, 0) / plannedTotal) * 100) : null;

  if (!s.nutrition_logs.length) return <EmptyState title="אין עדיין נתונים" text="אחרי כמה ימים של רישום ארוחות יופיעו כאן גרפים של קלוריות, מאקרו ועמידה בתפריט." />;

  return (
    <div className="space-y-4">
      <Segmented value={range} onChange={setRange} options={[{ value: "7", label: "שבוע" }, { value: "14", label: "שבועיים" }, { value: "30", label: "חודש" }]} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card><Stat label="ממוצע קלוריות" value={avg("calories")} /></Card>
        <Card><Stat label="ממוצע חלבון" value={avg("protein")} unit="ג׳" /></Card>
        <Card><Stat label="עמידה בתפריט" value={adherence ?? "—"} unit={adherence != null ? "%" : undefined} /></Card>
        <Card><Stat label="ימים עם רישום" value={`${logged.length}/${days.length}`} /></Card>
      </div>
      <Card>
        <SectionTitle>קלוריות ביום</SectionTitle>
        <ChartFrame label="גרף קלוריות יומי" height={220}>
          <BarChart data={data} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
            <CartesianGrid {...grid} />
            <XAxis dataKey="date" tickFormatter={shortDate} {...axis} interval="preserveStartEnd" />
            <YAxis {...axis} />
            <Tooltip {...tooltip} labelFormatter={(d) => shortDate(String(d))} formatter={(v) => [`${v} קק״ל`, "נאכל"]} />
            {p.calorie_target ? <ReferenceLine y={p.calorie_target} stroke="var(--color-lime)" strokeDasharray="4 4" /> : null}
            <Bar dataKey="calories" fill="var(--color-fg2)" radius={[6, 6, 0, 0]} maxBarSize={26} />
          </BarChart>
        </ChartFrame>
        {p.calorie_target ? <p className="mt-2 text-xs text-fg3">הקו המקווקו הוא היעד ({p.calorie_target} קק״ל).</p> : null}
      </Card>
      <Card>
        <SectionTitle>מאקרו ביום (גרם)</SectionTitle>
        <ChartFrame label="גרף מאקרו יומי" height={220}>
          <LineChart data={data} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
            <CartesianGrid {...grid} />
            <XAxis dataKey="date" tickFormatter={shortDate} {...axis} interval="preserveStartEnd" />
            <YAxis {...axis} />
            <Tooltip {...tooltip} labelFormatter={(d) => shortDate(String(d))} />
            <Line dataKey="protein" name="חלבון" stroke="var(--color-protein)" strokeWidth={2} dot={false} />
            <Line dataKey="carbs" name="פחמימות" stroke="var(--color-carbs)" strokeWidth={2} dot={false} />
            <Line dataKey="fat" name="שומן" stroke="var(--color-fat)" strokeWidth={2} dot={false} />
          </LineChart>
        </ChartFrame>
        <div className="mt-2 flex gap-4 text-xs">
          <span className="text-protein">● חלבון</span><span className="text-carbs">● פחמימות</span><span className="text-fat">● שומן</span>
        </div>
      </Card>
    </div>
  );
}
