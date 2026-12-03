"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { formatDateHe, today } from "@/lib/dates";
import { uid } from "@/lib/ids";
import { fromDisplayWeight, toDisplayWeight, weightUnit } from "@/lib/profile";
import { useApp, userId } from "@/lib/store";
import type { BodyMeasurement } from "@/lib/types";
import { axis, ChartFrame, grid, shortDate, tooltip } from "../charts";
import { Button, Card, EmptyState, Field, IconButton, SectionTitle, Segmented } from "../ui";

const FIELDS: { k: keyof BodyMeasurement; label: string; unit: string }[] = [
  { k: "body_fat_pct", label: "אחוז שומן", unit: "%" },
  { k: "waist_cm", label: "מותניים", unit: "ס״מ" },
  { k: "chest_cm", label: "חזה", unit: "ס״מ" },
  { k: "arm_cm", label: "זרוע", unit: "ס״מ" },
  { k: "thigh_cm", label: "ירך", unit: "ס״מ" },
];

export function BodyTab() {
  const s = useApp();
  const units = s.profile!.units;
  const [date, setDate] = useState(today());
  const [vals, setVals] = useState<Record<string, string>>({});
  const [metric, setMetric] = useState<string>("weight_kg");
  const list = [...s.body_measurements].sort((a, b) => a.date.localeCompare(b.date));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const n = (k: string) => (vals[k]?.trim() ? Number(vals[k]) : null);
    const existing = s.body_measurements.find((m) => m.date === date);
    const w = n("weight_kg");
    const row: BodyMeasurement = {
      id: existing?.id ?? uid(), user_id: userId(), date,
      weight_kg: w != null ? Math.round(fromDisplayWeight(w, units) * 10) / 10 : existing?.weight_kg ?? null,
      body_fat_pct: n("body_fat_pct") ?? existing?.body_fat_pct ?? null,
      waist_cm: n("waist_cm") ?? existing?.waist_cm ?? null,
      chest_cm: n("chest_cm") ?? existing?.chest_cm ?? null,
      arm_cm: n("arm_cm") ?? existing?.arm_cm ?? null,
      thigh_cm: n("thigh_cm") ?? existing?.thigh_cm ?? null,
      notes: existing?.notes ?? null,
    };
    if (await s.upsert("body_measurements", row)) {
      if (row.weight_kg != null && date >= (list[list.length - 1]?.date ?? "")) await s.saveProfile({ ...s.profile!, current_weight_kg: row.weight_kg });
      setVals({});
      s.toast({ kind: "success", text: "המדידה נשמרה" });
    }
  }

  const series = list.filter((m) => m[metric as keyof BodyMeasurement] != null).map((m) => ({ date: m.date, v: metric === "weight_kg" ? toDisplayWeight(m.weight_kg!, units) : (m[metric as keyof BodyMeasurement] as number) }));
  const target = metric === "weight_kg" && s.profile!.target_weight_kg ? toDisplayWeight(s.profile!.target_weight_kg, units) : null;

  return (
    <div className="space-y-4">
      <Card>
        <SectionTitle>מדידה חדשה</SectionTitle>
        <form onSubmit={save} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="תאריך" type="date" dir="ltr" max={today()} value={date} onChange={(e) => setDate(e.target.value)} />
            <Field label="משקל" type="number" inputMode="decimal" step="0.1" suffix={weightUnit(units)} value={vals.weight_kg ?? ""} onChange={(e) => setVals({ ...vals, weight_kg: e.target.value })} />
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {FIELDS.map((f) => <Field key={f.k} label={f.label} type="number" inputMode="decimal" step="0.1" suffix={f.unit} value={vals[f.k] ?? ""} onChange={(e) => setVals({ ...vals, [f.k]: e.target.value })} />)}
          </div>
          <Button type="submit" variant="primary" className="w-full" disabled={!Object.values(vals).some((v) => v?.trim())}>שמור מדידה</Button>
        </form>
      </Card>

      {!list.length ? <EmptyState title="עוד אין מדידות" text="שקילה ומדידות היקף פעם בשבוע, באותם תנאים, נותנות את התמונה הכי אמינה." /> : (
        <>
          <Card>
            <Segmented value={metric} onChange={setMetric} className="mb-4" options={[{ value: "weight_kg", label: "משקל" }, { value: "body_fat_pct", label: "שומן" }, { value: "waist_cm", label: "מותניים" }, { value: "arm_cm", label: "זרוע" }]} />
            {series.length < 2 ? <p className="py-8 text-center text-sm text-fg3">צריך לפחות שתי מדידות כדי להציג גרף.</p> : (
              <ChartFrame label="גרף מדידות לאורך זמן" height={220}>
                <LineChart data={series} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                  <CartesianGrid {...grid} />
                  <XAxis dataKey="date" tickFormatter={shortDate} {...axis} />
                  <YAxis {...axis} domain={["dataMin - 1", "dataMax + 1"]} />
                  <Tooltip {...tooltip} labelFormatter={(d) => shortDate(String(d))} />
                  {target ? <ReferenceLine y={target} stroke="var(--color-lime)" strokeDasharray="4 4" /> : null}
                  <Line dataKey="v" name="ערך" stroke="var(--color-lime)" strokeWidth={2.5} dot={{ r: 3, fill: "var(--color-lime)" }} />
                </LineChart>
              </ChartFrame>
            )}
          </Card>
          <Card>
            <SectionTitle>היסטוריה</SectionTitle>
            <ul className="divide-y divide-line/50">
              {[...list].reverse().map((m) => (
                <li key={m.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="w-20 shrink-0 text-fg2">{formatDateHe(m.date, { day: "numeric", month: "short" })}</span>
                  <span className="flex-1">
                    {m.weight_kg != null ? <b>{toDisplayWeight(m.weight_kg, units)} {weightUnit(units)}</b> : null}
                    {FIELDS.filter((f) => m[f.k] != null).map((f) => <span key={f.k} className="text-fg2">{`, ${f.label} ${m[f.k]}${f.unit === "%" ? "%" : ""}`}</span>)}
                  </span>
                  <IconButton label="מחק מדידה" className="size-8" onClick={() => s.remove("body_measurements", m.id)}><Trash2 size={14} /></IconButton>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}
