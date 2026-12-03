import type { HHMM, ISODate } from "./types";

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar date, not UTC — "today" must match the user's wall clock. */
export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function today(): ISODate {
  return toISODate(new Date());
}
export function parseISODate(s: ISODate): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s: ISODate, n: number): ISODate {
  const d = parseISODate(s);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}
export function weekday(s: ISODate): number {
  return parseISODate(s).getDay();
}
export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86_400_000);
}
/** Sunday-based week start, as in Israel. */
export function weekStart(s: ISODate): ISODate {
  return addDays(s, -weekday(s));
}
export function rangeDays(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function hhmmToMin(t: HHMM): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
}
export function minToHHMM(min: number): HHMM {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}
export function nowMin(d = new Date()): number {
  return d.getHours() * 60 + d.getMinutes();
}
export function isoAt(date: ISODate, time: HHMM): string {
  const d = parseISODate(date);
  const m = hhmmToMin(time);
  d.setHours(Math.floor(m / 60), m % 60, 0, 0);
  return d.toISOString();
}
/** True when `t` falls in the window [start, end), which may wrap past midnight. */
export function inWindow(t: number, start: HHMM, end: HHMM): boolean {
  const s = hhmmToMin(start);
  const e = hhmmToMin(end);
  return s <= e ? t >= s && t < e : t >= s || t < e;
}

export const WEEKDAYS_HE = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
export const WEEKDAYS_SHORT = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];

export function formatDateHe(s: ISODate, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long" }) {
  return new Intl.DateTimeFormat("he-IL", opts).format(parseISODate(s));
}
export function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
