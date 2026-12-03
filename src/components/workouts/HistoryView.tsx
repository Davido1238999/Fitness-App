"use client";

import { useState } from "react";
import { sessionVolume } from "@/lib/analytics";
import { formatDateHe, formatDuration } from "@/lib/dates";
import { useApp } from "@/lib/store";
import type { WorkoutSession } from "@/lib/types";
import { Button, EmptyState, Sheet } from "../ui";
import { SessionSummary } from "./SessionSummary";

export function HistoryView() {
  const s = useApp();
  const [sel, setSel] = useState<WorkoutSession | null>(null);
  const [confirm, setConfirm] = useState(false);
  const list = s.workout_sessions.filter((w) => w.status !== "in_progress").sort((a, b) => b.started_at.localeCompare(a.started_at));
  if (!list.length) return <EmptyState title="עוד אין אימונים" text="אימונים שתסיים יופיעו כאן עם משך, נפח ושיאים." />;
  return (
    <>
      <ul className="space-y-2">
        {list.map((w) => {
          const sets = s.workout_sets.filter((x) => x.session_id === w.id);
          const dur = w.ended_at ? (new Date(w.ended_at).getTime() - new Date(w.started_at).getTime()) / 1000 : 0;
          return (
            <li key={w.id}>
              <button onClick={() => setSel(w)} className="flex w-full items-center gap-3 rounded-[20px] bg-s1 p-3 text-start hover:bg-s2">
                <div className="w-14 shrink-0 text-center">
                  <span className="num block text-[28px]">{Number(w.date.slice(8))}</span>
                  <span className="text-[11px] text-fg3">{formatDateHe(w.date, { month: "short" })}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{w.name}{w.status === "abandoned" ? <span className="text-xs font-normal text-fg3"> (לא הושלם)</span> : null}</p>
                  <p className="text-xs text-fg3">{formatDuration(dur)}, {sets.length} סטים, {Math.round(sessionVolume(sets)).toLocaleString("he-IL")} ק״ג</p>
                </div>
                {sets.some((x) => x.is_pr) ? <span className="text-xs text-lime">שיא</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
      <Sheet open={!!sel} onClose={() => { setSel(null); setConfirm(false); }} title={sel ? `${sel.name}, ${formatDateHe(sel.date)}` : ""} wide>
        {sel ? (
          <>
            <SessionSummary session={sel} />
            {sel.notes ? <p className="mt-3 rounded-xl bg-s2 p-3 text-sm">{sel.notes}</p> : null}
            {confirm ? (
              <div className="mt-4 flex gap-2">
                <Button onClick={() => setConfirm(false)}>ביטול</Button>
                <Button variant="danger" className="flex-1" onClick={async () => {
                  const sets = s.workout_sets.filter((x) => x.session_id === sel.id).map((x) => x.id);
                  await s.remove("personal_records", s.personal_records.filter((p) => p.set_id && sets.includes(p.set_id)).map((p) => p.id));
                  await s.remove("workout_sets", sets);
                  await s.remove("workout_sessions", sel.id);
                  setSel(null);
                  setConfirm(false);
                }}>מחק לצמיתות</Button>
              </div>
            ) : (
              <Button variant="ghost" className="mt-4 text-danger" onClick={() => setConfirm(true)}>מחק אימון</Button>
            )}
          </>
        ) : null}
      </Sheet>
    </>
  );
}
