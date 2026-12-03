"use client";

import { Badge, Sheet } from "../ui";
import { ExerciseAnimation } from "./ExerciseAnimation";
import { CATEGORY_HE, DIFFICULTY_HE, EQUIPMENT_HE, LIMITATION_HE, MUSCLE_HE, MOVEMENT_HE } from "@/lib/exercises/meta";
import { allExercises } from "@/lib/analytics";
import { fitsProfile, substitutes } from "@/lib/substitute";
import { useApp } from "@/lib/store";
import type { Exercise } from "@/lib/types";

export function ExerciseDetail({ exercise, onClose, onPick }: { exercise: Exercise | null; onClose: () => void; onPick?: (e: Exercise) => void }) {
  const s = useApp();
  if (!exercise) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;
  const subs = substitutes(exercise, allExercises(s), s.profile);
  const fit = fitsProfile(exercise, s.profile);
  return (
    <Sheet open onClose={onClose} title={exercise.name_he} wide>
      <div className="space-y-5 pb-4">
        <div>
          <p className="text-sm text-fg2" dir="ltr" style={{ textAlign: "right" }}>{exercise.name_en}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge>{CATEGORY_HE[exercise.category]}</Badge>
            <Badge>{DIFFICULTY_HE[exercise.difficulty]}</Badge>
            <Badge>{MOVEMENT_HE[exercise.movement]}</Badge>
            {exercise.user_id ? <Badge tone="lime">תרגיל שלי</Badge> : null}
          </div>
        </div>
        <ExerciseAnimation exercise={exercise} />
        {fit.risky.length ? <p className="rounded-xl bg-danger/10 p-3 text-sm text-danger">התרגיל מעמיס על {fit.risky.map((r) => LIMITATION_HE[r]).join(", ")}, שסימנת כמגבלה. כדאי לבחור חלופה או להתייעץ עם איש מקצוע.</p> : null}
        {fit.missing.length ? <p className="rounded-xl bg-carbs/10 p-3 text-sm text-carbs">דורש ציוד שלא סימנת: {fit.missing.map((e) => EQUIPMENT_HE[e] ?? e).join(", ")}.</p> : null}
        <Info title="שרירים">
          <p><span className="text-fg2">עיקריים: </span>{exercise.primary.map((m) => MUSCLE_HE[m]).join(", ") || "—"}</p>
          {exercise.secondary.length ? <p><span className="text-fg2">משניים: </span>{exercise.secondary.map((m) => MUSCLE_HE[m]).join(", ")}</p> : null}
          <p><span className="text-fg2">ציוד: </span>{exercise.equipment.map((e) => EQUIPMENT_HE[e] ?? e).join(", ") || "—"}</p>
        </Info>
        {exercise.instructions.length ? (
          <Info title="ביצוע">
            <ol className="list-decimal space-y-1.5 ps-5">{exercise.instructions.map((x, i) => <li key={i}>{x}</li>)}</ol>
          </Info>
        ) : null}
        {exercise.range_of_motion ? <Info title="טווח תנועה"><p>{exercise.range_of_motion}</p></Info> : null}
        {exercise.breathing ? <Info title="נשימה"><p>{exercise.breathing}</p></Info> : null}
        {exercise.mistakes.length ? <Info title="טעויות נפוצות"><ul className="list-disc space-y-1 ps-5">{exercise.mistakes.map((x, i) => <li key={i}>{x}</li>)}</ul></Info> : null}
        {exercise.tips.length ? <Info title="דגשים"><ul className="list-disc space-y-1 ps-5">{exercise.tips.map((x, i) => <li key={i}>{x}</li>)}</ul></Info> : null}
        {exercise.safety.length ? <Info title="בטיחות"><ul className="list-disc space-y-1 ps-5">{exercise.safety.map((x, i) => <li key={i}>{x}</li>)}</ul></Info> : null}
        {subs.length ? (
          <Info title="חלופות שמתאימות לך">
            <ul className="space-y-1.5">
              {subs.map(({ ex, missing, risky }) => (
                <li key={ex.id} className="flex items-center justify-between gap-2 rounded-xl bg-s2 px-3 py-2">
                  <span>
                    {ex.name_he}
                    {missing.length ? <span className="text-xs text-carbs"> (חסר ציוד)</span> : null}
                    {risky.length ? <span className="text-xs text-danger"> (מעמיס על מגבלה)</span> : null}
                  </span>
                  {onPick ? <button className="text-sm text-lime" onClick={() => onPick(ex)}>החלף</button> : null}
                </li>
              ))}
            </ul>
          </Info>
        ) : null}
        <p className="text-xs text-fg3">ההנחיות הן הנחיות אימון כלליות ומקובלות, לא ייעוץ רפואי. בכאב חד או פציעה יש לעצור ולהתייעץ עם איש מקצוע.</p>
      </div>
    </Sheet>
  );
}

function Info({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 font-semibold">{title}</h3>
      <div className="space-y-1 text-[15px] leading-relaxed text-fg/90">{children}</div>
    </section>
  );
}
