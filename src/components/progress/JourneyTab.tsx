"use client";

import { Camera, Dumbbell, Flame, Scale, Trophy } from "lucide-react";
import { exerciseById, streaks } from "@/lib/analytics";
import { formatDateHe, today } from "@/lib/dates";
import { fmtWeight } from "@/lib/profile";
import { useApp } from "@/lib/store";
import type { Snapshot } from "@/lib/types";
import { EmptyState } from "../ui";
import { usePhotoUrl } from "./PhotosTab";

type Event = { date: string; kind: "weight" | "photo" | "pr" | "first" | "milestone"; title: string; text?: string; photo?: string };

/** Transformation timeline: weigh-ins, photos, records and milestones in one stream. */
export function JourneyTab() {
  const s = useApp() as unknown as Snapshot;
  const units = s.profile!.units;
  const events: Event[] = [];
  const weights = [...s.body_measurements].filter((m) => m.weight_kg != null).sort((a, b) => a.date.localeCompare(b.date));
  weights.forEach((m, i) => {
    const prev = weights[i - 1];
    const diff = prev ? m.weight_kg! - prev.weight_kg! : null;
    if (i === 0 || i === weights.length - 1 || i % 4 === 0) events.push({ date: m.date, kind: "weight", title: fmtWeight(m.weight_kg, units), text: i === 0 ? "נקודת ההתחלה" : diff != null ? `${diff > 0 ? "+" : ""}${diff.toFixed(1)} מהשקילה הקודמת` : undefined });
  });
  for (const p of s.progress_photos) events.push({ date: p.date, kind: "photo", title: "תמונת התקדמות", photo: p.storage_path });
  for (const p of s.personal_records) events.push({ date: p.date, kind: "pr", title: `שיא ב${exerciseById(s, p.exercise_id)?.name_he ?? "תרגיל"}`, text: p.weight_kg ? `${p.weight_kg} ק״ג × ${p.reps}` : `${p.reps} חזרות` });
  const done = s.workout_sessions.filter((w) => w.status === "completed").sort((a, b) => a.date.localeCompare(b.date));
  if (done[0]) events.push({ date: done[0].date, kind: "first", title: "האימון הראשון", text: done[0].name });
  [10, 25, 50, 100, 200].forEach((n) => done[n - 1] && events.push({ date: done[n - 1].date, kind: "milestone", title: `${n} אימונים` }));
  const st = streaks(s, today());
  if (st.best >= 7) events.push({ date: today(), kind: "milestone", title: `שיא רצף: ${st.best} ימים`, text: `הרצף הנוכחי: ${st.current}` });
  events.sort((a, b) => b.date.localeCompare(a.date));

  if (!events.length) return <EmptyState title="המסע שלך יתחיל כאן" text="שקילות, תמונות, שיאים ואבני דרך יצטרפו לציר הזמן ככל שתתקדם." />;

  const first = weights[0]?.weight_kg;
  const last = weights[weights.length - 1]?.weight_kg;
  return (
    <div>
      {first != null && last != null && weights.length > 1 ? (
        <div className="mb-5 rounded-[20px] bg-s1 p-4">
          <p className="text-sm text-fg2">מאז {formatDateHe(weights[0].date, { day: "numeric", month: "long", year: "numeric" })}</p>
          <p className="num mt-1 text-[44px] text-lime">{last - first > 0 ? "+" : ""}{(last - first).toFixed(1)}</p>
          <p className="text-sm text-fg2">ק״ג, {done.length} אימונים, {s.personal_records.length} שיאים</p>
        </div>
      ) : null}
      <ol className="relative space-y-4 ps-8">
        <span className="absolute inset-y-2 start-[11px] w-px bg-line" aria-hidden />
        {events.map((e, i) => <Item key={i} e={e} />)}
      </ol>
    </div>
  );
}

const ICON = { weight: Scale, photo: Camera, pr: Trophy, first: Dumbbell, milestone: Flame };

function Item({ e }: { e: Event }) {
  const Icon = ICON[e.kind];
  const url = usePhotoUrl(e.photo ?? null);
  return (
    <li className="relative">
      <span className={`absolute -start-8 top-0.5 grid size-6 place-items-center rounded-full ${e.kind === "pr" || e.kind === "milestone" ? "bg-lime text-lime-ink" : "bg-s3 text-fg2"}`}>
        <Icon size={13} />
      </span>
      <p className="text-xs text-fg3">{formatDateHe(e.date, { day: "numeric", month: "long", year: "numeric" })}</p>
      <p className="font-semibold">{e.title}</p>
      {e.text ? <p className="text-sm text-fg2">{e.text}</p> : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {e.photo ? url ? <img src={url} alt="תמונת התקדמות" className="mt-2 h-40 rounded-xl object-cover" /> : <div className="mt-2 h-40 w-30 animate-pulse rounded-xl bg-s2" /> : null}
    </li>
  );
}
