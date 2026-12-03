"use client";

import { AnimatePresence, motion } from "motion/react";
import { AlarmClock, Bell, Camera, Droplet, Dumbbell, Scale, Utensils } from "lucide-react";
import { useRouter } from "next/navigation";
import { addWater, markMealEaten, setOverride, skipMeal, snoozeMeal, startWorkout } from "@/lib/actions";
import { minToHHMM, nowMin, today } from "@/lib/dates";
import { useReminders, type DueReminder } from "@/lib/reminders";
import { useApp } from "@/lib/store";
import { Button, IconButton } from "../ui";
import { X } from "lucide-react";

const ICON = { meal: Utensils, workout: Dumbbell, water: Droplet, rest: AlarmClock, weigh_in: Scale, photo: Camera };

export function ReminderCards() {
  const queue = useReminders((s) => s.queue);
  const r = queue[0];
  return (
    <div className="fixed inset-x-0 top-0 z-[55] flex justify-center px-3 pt-[max(12px,env(safe-area-inset-top))]">
      <AnimatePresence mode="wait">{r ? <Card key={r.key} r={r} more={queue.length - 1} /> : null}</AnimatePresence>
    </div>
  );
}

function Card({ r, more }: { r: DueReminder; more: number }) {
  const done = useReminders((s) => s.done);
  const router = useRouter();
  const Icon = ICON[r.type] ?? Bell;
  const close = () => done(r.key);
  const st = useApp.getState;

  const id = r.itemKey?.split(":")[1];
  const meal = r.type === "meal" && id ? st().meals.find((m) => m.id === id) : undefined;
  const day = r.type === "workout" && id ? st().workout_days.find((d) => d.id === id) : undefined;

  return (
    <motion.div
      role="alertdialog"
      aria-label={r.title}
      initial={{ y: -40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: -30, opacity: 0 }}
      transition={{ type: "spring", stiffness: 420, damping: 34 }}
      className="w-full max-w-md rounded-[22px] border border-lime/30 bg-s2/95 p-4 shadow-2xl shadow-black backdrop-blur-xl"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-lime text-lime-ink">
          <Icon size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{r.title}</p>
          {r.body ? <p className="mt-0.5 line-clamp-2 text-sm text-fg2">{r.body}</p> : null}
        </div>
        <IconButton label="סגור" onClick={close} className="-me-2 -mt-1 size-8">
          <X size={16} />
        </IconButton>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {meal ? (
          <>
            <Button size="sm" variant="primary" onClick={() => { void markMealEaten(meal); close(); }}>אכלתי</Button>
            <Button size="sm" onClick={() => { void snoozeMeal(meal, 15); close(); }}>דחה ב-15 דקות</Button>
            <Button size="sm" variant="ghost" onClick={() => { void skipMeal(meal); close(); }}>דלג</Button>
          </>
        ) : day ? (
          <>
            <Button size="sm" variant="primary" onClick={async () => { const s = await startWorkout(day); close(); if (s) router.push("/workouts/live"); }}>התחל אימון</Button>
            <Button size="sm" onClick={() => { void setOverride(today(), r.itemKey!, minToHHMM(nowMin() + 30)); close(); }}>דחה בחצי שעה</Button>
          </>
        ) : r.type === "water" ? (
          <>
            <Button size="sm" variant="primary" onClick={() => { void addWater(250); close(); }}>שתיתי 250 מ״ל</Button>
            <Button size="sm" onClick={close}>אחר כך</Button>
          </>
        ) : r.type === "weigh_in" || r.type === "photo" ? (
          <>
            <Button size="sm" variant="primary" onClick={() => { close(); router.push(r.type === "photo" ? "/progress?tab=photos" : "/progress?tab=body"); }}>
              {r.type === "photo" ? "לצלם עכשיו" : "לרשום משקל"}
            </Button>
            <Button size="sm" onClick={close}>אחר כך</Button>
          </>
        ) : (
          <Button size="sm" variant="primary" onClick={close}>הבנתי</Button>
        )}
        {more > 0 ? <span className="ms-auto self-center text-xs text-fg3">ועוד {more}</span> : null}
      </div>
    </motion.div>
  );
}
