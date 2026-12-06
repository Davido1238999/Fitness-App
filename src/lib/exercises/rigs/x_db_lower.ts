/*
 * Schematic animations for the dumbbell lower-body group: squats, hinges,
 * split stance and step-ups, swings and cleans, hip thrust and loaded carries.
 * Same conventions as ../rigs.ts: 200 × 190 view, y grows downward, the
 * figure faces +x, ground at GROUND, limb lengths from L on every frame
 * (checked by scripts/validate-rigs.ts).
 */
import {
  L, GROUND, MIDFOOT_FROM_ANKLE, dir, add, sub, mul, dist, lerp, lerpPt, ik2, along, footPlanted, headFrom, straightArm, ARM, FLOOR, legs,
  type Rig, type Prop, type Pt, type Frame,
} from "../rig-geometry";

// ───────────────────────────────── local helpers (shared ones come from ../rig-geometry)

const ANK = 92;
const MID = ANK + MIDFOOT_FROM_ANKLE;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** Smoothstep of p over the window [a, b]: 0 before, 1 after. */
function phase(p: number, a: number, b: number) {
  const t = clamp01((p - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Trunk angle that puts the shoulder at x = targetX for a given hip. */
function trunkOver(hip: Pt, targetX: number) {
  const dx = Math.max(-L.trunk, Math.min(L.trunk, targetX - hip.x));
  return (Math.asin(dx / L.trunk) * 180) / Math.PI;
}

/** Arms hanging straight down from the shoulder (dumbbells at the sides). */
const hangArms = (shoulder: Pt) => straightArm(shoulder, add(shoulder, { x: 0, y: 10 }));

/**
 * Front-rack arm: upper arm pointing forward and a little down (elbows high),
 * forearm folded back up so the dumbbell rests on the front of the shoulder.
 */
function rackArm(shoulder: Pt, td: number) {
  const elbow = along(shoulder, td + 125, L.upperArm);
  const hand = along(elbow, td + 345, L.forearm);
  return { elbow, hand };
}

/**
 * Foot hanging off the shank (no ground contact), at a right angle to the
 * shank; `plantar` tips the toes further away from the shin (degrees).
 */
function freeFoot(knee: Pt, ankle: Pt, plantar = 0) {
  const s = mul(sub(ankle, knee), 1 / dist(ankle, knee));
  const a = (plantar * Math.PI) / 180;
  const f0 = { x: s.y, y: -s.x };
  const f = { x: f0.x * Math.cos(a) + s.x * Math.sin(a), y: f0.y * Math.cos(a) + s.y * Math.sin(a) };
  return { toe: add(add(ankle, mul(f, L.foot - L.heelBack - 2)), mul(s, 3)), heel: add(add(ankle, mul(f, -L.heelBack)), mul(s, 3)) };
}

/** Flat foot for an ankle at any height (sole 4 below the ankle). */
function flatFoot(ankle: Pt) {
  return { heel: { x: ankle.x - L.heelBack, y: ankle.y + 4 }, toe: { x: ankle.x + L.foot - L.heelBack, y: ankle.y + 4 } };
}

const dumbbellAt = (f: Frame) => f.props.find((pr) => pr.kind === "dumbbell")!.a;

// ───────────────────────────────── squats

/**
 * Squat with a planted foot at `foot`. The shoulder (or the load) is kept over
 * the balance point: `target(p)` gives the x the shoulder sits over.
 */
function squatBody(foot: { ankle: Pt; heel: Pt; toe: Pt }, shankDeg: number, thighDeg: number, targetX: number) {
  const knee = along(foot.ankle, shankDeg, L.shank);
  const hip = along(knee, thighDeg, L.thigh);
  const td = trunkOver(hip, targetX);
  const shoulder = along(hip, td, L.trunk);
  return { knee, hip, td, shoulder };
}

/** Dumbbell held vertically by its top head with both hands (sumo squat). */
function verticalDumbbell(hand: Pt): Prop[] {
  const top = add(hand, { x: 0, y: 2 });
  const bottom = add(hand, { x: 0, y: 17 });
  return [{ kind: "cable", a: top, b: bottom }, { kind: "dumbbell", a: top }, { kind: "dumbbell", a: bottom }];
}

// ───────────────────────────────── carries

/**
 * Short steps in place: the near foot lifts and sets down over p ∈ [0, 0.5],
 * the far foot over [0.5, 1]. Played back (1 → 0) it is the same alternating
 * stepping, so the ping-pong loop still reads as walking with the load.
 */
function carryLegs(p: number) {
  const u1 = Math.sin(Math.PI * clamp01(p / 0.5));
  const u2 = Math.sin(Math.PI * clamp01((p - 0.5) / 0.5));
  const hip = { x: 94, y: GROUND - 4 - 80.4 + 0.6 * (u1 + u2) };
  const step = (baseX: number, u: number) => ({ x: baseX + 2 * u, y: GROUND - 4 - 8 * u });
  const ankle = step(98, u1);
  const ankle2 = step(90, u2);
  const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
  const knee2 = ik2(ankle2, hip, L.shank, L.thigh, 1);
  // The lifted foot peels heel-first: the toes stay lower than the heel.
  const foot = (a: Pt, u: number) => ({
    heel: { x: a.x - L.heelBack, y: a.y + 4 - 2 * u },
    toe: { x: a.x + L.foot - L.heelBack - 2 * u, y: a.y + 4 + 5 * u },
  });
  const f1 = foot(ankle, u1);
  const f2 = foot(ankle2, u2);
  return {
    hip,
    joints: { ankle, knee, heel: f1.heel, toe: f1.toe, ankle2, knee2, heel2: f2.heel, toe2: f2.toe },
  };
}

// ───────────────────────────────── step-up geometry

const SU_FLOOR = 187; // floor drawn lower so the full stand on the box stays in view
const SU_TOP = 166; // box top
const SU_LEAD = { x: 120, y: SU_TOP - 4 }; // lead ankle on the box
const SU_REAR0 = { x: 54, y: SU_FLOOR - 4 }; // rear ankle on the floor
const SU_REAR1 = { x: 116, y: SU_TOP - 4 }; // rear ankle beside the lead foot at the top
/**
 * The renderer draws a step only down to y = 178, so the strip of box between
 * there and the lowered floor is filled with thick same-colour lines; without
 * it the box would hover above the floor.
 */
const SU_BOX_BASE: Prop[] = [177, 179, 181, 183, 185].map((y) => ({ kind: "mat", a: { x: 107.5, y }, b: { x: 140.5, y } }));

// ───────────────────────────────── rigs

export const RIGS_X_DB_LOWER: Record<string, Rig> = {
  // Dumbbells hang at the sides; hips sit back and down to thighs parallel.
  db_squat: {
    key: "db_squat",
    concentricFirst: false,
    highlight: ["thigh", "hip"],
    angles: [
      { at: "knee", from: "ankle", to: "hip", label: "ברך" },
      { at: "hip", from: "knee", to: "shoulder", label: "ירך" },
    ],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle"],
    pose(p) {
      const f = footPlanted(ANK);
      const b = squatBody(f, lerp(0, 33, p), lerp(0, -93, p), lerp(ANK + 1, MID, p));
      const { neck, head } = headFrom(b.shoulder, b.td, -b.td * 0.5);
      const { elbow, hand } = hangArms(b.shoulder);
      return {
        joints: { ...f, knee: b.knee, hip: b.hip, shoulder: b.shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "dumbbell", a: hand }],
      };
    },
    bar: dumbbellAt,
  },

  // Dumbbells racked on the front of the shoulders, elbows high, torso very upright, deep.
  db_front_squat: {
    key: "db_front_squat",
    concentricFirst: false,
    highlight: ["thigh"],
    angles: [
      { at: "knee", from: "ankle", to: "hip", label: "ברך" },
      { at: "hip", from: "knee", to: "shoulder", label: "ירך" },
    ],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle"],
    pose(p) {
      const f = footPlanted(ANK);
      const b = squatBody(f, lerp(0, 40, p), lerp(0, -103, p), lerp(ANK - 2, MID - 10, p));
      const { neck, head } = headFrom(b.shoulder, b.td, -b.td * 0.4);
      const { elbow, hand } = rackArm(b.shoulder, b.td);
      return {
        joints: { ...f, knee: b.knee, hip: b.hip, shoulder: b.shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "dumbbell", a: hand }],
      };
    },
    bar: dumbbellAt,
  },

  // Wide stance (far foot visible behind), one dumbbell held vertically between the legs.
  db_sumo_squat: {
    key: "db_sumo_squat",
    concentricFirst: false,
    highlight: ["thigh", "hip"],
    angles: [
      { at: "knee", from: "ankle", to: "hip", label: "ברך" },
      { at: "hip", from: "knee", to: "shoulder", label: "ירך" },
    ],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "ankle2", "toe2", "heel2"],
    pose(p) {
      const f = footPlanted(ANK);
      const f2 = footPlanted(ANK - 9);
      const knee = along(f.ankle, lerp(4, 28, p), L.shank);
      const hip = along(knee, lerp(-8, -88, p), L.thigh);
      const knee2 = ik2(f2.ankle, hip, L.shank, L.thigh, 1);
      const td = trunkOver(hip, lerp(ANK - 1, ANK - 8, p)); // the dumbbell drops almost straight down
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -td * 0.6);
      const { elbow, hand } = hangArms(shoulder);
      return {
        joints: { ...f, knee, hip, ankle2: f2.ankle, heel2: f2.heel, toe2: f2.toe, knee2, shoulder, neck, head, elbow, hand },
        props: [FLOOR, ...verticalDumbbell(hand)],
      };
    },
    bar: dumbbellAt,
  },

  // Balanced on one leg: torso tips toward horizontal while the free leg reaches back in line with it.
  single_leg_db_rdl: {
    key: "single_leg_db_rdl",
    concentricFirst: false,
    highlight: ["thigh", "hip", "trunk"],
    angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle"],
    pose(p) {
      const f = footPlanted(104);
      const knee = along(f.ankle, lerp(4, 9, p), L.shank);
      const hip = along(knee, lerp(-3, -30, p), L.thigh);
      const td = lerp(0, 74, p);
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -Math.max(0, td - 20) * 0.5);
      const { elbow, hand } = hangArms(shoulder);
      // Free leg: hovering just behind at the start, then in one line with the torso.
      // Free leg: knee bent with the foot just off the floor behind, then long and in one line with the torso.
      const legDeg = 180 + lerp(6, td, Math.sqrt(p));
      const knee2 = along(hip, legDeg, L.thigh);
      const ankle2 = along(knee2, legDeg + lerp(62, 3, p), L.shank);
      const ff = freeFoot(knee2, ankle2, lerp(30, 5, p));
      return {
        joints: { ...f, knee, hip, knee2, ankle2, toe2: ff.toe, heel2: ff.heel, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "dumbbell", a: hand }],
      };
    },
    bar: dumbbellAt,
  },

  // Lead foot on the box, rear foot on the floor: drive up to stand on the box, rear foot joins.
  db_step_up: {
    key: "db_step_up",
    concentricFirst: true,
    highlight: ["thigh", "hip"],
    angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
    tracked: "hip",
    fixed: ["toe", "heel", "ankle"],
    pose(p) {
      const ankle = SU_LEAD;
      const { heel, toe } = flatFoot(ankle);
      const rise = phase(p, 0, 0.8);
      const hip = lerpPt({ x: 86, y: 118 }, { x: SU_LEAD.x + 1, y: SU_LEAD.y - 81.3 }, rise);
      const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
      // Rear foot pushes off, travels over the box edge and lands beside the lead foot.
      const b = phase(p, 0.12, 0.92);
      const ankle2 = {
        x: lerp(SU_REAR0.x, SU_REAR1.x, b),
        y: lerp(SU_REAR0.y, SU_REAR1.y, b) - 16 * Math.sin(Math.PI * b),
      };
      const knee2 = ik2(ankle2, hip, L.shank, L.thigh, 1);
      const flat2 = flatFoot(ankle2);
      const free2 = freeFoot(knee2, ankle2, 20);
      const w = Math.sin(Math.PI * b);
      const heel2 = lerpPt(flat2.heel, free2.heel, w);
      const toe2 = lerpPt(flat2.toe, free2.toe, w);
      const td = lerp(20, 2, rise);
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -td * 0.5);
      const { elbow, hand } = hangArms(shoulder);
      return {
        joints: { ankle, heel, toe, knee, hip, ankle2, knee2, heel2, toe2, shoulder, neck, head, elbow, hand },
        props: [
          { kind: "floor", a: { x: 0, y: SU_FLOOR } },
          { kind: "step", a: { x: 124, y: SU_TOP } },
          ...SU_BOX_BASE,
          { kind: "dumbbell", a: hand },
        ],
      };
    },
    bar: dumbbellAt,
  },

  // Staggered stance, rear heel up; the body drops straight down until the back knee nears the floor.
  db_split_squat: {
    key: "db_split_squat",
    concentricFirst: false,
    highlight: ["thigh", "hip"],
    angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך קדמית" }],
    tracked: "hip",
    fixed: ["toe", "heel", "ankle", "ankle2", "toe2"],
    pose(p) {
      const front = footPlanted(128);
      const ankle2 = { x: 56, y: GROUND - 16 };
      const toe2 = { x: ankle2.x + 11, y: GROUND };
      const heel2 = { x: ankle2.x - 4, y: ankle2.y - 4 };
      const hip = lerpPt({ x: 100, y: 99 }, { x: 96, y: 128 }, p);
      const knee = ik2(front.ankle, hip, L.shank, L.thigh, 1);
      const knee2 = ik2(ankle2, hip, L.shank, L.thigh, 1);
      const td = lerp(2, 5, p);
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td);
      const { elbow, hand } = hangArms(shoulder);
      return {
        joints: { ...front, knee, hip, ankle2, knee2, toe2, heel2, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "dumbbell", a: hand }],
      };
    },
    bar: dumbbellAt,
  },

  // From the floor: dumbbells beside the feet, hips and knees extend together to stand tall.
  db_deadlift: {
    key: "db_deadlift",
    concentricFirst: true,
    highlight: ["thigh", "hip", "trunk"],
    angles: [
      { at: "hip", from: "knee", to: "shoulder", label: "ירך" },
      { at: "knee", from: "ankle", to: "hip", label: "ברך" },
    ],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle"],
    pose(p) {
      // q = 1 at the floor (hips about knee height, torso ~60°, dumbbells resting by the feet), q = 0 standing tall.
      const q = 1 - p;
      const g = legs(ANK, lerp(0, 30, q), lerp(0, -95, q));
      const td = lerp(0, 60, q);
      const shoulder = along(g.hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -Math.max(0, td - 20) * 0.6);
      // Arms hang long; the dumbbells stay beside the feet / against the legs.
      const reach = Math.sqrt(ARM ** 2 - (MID - 1 - shoulder.x) ** 2);
      const { elbow, hand } = straightArm(shoulder, { x: MID - 1, y: shoulder.y + reach });
      return {
        joints: { ...g, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "dumbbell", a: hand }],
      };
    },
    bar: dumbbellAt,
  },

  // One dumbbell in both hands: hinged with it between the thighs, hips snap through, arms float to chest height.
  db_swing: {
    key: "db_swing",
    concentricFirst: true,
    highlight: ["hip", "thigh"],
    angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle"],
    pose(p) {
      const hips = phase(p, 0, 0.7);
      const g = legs(ANK, lerp(14, 2, hips), lerp(-34, -2, hips));
      const td = lerp(58, -3, hips);
      const shoulder = along(g.hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -Math.max(0, td - 20) * 0.6);
      // The arms trail the hips: from between the thighs to straight out at chest height.
      const armDeg = lerp(212, 92, phase(p, 0.12, 1));
      const elbow = along(shoulder, armDeg, L.upperArm);
      const hand = along(elbow, armDeg, L.forearm);
      return {
        joints: { ...g, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "dumbbell", a: hand }],
      };
    },
    bar: dumbbellAt,
  },

  // Hang → jump the hips through, shrug and pull high, elbows turn under to catch on the shoulders.
  db_hang_clean: {
    key: "db_hang_clean",
    concentricFirst: true,
    highlight: ["hip", "thigh", "shoulder"],
    angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle"],
    pose(p) {
      const ext = phase(p, 0, 0.42); // hip and knee extension
      const catchQ = phase(p, 0.6, 1); // drop under into the quarter squat
      const shank = lerp(lerp(13, 0, ext), 18, catchQ);
      const thigh = lerp(lerp(-30, 0, ext), -24, catchQ);
      const g = legs(ANK, shank, thigh);
      const td = lerp(lerp(38, -2, ext), 6, catchQ);
      const shoulder = along(g.hip, td, L.trunk);
      // Arm path relative to the trunk: hang → high pull (elbows up and back) → under to the rack.
      const pull = phase(p, 0.3, 0.62);
      const turn = phase(p, 0.58, 0.95);
      const hang = 180 - lerp(38, -2, ext); // arms vertical while hinged
      const upper = lerp(lerp(hang, 250, pull), 125, turn);
      const fore = lerp(lerp(hang, 105, pull), -15, turn);
      const elbow = along(shoulder, td + upper, L.upperArm);
      const hand = along(elbow, td + fore, L.forearm);
      const shrug = 2 * Math.sin(Math.PI * phase(p, 0.25, 0.75));
      const { neck, head } = headFrom(add(shoulder, { x: 0, y: -shrug }), td, -Math.max(0, td - 20) * 0.6);
      return {
        joints: { ...g, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "dumbbell", a: hand }],
      };
    },
    bar: dumbbellAt,
  },

  // Heels raised on a low wedge: very upright, knees travel far forward, dumbbells at the sides.
  db_heel_elevated_squat: {
    key: "db_heel_elevated_squat",
    concentricFirst: false,
    highlight: ["thigh"],
    angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
    tracked: "hip",
    fixed: ["toe", "heel", "ankle"],
    pose(p) {
      // Sole sloping down from the heel (on the wedge) to the toes (on the floor).
      const heel = { x: 86, y: GROUND - 7 };
      const toe = { x: heel.x + L.foot - 0.6, y: GROUND };
      const s = mul(sub(toe, heel), 1 / dist(toe, heel));
      const ankle = add(add(heel, mul(s, L.heelBack)), mul({ x: s.y, y: -s.x }, 4));
      const knee = along(ankle, lerp(4, 44, p), L.shank);
      const hip = along(knee, lerp(-4, -104, p), L.thigh);
      const td = trunkOver(hip, lerp(ankle.x, ankle.x + 3, p));
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -td * 0.5);
      const { elbow, hand } = hangArms(shoulder);
      return {
        joints: { ankle, heel, toe, knee, hip, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "step", a: { x: heel.x - 16, y: GROUND - 6 } }, { kind: "dumbbell", a: hand }],
      };
    },
    bar: dumbbellAt,
  },

  // Upper back on the bench, dumbbell across the hips, drive the hips up to a straight line.
  db_hip_thrust: {
    key: "db_hip_thrust",
    concentricFirst: true,
    highlight: ["hip", "thigh"],
    angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
    tracked: "bar",
    fixed: ["shoulder", "toe", "heel", "ankle"],
    pose(p) {
      const shoulderY = GROUND - 46;
      const shoulder = { x: 52, y: shoulderY };
      // Feet placed so the shins are vertical at the top.
      const endDeg = 90;
      const topHip = add(shoulder, mul(dir(endDeg), L.trunk));
      const kneeTopY = GROUND - 4 - L.shank;
      const ankleX = topHip.x + Math.sqrt(L.thigh ** 2 - (kneeTopY - topHip.y) ** 2);
      const f = footPlanted(ankleX);
      const td = lerp(126, endDeg, p);
      const hip = add(shoulder, mul(dir(td), L.trunk));
      const knee = ik2(f.ankle, hip, L.shank, L.thigh, 1);
      const neck = { x: shoulder.x - L.neck, y: shoulder.y - 2 };
      const head = { x: neck.x - L.headR + 1, y: neck.y - lerp(7, 4, p) };
      const load = add(hip, { x: 2, y: -8 });
      const hand = add(load, { x: -3, y: 0 });
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
      return {
        joints: { ...f, knee, hip, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "bench", a: { x: 8, y: shoulderY + 4 }, b: { x: 48, y: shoulderY + 4 } }, { kind: "dumbbell", a: load }],
      };
    },
    bar: dumbbellAt,
  },

  // Heavy dumbbells at the sides, tall and still while the feet take short steps.
  farmer_carry: {
    key: "farmer_carry",
    concentricFirst: true,
    highlight: ["upper_arm", "forearm", "trunk"],
    angles: [{ at: "hip", from: "knee", to: "shoulder", label: "גו זקוף" }],
    tracked: "ankle",
    fixed: [],
    pose(p) {
      const lg = carryLegs(p);
      const shoulder = along(lg.hip, 0, L.trunk);
      const { neck, head } = headFrom(shoulder, 0);
      const { elbow, hand } = straightArm(shoulder, add(shoulder, { x: 1, y: 10 }));
      return {
        joints: { ...lg.joints, hip: lg.hip, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "dumbbell", a: hand }],
      };
    },
  },

  // Dumbbells racked on the shoulders, ribs down, walking with short steps.
  db_front_rack_carry: {
    key: "db_front_rack_carry",
    concentricFirst: true,
    highlight: ["trunk", "shoulder"],
    angles: [{ at: "hip", from: "knee", to: "shoulder", label: "גו זקוף" }],
    tracked: "ankle",
    fixed: [],
    pose(p) {
      const lg = carryLegs(p);
      const td = -1;
      const shoulder = along(lg.hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td);
      const { elbow, hand } = rackArm(shoulder, td);
      return {
        joints: { ...lg.joints, hip: lg.hip, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "dumbbell", a: hand }],
      };
    },
  },
};
