"use client";

import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { CustomExerciseSheet } from "@/components/exercises/CustomExerciseSheet";
import { ExerciseBrowser } from "@/components/exercises/ExerciseBrowser";
import { ExerciseDetail } from "@/components/exercises/ExerciseDetail";
import { Button, PageHeader } from "@/components/ui";
import { exerciseById } from "@/lib/analytics";
import { useApp } from "@/lib/store";
import type { Exercise } from "@/lib/types";

export default function ExercisesPage() {
  const [sel, setSel] = useState<Exercise | null>(null);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("id");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from the URL/browser on mount
    if (id) setSel(exerciseById(useApp.getState(), id) ?? null);
  }, []);
  return (
    <>
      <PageHeader title="ספריית תרגילים" subtitle="הוראות, שרירים ואנימציה לכל תרגיל" action={<Button onClick={() => setCreating(true)}><Plus size={16} /> תרגיל משלי</Button>} />
      <ExerciseBrowser onSelect={setSel} />
      <ExerciseDetail exercise={sel} onClose={() => setSel(null)} />
      {creating ? <CustomExerciseSheet open onClose={() => setCreating(false)} /> : null}
    </>
  );
}
