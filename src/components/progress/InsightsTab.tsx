"use client";

import clsx from "clsx";
import { useState } from "react";
import { muscleLoad, trainingIntelligence, VOLUME_BAND } from "@/lib/analytics";
import { addDays, today } from "@/lib/dates";
import { MUSCLE_HE } from "@/lib/exercises/meta";
import { useApp } from "@/lib/store";
import type { MuscleGroup, Snapshot } from "@/lib/types";
import { BodyMap } from "../BodyMap";
import { Badge, Card, EmptyState, SectionTitle, Segmented } from "../ui";

const VERDICT = {
  progressing: { label: "מתקדם", tone: "lime" as const },
  plateau: { label: "דריכה במקום", tone: "warn" as const },
  regressing: { label: "ירידה", tone: "danger" as const },
  stale: { label: "לא בוצע לאחרונה", tone: "neutral" as const },
  new: { label: "מעט נתונים", tone: "neutral" as const },
};

function bandColor(sets: number, days: number) {
  // Scale the weekly band to the chosen window.
  const k = days / 7;
  if (!sets) return null;
  if (sets < VOLUME_BAND.low * k) return "#3d4a1a";
  if (sets < VOLUME_BAND.target * k) return "var(--color-lime-dim)";
  if (sets <= VOLUME_BAND.high * k) return "var(--color-lime)";
  return "var(--color-fat)";
}

export function InsightsTab() {
  const s = useApp() as unknown as Snapshot;
  const [win, setWin] = useState<"7" | "14" | "28">("7");
  const days = Number(win);
  const load = muscleLoad(s, addDays(today(), -(days - 1)), today());
  const trends = trainingIntelligence(s, today());
  const muscles = (Object.keys(MUSCLE_HE) as MuscleGroup[]).filter((m) => m !== "cardio" && m !== "mobility");
  const k = days / 7;

  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle>מפת עומס שרירים</SectionTitle>
        <Segmented value={win} onChange={setWin} className="mb-4" options={[{ value: "7", label: "7 ימים" }, { value: "14", label: "14 ימים" }, { value: "28", label: "28 ימים" }]} />
        {!Object.keys(load).length ? <p className="py-6 text-center text-sm text-fg3">אין אימונים בטווח הזה.</p> : <BodyMap size={220} colorOf={(m) => bandColor(load[m] ?? 0, days)} />}
        <div className="mt-4 flex flex-wrap justify-center gap-3 text-[11px] text-fg2">
          <span className="flex items-center gap-1"><i className="size-2.5 rounded-full bg-s3" /> לא אומן</span>
          <span className="flex items-center gap-1"><i className="size-2.5 rounded-full bg-[#3d4a1a]" /> מעט</span>
          <span className="flex items-center gap-1"><i className="size-2.5 rounded-full bg-lime-dim" /> מתחת לטווח</span>
          <span className="flex items-center gap-1"><i className="size-2.5 rounded-full bg-lime" /> בטווח</span>
          <span className="flex items-center gap-1"><i className="size-2.5 rounded-full bg-fat" /> מעל הטווח</span>
        </div>
        <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
          {muscles.map((m) => {
            const v = load[m] ?? 0;
            return (
              <li key={m} className="flex justify-between">
                <span className={clsx(!v && "text-fg3")}>{MUSCLE_HE[m]}</span>
                <span className="tabular-nums text-fg2">{Math.round(v * 10) / 10} סטים</span>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs leading-relaxed text-fg3">
          סט לשריר עיקרי נספר כסט מלא, לשריר משני כחצי. הטווח המסומן ({Math.round(VOLUME_BAND.target * k)}–{Math.round(VOLUME_BAND.high * k)} סטים לתקופה) מבוסס על ההמלצה המקובלת של כ-10–20 סטים קשים לשריר בשבוע להיפרטרופיה. זו הנחיה כללית, לא יעד אישי.
        </p>
      </Card>

      <section>
        <SectionTitle>ניתוח מגמות</SectionTitle>
        {!trends.length ? <EmptyState title="אין מספיק נתונים" text="אחרי כמה אימונים יופיע כאן ניתוח לכל תרגיל: מתקדם, תקוע או בירידה." /> : (
          <ul className="space-y-2">
            {trends.map((t) => (
              <Card as="li" key={t.exercise_id}>
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold">{t.name}</p>
                  <Badge tone={VERDICT[t.verdict].tone}>{VERDICT[t.verdict].label}</Badge>
                </div>
                {t.changePct != null ? (
                  <p className="mt-1 text-sm text-fg2">
                    שיא 3 האימונים האחרונים: <b className="text-fg">{t.bestRecent}</b> לעומת {t.bestBefore} ב-3 שלפניהם ({t.changePct > 0 ? "+" : ""}{t.changePct}%)
                  </p>
                ) : null}
                <p className="mt-1 text-sm text-fg2">{t.advice}</p>
              </Card>
            ))}
          </ul>
        )}
        {trends.length ? <p className="mt-2 text-xs text-fg3">המדד: 1RM משוער (או חזרות בתרגילי משקל גוף). הניתוח מבוסס על הנתונים שלך בלבד; ההמלצות הן כלליות.</p> : null}
      </section>
    </div>
  );
}
