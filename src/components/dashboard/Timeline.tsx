"use client";

import clsx from "clsx";
import { Check, Clock, Dumbbell, SkipForward, Utensils } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { clearMealLog, markMealEaten, setOverride, skipMeal, snoozeMeal, startWorkout } from "@/lib/actions";
import { useNow, useSnapshot } from "@/lib/hooks";
import { buildTimeline, nextItem, proposeReschedule, type ItemStatus, type TimelineItem } from "@/lib/schedule";
import { today } from "@/lib/dates";
import { Badge, Button, Card, Field, SectionTitle, Sheet } from "../ui";
import { MealLogSheet } from "../nutrition/MealLogSheet";

const STATUS: Record<ItemStatus, { label: string; tone: "neutral" | "lime" | "warn" | "danger" }> = {
  done: { label: "בוצע", tone: "lime" },
  skipped: { label: "דילגת", tone: "neutral" },
  snoozed: { label: "נדחה", tone: "warn" },
  due: { label: "עכשיו", tone: "lime" },
  overdue: { label: "באיחור", tone: "danger" },
  pending: { label: "בהמשך", tone: "neutral" },
};

export function Timeline() {
  const s = useSnapshot();
  const now = useNow();
  const date = today();
  const items = buildTimeline(s, date, now);
  const next = nextItem(items);
  const [timeFor, setTimeFor] = useState<TimelineItem | null>(null);
  const [logFor, setLogFor] = useState<TimelineItem | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const plan = proposeReschedule(items, now);

  if (!items.length) {
    return (
      <Card>
        <SectionTitle>לוח הזמנים של היום</SectionTitle>
        <p className="text-sm text-fg2">
          אין עדיין ארוחות או אימון מתוכננים להיום. אפשר להוסיף <Link href="/nutrition" className="text-lime underline-offset-4 hover:underline">תפריט</Link> או{" "}
          <Link href="/workouts" className="text-lime underline-offset-4 hover:underline">תוכנית אימונים</Link>.
        </p>
      </Card>
    );
  }

  return (
    <section>
      <SectionTitle>לוח הזמנים של היום</SectionTitle>
      {plan.proposals.length && !dismissed ? (
        <Card className="mb-3 border border-carbs/30">
          <p className="font-semibold">פספסת משהו. להזיז את שאר היום?</p>
          <ul className="mt-2 space-y-1 text-sm text-fg2">
            {plan.proposals.map((p) => (
              <li key={p.key}>
                {p.title}: <span className="tabular-nums line-through opacity-60">{p.from}</span> ← <span className="tabular-nums font-semibold text-fg">{p.to}</span>
              </li>
            ))}
          </ul>
          {plan.note ? <p className="mt-2 text-sm text-carbs">{plan.note}</p> : null}
          <div className="mt-3 flex gap-2">
            <Button size="sm" variant="primary" onClick={() => { for (const p of plan.proposals) void setOverride(date, p.key, p.to); setDismissed(true); }}>
              אשר את השינוי
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDismissed(true)}>השאר כמו שזה</Button>
          </div>
        </Card>
      ) : null}
      <ol className="relative space-y-2">
        <span className="absolute inset-y-4 start-[27px] w-px bg-line" aria-hidden />
        {items.map((it) => (
          <Row key={it.key} it={it} isNext={next?.key === it.key} onTime={() => setTimeFor(it)} onLog={() => setLogFor(it)} />
        ))}
      </ol>
      <TimeSheet item={timeFor} onClose={() => setTimeFor(null)} />
      {logFor?.meal ? <MealLogSheet meal={logFor.meal} date={date} open onClose={() => setLogFor(null)} /> : null}
    </section>
  );
}

function Row({ it, isNext, onTime, onLog }: { it: TimelineItem; isNext: boolean; onTime: () => void; onLog: () => void }) {
  const router = useRouter();
  const st = STATUS[it.status];
  const finished = it.status === "done" || it.status === "skipped";
  const Icon = it.kind === "meal" ? Utensils : Dumbbell;
  return (
    <motion.li layout className={clsx("relative flex gap-3 rounded-[20px] p-3 transition", isNext ? "bg-s2 ring-1 ring-lime/50" : "bg-s1", finished && "opacity-60")}>
      <span className={clsx("relative z-10 grid size-10 shrink-0 place-items-center rounded-full", it.status === "done" ? "bg-lime text-lime-ink" : isNext ? "bg-lime/15 text-lime" : "bg-s3 text-fg2")}>
        {it.status === "done" ? <Check size={18} strokeWidth={3} /> : <Icon size={17} />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="num text-[22px] text-fg">{it.time ?? "--:--"}</span>
          {it.time !== it.plannedTime && it.plannedTime ? <span className="text-xs text-fg3 line-through">{it.plannedTime}</span> : null}
          <Badge tone={st.tone}>{st.label}</Badge>
        </div>
        <p className="mt-0.5 font-semibold">{it.title}</p>
        <p className="truncate text-sm text-fg2">{it.detail}</p>
        {!finished ? (
          <div className="mt-2.5 flex flex-wrap gap-2">
            {it.kind === "meal" && it.meal ? (
              <>
                <Button size="sm" variant={isNext ? "primary" : "secondary"} onClick={() => void markMealEaten(it.meal!)}>
                  <Check size={15} /> אכלתי
                </Button>
                <Button size="sm" variant="ghost" onClick={onLog}>אכלתי אחרת</Button>
                <Button size="sm" variant="ghost" onClick={() => void snoozeMeal(it.meal!, 15)}>
                  <Clock size={15} /> 15 דק׳
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void skipMeal(it.meal!)}>
                  <SkipForward size={15} /> דלג
                </Button>
              </>
            ) : it.day ? (
              it.session?.status === "in_progress" ? (
                <Button size="sm" variant="primary" onClick={() => router.push("/workouts/live")}>המשך אימון</Button>
              ) : (
                <Button size="sm" variant={isNext ? "primary" : "secondary"} onClick={async () => { const s = await startWorkout(it.day!); if (s) router.push("/workouts/live"); }}>
                  <Dumbbell size={15} /> התחל אימון
                </Button>
              )
            ) : null}
            <Button size="sm" variant="ghost" onClick={onTime}>שנה שעה</Button>
          </div>
        ) : it.kind === "meal" && it.meal ? (
          <button className="mt-1 text-xs text-fg3 underline-offset-4 hover:text-fg2 hover:underline" onClick={() => void clearMealLog(it.meal!)}>
            בטל סימון
          </button>
        ) : null}
      </div>
    </motion.li>
  );
}

function TimeSheet({ item, onClose }: { item: TimelineItem | null; onClose: () => void }) {
  const [t, setT] = useState("");
  return (
    <Sheet open={!!item} onClose={onClose} title={item ? `שעה חדשה ל${item.title}` : ""}>
      <p className="mb-4 text-sm text-fg2">השינוי חל רק על היום. התוכנית עצמה לא משתנה.</p>
      <Field label="שעה" type="time" dir="ltr" defaultValue={item?.time ?? ""} onChange={(e) => setT(e.target.value)} />
      <Button
        variant="primary"
        className="mt-5 w-full"
        disabled={!t}
        onClick={() => {
          if (item && t) void setOverride(today(), item.key, t);
          setT("");
          onClose();
        }}
      >
        שמור
      </Button>
    </Sheet>
  );
}
