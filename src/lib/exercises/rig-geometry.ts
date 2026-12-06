/*
 * Shared geometry for the schematic exercise animations: types, limb lengths
 * and small pose helpers. rigs.ts and the group files in rigs/ build on this
 * module, so it must not import any rig definitions (keeps the graph acyclic).
 */

export type Pt = { x: number; y: number };
export type JointName =
  | "toe" | "heel" | "ankle" | "knee" | "hip" | "shoulder" | "neck" | "head" | "elbow" | "hand"
  | "ankle2" | "knee2" | "toe2" | "heel2";

export type Joints = Partial<Record<JointName, Pt>>;

export interface Prop {
  /**
   * pad: filled mat seen from above (a = one corner, b = the opposite one);
   * limb: the far (support) arm, straight from a to b, drawn grey behind the figure;
   * post: an upright of a station, from a to b.
   */
  kind: "bar" | "dumbbell" | "bench" | "floor" | "pullbar" | "cable" | "step" | "mat" | "pad" | "limb" | "post";
  a: Pt;
  b?: Pt; // second point (bench end, cable anchor)
}

export interface Frame {
  joints: Joints;
  props: Prop[];
}

export type Segment = "shank" | "thigh" | "trunk" | "upper_arm" | "forearm" | "hip" | "shoulder" | "shank2" | "thigh2";

export interface Rig {
  key: string;
  /** p = 0 → start position, p = 1 → turnaround position. */
  pose(p: number): Frame;
  /** True when moving from p=0 to p=1 is the lifting (concentric) phase. */
  concentricFirst: boolean;
  /** Segments that carry the target muscles, for highlighting. */
  highlight: Segment[];
  /** Joints whose interior angle is labelled. */
  angles: { at: JointName; from: JointName; to: JointName; label: string }[];
  /** Point whose path gets the movement arrow. */
  tracked: JointName | "bar";
  /** Planted points that must not move (validated). */
  fixed: JointName[];
  isStatic?: boolean;
  /** Bar position, when the exercise has one. */
  bar?: (f: Frame) => Pt;
}

// ───────────────────────────────── geometry

export const L = {
  foot: 26, heelBack: 6, shank: 40, thigh: 42, trunk: 52, neck: 8, headR: 9, upperArm: 30, forearm: 27,
};
export const GROUND = 178;
export const MIDFOOT_FROM_ANKLE = 7;

export const rad = (d: number) => (d * Math.PI) / 180;
/** Unit vector for an absolute angle measured from straight up, clockwise toward +x (the facing direction). */
export function dir(deg: number): Pt {
  return { x: Math.sin(rad(deg)), y: -Math.cos(rad(deg)) };
}
export const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lerpPt = (a: Pt, b: Pt, t: number): Pt => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
/** Point `len` away from `from` in the absolute direction `deg`. */
export const along = (from: Pt, deg: number, len: number) => add(from, mul(dir(deg), len));

/**
 * Two-link inverse kinematics: the middle joint between `a` and `c` given
 * link lengths. `side` picks which of the two mirror solutions to keep
 * (+1: the joint lies to the left of a→c, -1: to the right).
 * If c is out of reach the chain is straightened toward it.
 */
export function ik2(a: Pt, c: Pt, l1: number, l2: number, side: 1 | -1): Pt {
  let d = dist(a, c);
  const u = d === 0 ? { x: 0, y: 1 } : mul(sub(c, a), 1 / d);
  d = Math.min(d, l1 + l2 - 1e-6);
  d = Math.max(d, Math.abs(l1 - l2) + 1e-6);
  const x = (d * d + l1 * l1 - l2 * l2) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const n = { x: -u.y * side, y: u.x * side };
  return add(add(a, mul(u, x)), mul(n, h));
}

/** Interior angle at joint b (degrees). */
export function jointAngle(a: Pt, b: Pt, c: Pt): number {
  const v1 = sub(a, b);
  const v2 = sub(c, b);
  const cos = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y));
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

export function footPlanted(ankleX: number, ground = GROUND) {
  const ankle = { x: ankleX, y: ground - 4 };
  return { ankle, heel: { x: ankleX - L.heelBack, y: ground }, toe: { x: ankleX + L.foot - L.heelBack, y: ground } };
}
export function headFrom(shoulder: Pt, trunkDeg: number, extraDeg = 0) {
  const neck = along(shoulder, trunkDeg + extraDeg, L.neck);
  const head = along(neck, trunkDeg + extraDeg, L.headR);
  return { neck, head };
}
export function trunkDeg(hip: Pt, shoulder: Pt) {
  const v = sub(shoulder, hip);
  return (Math.atan2(v.x, -v.y) * 180) / Math.PI;
}
/** Straight-arm hang from the shoulder toward a target point. */
export function straightArm(shoulder: Pt, target: Pt) {
  const u = mul(sub(target, shoulder), 1 / dist(target, shoulder));
  return { elbow: add(shoulder, mul(u, L.upperArm)), hand: add(shoulder, mul(u, L.upperArm + L.forearm)) };
}
/** Full arm length, shoulder to hand. */
export const ARM = L.upperArm + L.forearm;
/** Floor line prop shared by most rigs. */
export const FLOOR: Prop = { kind: "floor", a: { x: 0, y: GROUND } };

/** Standing legs for a given ankle, shank angle and thigh angle. */
export function legs(ankleX: number, shankDeg: number, thighDeg: number) {
  const f = footPlanted(ankleX);
  const knee = along(f.ankle, shankDeg, L.shank);
  const hip = along(knee, thighDeg, L.thigh);
  return { ...f, knee, hip };
}
