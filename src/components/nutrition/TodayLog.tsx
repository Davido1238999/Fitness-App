"use client";

import clsx from "clsx";
import { Check, ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { clearMealLog, logExtraFood, markMealEaten, skipMeal } from "@/lib/actions";
import { addDays, formatDateHe, today } from "@/lib/dates";
import { consumedForDay, sumMacros } from "@/lib/nutrition";
import { plannedMealsFor } from "@/lib/schedule";
import { useApp } from "@/lib/store";
import type { Meal } from "@/lib/types";
import { Button, Card, IconButton, MacroBar, Ring, SectionTitle, Sheet } from "../ui";
import { FoodPicker } from "./FoodPicker";
import { MealLogSheet } from "./MealLogSheet";

export function TodayLog() {
  const s = useApp();
  const [date, setDate] = useState(today());
  const [logMeal, setLogMeal] = useState<Meal | null>(null);
  const [adding, setAdding] = useState(false);
  const p = s.profile!;
  const meals = plannedMealsFor(s, date);
  const eaten = consumedForDay(s.nutrition_logs, date);
  const extras = s.nutrition_logs.filter((l) => l.date === date && l.meal_id == null);
  const isToday = date === today();

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <IconButton label="יום קודם" onClick={() => setDate(addDays(date, -1))}><ChevronRight size={20} /></IconButton>
        <button className="font-semibold" onClick={() => setDate(today())}>
          {isToday ? "היום" : formatDateHe(date, { weekday: "long", day: "numeric", month: "long" })}
        </button>
        <IconButton label="יום הבא" disabled={isToday} onClick={() => setDate(addDays(date, 1))}><ChevronLeft size={20} /></IconButton>
      </div>

      <Card className="flex items-center gap-5">
        <Ring value={eaten.calories} max={p.calorie_target ?? Math.max(eaten.calories, 1)} size={116} stroke={11}>
          <div>
            <span className="num block text-[36px]">{Math.round(eaten.calories)}</span>
            <span className="text-[11px] text-fg3">{p.calorie_target ? `מתוך ${p.calorie_target}` : "קק״ל"}</span>
          </div>
        </Ring>
        <div className="flex-1 space-y-2.5">
          <MacroBar label="חלבון" value={eaten.protein_g} target={p.protein_target_g} color="var(--color-protein)" />
          <MacroBar label="פחמימות" value={eaten.carbs_g} target={p.carbs_target_g} color="var(--color-carbs)" />
          <MacroBar label="שומן" value={eaten.fat_g} target={p.fat_target_g} color="var(--color-fat)" />
        </div>
      </Card>
      {p.calorie_target && eaten.calories > 0 ? (
        <p className="text-center text-sm text-fg2">
          {eaten.calories <= p.calorie_target ? `נשארו ${Math.round(p.calorie_target - eaten.calories)} קק״ל` : `${Math.round(eaten.calories - p.calorie_target)} קק״ל מעל היעד`}
          {p.protein_target_g ? `, ${Math.max(0, Math.round(p.protein_target_g - eaten.protein_g))} ג׳ חלבון לסגירת היעד` : ""}
        </p>
      ) : null}

      <section>
        <SectionTitle>ארוחות מהתפריט</SectionTitle>
        {!meals.length ? <p className="text-sm text-fg2">אין ארוחות מתוכננות ליום הזה.</p> : null}
        <ul className="space-y-2">
          {meals.map((m) => {
            const log = s.nutrition_logs.find((l) => l.date === date && l.meal_id === m.id);
            const planned = sumMacros(s.food_items.filter((f) => f.meal_id === m.id));
            const actual = log?.status === "eaten" ? sumMacros(log.items) : null;
            return (
              <li key={m.id} className={clsx("rounded-[20px] bg-s1 p-3", log?.status === "skipped" && "opacity-60")}>
                <div className="flex items-center gap-3">
                  <span className="num w-14 text-[22px]">{m.time}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{m.name}</p>
                    <p className="text-xs text-fg3">
                      {actual ? `נאכל: ${Math.round(actual.calories)} קק״ל (מתוכנן ${Math.round(planned.calories)})` : log?.status === "skipped" ? "דילגת" : `${Math.round(planned.calories)} קק״ל, ${Math.round(planned.protein_g)} ג׳ חלבון`}
                    </p>
                  </div>
                  {log?.status === "eaten" ? (
                    <span className="grid size-8 place-items-center rounded-full bg-lime text-lime-ink"><Check size={16} strokeWidth={3} /></span>
                  ) : null}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {log?.status === "eaten" || log?.status === "skipped" ? (
                    <>
                      {log.status === "eaten" ? <Button size="sm" variant="ghost" onClick={() => setLogMeal(m)}>עריכת מה שנאכל</Button> : null}
                      <Button size="sm" variant="ghost" onClick={() => clearMealLog(m, date)}>בטל</Button>
                    </>
                  ) : (
                    <>
                      <Button size="sm" variant="primary" onClick={() => markMealEaten(m, date)}>אכלתי לפי התפריט</Button>
                      <Button size="sm" onClick={() => setLogMeal(m)}>אכלתי אחרת</Button>
                      <Button size="sm" variant="ghost" onClick={() => skipMeal(m, date)}>דלג</Button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <SectionTitle action={<Button size="sm" onClick={() => setAdding(true)}><Plus size={15} /> מזון נוסף</Button>}>מחוץ לתפריט</SectionTitle>
        {!extras.length ? <p className="text-sm text-fg2">לא נרשם מזון נוסף.</p> : null}
        <ul className="divide-y divide-line/50 rounded-[20px] bg-s1 px-3">
          {extras.flatMap((l) =>
            l.items.map((it, i) => (
              <li key={`${l.id}-${i}`} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{it.name}</span>
                  <span className="text-xs text-fg3">{it.quantity} {it.unit === "g" ? "גרם" : it.unit === "ml" ? "מ״ל" : ""}, {new Date(l.logged_at).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" })}</span>
                </span>
                <span className="text-sm tabular-nums">{Math.round(it.calories)} קק״ל</span>
                <IconButton label={`מחק ${it.name}`} className="size-8" onClick={() => s.remove("nutrition_logs", l.id)}><Trash2 size={15} /></IconButton>
              </li>
            )),
          )}
        </ul>
      </section>

      {logMeal ? <MealLogSheet meal={logMeal} date={date} open onClose={() => setLogMeal(null)} /> : null}
      <Sheet open={adding} onClose={() => setAdding(false)} title="מזון נוסף">
        <FoodPicker submitLabel="הוסף ליומן" onPick={async (it) => { if (await logExtraFood(it, date)) setAdding(false); }} />
      </Sheet>
    </div>
  );
}
