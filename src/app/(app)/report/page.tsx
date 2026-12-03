"use client";

import clsx from "clsx";
import { ChevronLeft, ChevronRight, Trophy } from "lucide-react";
import { useState } from "react";
import { Card, IconButton, PageHeader, SectionTitle, Stat } from "@/components/ui";
import { exerciseById, weeklyReport } from "@/lib/analytics";
import { addDays, formatDateHe, today, WEEKDAYS_SHORT, weekStart } from "@/lib/dates";
import { useApp } from "@/lib/store";
import type { Snapshot } from "@/lib/types";

export default function ReportPage() {
  const s = useApp() as unknown as Snapshot;
  const [start, setStart] = useState(weekStart(today()));
  const r = weeklyReport(s, start);
  const prev = weeklyReport(s, addDays(start, -7));
  const isCurrent = start === weekStart(today());
  const delta = (a: number, b: number) => (b ? `${a - b >= 0 ? "+" : ""}${Math.round(a - b)}` : null);

  return (
    <>
      <PageHeader title="דוח שבועי" />
      <div className="mb-4 flex items-center justify-between">
        <IconButton label="שבוע קודם" onClick={() => setStart(addDays(start, -7))}><ChevronRight size={20} /></IconButton>
        <p className="font-semibold">{formatDateHe(start)} עד {formatDateHe(addDays(start, 6))}</p>
        <IconButton label="שבוע הבא" disabled={isCurrent} onClick={() => setStart(addDays(start, 7))}><ChevronLeft size={20} /></IconButton>
      </div>
      <div className="space-y-4">
        <Card>
          <SectionTitle>ימים שעמדו ביעדים</SectionTitle>
          <div className="flex gap-1.5">
            {r.goals.map((g, i) => (
              <div key={g.date} className="flex flex-1 flex-col items-center gap-1">
                <span className={clsx("h-10 w-full rounded-lg", g.met ? "bg-lime" : g.tracked ? "bg-s3" : "border border-dashed border-line", g.date > today() && "opacity-40")} title={g.date} />
                <span className="text-[11px] text-fg3">{WEEKDAYS_SHORT[i]}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-sm text-fg2">{r.daysMet} מתוך 7 ימים. יום נחשב כשכל הארוחות המתוכננות נאכלו, האימון בוצע, יעד המים הושג והקלוריות בטווח של 10% מהיעד.</p>
        </Card>
        <div className="grid grid-cols-2 gap-3">
          <Card><Stat label="אימונים" value={`${r.workouts.done}/${r.workouts.planned}`} /></Card>
          <Card><Stat label="ארוחות לפי התפריט" value={`${r.meals.done}/${r.meals.total}`} /></Card>
          <Card><Stat label="ממוצע קלוריות" value={Math.round(r.avg.calories)} />{delta(r.avg.calories, prev.avg.calories) ? <p className="mt-1 text-xs text-fg3">{delta(r.avg.calories, prev.avg.calories)} משבוע שעבר</p> : null}</Card>
          <Card><Stat label="ממוצע חלבון" value={Math.round(r.avg.protein_g)} unit="ג׳" />{delta(r.avg.protein_g, prev.avg.protein_g) ? <p className="mt-1 text-xs text-fg3">{delta(r.avg.protein_g, prev.avg.protein_g)} משבוע שעבר</p> : null}</Card>
          <Card><Stat label="שינוי במשקל" value={r.weight.change != null ? `${r.weight.change > 0 ? "+" : ""}${r.weight.change}` : "—"} unit={r.weight.change != null ? "ק״ג" : undefined} /></Card>
          <Card><Stat label="נפח אימונים" value={Math.round(r.volume).toLocaleString("he-IL")} unit="ק״ג" />{prev.volume ? <p className="mt-1 text-xs text-fg3">{delta(r.volume, prev.volume)} משבוע שעבר</p> : null}</Card>
        </div>
        <p className="text-xs text-fg3">ממוצעי התזונה מחושבים על {r.loggedDays} ימים עם רישום בלבד. ממוצע מים יומי: {Math.round(r.water)} מ״ל.</p>
        {r.lifts.length ? (
          <Card>
            <SectionTitle>תרגילים השבוע</SectionTitle>
            <ul className="space-y-1.5 text-sm">
              {r.lifts.map((l) => (
                <li key={l.exercise_id} className="flex justify-between">
                  <span>{l.name}</span>
                  <span className="tabular-nums text-fg2">
                    {l.now} ק״ג{l.before != null ? <span className={l.now > l.before ? "text-lime" : l.now < l.before ? "text-fat" : ""}> ({l.now - l.before >= 0 ? "+" : ""}{Math.round((l.now - l.before) * 10) / 10})</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        {r.prs.length ? (
          <Card>
            <SectionTitle>שיאים</SectionTitle>
            <ul className="space-y-1 text-sm">{r.prs.map((p) => <li key={p.id} className="flex items-center gap-2"><Trophy size={14} className="text-lime" />{exerciseById(s, p.exercise_id)?.name_he}: {p.weight_kg ? `${p.weight_kg}×${p.reps}` : `${p.reps} חזרות`}</li>)}</ul>
          </Card>
        ) : null}
      </div>
    </>
  );
}
