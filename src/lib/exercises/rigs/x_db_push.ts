/*
 * Schematic animations for dumbbell pressing and shoulder/triceps exercises
 * (library expansion, group "db_push"). Same conventions as ../rigs.ts:
 * 200 × 190 view, y grows downward, the figure faces +x, fixed limb lengths,
 * pose(p) with p = 0 the start and p = 1 the turnaround (the app ping-pongs p).
 *
 * Arms are posed by absolute angles (dir(): 0 = straight up, 90 = toward +x).
 * Movements that happen across the body (flyes, upright row, Arnold rotation)
 * are drawn as their projection onto a believable side-view arc, as the
 * existing cable_fly and lateral_raise rigs do.
 */
import { L, GROUND, dir, add, mul, lerp, ik2, along, footPlanted, headFrom, legs, ARM, FLOOR } from "../rig-geometry";
import type { Rig, Prop, Pt, Frame } from "../rig-geometry";

// ───────────────────────────────── local helpers

const ANK = 92;

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
/** Eased progress of p through the window [a, b]. */
const phase = (p: number, a: number, b: number) => {
  const t = clamp01((p - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Elbow and hand from absolute upper-arm and forearm angles. */
function armAt(shoulder: Pt, upperDeg: number, foreDeg: number) {
  const elbow = along(shoulder, upperDeg, L.upperArm);
  const hand = along(elbow, foreDeg, L.forearm);
  return { elbow, hand };
}
/** Point on the quadratic curve a → c with control point m. */
const quad = (a: Pt, m: Pt, c: Pt, t: number): Pt => ({
  x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * m.x + t * t * c.x,
  y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * m.y + t * t * c.y,
});
const loadOf = (f: Frame) => f.props.find((p) => p.kind === "dumbbell")!.a;

/** Seated legs: feet flat on the floor in front of the hip, knee solved by IK. */
function seatedLegs(hip: Pt, ankleX: number) {
  const f = footPlanted(ankleX);
  const knee = ik2(f.ankle, hip, L.shank, L.thigh, 1);
  return { ...f, knee };
}

/**
 * Lying face up on a flat bench, head toward -x, feet planted on the floor.
 * Returns the fixed body joints and the bench prop.
 */
function supineOnBench(shoulderX: number, benchFrom: number, benchTo: number) {
  const benchY = 128;
  const shoulder = { x: shoulderX, y: benchY - 6 };
  const hip = { x: shoulder.x + L.trunk, y: shoulder.y + 2 };
  const f = footPlanted(hip.x + 40);
  const knee = ik2(f.ankle, hip, L.shank, L.thigh, 1);
  const { neck, head } = headFrom(shoulder, -88);
  const bench: Prop = { kind: "bench", a: { x: benchFrom, y: benchY }, b: { x: benchTo, y: benchY } };
  return { body: { ...f, knee, hip, shoulder, neck, head }, shoulder, bench };
}

/** Standing upright with the feet under the hips. */
function standing(td: number) {
  const g = legs(ANK, 0, 0);
  const shoulder = along(g.hip, td, L.trunk);
  const { neck, head } = headFrom(shoulder, td);
  return { body: { ...g, shoulder, neck, head }, shoulder };
}

/** Upright bench seat with a back rest (as in db_shoulder_press). */
function seatedUpright(hip: Pt, td: number) {
  const shoulder = along(hip, td, L.trunk);
  const { neck, head } = headFrom(shoulder, td);
  const legsJ = seatedLegs(hip, hip.x + 46);
  const seatY = hip.y + 6;
  const props: Prop[] = [
    FLOOR,
    { kind: "bench", a: { x: hip.x - 16, y: seatY }, b: { x: hip.x + 22, y: seatY } },
    { kind: "mat", a: { x: hip.x - 8, y: seatY - 2 }, b: { x: hip.x - 11, y: seatY - 62 } },
  ];
  return { body: { ...legsJ, hip, shoulder, neck, head }, shoulder, props };
}

// Incline bench (same geometry as incline_db_press): back ~30° above horizontal.
const INC_TD = -60;
const INC_HIP: Pt = { x: 104, y: 130 };
function inclineBench() {
  const hip = INC_HIP;
  const shoulder = along(hip, INC_TD, L.trunk);
  const { neck, head } = headFrom(shoulder, INC_TD, 8);
  const legsJ = seatedLegs(hip, hip.x + 46);
  const back = mul(dir(INC_TD - 90), 7);
  const padTop = add(along(hip, INC_TD, L.trunk + 16), back);
  const padLow = add(hip, back);
  const props: Prop[] = [
    FLOOR,
    { kind: "bench", a: padTop, b: padLow },
    { kind: "bench", a: { x: padLow.x - 2, y: hip.y + 7 }, b: { x: hip.x + 22, y: hip.y + 7 } },
  ];
  return { body: { ...legsJ, hip, shoulder, neck, head }, shoulder, props };
}

// Decline bench: head end ~17° lower than the hips, knees hooked over the high end.
const DEC_TD = -107; // hip → shoulder points down toward -x
const DEC_HIP: Pt = { x: 116, y: 106 };
function declineBench() {
  const hip = DEC_HIP;
  const shoulder = along(hip, DEC_TD, L.trunk);
  const { neck, head } = headFrom(shoulder, DEC_TD, 6);
  // Thighs rise from the bench, knees bent over the leg pad, shins hooked behind the roller.
  const knee = along(hip, 58, L.thigh);
  const ankle = along(knee, 172, L.shank);
  const toe = along(ankle, 118, 14);
  const heel = along(ankle, -62, 5);
  const back = mul(dir(DEC_TD - 90), 7);
  const headEnd = add(along(shoulder, DEC_TD, 24), back);
  const hipEnd = add(along(hip, DEC_TD + 180, 12), back);
  const roller = along(ankle, 100, 7);
  const props: Prop[] = [
    FLOOR,
    { kind: "bench", a: headEnd, b: hipEnd },
    { kind: "mat", a: add(hip, { x: 4, y: 7 }), b: add(knee, { x: 0, y: 8 }) }, // knee pad under the thighs
    { kind: "post", a: { x: roller.x + 2, y: GROUND }, b: { x: roller.x + 2, y: roller.y } },
    { kind: "mat", a: add(roller, { x: -3, y: -1 }), b: add(roller, { x: 7, y: -1 }) }, // ankle roller
  ];
  return { body: { hip, shoulder, neck, head, knee, ankle, toe, heel }, shoulder, props };
}

// Kneeling support on a flat bench (same set-up as the one-arm row).
const KB_BENCH_Y = 144;
const KB_KNEE2: Pt = { x: 66, y: KB_BENCH_Y - 4 };
const KB_HIP: Pt = { x: KB_KNEE2.x, y: KB_KNEE2.y - L.thigh };
const KB_TRUNK = 78; // back close to parallel with the floor
const KB_SHOULDER = along(KB_HIP, KB_TRUNK, L.trunk);

/** Floor-lying set-up shared by the floor press: knees bent, feet flat. */
function supineOnFloor(shoulderX: number) {
  const shoulder = { x: shoulderX, y: GROUND - 7 };
  const hip = { x: shoulder.x + L.trunk, y: shoulder.y };
  const f = footPlanted(hip.x + 44);
  const knee = ik2(f.ankle, hip, L.shank, L.thigh, 1);
  const { neck, head } = headFrom(shoulder, -86);
  return { body: { ...f, knee, hip, shoulder, neck, head }, shoulder };
}

/** Rack (dumbbells at the shoulders) to overhead lockout, by arm angles. */
function pressArm(shoulder: Pt, t: number) {
  return armAt(shoulder, lerp(124, 3, t), lerp(-10, 2, t));
}

// ───────────────────────────────── rigs

const ELBOW = { at: "elbow", from: "shoulder", to: "hand", label: "מרפק" } as const;
const SHOULDER = { at: "shoulder", from: "hip", to: "elbow", label: "כתף" } as const;

export const RIGS_X_DB_PUSH: Record<string, Rig> = {
  // Flat bench: dumbbells from straight arms over the chest down to chest level, elbows ~45°.
  db_bench_press: {
    key: "db_bench_press",
    concentricFirst: false,
    highlight: ["trunk", "upper_arm", "shoulder"],
    angles: [ELBOW],
    tracked: "bar",
    fixed: ["shoulder", "hip", "ankle", "toe", "heel", "knee"],
    pose(p) {
      const s = supineOnBench(62, 34, 132);
      const { elbow, hand } = armAt(s.shoulder, lerp(4, 107, p), lerp(-4, -3, p));
      return { joints: { ...s.body, elbow, hand }, props: [FLOOR, s.bench, { kind: "dumbbell", a: hand }] };
    },
    bar: loadOf,
  },

  // Flat bench fly: soft, almost constant elbow; the arm opens in a wide arc until the
  // dumbbell is level with the chest and the elbow sits just below the bench line.
  db_fly: {
    key: "db_fly",
    concentricFirst: false,
    highlight: ["trunk", "shoulder", "upper_arm"],
    angles: [SHOULDER],
    tracked: "bar",
    fixed: ["shoulder", "hip", "ankle", "toe", "heel", "knee"],
    pose(p) {
      const s = supineOnBench(62, 34, 132);
      // Seen from the side, the opening arm points toward the viewer: the dumbbell sinks
      // on a wide arc to chest height while the elbow drops below the bench line.
      const hand = quad(along(s.shoulder, -2, ARM - 1.5), add(s.shoulder, { x: 30, y: -44 }), add(s.shoulder, { x: 21, y: -7 }), p);
      const elbow = ik2(s.shoulder, hand, L.upperArm, L.forearm, 1); // elbow out toward the feet, then below the bench line
      return { joints: { ...s.body, elbow, hand }, props: [FLOOR, s.bench, { kind: "dumbbell", a: hand }] };
    },
    bar: loadOf,
  },

  // Incline fly: from over the upper chest out to shoulder level, elbows soft.
  incline_db_fly: {
    key: "incline_db_fly",
    concentricFirst: false,
    highlight: ["trunk", "shoulder", "upper_arm"],
    angles: [SHOULDER],
    tracked: "bar",
    fixed: ["shoulder", "hip", "ankle", "toe", "heel", "knee"],
    pose(p) {
      const s = inclineBench();
      const hand = quad(along(s.shoulder, -4, ARM - 1.5), add(s.shoulder, { x: 32, y: -42 }), add(s.shoulder, { x: 21, y: -5 }), p);
      const elbow = ik2(s.shoulder, hand, L.upperArm, L.forearm, 1); // elbow out toward the feet, then below the bench line
      return { joints: { ...s.body, elbow, hand }, props: [...s.props, { kind: "dumbbell", a: hand }] };
    },
    bar: loadOf,
  },

  // Decline bench, head lower than the hips: press from the lower chest straight up.
  decline_db_press: {
    key: "decline_db_press",
    concentricFirst: false,
    highlight: ["trunk", "upper_arm", "shoulder"],
    angles: [ELBOW],
    tracked: "bar",
    fixed: ["shoulder", "hip", "knee", "ankle", "toe", "heel"],
    pose(p) {
      const s = declineBench();
      const { elbow, hand } = armAt(s.shoulder, lerp(8, 97, p), lerp(2, -3, p));
      return { joints: { ...s.body, elbow, hand }, props: [...s.props, { kind: "dumbbell", a: hand }] };
    },
    bar: loadOf,
  },

  // One dumbbell in both hands: arcs from over the chest back past the head until the
  // upper arms line up with the trunk and the weight dips just below the bench line.
  db_pullover: {
    key: "db_pullover",
    concentricFirst: false,
    highlight: ["trunk", "upper_arm", "shoulder"],
    angles: [SHOULDER],
    tracked: "bar",
    fixed: ["shoulder", "hip", "ankle", "toe", "heel", "knee"],
    pose(p) {
      const s = supineOnBench(68, 42, 138);
      const { elbow, hand } = armAt(s.shoulder, lerp(10, -86, p), lerp(-8, -106, p));
      return { joints: { ...s.body, elbow, hand }, props: [FLOOR, s.bench, { kind: "dumbbell", a: hand }] };
    },
    bar: loadOf,
  },

  // Seated: dumbbells in front of the chin with the elbows in front, elbows swing out
  // to the sides while the palms rotate, then the press continues to lockout.
  arnold_press: {
    key: "arnold_press",
    concentricFirst: true,
    highlight: ["shoulder", "upper_arm"],
    angles: [ELBOW],
    tracked: "bar",
    fixed: ["hip", "shoulder", "ankle", "toe", "heel", "knee"],
    pose(p) {
      const s = seatedUpright({ x: 82, y: 134 }, -3);
      const a = phase(p, 0, 0.32); // elbows open out to the sides
      const b = phase(p, 0.22, 1); // press overhead
      const upper = lerp(lerp(138, 116, a), 3, b);
      const fore = lerp(lerp(-14, -12, a), 2, b);
      const { elbow, hand } = armAt(s.shoulder, upper, fore);
      return { joints: { ...s.body, elbow, hand }, props: [...s.props, { kind: "dumbbell", a: hand }] };
    },
    bar: loadOf,
  },

  // Standing: straight arms rise forward to shoulder height.
  db_front_raise: {
    key: "db_front_raise",
    concentricFirst: true,
    highlight: ["shoulder", "upper_arm"],
    angles: [SHOULDER],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const s = standing(2);
      const upper = lerp(172, 88, p);
      const { elbow, hand } = armAt(s.shoulder, upper, upper - 6);
      return { joints: { ...s.body, elbow, hand }, props: [FLOOR, { kind: "dumbbell", a: hand }] };
    },
  },

  // Standing: dumbbells travel straight up close to the body; elbows lead to shoulder height.
  db_upright_row: {
    key: "db_upright_row",
    concentricFirst: true,
    highlight: ["shoulder", "upper_arm"],
    angles: [ELBOW],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const s = standing(1);
      const low = along(s.shoulder, 174, ARM - 0.5);
      const top = add(s.shoulder, { x: 10, y: 15 });
      const t = phase(p, 0, 1);
      const hand = { x: lerp(low.x, top.x, t), y: lerp(low.y, top.y, t) };
      const elbow = ik2(s.shoulder, hand, L.upperArm, L.forearm, -1); // elbow up and out
      return { joints: { ...s.body, elbow, hand }, props: [FLOOR, { kind: "dumbbell", a: hand }] };
    },
    bar: loadOf,
  },

  // Lying: upper arms stay near vertical, only the elbows bend to bring the dumbbells beside the head.
  db_skull_crusher: {
    key: "db_skull_crusher",
    concentricFirst: false,
    highlight: ["upper_arm"],
    angles: [ELBOW],
    tracked: "bar",
    fixed: ["shoulder", "hip", "ankle", "toe", "heel", "knee"],
    pose(p) {
      const s = supineOnBench(62, 34, 132);
      const { elbow, hand } = armAt(s.shoulder, lerp(-2, -12, p), lerp(-2, -146, p));
      return { joints: { ...s.body, elbow, hand }, props: [FLOOR, s.bench, { kind: "dumbbell", a: hand }] };
    },
    bar: loadOf,
  },

  // Knee and far hand on the bench, upper arm pinned along the torso; forearm swings back to straight.
  db_kickback: {
    key: "db_kickback",
    concentricFirst: true,
    highlight: ["upper_arm"],
    angles: [ELBOW],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder", "knee2", "ankle2", "elbow"],
    pose(p) {
      const knee2 = KB_KNEE2;
      const ankle2 = { x: knee2.x - L.shank, y: knee2.y };
      const toe2 = { x: ankle2.x - 14, y: KB_BENCH_Y - 1 };
      const heel2 = { x: ankle2.x + 1, y: ankle2.y - 6 };
      const f = footPlanted(90);
      const knee = ik2(f.ankle, KB_HIP, L.shank, L.thigh, 1);
      const shoulder = KB_SHOULDER;
      const { neck, head } = headFrom(shoulder, KB_TRUNK, 8);
      const upper = KB_TRUNK + 180 - 20; // along the torso, a little below its line
      const { elbow, hand } = armAt(shoulder, upper, lerp(upper - 92, upper - 4, phase(p, 0, 1)));
      const support = { x: shoulder.x + 14, y: KB_BENCH_Y - 2 };
      return {
        joints: { ...f, knee, hip: KB_HIP, knee2, ankle2, toe2, heel2, shoulder, neck, head, elbow, hand },
        props: [
          FLOOR,
          { kind: "bench", a: { x: 14, y: KB_BENCH_Y }, b: { x: shoulder.x + 26, y: KB_BENCH_Y } },
          { kind: "limb", a: shoulder, b: support },
          { kind: "dumbbell", a: hand },
        ],
      };
    },
  },

  // Dumbbells squeezed together over the chest, lowered to mid-chest with the elbows tucked.
  db_crush_press: {
    key: "db_crush_press",
    concentricFirst: false,
    highlight: ["upper_arm", "trunk"],
    angles: [ELBOW],
    tracked: "bar",
    fixed: ["shoulder", "hip", "ankle", "toe", "heel", "knee"],
    pose(p) {
      const s = supineOnBench(62, 34, 132);
      const { elbow, hand } = armAt(s.shoulder, lerp(8, 118, p), lerp(-2, -12, p));
      return { joints: { ...s.body, elbow, hand }, props: [FLOOR, s.bench, { kind: "dumbbell", a: hand }] };
    },
    bar: loadOf,
  },

  // On the floor, knees bent: lowered until the upper arm rests on the floor, then pressed.
  db_floor_press: {
    key: "db_floor_press",
    concentricFirst: false,
    highlight: ["trunk", "upper_arm", "shoulder"],
    angles: [ELBOW],
    tracked: "bar",
    fixed: ["shoulder", "hip", "ankle", "toe", "heel", "knee"],
    pose(p) {
      const s = supineOnFloor(50);
      const { elbow, hand } = armAt(s.shoulder, lerp(4, 95, p), lerp(-3, -4, p));
      return {
        joints: { ...s.body, elbow, hand },
        props: [FLOOR, { kind: "mat", a: { x: 22, y: GROUND - 2 }, b: { x: 160, y: GROUND - 2 } }, { kind: "dumbbell", a: hand }],
      };
    },
    bar: loadOf,
  },

  // Half-kneeling (near knee down, far foot forward, as in hip_flexor_stretch): the
  // dumbbell in the near hand, on the side of the down knee, pressed from the shoulder
  // to lockout with the torso tall and the glute of the down leg squeezed.
  half_kneeling_db_press: {
    key: "half_kneeling_db_press",
    concentricFirst: true,
    highlight: ["shoulder", "upper_arm", "trunk"],
    angles: [ELBOW],
    tracked: "bar",
    fixed: ["hip", "shoulder", "knee", "ankle", "toe", "heel", "knee2", "ankle2", "toe2", "heel2"],
    pose(p) {
      const knee = { x: 66, y: GROUND - 5 };
      const hip = { x: knee.x, y: knee.y - L.thigh };
      const ankle = { x: knee.x - L.shank, y: knee.y };
      const toe = { x: ankle.x - 4, y: GROUND };
      const heel = { x: ankle.x + 2, y: ankle.y - 6 };
      const f2 = footPlanted(hip.x + 42);
      const knee2 = ik2(f2.ankle, hip, L.shank, L.thigh, 1);
      const td = 0;
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td);
      const { elbow, hand } = pressArm(shoulder, phase(p, 0, 1));
      return {
        joints: { ankle, toe, heel, knee, hip, ankle2: f2.ankle, toe2: f2.toe, heel2: f2.heel, knee2, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "mat", a: { x: 14, y: GROUND - 2 }, b: { x: 150, y: GROUND - 2 } }, { kind: "dumbbell", a: hand }],
      };
    },
    bar: loadOf,
  },

  // Sitting on the floor, legs straight, torso upright with no back support: strict press.
  db_z_press: {
    key: "db_z_press",
    concentricFirst: true,
    highlight: ["shoulder", "upper_arm", "trunk"],
    angles: [ELBOW],
    tracked: "bar",
    fixed: ["hip", "shoulder", "knee", "ankle", "toe", "heel"],
    pose(p) {
      const hip = { x: 54, y: GROUND - 8 };
      const knee = { x: hip.x + Math.sqrt(L.thigh ** 2 - 2 ** 2), y: hip.y - 2 }; // soft, relaxed knees
      const ankle = { x: knee.x + Math.sqrt(L.shank ** 2 - 2 ** 2), y: hip.y };
      const toe = { x: ankle.x + 4, y: ankle.y - 13 };
      const heel = { x: ankle.x - 1, y: ankle.y + 4 };
      const td = 0;
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td);
      const { elbow, hand } = pressArm(shoulder, phase(p, 0, 1));
      return {
        joints: { hip, knee, ankle, toe, heel, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "mat", a: { x: 22, y: GROUND - 2 }, b: { x: 160, y: GROUND - 2 } }, { kind: "dumbbell", a: hand }],
      };
    },
    bar: loadOf,
  },
};
