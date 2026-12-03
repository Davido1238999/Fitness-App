"use client";

import clsx from "clsx";
import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { jointAngle, loopProgress, RIGS, type Frame, type JointName, type Pt, type Rig, type Segment } from "@/lib/exercises/rigs";
import type { Exercise } from "@/lib/types";
import { BodyMap } from "../BodyMap";
import { Chip } from "../ui";

const SEGMENTS: [Segment, JointName, JointName][] = [
  ["shank2", "ankle2", "knee2"], ["thigh2", "knee2", "hip"],
  ["shank", "ankle", "knee"], ["thigh", "knee", "hip"], ["trunk", "hip", "shoulder"],
  ["upper_arm", "shoulder", "elbow"], ["forearm", "elbow", "hand"],
];

const PHASE_HE = {
  start: "מנח התחלה",
  turn: "נקודת היפוך",
  concentric: "שלב קונצנטרי: השריר מתקצר",
  eccentric: "שלב אקסצנטרי: השריר מתארך בשליטה",
  static: "החזקה סטטית",
};

export function ExerciseAnimation({ exercise, compact = false }: { exercise: Exercise; compact?: boolean }) {
  const rig = exercise.rig ? RIGS[exercise.rig] : undefined;
  if (!rig) return <NoAnimation exercise={exercise} compact={compact} />;
  return <Rigged rig={rig} exercise={exercise} compact={compact} />;
}

