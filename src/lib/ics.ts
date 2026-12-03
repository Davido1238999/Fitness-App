import { WEEKDAYS_HE, hhmmToMin, today, weekday, addDays } from "./dates";
import { activeNutritionPlan, activeWorkoutPlan } from "./schedule";
import type { Snapshot } from "./types";

/*
 * Calendar export (RFC 5545). Meals and workouts become weekly recurring
 * events in floating local time, so they follow the phone's time zone.
 */
const DAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function esc(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}
function stamp(d: Date) {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}
function local(date: string, min: number) {
  const h = String(Math.floor(min / 60) % 24).padStart(2, "0");
  const m = String(min % 60).padStart(2, "0");
  return `${date.replace(/-/g, "")}T${h}${m}00`;
}
/** Fold lines longer than 75 octets, as the spec requires. */
function fold(line: string) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (new TextEncoder().encode(cur + ch).length > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = ch;
    } else cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
}

/** First date on or after `from` that falls on weekday `wd`. */
function nextOn(from: string, wd: number) {
  return addDays(from, (wd - weekday(from) + 7) % 7);
}

export function buildICS(s: Snapshot, opts: { meals: boolean; workouts: boolean }) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FITFLOW//HE", "CALSCALE:GREGORIAN", "X-WR-CALNAME:FITFLOW"];
  const now = stamp(new Date());
  const start = today();
  const ev = (uid: string, title: string, desc: string, date: string, min: number, dur: number, rrule: string) => {
    lines.push(
      "BEGIN:VEVENT", `UID:${uid}@fitflow`, `DTSTAMP:${now}`, `DTSTART:${local(date, min)}`, `DTEND:${local(date, min + dur)}`,
      `RRULE:${rrule}`, fold(`SUMMARY:${esc(title)}`), fold(`DESCRIPTION:${esc(desc)}`),
      "BEGIN:VALARM", "ACTION:DISPLAY", fold(`DESCRIPTION:${esc(title)}`), "TRIGGER:-PT5M", "END:VALARM", "END:VEVENT",
    );
  };
  let count = 0;
  if (opts.meals) {
    const plan = activeNutritionPlan(s);
    for (const m of s.meals.filter((x) => x.plan_id === plan?.id)) {
      const foods = s.food_items.filter((f) => f.meal_id === m.id).map((f) => `${f.name} ${f.quantity} ${f.unit}`).join("\n");
      const days = m.days.length ? m.days : [0, 1, 2, 3, 4, 5, 6];
      const first = days.map((d) => nextOn(start, d)).sort()[0];
      ev(`meal-${m.id}`, m.name, foods, first, hhmmToMin(m.time), 30, `FREQ=WEEKLY;BYDAY=${days.map((d) => DAY[d]).join(",")}`);
      count++;
    }
  }
  if (opts.workouts) {
    const plan = activeWorkoutPlan(s);
    for (const d of s.workout_days.filter((x) => x.plan_id === plan?.id && !x.is_rest && x.weekday != null)) {
      const exs = s.workout_day_exercises.filter((e) => e.workout_day_id === d.id).length;
      ev(`workout-${d.id}`, `אימון: ${d.name}`, `${exs} תרגילים, יום ${WEEKDAYS_HE[d.weekday!]}`, nextOn(start, d.weekday!), hhmmToMin(d.time ?? "18:00"), Math.max(20, d.est_minutes), `FREQ=WEEKLY;BYDAY=${DAY[d.weekday!]}`);
      count++;
    }
  }
  lines.push("END:VCALENDAR");
  return { text: lines.join("\r\n") + "\r\n", count };
}

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
