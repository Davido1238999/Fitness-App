"use client";

import { create } from "zustand";
import { addDays, hhmmToMin, inWindow, nowMin, today, weekday } from "./dates";
import { buildTimeline } from "./schedule";
import type { ReminderType, Snapshot } from "./types";

/*
 * Reminder engine. Runs in the open app (and in the installed PWA while it is
 * alive): every 30 s it works out what is due, shows an in-app card and, when
 * the user allowed it, a system notification through the service worker.
 * Background delivery while the app is fully closed needs a push server,
 * which this build does not include; the in-app card is the fallback.
 */

export interface DueReminder {
  key: string; // unique per occurrence, e.g. "meal:<id>:2026-12-03"
  type: ReminderType;
  title: string;
  body: string;
  itemKey?: string; // timeline key for meals/workouts
}

interface ReminderState {
  queue: DueReminder[];
  push(r: DueReminder): void;
  done(key: string): void;
}

export const useReminders = create<ReminderState>((set, get) => ({
  queue: [],
  push(r) {
    if (get().queue.some((q) => q.key === r.key)) return;
    set({ queue: [...get().queue, r] });
  },
  done(key) {
    set({ queue: get().queue.filter((q) => q.key !== key) });
  },
}));

const FIRED_KEY = "fitflow:fired";
function fired(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(FIRED_KEY) ?? "{}");
  } catch {
    return {};
  }
}
function markFired(key: string) {
  const f = fired();
  f[key] = Date.now();
  // Keep two days of history.
  const cutoff = Date.now() - 2 * 86400_000;
  for (const k of Object.keys(f)) if (f[k] < cutoff) delete f[k];
  localStorage.setItem(FIRED_KEY, JSON.stringify(f));
}

export const REMINDER_LABEL: Record<ReminderType, string> = {
  meal: "ארוחות", workout: "אימונים", water: "שתייה", rest: "מנוחה ושינה", weigh_in: "שקילה", photo: "תמונת התקדמות",
};

/** Everything that should fire right now and has not fired yet. */
export function computeDue(s: Snapshot, now = new Date()): DueReminder[] {
  const p = s.profile;
  if (!p) return [];
  const prefs = p.reminder_prefs;
  const nm = nowMin(now);
  if (inWindow(nm, prefs.quiet_start, prefs.quiet_end)) return [];
  const date = today();
  const done = fired();
  const out: DueReminder[] = [];
  const add = (r: DueReminder) => {
    if (!done[r.key]) out.push(r);
  };

  const timeline = buildTimeline(s, date, now);
  for (const it of timeline) {
    if (!it.time) continue;
    if (it.kind === "meal" && !prefs.enabled.meal) continue;
    if (it.kind === "workout" && !prefs.enabled.workout) continue;
    const t = hhmmToMin(it.time);
    if (it.status === "done" || it.status === "skipped") continue;
    if (it.status === "snoozed") continue;
    // A snooze that has expired fires again under its own key.
    const snoozeKey = it.log?.status === "snoozed" && it.log.snoozed_until ? `:s${it.log.snoozed_until}` : "";
    if (nm >= t && nm < t + 90) {
      add({
        key: `${it.key}:${date}${snoozeKey}`,
        type: it.kind,
        title: it.kind === "meal" ? `הגיע הזמן ל${it.title}` : `האימון "${it.title}" מתחיל`,
        body: it.detail,
        itemKey: it.key,
      });
    }
  }

  if (prefs.enabled.water) {
    const drank = s.water_logs.filter((w) => w.date === date);
    const total = drank.reduce((a, b) => a + b.amount_ml, 0);
    const last = drank.map((w) => new Date(w.logged_at).getTime()).sort((a, b) => b - a)[0];
    const since = last ? (now.getTime() - last) / 60000 : Infinity;
    const wakeMin = hhmmToMin(prefs.quiet_end);
    if (total < p.water_goal_ml && since >= prefs.water_interval_min && nm - wakeMin >= prefs.water_interval_min) {
      const slot = Math.floor(nm / prefs.water_interval_min);
      add({ key: `water:${date}:${slot}`, type: "water", title: "זמן לשתות מים", body: `שתית ${total} מתוך ${p.water_goal_ml} מ״ל היום.` });
    }
  }

  if (prefs.enabled.weigh_in && weekday(date) === prefs.weigh_in_weekday && nm >= hhmmToMin(prefs.weigh_in_time) && nm < hhmmToMin(prefs.weigh_in_time) + 180) {
    if (!s.body_measurements.some((m) => m.date === date && m.weight_kg != null)) {
      add({ key: `weigh:${date}`, type: "weigh_in", title: "שקילה שבועית", body: "על בטן ריקה, אחרי שירותים, באותם תנאים כמו בפעם הקודמת." });
    }
  }

  if (prefs.enabled.photo && nm >= hhmmToMin(prefs.weigh_in_time)) {
    const last = s.progress_photos.map((ph) => ph.date).sort().pop();
    if (!last || last <= addDays(date, -prefs.photo_every_days)) {
      add({ key: `photo:${date}`, type: "photo", title: "תמונת התקדמות", body: `עברו ${prefs.photo_every_days} ימים או יותר מהתמונה האחרונה.` });
    }
  }

  // User-defined reminders (rest, stretching, anything else).
  for (const r of s.reminders) {
    if (!r.enabled || !prefs.enabled[r.type]) continue;
    if (r.days.length && !r.days.includes(weekday(date))) continue;
    const t = hhmmToMin(r.time);
    if (nm >= t && nm < t + 60) add({ key: `custom:${r.id}:${date}`, type: r.type, title: r.title, body: "" });
  }

  return out;
}

export function fire(r: DueReminder) {
  markFired(r.key);
  useReminders.getState().push(r);
  void systemNotify(r);
}

async function systemNotify(r: DueReminder) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  if (document.visibilityState === "visible") return; // the in-app card is enough
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const opts: NotificationOptions = { body: r.body, tag: r.key, icon: "/icon-192.png", badge: "/icon-192.png", data: { url: "/" } };
    if (reg) await reg.showNotification(r.title, opts);
    else new Notification(r.title, opts);
  } catch {
    /* the in-app card still shows */
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermission | "unsupported"> {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission !== "default") return Notification.permission;
  return Notification.requestPermission();
}
