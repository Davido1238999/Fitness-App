import { Unzip, UnzipInflate } from "fflate";
import type { HabitKey, ISODate } from "./types";

/*
 * Apple Health import. Browsers cannot read HealthKit directly, so the user
 * exports their data from the Health app (profile picture → Export All
 * Health Data) and picks the resulting export.zip or export.xml here.
 * The file is parsed on the device, streamed so large exports work, and
 * nothing is uploaded anywhere.
 */

export interface HealthDay {
  date: ISODate;
  steps?: number;
  active_kcal?: number;
  resting_hr?: number;
  avg_hr?: number;
  sleep_h?: number;
  weight_kg?: number;
  body_fat_pct?: number;
}

type Acc = {
  steps: Map<string, Map<string, number>>; // date → source → sum
  kcal: Map<string, Map<string, number>>;
  resting: Map<string, number[]>;
  hr: Map<string, number[]>;
  sleep: Map<string, Map<string, number>>; // date → source → minutes
  weight: Map<string, number>;
  fat: Map<string, number>;
};

const ATTR = /(\w+)="([^"]*)"/g;

function attrs(tag: string) {
  const o: Record<string, string> = {};
  for (const m of tag.matchAll(ATTR)) o[m[1]] = m[2];
  return o;
}
const dateOf = (s: string) => s.slice(0, 10);
function addTo(map: Map<string, Map<string, number>>, date: string, source: string, v: number) {
  const inner = map.get(date) ?? new Map<string, number>();
  inner.set(source, (inner.get(source) ?? 0) + v);
  map.set(date, inner);
}

function handleRecord(tag: string, acc: Acc, since: string) {
  const type = /type="([^"]+)"/.exec(tag)?.[1];
  if (!type) return;
  const wanted =
    type === "HKQuantityTypeIdentifierStepCount" || type === "HKQuantityTypeIdentifierActiveEnergyBurned" ||
    type === "HKQuantityTypeIdentifierRestingHeartRate" || type === "HKQuantityTypeIdentifierHeartRate" ||
    type === "HKCategoryTypeIdentifierSleepAnalysis" || type === "HKQuantityTypeIdentifierBodyMass" ||
    type === "HKQuantityTypeIdentifierBodyFatPercentage";
  if (!wanted) return;
  const a = attrs(tag);
  const end = a.endDate ?? a.startDate;
  if (!end) return;
  const date = dateOf(end);
  if (date < since) return;
  const src = a.sourceName ?? "?";
  const v = Number(a.value);
  switch (type) {
    case "HKQuantityTypeIdentifierStepCount":
      addTo(acc.steps, date, src, v);
      break;
    case "HKQuantityTypeIdentifierActiveEnergyBurned":
      addTo(acc.kcal, date, src, a.unit === "kJ" ? v / 4.184 : v);
      break;
    case "HKQuantityTypeIdentifierRestingHeartRate":
      (acc.resting.get(date) ?? acc.resting.set(date, []).get(date)!).push(v);
      break;
    case "HKQuantityTypeIdentifierHeartRate":
      (acc.hr.get(date) ?? acc.hr.set(date, []).get(date)!).push(v);
      break;
    case "HKQuantityTypeIdentifierBodyMass":
      acc.weight.set(date, a.unit === "lb" ? v / 2.20462 : v);
      break;
    case "HKQuantityTypeIdentifierBodyFatPercentage":
      acc.fat.set(date, v <= 1 ? v * 100 : v);
      break;
    case "HKCategoryTypeIdentifierSleepAnalysis": {
      // Count asleep stages only (not "InBed" / "Awake").
      if (!/Asleep/.test(a.value ?? "")) break;
      const mins = (new Date(a.endDate.replace(" ", "T").replace(/ ([+-]\d{4})$/, "$1")).getTime() - new Date(a.startDate.replace(" ", "T").replace(/ ([+-]\d{4})$/, "$1")).getTime()) / 60000;
      if (mins > 0 && mins < 24 * 60) addTo(acc.sleep, date, src, mins);
      break;
    }
  }
}