function Rigged({ rig, exercise, compact }: { rig: Rig; exercise: Exercise; compact: boolean }) {
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [mirror, setMirror] = useState(false);
  const [showMuscles, setShowMuscles] = useState(true);
  const [showPath, setShowPath] = useState(true);
  const [showAngles, setShowAngles] = useState(!compact);
  const [t, setT] = useState(0);
  const last = useRef<number | null>(null);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from the URL/browser on mount
    if (reduce) setPlaying(false);
  }, []);

  useEffect(() => {
    if (!playing) {
      last.current = null;
      return;
    }
    let raf = 0;
    const PERIOD = 3600; // ms per repetition at 1x
    const step = (now: number) => {
      if (last.current != null) setT((x) => (x + ((now - last.current!) / PERIOD) * speed) % 1);
      last.current = now;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed]);

  const lp = loopProgress(t, rig);
  const frame = rig.pose(rig.isStatic ? 0 : lp.p);
  const path = useMemo(() => {
    if (rig.isStatic) return [];
    const pts: Pt[] = [];
    for (let i = 0; i <= 24; i++) {
      const f = rig.pose(i / 24);
      const pt = rig.tracked === "bar" ? rig.bar?.(f) : f.joints[rig.tracked];
      if (pt) pts.push(pt);
    }
    return pts;
  }, [rig]);

  const phase = rig.isStatic ? PHASE_HE.static : lp.phase === "start" ? PHASE_HE.start : lp.phase === "turn" ? PHASE_HE.turn : lp.concentric ? PHASE_HE.concentric : PHASE_HE.eccentric;
  const goingToTurn = lp.phase === "toTurn";

  return (
    <div>
      <div className="relative overflow-hidden rounded-2xl bg-[radial-gradient(ellipse_at_50%_30%,#1c1e22,#0b0b0c)]">
        <svg viewBox="0 0 200 190" className={clsx("w-full", compact ? "max-h-48" : "max-h-80")} role="img" aria-label={`אנימציה סכמטית של ${exercise.name_he}`}>
          <g transform={mirror ? "translate(200 0) scale(-1 1)" : undefined}>
            <Figure frame={frame} rig={rig} showMuscles={showMuscles} />
            {showPath && path.length > 1 ? (
              <g>
                <polyline points={path.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="var(--color-water)" strokeWidth="1" strokeDasharray="2 3" opacity="0.8" />
                <Arrow path={path} forward={goingToTurn} visible={lp.phase === "toTurn" || lp.phase === "back"} />
              </g>
            ) : null}
            {showAngles
              ? rig.angles.map((a) => {
                  const at = frame.joints[a.at];
                  const from = frame.joints[a.from];
                  const to = frame.joints[a.to];
                  if (!at || !from || !to) return null;
                  const deg = Math.round(jointAngle(from, at, to));
                  return <AngleArc key={a.at} at={at} from={from} to={to} deg={deg} mirror={mirror} />;
                })
              : null}
          </g>
        </svg>
        <div className="absolute inset-x-0 top-0 flex items-center justify-between p-2.5 text-[11px]">
          <span className={clsx("rounded-full px-2 py-0.5", lp.concentric && !rig.isStatic ? "bg-lime text-lime-ink" : "bg-black/60 text-fg2")}>{phase}</span>
        </div>
        <div className="absolute bottom-2 start-2 flex gap-1">
          <button aria-label={playing ? "השהה" : "נגן"} onClick={() => setPlaying(!playing)} className="grid size-9 place-items-center rounded-full bg-black/70 text-fg hover:bg-black">
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button aria-label="מההתחלה" onClick={() => { setT(0); setPlaying(true); }} className="grid size-9 place-items-center rounded-full bg-black/70 text-fg hover:bg-black">
            <RotateCcw size={15} />
          </button>
        </div>
        {!playing && !rig.isStatic ? (
          <input
            type="range"
            min={0}
            max={1}
            step={0.005}
            value={t}
            onChange={(e) => setT(Number(e.target.value))}
            aria-label="מיקום באנימציה"
            className="absolute bottom-4 end-3 w-[55%] accent-[var(--color-lime)]"
          />
        ) : null}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Chip active={speed === 0.5} onClick={() => setSpeed(speed === 0.5 ? 1 : 0.5)}>הילוך איטי</Chip>
        <Chip active={mirror} onClick={() => setMirror(!mirror)}>צד שני</Chip>
        <Chip active={showMuscles} onClick={() => setShowMuscles(!showMuscles)}>שרירים</Chip>
        <Chip active={showPath} onClick={() => setShowPath(!showPath)}>מסלול</Chip>
        <Chip active={showAngles} onClick={() => setShowAngles(!showAngles)}>זוויות</Chip>
      </div>
      {!compact ? (
        <p className="mt-2 text-xs leading-relaxed text-fg3">
          איור סכמטי במבט צד. התנוחות נבנו מאורכי גפיים קבועים ומגבלות ביומכניות (למשל מוט מעל אמצע כף הרגל, כפות רגליים נעוצות, מפרקים שלא מתכופפים לאחור) ונבדקות אוטומטית בכל פריים. זו המחשה ולא צילום תנועה של מאמן.
        </p>
      ) : null}
    </div>
  );
}

function Figure({ frame, rig, showMuscles }: { frame: Frame; rig: Rig; showMuscles: boolean }) {
  const j = frame.joints;
  const line = (a?: Pt, b?: Pt, color = "var(--color-fg)", w = 5) => (a && b ? <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={w} strokeLinecap="round" /> : null);
  return (
    <g>
      {frame.props.map((p, i) => <PropShape key={i} p={p} />)}
      {/* far-side leg dimmer */}
      {line(j.ankle2, j.knee2, "var(--color-fg3)")}
      {line(j.knee2, j.hip, "var(--color-fg3)")}
      {line(j.heel2, j.toe2, "var(--color-fg3)", 3)}
      {line(j.heel, j.toe, "var(--color-fg2)", 3.5)}
      {line(j.ankle, j.heel, "var(--color-fg2)", 3.5)}
      {SEGMENTS.filter(([s]) => s !== "shank2" && s !== "thigh2").map(([seg, a, b]) => {
        const hi = showMuscles && rig.highlight.includes(seg);
        return <g key={seg}>{line(j[a], j[b], hi ? "var(--color-lime)" : "var(--color-fg)", hi ? 6.5 : 5)}</g>;
      })}
      {showMuscles && rig.highlight.includes("hip") && j.hip ? <circle cx={j.hip.x} cy={j.hip.y} r="5.5" fill="var(--color-lime)" /> : null}
      {showMuscles && rig.highlight.includes("shoulder") && j.shoulder ? <circle cx={j.shoulder.x} cy={j.shoulder.y} r="5" fill="var(--color-lime)" /> : null}
      {line(j.shoulder, j.neck, "var(--color-fg)", 4)}
      {j.head ? <circle cx={j.head.x} cy={j.head.y} r="8.5" fill="var(--color-fg)" /> : null}
      {(["knee", "elbow", "hip", "shoulder"] as JointName[]).map((k) => (j[k] ? <circle key={k} cx={j[k]!.x} cy={j[k]!.y} r="1.6" fill="var(--color-bg)" /> : null))}
    </g>
  );
}

function PropShape({ p }: { p: Frame["props"][number] }) {
  switch (p.kind) {
    case "floor":
      return <line x1="0" y1={p.a.y + 1} x2="200" y2={p.a.y + 1} stroke="var(--color-line)" strokeWidth="2" />;
    case "bar":
      return (
        <g>
          <circle cx={p.a.x} cy={p.a.y} r="11" fill="none" stroke="var(--color-fg3)" strokeWidth="4" />
          <circle cx={p.a.x} cy={p.a.y} r="2.2" fill="var(--color-fg2)" />
        </g>
      );
    case "dumbbell":
      return <rect x={p.a.x - 6} y={p.a.y - 4} width="12" height="8" rx="2" fill="var(--color-fg3)" />;
    case "bench":
      return (
        <g stroke="var(--color-s3)" strokeLinecap="round">
          <line x1={p.a.x} y1={p.a.y + 3} x2={p.b!.x} y2={p.b!.y + 3} strokeWidth="6" />
          <line x1={p.a.x + 10} y1={p.a.y + 5} x2={p.a.x + 10} y2="178" strokeWidth="3" />
          <line x1={p.b!.x - 10} y1={p.b!.y + 5} x2={p.b!.x - 10} y2="178" strokeWidth="3" />
        </g>
      );
    case "pullbar":
      return <line x1={p.a.x - 40} y1={p.a.y} x2={p.a.x + 40} y2={p.a.y} stroke="var(--color-fg3)" strokeWidth="3" strokeLinecap="round" />;
    case "cable":
      return <line x1={p.a.x} y1={p.a.y} x2={p.b!.x} y2={p.b!.y} stroke="var(--color-fg3)" strokeWidth="1.2" />;
    case "step":
      return <rect x={p.a.x - 18} y={p.a.y} width="36" height={178 - p.a.y} fill="var(--color-s3)" />;
    case "mat":
      return <line x1={p.a.x} y1={p.a.y + 1} x2={p.b!.x} y2={p.b!.y + 1} stroke="var(--color-s3)" strokeWidth="3" />;
  }
}

function Arrow({ path, forward, visible }: { path: Pt[]; forward: boolean; visible: boolean }) {
  if (!visible) return null;
  const i = Math.floor(path.length / 2);
  const a = path[forward ? i - 1 : i + 1];
  const b = path[i];
  const ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return <path d="M0 -3.5 L6 0 L0 3.5Z" fill="var(--color-water)" transform={`translate(${b.x} ${b.y}) rotate(${ang})`} />;
}

function AngleArc({ at, from, to, deg, mirror }: { at: Pt; from: Pt; to: Pt; deg: number; mirror: boolean }) {
  const r = 11;
  const a1 = Math.atan2(from.y - at.y, from.x - at.x);
  const a2 = Math.atan2(to.y - at.y, to.x - at.x);
  let d = a2 - a1;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const p1 = { x: at.x + r * Math.cos(a1), y: at.y + r * Math.sin(a1) };
  const p2 = { x: at.x + r * Math.cos(a1 + d), y: at.y + r * Math.sin(a1 + d) };
  const mid = a1 + d / 2;
  const lp = { x: at.x + (r + 9) * Math.cos(mid), y: at.y + (r + 9) * Math.sin(mid) };
  return (
    <g>
      <path d={`M${p1.x} ${p1.y} A${r} ${r} 0 0 ${d > 0 ? 1 : 0} ${p2.x} ${p2.y}`} fill="none" stroke="var(--color-carbs)" strokeWidth="1.2" />
      <text x={lp.x} y={lp.y} fontSize="7" fill="var(--color-carbs)" textAnchor="middle" dominantBaseline="middle" transform={mirror ? `translate(${2 * lp.x} 0) scale(-1 1)` : undefined}>
        {deg}°
      </text>
    </g>
  );
}

function NoAnimation({ exercise, compact }: { exercise: Exercise; compact: boolean }) {
  const prim = new Set(exercise.primary);
  const sec = new Set(exercise.secondary);
  return (
    <div className="rounded-2xl bg-s2 p-4">
      <BodyMap size={compact ? 120 : 170} colorOf={(m) => (prim.has(m) ? "var(--color-lime)" : sec.has(m) ? "var(--color-lime-dim)" : null)} />
      <p className="mt-3 text-center text-xs text-fg3">
        לתרגיל הזה אין עדיין אנימציה שנבדקה. במקומה מוצגת מפת השרירים: ירוק בהיר לשרירים עיקריים, כהה למשניים.
      </p>
    </div>
  );
}
