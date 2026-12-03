/*
 * Schematic exercise animations.
 *
 * Every pose is built from fixed limb lengths and simple biomechanical
 * constraints (for example: the bar stays over mid-foot in squats and
 * deadlifts, feet stay planted, the elbow joint never bends backwards).
 * scripts/validate-rigs.ts checks those invariants for every frame.
 * The figures are schematic illustrations, not motion capture.
 */

export type Pt = { x: number; y: number };
export type JointName =
  | "toe" | "heel" | "ankle" | "knee" | "hip" | "shoulder" | "neck" | "head" | "elbow" | "hand"
  | "ankle2" | "knee2" | "toe2" | "heel2";

export type Joints = Partial<Record<JointName, Pt>>;

export interface Prop {
  kind: "bar" | "dumbbell" | "bench" | "floor" | "pullbar" | "cable" | "step" | "mat";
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
const MIDFOOT_FROM_ANKLE = 7;

const rad = (d: number) => (d * Math.PI) / 180;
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
const along = (from: Pt, deg: number, len: number) => add(from, mul(dir(deg), len));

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

function footPlanted(ankleX: number, ground = GROUND) {
  const ankle = { x: ankleX, y: ground - 4 };
  return { ankle, heel: { x: ankleX - L.heelBack, y: ground }, toe: { x: ankleX + L.foot - L.heelBack, y: ground } };
}
function headFrom(shoulder: Pt, trunkDeg: number, extraDeg = 0) {
  const neck = along(shoulder, trunkDeg + extraDeg, L.neck);
  const head = along(neck, trunkDeg + extraDeg, L.headR);
  return { neck, head };
}
function trunkDeg(hip: Pt, shoulder: Pt) {
  const v = sub(shoulder, hip);
  return (Math.atan2(v.x, -v.y) * 180) / Math.PI;
}
/** Straight-arm hang from the shoulder toward a target point. */
function straightArm(shoulder: Pt, target: Pt) {
  const u = mul(sub(target, shoulder), 1 / dist(target, shoulder));
  return { elbow: add(shoulder, mul(u, L.upperArm)), hand: add(shoulder, mul(u, L.upperArm + L.forearm)) };
}
const ARM = L.upperArm + L.forearm;

/** Standing legs for a given ankle, shank angle and thigh angle. */
function legs(ankleX: number, shankDeg: number, thighDeg: number) {
  const f = footPlanted(ankleX);
  const knee = along(f.ankle, shankDeg, L.shank);
  const hip = along(knee, thighDeg, L.thigh);
  return { ...f, knee, hip };
}

// ───────────────────────────────── rigs

const ANK = 92;
const MID = ANK + MIDFOOT_FROM_ANKLE;

function squatRig(key: string, shankEnd: number, thighEnd: number, loadFront: number): Rig {
  return {
    key,
    concentricFirst: false,
    highlight: ["thigh", "hip"],
    angles: [
      { at: "knee", from: "ankle", to: "hip", label: "ברך" },
      { at: "hip", from: "knee", to: "shoulder", label: "ירך" },
    ],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle"],
    pose(p) {
      const g = legs(ANK, lerp(0, shankEnd, p), lerp(0, thighEnd, p));
      // Balance: the load (bar on the back, or weight at the chest) stays over mid-foot.
      const sx = MID - loadFront;
      const dx = Math.max(-L.trunk, Math.min(L.trunk, sx - g.hip.x));
      const td = (Math.asin(dx / L.trunk) * 180) / Math.PI;
      const shoulder = along(g.hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -td * 0.5);
      let elbow: Pt, hand: Pt, props: Prop[];
      if (loadFront === 0) {
        // High-bar back squat: hands hold the bar just behind the neck.
        const bar = add(shoulder, mul(dir(td - 90), 4));
        // Side-view projection of hands gripping the bar wide: up and back from the shoulder.
        hand = add(shoulder, mul(dir(td - 55), 24));
        elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
        props = [{ kind: "bar", a: bar }];
      } else {
        // Goblet: the weight is held at the chest.
        const load = add(along(shoulder, td + 180, 12), mul(dir(td + 90), loadFront));
        hand = load;
        elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
        props = [{ kind: "dumbbell", a: load }];
      }
      return { joints: { ...g, shoulder, neck, head, elbow, hand }, props: [{ kind: "floor", a: { x: 0, y: GROUND } }, ...props] };
    },
    bar(f) {
      return f.props.find((p) => p.kind === "bar" || p.kind === "dumbbell")!.a;
    },
  };
}

function hingeRig(key: string, opts: { barTop: number; barBottom: number; shankTop: number; shankBottom: number; startAtFloor: boolean }): Rig {
  const plateR = 21;
  return {
    key,
    concentricFirst: opts.startAtFloor,
    highlight: ["thigh", "hip", "trunk"],
    angles: [
      { at: "hip", from: "knee", to: "shoulder", label: "ירך" },
      { at: "knee", from: "ankle", to: "hip", label: "ברך" },
    ],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle"],
    pose(p) {
      // p runs from the start position to the turnaround.
      const q = opts.startAtFloor ? 1 - p : p; // q = 0 lockout, 1 = lowest point
      const f = footPlanted(ANK);
      const barY = lerp(opts.barTop, opts.barBottom, q);
      const bar = { x: MID, y: barY };
      const knee = along(f.ankle, lerp(opts.shankTop, opts.shankBottom, q), L.shank);
      // Arms hang straight. At lockout the shoulders stack over the ankles with the bar
      // against the thighs; at the bottom the shoulders sit slightly ahead of the bar.
      const armDeg = lerp(174, 188, q);
      const shoulder = add(bar, mul(dir(armDeg), -ARM));
      const hip = ik2(knee, shoulder, L.thigh, L.trunk, -1);
      const td = trunkDeg(hip, shoulder);
      const { neck, head } = headFrom(shoulder, td, -Math.max(0, td - 20) * 0.6);
      const { elbow, hand } = straightArm(shoulder, bar);
      const props: Prop[] = [{ kind: "floor", a: { x: 0, y: GROUND } }, { kind: "bar", a: bar }];
      void plateR;
      return { joints: { ...f, knee, hip, shoulder, neck, head, elbow, hand }, props };
    },
    bar(f) {
      return f.props.find((p) => p.kind === "bar")!.a;
    },
  };
}

const BENCH_Y = 128;

export const RIGS: Record<string, Rig> = {
  back_squat: squatRig("back_squat", 34, -96, 0),
  goblet_squat: squatRig("goblet_squat", 38, -100, 16),

  deadlift: hingeRig("deadlift", {
    barTop: GROUND - 4 - L.shank - L.thigh - L.trunk + ARM + 2, barBottom: GROUND - 21,
    shankTop: 0, shankBottom: 16, startAtFloor: true,
  }),
  rdl: hingeRig("rdl", {
    barTop: GROUND - 4 - L.shank - L.thigh - L.trunk + ARM + 3, barBottom: GROUND - 46,
    shankTop: 4, shankBottom: 9, startAtFloor: false,
  }),

  bench_press: {
    key: "bench_press",
    concentricFirst: false,
    highlight: ["trunk", "upper_arm", "shoulder"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["shoulder", "hip", "ankle"],
    pose(p) {
      const shoulder = { x: 62, y: BENCH_Y - 6 };
      const hip = { x: shoulder.x + L.trunk, y: shoulder.y + 2 };
      const ankle = { x: hip.x + 40, y: GROUND - 4 };
      const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
      const toe = { x: ankle.x + 14, y: GROUND };
      const heel = { x: ankle.x - 6, y: GROUND };
      const top = { x: shoulder.x + 2, y: shoulder.y - (ARM - 1) };
      const chest = { x: shoulder.x + 14, y: shoulder.y - 12 };
      const bar = lerpPt(top, chest, p);
      const hand = bar;
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
      const neck = { x: shoulder.x - L.neck, y: shoulder.y };
      const head = { x: neck.x - L.headR, y: neck.y - 1 };
      return {
        joints: { shoulder, hip, knee, ankle, toe, heel, elbow, hand, neck, head },
        props: [
          { kind: "floor", a: { x: 0, y: GROUND } },
          { kind: "bench", a: { x: 34, y: BENCH_Y }, b: { x: 130, y: BENCH_Y } },
          { kind: "bar", a: bar },
        ],
      };
    },
    bar(f) {
      return f.props.find((p) => p.kind === "bar")!.a;
    },
  },

  pushup: {
    key: "pushup",
    concentricFirst: false,
    highlight: ["trunk", "upper_arm", "shoulder"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "shoulder",
    fixed: ["toe", "hand"],
    pose(p) {
      const toe = { x: 30, y: GROUND };
      const bodyLen = 4 + L.shank + L.thigh + L.trunk;
      const top = (Math.asin(ARM / bodyLen) * 180) / Math.PI;
      const bottom = (Math.asin(12 / bodyLen) * 180) / Math.PI;
      const phi = rad(lerp(top, bottom, p));
      const u = { x: Math.cos(phi), y: -Math.sin(phi) };
      const ankle = add(toe, mul(u, 4));
      const knee = add(ankle, mul(u, L.shank));
      const hip = add(knee, mul(u, L.thigh));
      const shoulder = add(hip, mul(u, L.trunk));
      const handTop = { x: toe.x + bodyLen * Math.cos(rad(top)), y: GROUND };
      const hand = handTop;
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
      const neck = add(shoulder, mul(u, L.neck));
      const head = add(neck, mul(u, L.headR));
      const heel = add(ankle, { x: -2, y: -5 });
      return { joints: { toe, ankle, heel, knee, hip, shoulder, elbow, hand, neck, head }, props: [{ kind: "floor", a: { x: 0, y: GROUND } }] };
    },
  },

  overhead_press: {
    key: "overhead_press",
    concentricFirst: true,
    highlight: ["shoulder", "upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "hip"],
    pose(p) {
      const g = legs(ANK, 0, 0);
      const td = lerp(-4, -1, p);
      const shoulder = along(g.hip, td, L.trunk);
      const start = { x: shoulder.x + 13, y: shoulder.y - 6 };
      const lock = { x: shoulder.x + 1, y: shoulder.y - (ARM - 1) };
      const bar = lerpPt(start, lock, p);
      const elbow = ik2(shoulder, bar, L.upperArm, L.forearm, 1);
      // The head moves back while the bar passes the face, then returns.
      const headBack = Math.sin(Math.PI * Math.min(1, p * 1.6)) * 8;
      const { neck, head } = headFrom(shoulder, td - headBack);
      return {
        joints: { ...g, shoulder, neck, head, elbow, hand: bar },
        props: [{ kind: "floor", a: { x: 0, y: GROUND } }, { kind: "bar", a: bar }],
      };
    },
    bar(f) {
      return f.props.find((p) => p.kind === "bar")!.a;
    },
  },

  barbell_row: {
    key: "barbell_row",
    concentricFirst: true,
    highlight: ["trunk", "upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const f = footPlanted(ANK);
      const knee = along(f.ankle, 12, L.shank);
      // Torso held at ~45° with the bar hanging over mid-foot.
      const shoulder = { x: MID + 4, y: GROUND - 4 - L.shank - 22 - 24 };
      const hip = ik2(knee, shoulder, L.thigh, L.trunk, -1);
      const td = trunkDeg(hip, shoulder);
      const hang = add(shoulder, { x: 0, y: ARM });
      // Top: bar touches the upper abdomen (front of the torso, 55% up from the hip).
      const belly = add(lerpPt(hip, shoulder, 0.55), mul(dir(td + 90), 7));
      const bar = lerpPt(hang, belly, p);
      const elbow = ik2(shoulder, bar, L.upperArm, L.forearm, 1);
      const { neck, head } = headFrom(shoulder, td, -25);
      return {
        joints: { ...f, knee, hip, shoulder, neck, head, elbow, hand: bar },
        props: [{ kind: "floor", a: { x: 0, y: GROUND } }, { kind: "bar", a: bar }],
      };
    },
    bar(f) {
      return f.props.find((p) => p.kind === "bar")!.a;
    },
  },

  biceps_curl: {
    key: "biceps_curl",
    concentricFirst: true,
    highlight: ["upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "hip", "shoulder", "elbow"],
    pose(p) {
      const g = legs(ANK, 0, 0);
      const shoulder = along(g.hip, 0, L.trunk);
      const elbow = along(shoulder, 178, L.upperArm);
      const hand = along(elbow, lerp(176, 32, p), L.forearm);
      const { neck, head } = headFrom(shoulder, 0);
      return { joints: { ...g, shoulder, neck, head, elbow, hand }, props: [{ kind: "floor", a: { x: 0, y: GROUND } }, { kind: "dumbbell", a: hand }] };
    },
  },

  triceps_pushdown: {
    key: "triceps_pushdown",
    concentricFirst: true,
    highlight: ["upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "hip", "shoulder", "elbow"],
    pose(p) {
      const g = legs(ANK, 0, 0);
      const shoulder = along(g.hip, 8, L.trunk);
      const elbow = along(shoulder, 174, L.upperArm);
      const hand = along(elbow, lerp(68, 178, p), L.forearm);
      const { neck, head } = headFrom(shoulder, 8);
      const anchor = { x: shoulder.x + 26, y: 12 };
      return {
        joints: { ...g, shoulder, neck, head, elbow, hand },
        props: [{ kind: "floor", a: { x: 0, y: GROUND } }, { kind: "cable", a: hand, b: anchor }],
      };
    },
  },

  lunge: {
    key: "lunge",
    concentricFirst: false,
    highlight: ["thigh", "hip"],
    angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך קדמית" }],
    tracked: "hip",
    fixed: ["toe", "heel", "ankle", "toe2"],
    pose(p) {
      const front = footPlanted(118);
      const toe2 = { x: 42, y: GROUND };
      const ankle2 = { x: toe2.x - 10, y: GROUND - 9 };
      const heel2 = { x: ankle2.x - 4, y: ankle2.y - 3 };
      const hipTop = { x: 80, y: GROUND - 4 - 67 };
      const hipBottom = { x: 82, y: GROUND - 4 - 44 };
      const hip = lerpPt(hipTop, hipBottom, p);
      const knee = ik2(front.ankle, hip, L.shank, L.thigh, 1);
      const knee2 = ik2(ankle2, hip, L.shank, L.thigh, 1);
      const shoulder = along(hip, 3, L.trunk);
      const { neck, head } = headFrom(shoulder, 3);
      const elbow = along(shoulder, 182, L.upperArm);
      const hand = along(elbow, 180, L.forearm);
      return {
        joints: { ...front, knee, hip, ankle2, knee2, toe2, heel2, shoulder, neck, head, elbow, hand },
        props: [{ kind: "floor", a: { x: 0, y: GROUND } }, { kind: "dumbbell", a: hand }],
      };
    },
  },

  hip_thrust: thrustRig("hip_thrust", GROUND - 46, true, 125, 90),
  glute_bridge: thrustRig("glute_bridge", GROUND - 7, false, 95, 66.8),

  plank: {
    key: "plank",
    concentricFirst: true,
    isStatic: true,
    highlight: ["trunk"],
    angles: [{ at: "hip", from: "knee", to: "shoulder", label: "קו גוף" }],
    tracked: "hip",
    fixed: ["toe", "elbow", "hand"],
    pose(p) {
      void p; // held position
      const toe = { x: 30, y: GROUND };
      const ankle = { x: toe.x + 2, y: GROUND - 4 };
      const body = L.shank + L.thigh + L.trunk;
      const shoulderY = GROUND - 2 - L.upperArm;
      const u = { x: Math.sqrt(1 - ((ankle.y - shoulderY) / body) ** 2), y: -(ankle.y - shoulderY) / body };
      const knee = add(ankle, mul(u, L.shank));
      const hip = add(knee, mul(u, L.thigh));
      const shoulder = add(hip, mul(u, L.trunk));
      const elbow = { x: shoulder.x, y: shoulder.y + L.upperArm };
      const hand = { x: elbow.x + L.forearm, y: GROUND - 2 };
      const neck = add(shoulder, mul(u, L.neck));
      const head = add(neck, mul(u, L.headR));
      return { joints: { toe, ankle, knee, hip, shoulder, elbow, hand, neck, head }, props: [{ kind: "floor", a: { x: 0, y: GROUND } }] };
    },
  },

  crunch: {
    key: "crunch",
    concentricFirst: true,
    highlight: ["trunk"],
    angles: [],
    tracked: "shoulder",
    fixed: ["hip", "ankle", "toe"],
    pose(p) {
      const hip = { x: 104, y: GROUND - 6 };
      const ankle = { x: 150, y: GROUND - 4 };
      const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
      const td = lerp(-90, -64, p); // trunk lifts ~26° off the floor: shoulder blades leave the mat
      const lower = along(hip, td, L.trunk * 0.45);
      const shoulder = along(lower, td - lerp(0, 10, p), L.trunk * 0.55);
      const { neck, head } = headFrom(shoulder, td - 12);
      const { elbow, hand } = straightArm(shoulder, knee);
      return {
        joints: { hip, knee, ankle, toe: { x: ankle.x + 14, y: GROUND }, heel: { x: ankle.x - 6, y: GROUND }, shoulder, neck, head, elbow, hand },
        props: [{ kind: "floor", a: { x: 0, y: GROUND } }],
      };
    },
  },

  pullup: {
    key: "pullup",
    concentricFirst: true,
    highlight: ["trunk", "upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "shoulder",
    fixed: ["hand"],
    pose(p) {
      const bar = { x: 100, y: 22 };
      const hand = bar;
      const shoulder = { x: bar.x - lerp(0, 6, p), y: bar.y + lerp(ARM - 1, 14, p) };
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
      const hip = along(shoulder, 180 - lerp(4, 10, p), L.trunk);
      const knee = along(hip, 176, L.thigh);
      const ankle = along(knee, 188, L.shank);
      const toe = along(ankle, 120, 12);
      const { neck, head } = headFrom(shoulder, lerp(0, -6, p));
      return { joints: { hand, shoulder, elbow, hip, knee, ankle, toe, neck, head }, props: [{ kind: "pullbar", a: bar }] };
    },
  },

  calf_raise: {
    key: "calf_raise",
    concentricFirst: true,
    highlight: ["shank"],
    angles: [{ at: "ankle", from: "knee", to: "toe", label: "קרסול" }],
    tracked: "heel",
    fixed: ["toe"],
    pose(p) {
      const stepY = GROUND - 14;
      const toe = { x: 108, y: stepY };
      const footDeg = lerp(-108, -58, p); // foot angle from the ball of the foot back to the heel
      const footLen = L.foot - L.heelBack;
      const ankle = add(toe, mul(dir(footDeg), footLen));
      const heel = add(ankle, mul(dir(footDeg), L.heelBack));
      const knee = along(ankle, 0, L.shank);
      const hip = along(knee, 0, L.thigh);
      const shoulder = along(hip, 0, L.trunk);
      const { neck, head } = headFrom(shoulder, 0);
      const elbow = along(shoulder, 178, L.upperArm);
      const hand = along(elbow, 178, L.forearm);
      return {
        joints: { toe, ankle, heel, knee, hip, shoulder, neck, head, elbow, hand },
        props: [{ kind: "floor", a: { x: 0, y: GROUND } }, { kind: "step", a: { x: 84, y: stepY }, b: { x: 120, y: GROUND } }],
      };
    },
  },
};

function thrustRig(key: string, shoulderY: number, onBench: boolean, startDeg: number, endDeg: number): Rig {
  return {
    key,
    concentricFirst: true,
    highlight: ["hip", "thigh"],
    angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
    tracked: "hip",
    fixed: ["shoulder", "toe", "heel", "ankle"],
    pose(p) {
      const shoulder = { x: 52, y: shoulderY };
      // Feet are placed so the shins are vertical at the top of the movement.
      const topHip = add(shoulder, mul(dir(endDeg), L.trunk));
      const kneeTopY = GROUND - 4 - L.shank;
      const ankleX = topHip.x + Math.sqrt(L.thigh ** 2 - (kneeTopY - topHip.y) ** 2);
      const f = footPlanted(ankleX);
      const td = lerp(startDeg, endDeg, p); // direction shoulder → hip
      const hip = add(shoulder, mul(dir(td), L.trunk));
      const knee = ik2(f.ankle, hip, L.shank, L.thigh, 1);
      const neck = { x: shoulder.x - L.neck, y: shoulder.y - 2 };
      const head = { x: neck.x - L.headR + 1, y: neck.y - 5 };
      const hand = onBench ? add(hip, { x: -2, y: -6 }) : { x: shoulder.x + ARM - 2, y: GROUND - 3 };
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
      const props: Prop[] = [{ kind: "floor", a: { x: 0, y: GROUND } }];
      if (onBench) {
        props.push({ kind: "bench", a: { x: 8, y: shoulderY + 4 }, b: { x: 48, y: shoulderY + 4 } });
        props.push({ kind: "bar", a: add(hip, { x: 0, y: -8 }) });
      } else props.push({ kind: "mat", a: { x: 20, y: GROUND }, b: { x: 170, y: GROUND } });
      return { joints: { ...f, knee, hip, shoulder, neck, head, elbow, hand }, props };
    },
    bar: onBench ? (f) => f.props.find((p) => p.kind === "bar")!.a : undefined,
  };
}

/** Easing for the loop: hold, eccentric/concentric, hold. Returns p in [0,1]. */
export function loopProgress(t: number, rig: Rig): { p: number; phase: "start" | "toTurn" | "turn" | "back"; concentric: boolean } {
  const u = ((t % 1) + 1) % 1;
  const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
  if (u < 0.12) return { p: 0, phase: "start", concentric: false };
  if (u < 0.47) return { p: ease((u - 0.12) / 0.35), phase: "toTurn", concentric: rig.concentricFirst };
  if (u < 0.6) return { p: 1, phase: "turn", concentric: false };
  if (u < 0.95) return { p: 1 - ease((u - 0.6) / 0.35), phase: "back", concentric: !rig.concentricFirst };
  return { p: 0, phase: "start", concentric: false };
}
