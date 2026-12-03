"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { defaultProfile, GOAL_HE } from "@/lib/profile";
import { useApp } from "@/lib/store";
import { ACTIVITY_HE } from "@/lib/targets";
import type { ActivityLevel, Experience, Goal } from "@/lib/types";
import { Button, Chip, Field } from "../ui";
import { supabaseConfigured, supabase } from "@/lib/db/supabase";

const EXP_HE: Record<Experience, string> = { beginner: "מתחיל", intermediate: "בינוני", advanced: "מתקדם" };

export function Onboarding() {
  const saveProfile = useApp((s) => s.saveProfile);
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [height, setHeight] = useState("");
  const [weight, setWeight] = useState("");
  const [target, setTarget] = useState("");
  const [goal, setGoal] = useState<Goal | null>(null);
  const [activity, setActivity] = useState<ActivityLevel | null>(null);
  const [exp, setExp] = useState<Experience | null>(null);
  const [busy, setBusy] = useState(false);

  const n = (v: string) => (v.trim() === "" ? null : Number(v));

  async function finish() {
    setBusy(true);
    let id = "local";
    if (supabaseConfigured) id = (await supabase().auth.getUser()).data.user?.id ?? "local";
    const p = defaultProfile(id, name.trim());
    await saveProfile({ ...p, age: n(age), height_cm: n(height), current_weight_kg: n(weight), target_weight_kg: n(target), goal, activity_level: activity, experience: exp }).catch(() => setBusy(false));
    // The first weigh-in becomes the start of the weight graph.
    if (n(weight)) {
      const { uid } = await import("@/lib/ids");
      const { today } = await import("@/lib/dates");
      await useApp.getState().upsert("body_measurements", { id: uid(), user_id: id, date: today(), weight_kg: n(weight), body_fat_pct: null, waist_cm: null, chest_cm: null, arm_cm: null, thigh_cm: null, notes: null });
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pb-10 pt-[max(48px,env(safe-area-inset-top))]">
      <div className="mb-8 flex gap-1.5" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span key={i} className={`h-1 flex-1 rounded-full ${i <= step ? "bg-lime" : "bg-s3"}`} />
        ))}
      </div>
      <motion.div key={step} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} className="flex-1">
        {step === 0 ? (
          <>
            <h1 className="text-[32px] font-bold leading-tight">ברוך הבא ל-FIT<span className="text-lime">FLOW</span></h1>
            <p className="mb-8 mt-2 text-fg2">כמה פרטים בסיסיים. אפשר לדלג על כל שדה ולמלא אחר כך בפרופיל.</p>
            <div className="space-y-4">
              <Field label="איך לקרוא לך?" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
              <div className="grid grid-cols-2 gap-3">
                <Field label="גיל" inputMode="numeric" type="number" value={age} onChange={(e) => setAge(e.target.value)} />
                <Field label="גובה" type="number" inputMode="numeric" suffix="ס״מ" value={height} onChange={(e) => setHeight(e.target.value)} />
                <Field label="משקל נוכחי" type="number" inputMode="decimal" step="0.1" suffix="ק״ג" value={weight} onChange={(e) => setWeight(e.target.value)} />
                <Field label="משקל יעד" type="number" inputMode="decimal" step="0.1" suffix="ק״ג" value={target} onChange={(e) => setTarget(e.target.value)} />
              </div>
            </div>
          </>
        ) : step === 1 ? (
          <>
            <h1 className="text-[28px] font-bold">מה המטרה העיקרית?</h1>
            <div className="mt-6 grid gap-2">
              {(Object.keys(GOAL_HE) as Goal[]).map((g) => (
                <button key={g} onClick={() => setGoal(g)} className={`h-14 rounded-2xl px-4 text-start text-[16px] transition ${goal === g ? "bg-lime font-semibold text-lime-ink" : "bg-s1 hover:bg-s2"}`}>
                  {GOAL_HE[g]}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <h1 className="text-[28px] font-bold">רמת פעילות וניסיון</h1>
            <p className="mb-3 mt-6 text-sm text-fg2">פעילות שבועית</p>
            <div className="grid gap-2">
              {(Object.keys(ACTIVITY_HE) as ActivityLevel[]).map((a) => (
                <button key={a} onClick={() => setActivity(a)} className={`min-h-12 rounded-2xl px-4 py-2 text-start transition ${activity === a ? "bg-lime font-semibold text-lime-ink" : "bg-s1 hover:bg-s2"}`}>
                  {ACTIVITY_HE[a]}
                </button>
              ))}
            </div>
            <p className="mb-3 mt-6 text-sm text-fg2">ניסיון באימוני כוח</p>
            <div className="flex gap-2">
              {(Object.keys(EXP_HE) as Experience[]).map((e) => (
                <Chip key={e} active={exp === e} onClick={() => setExp(e)} className="h-10 flex-1">
                  {EXP_HE[e]}
                </Chip>
              ))}
            </div>
          </>
        )}
      </motion.div>
      <div className="mt-8 flex gap-3">
        {step > 0 ? <Button onClick={() => setStep(step - 1)}>חזרה</Button> : null}
        {step < 2 ? (
          <Button variant="primary" size="lg" className="flex-1" onClick={() => setStep(step + 1)}>
            המשך
          </Button>
        ) : (
          <Button variant="primary" size="lg" className="flex-1" loading={busy} onClick={finish}>
            סיום
          </Button>
        )}
      </div>
    </div>
  );
}
