"use client";

import { Pencil, Plus, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { createNutritionPlan, deleteMeal, deleteNutritionPlan, setActiveNutritionPlan } from "@/lib/actions";
import { WEEKDAYS_SHORT } from "@/lib/dates";
import { uid } from "@/lib/ids";
import { formatQty, isEstimate, scaleItem, SOURCE_LABEL, sumMacros } from "@/lib/nutrition";
import { activeNutritionPlan } from "@/lib/schedule";
import { useApp, userId } from "@/lib/store";
import type { FoodItem, Meal } from "@/lib/types";
import { Badge, Button, Card, Chip, EmptyState, Field, Select, Sheet } from "../ui";
import { FoodPicker, MacroLine } from "./FoodPicker";
import { ImportMenuSheet } from "./ImportMenuSheet";

export function PlanView() {
  const s = useApp();
  const plan = activeNutritionPlan(s);
  const [importing, setImporting] = useState(false);
  const [editMeal, setEditMeal] = useState<Meal | "new" | null>(null);
  const [addTo, setAddTo] = useState<Meal | null>(null);
  const [editItem, setEditItem] = useState<FoodItem | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);

  const meals = plan ? s.meals.filter((m) => m.plan_id === plan.id).sort((a, b) => a.time.localeCompare(b.time)) : [];
  const itemsOf = (id: string) => s.food_items.filter((f) => f.meal_id === id).sort((a, b) => a.sort - b.sort);
  const everyDay = meals.filter((m) => !m.days.length);
  const dayTotal = sumMacros(everyDay.flatMap((m) => itemsOf(m.id)));

  return (
    <div className="space-y-4">
      {s.nutrition_plans.length > 1 || plan ? (
        <div className="flex flex-wrap items-end gap-2">
          <Select label="תפריט פעיל" className="min-w-48 flex-1" value={plan?.id ?? ""} onChange={(e) => setActiveNutritionPlan(e.target.value)}>
            {!plan ? <option value="">בחר תפריט</option> : null}
            {s.nutrition_plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
          <Button onClick={() => setImporting(true)}><Upload size={16} /> ייבוא</Button>
          <Button onClick={() => createNutritionPlan("תפריט חדש", [], "manual", null)}><Plus size={16} /> תפריט ריק</Button>
        </div>
      ) : null}

      {!plan ? (
        <EmptyState
          title="עוד אין תפריט"
          text="מייבאים את התפריט שקיבלת (טקסט, PDF או תמונה) או בונים אותו ידנית, ארוחה אחרי ארוחה."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" onClick={() => setImporting(true)}><Upload size={16} /> ייבוא תפריט</Button>
              <Button onClick={() => createNutritionPlan("התפריט שלי", [], "manual", null)}>בנייה ידנית</Button>
            </div>
          }
        />
      ) : (
        <>
          <Card>
            <p className="text-sm text-fg2">סה״כ מתוכנן ליום רגיל</p>
            <MacroLine m={dayTotal} className="mt-1 text-base" />
            {s.profile?.calorie_target ? <p className="mt-1 text-xs text-fg3">יעד: {s.profile.calorie_target} קק״ל, {s.profile.protein_target_g ?? "?"} ג׳ חלבון</p> : null}
          </Card>
          {meals.length === 0 ? <EmptyState title="התפריט ריק" text="הוסף את הארוחה הראשונה." /> : null}
          {meals.map((m) => {
            const items = itemsOf(m.id);
            return (
              <Card key={m.id}>
                <div className="flex items-start gap-3">
                  <span className="num text-[26px] text-lime">{m.time}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{m.name}</p>
                    <p className="text-xs text-fg3">{m.days.length ? m.days.map((d) => WEEKDAYS_SHORT[d]).join(" ") : "כל יום"}</p>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setEditMeal(m)} aria-label={`ערוך ${m.name}`}><Pencil size={15} /></Button>
                </div>
                <ul className="mt-2 divide-y divide-line/50">
                  {items.map((f) => (
                    <li key={f.id}>
                      <button className="flex w-full items-center gap-3 py-2 text-start" onClick={() => setEditItem(f)}>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{f.name}</span>
                          <span className="block text-xs text-fg3">{formatQty(f.quantity, f.unit)}{f.grams && f.unit !== "g" ? ` (${f.grams} ג׳)` : ""}</span>
                        </span>
                        {f.source === "missing" ? <Badge tone="danger">חסרים ערכים</Badge> : isEstimate(f.source) ? <Badge tone="warn">משוער</Badge> : null}
                        <span className="text-sm tabular-nums text-fg2">{Math.round(f.calories)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="mt-1 flex items-center justify-between">
                  <button className="flex items-center gap-1 text-sm text-lime" onClick={() => setAddTo(m)}><Plus size={14} /> מזון</button>
                  <MacroLine m={sumMacros(items)} className="mt-0 text-[13px]" />
                </div>
              </Card>
            );
          })}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => setEditMeal("new")}><Plus size={16} /> ארוחה</Button>
            <Button variant="ghost" className="ms-auto text-danger" onClick={() => setConfirmDel(true)}><Trash2 size={16} /> מחק תפריט</Button>
          </div>
        </>
      )}

      <ImportMenuSheet open={importing} onClose={() => setImporting(false)} />
      {editMeal ? <MealSheet meal={editMeal === "new" ? null : editMeal} planId={plan!.id} nextSort={meals.length} onClose={() => setEditMeal(null)} /> : null}
      <Sheet open={!!addTo} onClose={() => setAddTo(null)} title={addTo ? `הוספה ל${addTo.name}` : ""}>
        {addTo ? (
          <FoodPicker
            submitLabel="הוסף לתפריט"
            onPick={async (it) => {
              const row: FoodItem = { id: uid(), user_id: userId(), meal_id: addTo.id, name: it.name, quantity: it.quantity, unit: it.unit, grams: it.grams, calories: it.calories, protein_g: it.protein_g, carbs_g: it.carbs_g, fat_g: it.fat_g, source: it.source, sort: itemsOf(addTo.id).length };
              if (await s.upsert("food_items", row)) setAddTo(null);
            }}
          />
        ) : null}
      </Sheet>
      {editItem ? <ItemSheet item={editItem} onClose={() => setEditItem(null)} /> : null}
      <Sheet open={confirmDel} onClose={() => setConfirmDel(false)} title="למחוק את התפריט?">
        <p className="text-sm text-fg2">התפריט וכל הארוחות שבו יימחקו. יומן האכילה שכבר נרשם נשאר.</p>
        <div className="mt-5 flex gap-2">
          <Button onClick={() => setConfirmDel(false)}>ביטול</Button>
          <Button variant="danger" className="flex-1" onClick={async () => { await deleteNutritionPlan(plan!.id); setConfirmDel(false); }}>מחק</Button>
        </div>
      </Sheet>
    </div>
  );
}

function MealSheet({ meal, planId, nextSort, onClose }: { meal: Meal | null; planId: string; nextSort: number; onClose: () => void }) {
  const upsert = useApp((s) => s.upsert);
  const [name, setName] = useState(meal?.name ?? "");
  const [time, setTime] = useState(meal?.time ?? "12:00");
  const [days, setDays] = useState<number[]>(meal?.days ?? []);
  const [notes, setNotes] = useState(meal?.notes ?? "");
  return (
    <Sheet open onClose={onClose} title={meal ? "עריכת ארוחה" : "ארוחה חדשה"}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const row: Meal = { id: meal?.id ?? uid(), user_id: userId(), plan_id: planId, name: name.trim(), time, days, sort: meal?.sort ?? nextSort, notes: notes.trim() || null };
          if (await upsert("meals", row)) onClose();
        }}
      >
        <Field label="שם" required value={name} onChange={(e) => setName(e.target.value)} placeholder="ארוחת בוקר" />
        <Field label="שעה" type="time" dir="ltr" required value={time} onChange={(e) => setTime(e.target.value)} />
        <div>
          <p className="mb-1.5 text-[13px] text-fg2">ימים (ללא בחירה = כל יום)</p>
          <div className="flex gap-1.5">
            {WEEKDAYS_SHORT.map((d, i) => (
              <Chip key={i} active={days.includes(i)} className="flex-1 px-0" onClick={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i].sort())}>{d}</Chip>
            ))}
          </div>
        </div>
        <Field label="הערה" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <div className="flex gap-2">
          {meal ? <Button type="button" variant="danger" onClick={async () => { await deleteMeal(meal.id); onClose(); }}><Trash2 size={16} /></Button> : null}
          <Button type="submit" variant="primary" className="flex-1">שמור</Button>
        </div>
      </form>
    </Sheet>
  );
}

