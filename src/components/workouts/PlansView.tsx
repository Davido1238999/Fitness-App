"use client";

import { Plus, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { createWorkoutPlan, deleteWorkoutPlan, duplicateDay, setActiveWorkoutPlan } from "@/lib/actions";
import { WEEKDAYS_HE } from "@/lib/dates";
import { activeWorkoutPlan } from "@/lib/schedule";
import { useApp } from "@/lib/store";
import type { WorkoutDay } from "@/lib/types";
import { Badge, Button, Card, EmptyState, Field, Select, Sheet } from "../ui";
import { ImportWorkoutSheet } from "./ImportWorkoutSheet";

export function PlansView() {
  const s = useApp();
  const [importing, setImporting] = useState(false);
  const [naming, setNaming] = useState(false);
  const [newName, setNewName] = useState("");
  const [applyTpl, setApplyTpl] = useState<WorkoutDay | null>(null);
  const [toDay, setToDay] = useState("0");
  const [delId, setDelId] = useState<string | null>(null);
  const plans = s.workout_plans.filter((p) => !p.is_template);
  const templates = s.workout_plans.filter((p) => p.is_template);
  const active = activeWorkoutPlan(s);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => setImporting(true)}><Upload size={16} /> ייבוא תוכנית</Button>
        <Button onClick={() => { setNewName("תוכנית חדשה"); setNaming(true); }}><Plus size={16} /> תוכנית ריקה</Button>
      </div>
      <section>
        <h2 className="mb-2 font-semibold">תוכניות</h2>
        {!plans.length ? <EmptyState title="אין תוכניות" text="ייבא את התוכנית שלך או בנה אחת מאפס." /> : null}
        <ul className="space-y-2">
          {plans.map((p) => {
            const days = s.workout_days.filter((d) => d.plan_id === p.id && !d.is_rest);
            return (
              <Card as="li" key={p.id} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{p.name} {p.id === active?.id ? <Badge tone="lime">פעילה</Badge> : null}</p>
                  <p className="text-xs text-fg3">{days.length} ימי אימון{days.length ? `: ${days.filter((d) => d.weekday != null).sort((a, b) => a.weekday! - b.weekday!).map((d) => WEEKDAYS_HE[d.weekday!]).join(", ")}` : ""}</p>
                </div>
                {p.id !== active?.id ? <Button size="sm" onClick={() => setActiveWorkoutPlan(p.id)}>הפעל</Button> : null}
                <Button size="sm" variant="ghost" aria-label={`מחק ${p.name}`} onClick={() => setDelId(p.id)}><Trash2 size={15} /></Button>
              </Card>
            );
          })}
        </ul>
      </section>
      <section>
        <h2 className="mb-2 font-semibold">תבניות</h2>
        {!templates.length ? <p className="text-sm text-fg2">שמור אימון כתבנית מתוך עורך האימון כדי לשכפל אותו לימים אחרים.</p> : null}
        <ul className="space-y-2">
          {templates.map((t) => {
            const d = s.workout_days.find((x) => x.plan_id === t.id);
            const n = d ? s.workout_day_exercises.filter((e) => e.workout_day_id === d.id).length : 0;
            return (
              <Card as="li" key={t.id} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{t.name}</p>
                  <p className="text-xs text-fg3">{n} תרגילים</p>
                </div>
                {d && active ? <Button size="sm" onClick={() => setApplyTpl(d)}>הוסף לשבוע</Button> : null}
                <Button size="sm" variant="ghost" aria-label={`מחק ${t.name}`} onClick={() => deleteWorkoutPlan(t.id)}><Trash2 size={15} /></Button>
              </Card>
            );
          })}
        </ul>
      </section>
      <ImportWorkoutSheet open={importing} onClose={() => setImporting(false)} />
      <Sheet open={naming} onClose={() => setNaming(false)} title="תוכנית חדשה">
        <Field label="שם" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <Button variant="primary" className="mt-4 w-full" disabled={!newName.trim()} onClick={async () => { await createWorkoutPlan(newName.trim(), []); setNaming(false); }}>צור והפעל</Button>
      </Sheet>
      <Sheet open={!!applyTpl} onClose={() => setApplyTpl(null)} title="לאיזה יום?">
        <Select label="יום" value={toDay} onChange={(e) => setToDay(e.target.value)}>
          {WEEKDAYS_HE.map((w, i) => <option key={i} value={i}>{w}</option>)}
        </Select>
        <p className="mt-2 text-xs text-fg3">אם יש כבר אימון ביום הזה, הוא יישאר בתוכנית בלי יום קבוע.</p>
        <Button variant="primary" className="mt-4 w-full" onClick={async () => { await duplicateDay(applyTpl!.id, { planId: active!.id, weekday: Number(toDay) }); setApplyTpl(null); }}>הוסף</Button>
      </Sheet>
      <Sheet open={!!delId} onClose={() => setDelId(null)} title="למחוק את התוכנית?">
        <p className="text-sm text-fg2">ימי האימון והתרגילים בתוכנית יימחקו. היסטוריית האימונים שביצעת נשארת.</p>
        <div className="mt-5 flex gap-2">
          <Button onClick={() => setDelId(null)}>ביטול</Button>
          <Button variant="danger" className="flex-1" onClick={async () => { await deleteWorkoutPlan(delId!); setDelId(null); }}>מחק</Button>
        </div>
      </Sheet>
    </div>
  );
}
