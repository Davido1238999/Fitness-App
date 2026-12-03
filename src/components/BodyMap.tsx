"use client";

import type { MuscleGroup } from "@/lib/types";
import { MUSCLE_HE } from "@/lib/exercises/meta";

/*
 * Schematic front/back body map. Each region is a muscle group; its fill
 * comes from `colorOf`. Shapes are simplified on purpose.
 */
type Region = { m: MuscleGroup; d: string };

const E = (cx: number, cy: number, rx: number, ry: number) => `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0Z`;
const R = (x: number, y: number, w: number, h: number, r = 4) => `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
const pair = (m: MuscleGroup, f: (s: 1 | -1) => string): Region[] => [{ m, d: f(-1) }, { m, d: f(1) }];
const X = (s: 1 | -1, dx: number) => 60 + s * dx;

const FRONT: Region[] = [
  ...pair("shoulders", (s) => E(X(s, 25), 60, 8.5, 8)),
  ...pair("chest", (s) => `M60 57 C${X(s, 9)} 55 ${X(s, 19)} 58 ${X(s, 20)} 66 C${X(s, 20)} 77 ${X(s, 10)} 82 60 80Z`),
  ...pair("biceps", (s) => E(X(s, 29), 86, 5.5, 12)),
  ...pair("forearms", (s) => E(X(s, 32), 113, 4.8, 13)),
  { m: "abs", d: R(52, 85, 16, 40, 5) },
  ...pair("obliques", (s) => E(X(s, 15), 103, 4.5, 14)),
  ...pair("quads", (s) => E(X(s, 11), 162, 8.5, 25)),
  ...pair("adductors", (s) => E(X(s, 3.6), 150, 3.2, 13)),
  ...pair("calves", (s) => E(X(s, 11), 213, 5.5, 17)),
];
const BACK: Region[] = [
  { m: "traps", d: "M60 47 L76 58 L60 76 L44 58Z" },
  ...pair("shoulders", (s) => E(X(s, 25), 60, 8.5, 8)),
  { m: "back", d: R(47, 66, 26, 22, 6) },
  ...pair("lats", (s) => `M${X(s, 6)} 86 C${X(s, 16)} 84 ${X(s, 20)} 78 ${X(s, 20)} 74 C${X(s, 21)} 92 ${X(s, 16)} 106 ${X(s, 8)} 112Z`),
  ...pair("triceps", (s) => E(X(s, 29), 86, 5.5, 12)),
  ...pair("forearms", (s) => E(X(s, 32), 113, 4.8, 13)),
  { m: "lower_back", d: R(52, 108, 16, 20, 5) },
  ...pair("glutes", (s) => E(X(s, 9.5), 140, 10, 11)),
  ...pair("hamstrings", (s) => E(X(s, 10.5), 172, 8, 22)),
  ...pair("calves", (s) => E(X(s, 11), 212, 7, 17)),
];

function Silhouette() {
  return (
    <g fill="var(--color-s2)">
      <circle cx="60" cy="24" r="12" />
      <rect x="55" y="34" width="10" height="10" rx="3" />
      <path d="M36 52 Q60 44 84 52 L82 126 Q60 136 38 126Z" />
      <rect x="22" y="56" width="13" height="76" rx="6.5" />
      <rect x="85" y="56" width="13" height="76" rx="6.5" />
      <path d="M39 124 Q60 132 81 124 L79 236 Q72 240 64 236 L61 150 L59 150 L56 236 Q48 240 41 236Z" />
    </g>
  );
}

export function BodyMap({ colorOf, size = 150, labels = true }: { colorOf: (m: MuscleGroup) => string | null; size?: number; labels?: boolean }) {
  const view = (regions: Region[], title: string) => (
    <figure className="flex flex-col items-center">
      <svg viewBox="12 6 96 240" width={size * 0.4} height={size} role="img" aria-label={title}>
        <Silhouette />
        {regions.map((r, i) => {
          const c = colorOf(r.m);
          return (
            <path key={i} d={r.d} fill={c ?? "var(--color-s3)"} stroke="var(--color-bg)" strokeWidth="0.8">
              <title>{MUSCLE_HE[r.m]}</title>
            </path>
          );
        })}
      </svg>
      {labels ? <figcaption className="mt-1 text-[11px] text-fg3">{title}</figcaption> : null}
    </figure>
  );
  return (
    <div className="flex justify-center gap-6">
      {view(FRONT, "מלפנים")}
      {view(BACK, "מאחור")}
    </div>
  );
}