function ItemSheet({ item, onClose }: { item: FoodItem; onClose: () => void }) {
  const s = useApp();
  const [f, setF] = useState(item);
  const set = (k: keyof FoodItem, isNum = false) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: isNum ? Number(e.target.value) : e.target.value });
  const macroChanged = f.calories !== item.calories || f.protein_g !== item.protein_g || f.carbs_g !== item.carbs_g || f.fat_g !== item.fat_g;
  return (
    <Sheet open onClose={onClose} title="עריכת פריט">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await s.upsert("food_items", { ...f, source: macroChanged ? "user" : f.source })) onClose();
        }}
      >
        <Field label="שם" required value={f.name} onChange={set("name")} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="כמות" type="number" step="any" value={f.quantity} onChange={(e) => setF(scaleItem(f, Number(e.target.value) || 0))} hint="הערכים מתעדכנים לפי הכמות" />
          <Field label="משקל (גרם)" type="number" step="any" value={f.grams ?? ""} onChange={(e) => setF({ ...f, grams: e.target.value ? Number(e.target.value) : null })} />
        </div>
        <div className="grid grid-cols-4 gap-2">
          <Field label="קק״ל" type="number" step="any" value={f.calories} onChange={set("calories", true)} />
          <Field label="חלבון" type="number" step="any" value={f.protein_g} onChange={set("protein_g", true)} />
          <Field label="פחמ׳" type="number" step="any" value={f.carbs_g} onChange={set("carbs_g", true)} />
          <Field label="שומן" type="number" step="any" value={f.fat_g} onChange={set("fat_g", true)} />
        </div>
        <p className="text-xs text-fg3">מקור הערכים: {SOURCE_LABEL[macroChanged ? "user" : f.source]}</p>
        <div className="flex gap-2 pt-2">
          <Button type="button" variant="danger" onClick={async () => { await s.remove("food_items", item.id); onClose(); }}><Trash2 size={16} /></Button>
          <Button type="submit" variant="primary" className="flex-1">שמור</Button>
        </div>
      </form>
    </Sheet>
  );
}
