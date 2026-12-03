"use client";

import clsx from "clsx";
import { Plus, Repeat, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { markMealEaten } from "@/lib/actions";
import { alternativesFor } from "@/lib/foods";
import { plannedItemToLogged, scaleItem, sumMacros, unitLabel } from "@/lib/nutrition";
import { useApp } from "@/lib/store";
import type { ISODate, LoggedItem, Meal } from "@/lib/types";
import { Button, Sheet } from "../ui";
import { FoodPicker, MacroLine } from "./FoodPicker";

/**
 * Log what was actually eaten for a meal: change quantities, drop items,
 * swap a missing food for an alternative, add extras. The plan is untouched.
 */
export function MealLogSheet({ meal, date, open, onClose }: { meal: Meal; date: ISODate; open: boolean; onClose: () => void }) {
  const st = useApp.getState();
  const planned = useMemo(() => st.food_items.filter((f) => f.meal_id === meal.id).sort((a, b) => a.sort - b.sort), [st.food_items, meal.id]);
  const existing = st.nutrition_logs.find((l) => l.date === date && l.meal_id === meal.id && l.status === "eaten");
  const [items, setItems] = useState<LoggedItem[]>(() => existing?.items ?? planned.map(plannedItemToLogged));
  const [adding, setAdding] = useState(false);
  const [altFor, setAltFor] = useState<number | null>(null);
  const catalog = useApp((s) => s.food_catalog);

  const total = sumMacros(items);
  const plannedTotal = sumMacros(planned);
  const update = (i: number, it: LoggedItem) => setItems(items.map((x, j) => (j === i ? it : x)));

  return (
    <Sheet open={open} onClose={onClose} title={`מה אכלת ב${meal.name}?`} wide>
      {adding ? (
        <FoodPicker onPick={(it) => { setItems([...items, it]); setAdding(false); }} />
      ) : altFor != null ? (
        <Alternatives item={items[altFor]} catalog={catalog} onBack={() => setAltFor(null)} onPick={(it) => { update(altFor, it); setAltFor(null); }} />
      ) : (
        <>
          <ul className="space-y-2">
            {items.map((it, i) => (
              <li key={i} className="rounded-2xl bg-s2 p-3">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium">{it.name}</span>
                  {it.planned_item_id == null ? <span className="text-xs text-lime">תוספת</span> : null}
                  <button aria-label={`חלופה ל${it.name}`} title="חסר לי, הצע חלופה" className="grid size-8 place-items-center rounded-full text-fg2 hover:bg-s3" onClick={() => setAltFor(i)}>
                    <Repeat size={15} />
                  </button>
                  <button aria-label={`הסר ${it.name}`} className="grid size-8 place-items-center rounded-full text-fg2 hover:bg-s3 hover:text-danger" onClick={() => setItems(items.filter((_, j) => j !== i))}>
                    <Trash2 size={15} />
                  </button>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    aria-label={`כמות ${it.name}`}
                    value={it.quantity}
                    onChange={(e) => update(i, scaleItem(it, Number(e.target.value) || 0))}
                    className="h-9 w-20 rounded-lg bg-s3 px-2 text-center tabular-nums outline-none ring-lime/60 focus:ring-2"
                  />
                  <span className="text-sm text-fg2">{unitLabel(it.unit, it.quantity)}</span>
                  <span className="ms-auto text-sm tabular-nums text-fg2">{Math.round(it.calories)} קק״ל</span>
                </div>
              </li>
            ))}
          </ul>
          <Button variant="ghost" className="mt-2" onClick={() => setAdding(true)}>
            <Plus size={16} /> הוסף מזון
          </Button>
          <div className="mt-4 rounded-2xl bg-s2 p-3">
            <p className="text-sm text-fg2">סה״כ בפועל</p>
            <MacroLine m={total} className="mt-1" />
            <p className={clsx("mt-2 text-xs", Math.abs(total.calories - plannedTotal.calories) > 50 ? "text-carbs" : "text-fg3")}>
              מתוכנן: {Math.round(plannedTotal.calories)} קק״ל, {Math.round(plannedTotal.protein_g)} ג׳ חלבון
            </p>
          </div>
          <Button variant="primary" size="lg" className="mt-4 w-full" onClick={async () => { if (await markMealEaten(meal, date, items)) onClose(); }}>
            שמור ביומן
          </Button>
        </>
      )}
    </Sheet>
  );
}

function Alternatives({ item, catalog, onBack, onPick }: { item: LoggedItem; catalog: import("@/lib/types").CatalogFood[]; onBack: () => void; onPick: (i: LoggedItem) => void }) {
  const alts = alternativesFor(item, catalog, item.name);
  return (
    <div>
      <p className="text-sm text-fg2">
        חלופות ל<b className="text-fg">{item.name}</b> עם פרופיל מאקרו דומה, בכמות שמשתווה ב{item.protein_g >= 8 ? "חלבון" : "קלוריות"}. הערכים משוערים לפי המקור המצוין.
      </p>
      {item.calories === 0 && item.protein_g === 0 ? <p className="mt-3 text-sm text-carbs">למזון הזה אין ערכים תזונתיים, ולכן אי אפשר להציע חלופה מדויקת.</p> : null}
      <ul className="mt-3 space-y-2">
        {alts.map((a) => (
          <li key={a.food.id}>
            <button
              className="w-full rounded-2xl bg-s2 p-3 text-start hover:bg-s3"
              onClick={() => onPick({ name: a.food.name, quantity: a.grams, unit: "g", grams: a.grams, ...a.macros, source: a.food.source, planned_item_id: item.planned_item_id })}
            >
              <div className="flex justify-between gap-2">
                <span className="font-medium">{a.food.name}</span>
                <span className="text-sm tabular-nums">{a.grams} ג׳</span>
              </div>
              <MacroLine m={a.macros} className="mt-1 text-[13px]" />
              <p className="mt-1 text-xs text-fg3">
                התאמה {Math.round(a.similarity * 100)}%, הפרש {a.delta.calories > 0 ? "+" : ""}{a.delta.calories} קק״ל
              </p>
            </button>
          </li>
        ))}
      </ul>
      <Button className="mt-3" onClick={onBack}>חזרה</Button>
    </div>
  );
}
