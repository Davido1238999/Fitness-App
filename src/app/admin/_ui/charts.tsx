import { formatDate, formatNumber } from "@/lib/admin/format";
import type { DayCount } from "@/lib/admin/repo/types";

/* Inline-SVG charts (no dependency). Each has a text alternative for screen readers. */

/** Fills missing days with 0 so a series always has `days` points ending at `endDay` (YYYY-MM-DD). */
export function fillDays(series: DayCount[] | { day: string; count: number }[], days: number, endDay: string): DayCount[] {
  const map = new Map<string, number>();
  for (const p of series) map.set(p.day.slice(0, 10), "n" in p ? Number(p.n) : Number(p.count));
  const end = Date.parse(`${endDay}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(end - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10);
    return { day, n: map.get(day) ?? 0 };
  });
}

function shortDay(day: string) {
  const [, m, d] = day.split("-");
  return `${Number(d)}.${Number(m)}`;
}

export function Bars({
  data,
  label,
  color = "var(--color-crimson)",
  height = 96,
  unit = "",
}: {
  data: DayCount[];
  label: string;
  color?: string;
  height?: number;
  unit?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.n));
  const w = 100 / Math.max(data.length, 1);
  const total = data.reduce((s, d) => s + d.n, 0);
  const peak = data.reduce((a, b) => (b.n > a.n ? b : a), data[0] ?? { day: "", n: 0 });
  return (
    <figure className="m-0">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <figcaption className="text-[13px] text-a-fg2">{label}</figcaption>
        <span className="text-[12.5px] text-a-fg3">
          סה״כ <span className="num text-[15px] text-white">{formatNumber(total)}</span>
          {unit && ` ${unit}`}
        </span>
      </div>
      {/* Time runs left to right like Apple's own charts; the axis labels say which end is today. */}
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="block w-full" style={{ height }} aria-hidden>
        <line x1="0" x2="100" y1={height - 0.5} y2={height - 0.5} stroke="var(--color-a-line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        {data.map((d, i) => {
          const h = d.n === 0 ? 0 : Math.max(2, (d.n / max) * (height - 6));
          return (
            <rect key={d.day} x={i * w + w * 0.18} width={w * 0.64} y={height - h - 1} height={h} rx="0.6" fill={color} opacity={i === data.length - 1 ? 1 : 0.78}>
              <title>{`${shortDay(d.day)}: ${d.n}`}</title>
            </rect>
          );
        })}
      </svg>
      <div dir="ltr" className="mt-1.5 flex justify-between text-[11px] text-a-fg3">
        <span>{data[0] ? shortDay(data[0].day) : ""}</span>
        <span>{data.length ? "היום" : ""}</span>
      </div>
      <p className="sr-only">
        {label}: סה״כ {total}. השיא {peak?.n ?? 0} ב-{peak?.day ? formatDate(peak.day) : "—"}.
      </p>
    </figure>
  );
}

/** Horizontal stacked bar for code batches: available / assigned / exported / redeemed / void. */
export function StackBar({ parts, label }: { parts: { n: number; color: string; label: string }[]; label: string }) {
  const total = parts.reduce((s, p) => s + p.n, 0);
  return (
    <div>
      <div className="flex h-2 w-full min-w-24 overflow-hidden rounded-full bg-a-raised" role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${p.n}`).join(", ")}`}>
        {total > 0 && parts.map((p) => (p.n > 0 ? <span key={p.label} style={{ width: `${(p.n / total) * 100}%`, background: p.color }} /> : null))}
      </div>
    </div>
  );
}