/** Streams the XML text in chunks; records are self-closing or short, so a carry buffer is enough. */
class Scanner {
  private carry = "";
  constructor(private acc: Acc, private since: string) {}
  feed(text: string) {
    const buf = this.carry + text;
    let i = 0;
    for (;;) {
      const s = buf.indexOf("<Record ", i);
      if (s < 0) {
        this.carry = buf.slice(Math.max(i, buf.length - 20));
        return;
      }
      const e = buf.indexOf(">", s);
      if (e < 0) {
        this.carry = buf.slice(s);
        return;
      }
      handleRecord(buf.slice(s, e + 1), this.acc, this.since);
      i = e + 1;
    }
  }
}

export async function parseHealthExport(file: File, sinceDays = 120, onProgress?: (p: number) => void): Promise<HealthDay[]> {
  const sinceDate = new Date(Date.now() - sinceDays * 86400_000).toISOString().slice(0, 10);
  const acc: Acc = { steps: new Map(), kcal: new Map(), resting: new Map(), hr: new Map(), sleep: new Map(), weight: new Map(), fat: new Map() };
  const scanner = new Scanner(acc, sinceDate);
  const decoder = new TextDecoder();
  const reader = file.stream().getReader();
  let read = 0;

  if (/\.zip$/i.test(file.name)) {
    let found = false;
    const unzip = new Unzip((entry) => {
      if (!/export\.xml$/i.test(entry.name) || /cda/i.test(entry.name)) return;
      found = true;
      const dec = new TextDecoder();
      entry.ondata = (err, chunk, final) => {
        if (err) throw err;
        scanner.feed(dec.decode(chunk, { stream: !final }));
      };
      entry.start();
    });
    unzip.register(UnzipInflate);
    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        unzip.push(new Uint8Array(0), true);
        break;
      }
      read += value.length;
      onProgress?.(read / file.size);
      unzip.push(value);
      await new Promise((r) => setTimeout(r, 0));
    }
    if (!found) throw new Error("לא נמצא export.xml בתוך הקובץ. ודא שזה קובץ הייצוא של אפליקציית Health.");
  } else {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      read += value.length;
      onProgress?.(read / file.size);
      scanner.feed(decoder.decode(value, { stream: true }));
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  // iPhone and Watch both count steps; summing them would double count.
  // Use the largest single source per day, as the Health app roughly does.
  const maxSource = (m: Map<string, number>) => Math.max(...m.values());
  const days = new Set<string>([...acc.steps.keys(), ...acc.kcal.keys(), ...acc.resting.keys(), ...acc.hr.keys(), ...acc.sleep.keys(), ...acc.weight.keys(), ...acc.fat.keys()]);
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  return [...days].sort().map((date) => ({
    date,
    steps: acc.steps.has(date) ? Math.round(maxSource(acc.steps.get(date)!)) : undefined,
    active_kcal: acc.kcal.has(date) ? Math.round(maxSource(acc.kcal.get(date)!)) : undefined,
    resting_hr: acc.resting.has(date) ? Math.round(avg(acc.resting.get(date)!)) : undefined,
    avg_hr: acc.hr.has(date) ? Math.round(avg(acc.hr.get(date)!)) : undefined,
    sleep_h: acc.sleep.has(date) ? Math.round((maxSource(acc.sleep.get(date)!) / 60) * 10) / 10 : undefined,
    weight_kg: acc.weight.has(date) ? Math.round(acc.weight.get(date)! * 10) / 10 : undefined,
    body_fat_pct: acc.fat.has(date) ? Math.round(acc.fat.get(date)! * 10) / 10 : undefined,
  }));
}

export const HEALTH_HABITS: HabitKey[] = ["steps", "active_kcal", "resting_hr", "avg_hr", "sleep_h"];
