"use client";

import clsx from "clsx";
import { Droplet, Minus, Plus } from "lucide-react";
import { useState } from "react";
import { addWater, setHabit } from "@/lib/actions";
import { addDays, formatDateHe, rangeDays, today, WEEKDAYS_SHORT, weekday } from "@/lib/dates";
import { useApp } from "@/lib/store";
import type { HabitKey } from "@/lib/types";
import { Button, Card, SectionTitle } from "../ui";
import { HealthImport } from "./HealthImport";

const HABITS: { k: HabitKey; label: string; unit: string; step: number }[] = [
  { k: "steps", label: "צעדים", unit: "", step: 500 },
  { k: "sleep_h", label: "שינה", unit: "שעות", step: 0.5 },
  { k: "walk_min", label: "הליכה", unit: "דקות", step: 5 },
  { k: "cardio_min", label: "אירובי", unit: "דקות", step: 5 },
  { k: "stretch_min", label: "מתיחות", unit: "דקות", step: 5 },
];
const READONLY: { k: HabitKey; label: string; unit: string }[] = [
  { k: "resting_hr", label: "דופק במנוחה", unit: "bpm" },
  { k: "active_kcal", label: "קלוריות פעילות", unit: "קק״ל" },
];

export function HabitsTab() {
  const s = useApp();
  const [date, setDate] = useState(today());
  const p = s.profile!;
  const water = s.water_logs.filter((w) => w.date === date).reduce((a, b) => a + b.amount_ml, 0);
  const val = (k: HabitKey, d = date) => s.daily_habits.find((h) => h.date === d && h.habit === k)?.value;
  const week = rangeDays(addDays(today(), -6), today());

  return (
    <div className="space-y-4">
      <div className="scrollbar-none flex gap-1.5 overflow-x-auto">
        {week.map((d) => (
          <button key={d} onClick={() => setDate(d)} className={clsx("flex h-14 w-12 shrink-0 flex-col items-center justify-center rounded-2xl text-xs", d === date ? "bg-fg text-bg" : "bg-s1 text-fg2")}>
            <span>{WEEKDAYS_SHORT[weekday(d)]}</span>
            <span className="num text-[20px]">{Number(d.slice(8))}</span>
          </button>
        ))}
      </div>
      <Card>
        <SectionTitle>מים, {date === today() ? "היום" : formatDateHe(date)}</SectionTitle>
        <div className="flex items-center gap-3">
          <Droplet className="text-water" />
          <span className="num text-[34px]">{water}</span>
          <span className="text-sm text-fg2">/ {p.water_goal_ml} מ״ל</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {[150, 250, 330, 500, 750].map((ml) => <Button key={ml} size="sm" onClick={() => addWater(ml, date)}>+{ml}</Button>)}
          {water > 0 ? (
            <Button size="sm" variant="ghost" onClick={() => {
              const last = s.water_logs.filter((w) => w.date === date).sort((a, b) => b.logged_at.localeCompare(a.logged_at))[0];
              if (last) void s.remove("water_logs", last.id);
            }}>בטל אחרון</Button>
          ) : null}
        </div>
      </Card>
      <Card>
        <SectionTitle>הרגלים</SectionTitle>
        <ul className="divide-y divide-line/50">
          {HABITS.map((h) => {
            const v = val(h.k);
            const target = p.habit_targets[h.k];
            const src = s.daily_habits.find((x) => x.date === date && x.habit === h.k)?.source;
            return (
              <li key={h.k} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p>{h.label}</p>
                  <p className="text-xs text-fg3">{target ? `יעד ${target.toLocaleString("he-IL")} ${h.unit}` : "ללא יעד"}{src === "apple_health" ? ", מ-Apple Health" : ""}</p>
                </div>
                <button aria-label={`הפחת ${h.label}`} className="grid size-9 place-items-center rounded-full bg-s2" onClick={() => setHabit(h.k, Math.max(0, (v ?? 0) - h.step), date)}><Minus size={15} /></button>
                <input
                  aria-label={h.label}
                  type="number"
                  inputMode="decimal"
                  value={v ?? ""}
                  placeholder="—"
                  onChange={(e) => setHabit(h.k, Number(e.target.value) || 0, date)}
                  className={clsx("num h-10 w-20 rounded-lg bg-s2 text-center text-[22px] outline-none", target && v != null && v >= target && "text-lime")}
                />
                <button aria-label={`הוסף ${h.label}`} className="grid size-9 place-items-center rounded-full bg-s2" onClick={() => setHabit(h.k, (v ?? 0) + h.step, date)}><Plus size={15} /></button>
              </li>
            );
          })}
          {READONLY.filter((h) => val(h.k) != null).map((h) => (
            <li key={h.k} className="flex items-center justify-between py-2.5">
              <span>{h.label}</span>
              <span className="tabular-nums text-fg2">{val(h.k)} {h.unit}</span>
            </li>
          ))}
        </ul>
      </Card>
      <HealthImport />
    </div>
  );
}
