"use client";

import { Trophy } from "lucide-react";
import { useState } from "react";
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import { exerciseById, sessionBests } from "@/lib/analytics";
import { formatDateHe } from "@/lib/dates";
import { useApp } from "@/lib/store";
import { axis, ChartFrame, grid, shortDate, tooltip } from "../charts";
import { Card, EmptyState, SectionTitle, Segmented, Select } from "../ui";

export function StrengthTab() {
  const s = useApp();
  const ids = [...new Set(s.workout_sets.map((x) => x.exercise_id))];
  const [id, setId] = useState(ids[0] ?? "");
  const [metric, setMetric] = useState<"e1rm" | "topWeight" | "volume">("e1rm");
  if (!ids.length) return <EmptyState title="אין עדיין נתוני כוח" text="אחרי שתרשום סטים במצב אימון, כאן יופיעו גרפי התקדמות ושיאים." />;
  const sel = ids.includes(id) ? id : ids[0];
  const data = sessionBests(s, sel).map((d) => ({ ...d, e1rm: Math.round(d.e1rm * 10) / 10 }));
  const prs = [...s.personal_records].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12);
  return (
    <div className="space-y-4">
      <Card>
        <Select label="תרגיל" value={sel} onChange={(e) => setId(e.target.value)}>
          {ids.map((x) => <option key={x} value={x}>{exerciseById(s, x)?.name_he ?? x}</option>)}
        </Select>
        <Segmented value={metric} onChange={setMetric} className="my-4" options={[{ value: "e1rm", label: "1RM משוער" }, { value: "topWeight", label: "משקל מקסימלי" }, { value: "volume", label: "נפח" }]} />
        {data.length < 2 ? <p className="py-8 text-center text-sm text-fg3">צריך לפחות שני אימונים בתרגיל הזה.</p> : (
          <ChartFrame label="גרף התקדמות בכוח" height={220}>
            <LineChart data={data} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
              <CartesianGrid {...grid} />
              <XAxis dataKey="date" tickFormatter={shortDate} {...axis} />
              <YAxis {...axis} domain={["auto", "auto"]} />
              <Tooltip {...tooltip} labelFormatter={(d) => shortDate(String(d))} formatter={(v) => [`${v} ק״ג`, metric === "e1rm" ? "1RM משוער" : metric === "topWeight" ? "משקל" : "נפח"]} />
              <Line dataKey={metric} stroke="var(--color-lime)" strokeWidth={2.5} dot={{ r: 3, fill: "var(--color-lime)" }} />
            </LineChart>
          </ChartFrame>
        )}
        {metric === "e1rm" ? <p className="mt-2 text-xs text-fg3">1RM משוער לפי נוסחת Epley מהסט הטוב ביותר באימון. אמין בעיקר לסטים של עד 12 חזרות.</p> : null}
      </Card>
      <Card>
        <SectionTitle>שיאים אחרונים</SectionTitle>
        {!prs.length ? <p className="text-sm text-fg2">עוד אין שיאים.</p> : (
          <ul className="space-y-2">
            {prs.map((p) => (
              <li key={p.id} className="flex items-center gap-3 text-sm">
                <Trophy size={15} className="text-lime" />
                <span className="flex-1">{exerciseById(s, p.exercise_id)?.name_he}</span>
                <span className="tabular-nums">{p.weight_kg ? `${p.weight_kg}×${p.reps}` : `${p.reps} חזרות`}</span>
                <span className="w-16 text-end text-xs text-fg3">{formatDateHe(p.date, { day: "numeric", month: "short" })}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
