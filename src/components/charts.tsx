"use client";

import type { ReactNode } from "react";
import { ResponsiveContainer } from "recharts";

/** Charts render left-to-right (time flows left → right even in Hebrew UIs). */
export function ChartFrame({ height = 200, children, label }: { height?: number; children: ReactNode; label: string }) {
  return (
    <div dir="ltr" role="img" aria-label={label} style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">{children as React.ReactElement}</ResponsiveContainer>
    </div>
  );
}

export const axis = { stroke: "var(--color-fg3)", fontSize: 11, tickLine: false, axisLine: false } as const;
export const grid = { stroke: "var(--color-line)", strokeDasharray: "2 4", vertical: false } as const;
export const tooltip = {
  contentStyle: { background: "var(--color-s3)", border: "none", borderRadius: 12, color: "var(--color-fg)", fontSize: 12, direction: "rtl" as const },
  labelStyle: { color: "var(--color-fg2)" },
  cursor: { fill: "rgb(255 255 255 / 0.04)" },
};
export const shortDate = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
