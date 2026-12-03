"use client";

import { Dumbbell } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, EmptyState, PageHeader, Segmented } from "@/components/ui";
import { HistoryView } from "@/components/workouts/HistoryView";
import { PlansView } from "@/components/workouts/PlansView";
import { WeekView } from "@/components/workouts/WeekView";
import { ImportWorkoutSheet } from "@/components/workouts/ImportWorkoutSheet";
import { startWorkout, createWorkoutPlan } from "@/lib/actions";
import { activeWorkoutPlan } from "@/lib/schedule";
import { useApp } from "@/lib/store";

export default function WorkoutsPage() {
  const s = useApp();
  const router = useRouter();
  const [tab, setTab] = useState<"week" | "plans" | "history">("week");
  const [importing, setImporting] = useState(false);
  useEffect(() => {
    const t = new URLSearchParams(location.search).get("tab");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from the URL/browser on mount
    if (t === "history" || t === "plans") setTab(t);
  }, []);
  const plan = activeWorkoutPlan(s);
  return (
    <>
      <PageHeader
        title="אימונים"
        action={<Button size="sm" onClick={async () => { const x = await startWorkout(null); if (x) router.push("/workouts/live"); }}><Dumbbell size={15} /> אימון חופשי</Button>}
      />
      <Segmented value={tab} onChange={setTab} className="mb-5" options={[{ value: "week", label: "השבוע" }, { value: "plans", label: "תוכניות" }, { value: "history", label: "היסטוריה" }]} />
      {tab === "week" ? (
        plan ? (
          <>
            <p className="mb-3 text-sm text-fg2">{plan.name}</p>
            <WeekView plan={plan} />
          </>
        ) : (
          <EmptyState
            title="אין תוכנית אימונים פעילה"
            text="ייבא את התוכנית שקיבלת או בנה שבוע אימונים ידנית."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="primary" onClick={() => setImporting(true)}>ייבוא תוכנית</Button>
                <Button onClick={() => createWorkoutPlan("התוכנית שלי", [])}>בנייה ידנית</Button>
              </div>
            }
          />
        )
      ) : tab === "plans" ? <PlansView /> : <HistoryView />}
      <ImportWorkoutSheet open={importing} onClose={() => setImporting(false)} />
    </>
  );
}
