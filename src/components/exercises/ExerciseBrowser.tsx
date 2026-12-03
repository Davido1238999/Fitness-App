"use client";

import clsx from "clsx";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { allExercises } from "@/lib/analytics";
import { CATEGORY_HE, DIFFICULTY_HE, EQUIPMENT_HE, MUSCLE_HE } from "@/lib/exercises/meta";
import { norm } from "@/lib/foods";
import { fitsProfile } from "@/lib/substitute";
import { useApp } from "@/lib/store";
import type { Difficulty, Exercise, ExerciseCategory } from "@/lib/types";
import { Badge, Chip } from "../ui";

/** Searchable, filterable exercise list. Used by the library page and the pickers. */
export function ExerciseBrowser({ onSelect, actionLabel }: { onSelect: (e: Exercise) => void; actionLabel?: string }) {
  const s = useApp();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<ExerciseCategory | null>(null);
  const [diff, setDiff] = useState<Difficulty | null>(null);
  const [mine, setMine] = useState(false);
  const [equip, setEquip] = useState<string | null>(null);
  const all = allExercises(s);
  const list = useMemo(() => {
    const n = norm(q);
    return all.filter((e) => {
      if (cat && e.category !== cat) return false;
      if (diff && e.difficulty !== diff) return false;
      if (equip && !e.equipment.includes(equip)) return false;
      if (mine && fitsProfile(e, s.profile).missing.length) return false;
      if (!n) return true;
      return norm(e.name_he).includes(n) || norm(e.name_en).includes(n) || e.primary.some((m) => MUSCLE_HE[m].includes(q.trim()));
    });
  }, [all, q, cat, diff, equip, mine, s.profile]);
  const equipments = [...new Set(all.flatMap((e) => e.equipment))];

  return (
    <div>
      <label className="flex h-11 items-center gap-2 rounded-[var(--radius-ctl)] bg-s2 px-3 ring-lime/60 focus-within:ring-2">
        <Search size={17} className="text-fg3" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="שם תרגיל או שריר" aria-label="חיפוש תרגיל" className="h-full flex-1 bg-transparent outline-none placeholder:text-fg3" />
      </label>
      <div className="scrollbar-none -mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1">
        <Chip active={!cat} onClick={() => setCat(null)}>הכל</Chip>
        {(Object.keys(CATEGORY_HE) as ExerciseCategory[]).map((c) => (
          <Chip key={c} active={cat === c} onClick={() => setCat(cat === c ? null : c)}>{CATEGORY_HE[c]}</Chip>
        ))}
      </div>
      <div className="scrollbar-none -mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1">
        <Chip active={mine} onClick={() => setMine(!mine)}>מתאים לציוד שלי</Chip>
        {(Object.keys(DIFFICULTY_HE) as Difficulty[]).map((d) => (
          <Chip key={d} active={diff === d} onClick={() => setDiff(diff === d ? null : d)}>{DIFFICULTY_HE[d]}</Chip>
        ))}
        {equipments.map((e) => (
          <Chip key={e} active={equip === e} onClick={() => setEquip(equip === e ? null : e)}>{EQUIPMENT_HE[e] ?? e}</Chip>
        ))}
      </div>
      <ul className="mt-3 space-y-1.5">
        {list.map((e) => (
          <li key={e.id}>
            <button onClick={() => onSelect(e)} className="flex w-full items-center gap-3 rounded-2xl bg-s1 p-3 text-start transition hover:bg-s2">
              <span className={clsx("grid size-10 shrink-0 place-items-center rounded-xl text-[11px] font-semibold", e.rig ? "bg-lime/15 text-lime" : "bg-s3 text-fg3")}>
                {CATEGORY_HE[e.category].slice(0, 4)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{e.name_he}</span>
                <span className="block truncate text-xs text-fg3">{e.primary.map((m) => MUSCLE_HE[m]).join(", ")}{e.equipment.length ? `, ${e.equipment.map((x) => EQUIPMENT_HE[x] ?? x).join(" / ")}` : ""}</span>
              </span>
              {e.user_id ? <Badge tone="lime">שלי</Badge> : null}
              {actionLabel ? <span className="text-sm text-lime">{actionLabel}</span> : null}
            </button>
          </li>
        ))}
        {!list.length ? <li className="py-8 text-center text-sm text-fg3">לא נמצאו תרגילים.</li> : null}
      </ul>
    </div>
  );
}
