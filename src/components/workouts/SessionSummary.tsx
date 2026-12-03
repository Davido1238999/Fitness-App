"use client";

import { Trophy } from "lucide-react";
import { exerciseById, sessionVolume } from "@/lib/analytics";
import { formatDateHe, formatDuration } from "@/lib/dates";
import { useApp } from "@/lib/store";
import type { WorkoutSession } from "@/lib/types";
import { Card, Stat } from "../ui";

const PR_HE = { weight: "משקל שיא", e1rm: "שיא 1RM משוער", reps_at_weight: "שיא חזרות", volume: "שיא נפח" };

/** Stats for one session, compared with the previous session of the same workout. */
export function SessionSummary({ session }: { session: WorkoutSession }) {
  const s = useApp();
  const sets = s.workout_sets.filter((x) => x.session_id === session.id);
  const end = session.ended_at ? new Date(session.ended_at) : new Date();
  const dur = (end.getTime() - new Date(session.started_at).getTime()) / 1000;
  const vol = sessionVolume(sets);
  const exIds = [...new Set(sets.map((x) => x.exercise_id))];
  const prs = s.personal_records.filter((p) => sets.some((x) => x.id === p.set_id));
  const prev = s.workout_sessions
    .filter((w) => w.id !== session.id && w.status === "completed" && w.started_at < session.started_at && (session.workout_day_id ? w.workout_day_id === session.workout_day_id : w.name === session.name))
    .sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
  const prevVol = prev ? sessionVolume(s.workout_sets.filter((x) => x.session_id === prev.id)) : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Card className="bg-s2"><Stat label="משך" value={formatDuration(dur)} /></Card>
        <Card className="bg-s2"><Stat label="נפח כולל" value={Math.round(vol).toLocaleString("he-IL")} unit="ק״ג" /></Card>
        <Card className="bg-s2"><Stat label="תרגילים" value={exIds.length} /></Card>
        <Card className="bg-s2"><Stat label="סטים" value={sets.length} /></Card>
      </div>
      {prevVol != null ? (
        <p className="text-sm text-fg2">
          לעומת האימון הקודם ({formatDateHe(prev!.date)}): נפח{" "}
          <b className={vol >= prevVol ? "text-lime" : "text-fat"}>{vol >= prevVol ? "+" : ""}{Math.round(vol - prevVol).toLocaleString("he-IL")} ק״ג</b>
          {prevVol ? ` (${vol >= prevVol ? "+" : ""}${Math.round(((vol - prevVol) / prevVol) * 100)}%)` : ""}
        </p>
      ) : null}
      {prs.length ? (
        <div className="rounded-2xl bg-lime/10 p-3">
          <p className="flex items-center gap-2 font-semibold text-lime"><Trophy size={17} /> שיאים חדשים</p>
          <ul className="mt-1.5 space-y-1 text-sm">
            {prs.map((p) => <li key={p.id}>{exerciseById(s, p.exercise_id)?.name_he}: {PR_HE[p.kind]} {p.kind === "reps_at_weight" ? `${p.value} חזרות` : `${p.value} ק״ג`}</li>)}
          </ul>
        </div>
      ) : null}
      <ul className="space-y-2">
        {exIds.map((id) => {
          const xs = sets.filter((x) => x.exercise_id === id).sort((a, b) => a.set_index - b.set_index);
          return (
            <li key={id} className="rounded-2xl bg-s2 p-3">
              <p className="font-medium">{exerciseById(s, id)?.name_he ?? id}</p>
              <p className="mt-1 text-sm tabular-nums text-fg2">{xs.map((x) => `${x.weight_kg ? `${x.weight_kg}×` : ""}${x.reps}`).join(",  ")}</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
