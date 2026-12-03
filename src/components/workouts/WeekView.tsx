"use client";

import clsx from "clsx";
import { ArrowLeftRight, Moon, Plus } from "lucide-react";
import { useState } from "react";
import { moveWorkoutDay } from "@/lib/actions";
import { today, WEEKDAYS_HE, weekday } from "@/lib/dates";
import { uid } from "@/lib/ids";
import { MUSCLE_HE } from "@/lib/exercises/meta";
import { useApp, userId } from "@/lib/store";
import type { WorkoutDay, WorkoutPlan } from "@/lib/types";
import { Button, Sheet } from "../ui";
import { DayEditor } from "./DayEditor";

export function WeekView({ plan }: { plan: WorkoutPlan }) {
  const s = useApp();
  const [edit, setEdit] = useState<WorkoutDay | null>(null);
  const [moving, setMoving] = useState<WorkoutDay | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const todayWd = weekday(today());
  const days = s.workout_days.filter((d) => d.plan_id === plan.id);
  const unassigned = days.filter((d) => d.weekday == null);

  async function addDay(wd: number | null) {
    const row: WorkoutDay = { id: uid(), user_id: userId(), plan_id: plan.id, weekday: wd, name: "אימון חדש", muscle_groups: [], est_minutes: 10, time: "18:00", is_rest: false, sort: days.length };
    if (await s.upsert("workout_days", row)) setEdit(row);
  }

  return (
    <div>
      <ul className="grid gap-2 lg:grid-cols-7">
        {WEEKDAYS_HE.map((name, wd) => {
          const d = days.find((x) => x.weekday === wd);
          const count = d ? s.workout_day_exercises.filter((e) => e.workout_day_id === d.id).length : 0;
          return (
            <li
              key={wd}
              onDragOver={(e) => drag && e.preventDefault()}
              onDrop={() => { if (drag) void moveWorkoutDay(drag, wd); setDrag(null); }}
              className={clsx("flex min-h-20 gap-3 rounded-[20px] p-3 lg:min-h-44 lg:flex-col", wd === todayWd ? "bg-s2 ring-1 ring-lime/40" : "bg-s1", drag && "outline-dashed outline-1 outline-line")}
            >
              <div className="w-12 shrink-0 lg:w-auto">
                <p className={clsx("text-sm font-semibold", wd === todayWd && "text-lime")}>{name}</p>
                {wd === todayWd ? <p className="text-[11px] text-fg3">היום</p> : null}
              </div>
              {d ? (
                <div
                  draggable
                  onDragStart={() => setDrag(d.id)}
                  onDragEnd={() => setDrag(null)}
                  className="flex min-w-0 flex-1 cursor-grab items-start gap-2 active:cursor-grabbing lg:flex-col"
                >
                  <button className="min-w-0 flex-1 text-start" onClick={() => setEdit(d)}>
                    {d.is_rest ? (
                      <span className="flex items-center gap-1.5 text-fg2"><Moon size={15} /> מנוחה</span>
                    ) : (
                      <>
                        <span className="block font-semibold">{d.name}</span>
                        <span className="block text-xs text-fg3">{count} תרגילים, כ-{d.est_minutes} דק׳{d.time ? `, ${d.time}` : ""}</span>
                        {d.muscle_groups.length ? <span className="mt-1 block text-xs text-fg2">{d.muscle_groups.slice(0, 4).map((m) => MUSCLE_HE[m]).join(", ")}</span> : null}
                      </>
                    )}
                  </button>
                  <button aria-label={`העבר את ${d.name} ליום אחר`} title="העבר ליום אחר" onClick={() => setMoving(d)} className="grid size-8 shrink-0 place-items-center rounded-full text-fg3 hover:bg-s3 hover:text-fg">
                    <ArrowLeftRight size={15} />
                  </button>
                </div>
              ) : (
                <button onClick={() => addDay(wd)} className="flex flex-1 items-center gap-1.5 text-sm text-fg3 hover:text-fg2 lg:items-start">
                  <Plus size={15} /> הוסף
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {unassigned.length ? (
        <div className="mt-4">
          <p className="mb-2 text-sm text-fg2">אימונים בלי יום קבוע</p>
          <div className="flex flex-wrap gap-2">
            {unassigned.map((d) => <Button key={d.id} size="sm" onClick={() => setEdit(d)}>{d.name}</Button>)}
          </div>
        </div>
      ) : null}
      <p className="mt-3 hidden text-xs text-fg3 lg:block">אפשר לגרור אימון ליום אחר. אם היום תפוס, שני האימונים מתחלפים.</p>
      {edit ? <DayEditor day={s.workout_days.find((x) => x.id === edit.id) ?? edit} onClose={() => setEdit(null)} /> : null}
      <Sheet open={!!moving} onClose={() => setMoving(null)} title={moving ? `להעביר את "${moving.name}" ליום…` : ""}>
        <div className="grid grid-cols-2 gap-2 pb-2">
          {WEEKDAYS_HE.map((n, wd) => {
            const taken = days.find((x) => x.weekday === wd && x.id !== moving?.id);
            return (
              <Button key={wd} disabled={moving?.weekday === wd} onClick={async () => { await moveWorkoutDay(moving!.id, wd); setMoving(null); }} className="h-auto min-h-12 flex-col py-2">
                <span>{n}</span>
                {taken ? <span className="text-[11px] text-fg3">החלפה עם {taken.is_rest ? "מנוחה" : taken.name}</span> : null}
              </Button>
            );
          })}
        </div>
      </Sheet>
    </div>
  );
}
