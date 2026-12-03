"use client";

import { useState } from "react";
import { makeCustomExercise } from "@/lib/actions";
import { CATEGORY_HE, EQUIPMENT_HE, MUSCLE_HE } from "@/lib/exercises/meta";
import { useApp } from "@/lib/store";
import type { Exercise, ExerciseCategory, MuscleGroup } from "@/lib/types";
import { Button, Chip, Field, Select, Sheet, TextArea } from "../ui";

export function CustomExerciseSheet({ open, onClose, initial }: { open: boolean; onClose: () => void; initial?: Exercise | null }) {
  const upsert = useApp((s) => s.upsert);
  const remove = useApp((s) => s.remove);
  const [ex, setEx] = useState<Exercise>(() => initial ?? makeCustomExercise(""));
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  return (
    <Sheet open={open} onClose={onClose} title={initial ? "עריכת תרגיל" : "תרגיל חדש"} wide>
      <form
        className="space-y-4 pb-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await upsert("exercises", { ...ex, name_he: ex.name_he.trim() })) onClose();
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="שם בעברית" required value={ex.name_he} onChange={(e) => setEx({ ...ex, name_he: e.target.value })} />
          <Field label="שם באנגלית" dir="ltr" value={ex.name_en} onChange={(e) => setEx({ ...ex, name_en: e.target.value })} />
        </div>
        <Select label="קטגוריה" value={ex.category} onChange={(e) => setEx({ ...ex, category: e.target.value as ExerciseCategory })}>
          {(Object.keys(CATEGORY_HE) as ExerciseCategory[]).map((c) => <option key={c} value={c}>{CATEGORY_HE[c]}</option>)}
        </Select>
        <div>
          <p className="mb-1.5 text-[13px] text-fg2">שרירים עיקריים</p>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(MUSCLE_HE) as MuscleGroup[]).map((m) => <Chip key={m} active={ex.primary.includes(m)} onClick={() => setEx({ ...ex, primary: toggle(ex.primary, m) })}>{MUSCLE_HE[m]}</Chip>)}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-[13px] text-fg2">ציוד</p>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(EQUIPMENT_HE).map(([k, v]) => <Chip key={k} active={ex.equipment.includes(k)} onClick={() => setEx({ ...ex, equipment: toggle(ex.equipment, k) })}>{v}</Chip>)}
          </div>
        </div>
        <TextArea label="הוראות ביצוע (שורה לכל שלב)" value={ex.instructions.join("\n")} onChange={(e) => setEx({ ...ex, instructions: e.target.value.split("\n").filter((l) => l.trim()) })} />
        <div className="flex gap-2">
          {initial ? <Button type="button" variant="danger" onClick={async () => { await remove("exercises", ex.id); onClose(); }}>מחק</Button> : null}
          <Button type="submit" variant="primary" className="flex-1" disabled={!ex.name_he.trim() || !ex.primary.length}>שמור</Button>
        </div>
      </form>
    </Sheet>
  );
}
