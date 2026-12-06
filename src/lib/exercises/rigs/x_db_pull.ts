/*
 * Schematic animations for the dumbbell pulling group: rows, rear-delt and
 * Y raises, curls, wrist curls, renegade row and the dumbbell high pull.
 * Same conventions as ../rigs.ts (200 × ~180 canvas, y grows downward, the
 * figure faces +x, fixed limb lengths). p = 0 is the start, p = 1 the turnaround.
 */
import { L, GROUND, rad, dir, add, sub, mul, dist, lerp, lerpPt, ik2, along, footPlanted, headFrom, legs, ARM, FLOOR } from "../rig-geometry";
import type { Rig, Prop, Pt, Frame } from "../rig-geometry";

// ───────────────────────────────── local helpers

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** Smoothstep of p over the window [a, b]: 0 before, 1 after. */
function phase(p: number, a: number, b: number) {
  const t = clamp01((p - a) / (b - a));
  return t * t * (3 - 2 * t);
}
const loadOf = (f: Frame) => f.props.find((q) => q.kind === "dumbbell")!.a;
/** Seated legs: feet flat at ankleX, knee solved from the hip. */
function seatedLegs(hip: Pt, ankleX: number) {
  const f = footPlanted(ankleX);
  return { ...f, knee: ik2(f.ankle, hip, L.shank, L.thigh, 1) };
}
/** Legs reaching down and back from a prone hip to the toes on the floor (knees soft). */
function proneLegs(hip: Pt, reach = 80) {
  const ankleY = GROUND - 6;
  const ankle = { x: hip.x - Math.sqrt(reach ** 2 - (ankleY - hip.y) ** 2), y: ankleY };
  const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
  const toe = { x: ankle.x + 15, y: GROUND };
  const heel = { x: ankle.x - 3, y: ankle.y - 5 };
  return { ankle, knee, toe, heel };
}
/**
 * Incline bench pad under the front of a prone trunk. The low end is `a` and the
 * top end `b`, so the renderer's legs sit under the pad and leave the space in
 * front of the top edge free for hanging arms.
 */
function pronePad(hip: Pt, td: number, topFrac: number): Prop {
  const off = mul(dir(td + 90), 7);
  return { kind: "bench", a: add(along(hip, td, -4), off), b: add(along(hip, td, L.trunk * topFrac), off) };
}
/** Angle (trunk from vertical) that puts the shoulder exactly `len` away from `target`. */
function trunkToReach(hip: Pt, target: Pt, len: number, lo: number, hi: number) {
  const f = (td: number) => dist(along(hip, td, L.trunk), target) - len;
  let a = lo;
  let b = hi;
  for (let i = 0; i < 60; i++) {
    const m = (a + b) / 2;
    if (Math.sign(f(m)) === Math.sign(f(a))) a = m;
    else b = m;
  }
  return (a + b) / 2;
}
const angleOf = (v: Pt) => (Math.atan2(v.x, -v.y) * 180) / Math.PI;
/**
 * Rowing arm: from a dead hang under the shoulder to the dumbbell at `top`. The
 * dumbbell travels on a straight line up and slightly back (as it does in a real
 * row) and the elbow is solved behind and above that line, so it bends first and
 * finishes past the line of the back.
 */
function rowArm(shoulder: Pt, t: number, top: Pt, hangDeg = 180) {
  const hang = along(shoulder, hangDeg, ARM - 0.05);
  const hand = lerpPt(hang, top, t);
  const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
  return { elbow, hand };
}
/** Point on the front (belly side) of the trunk: `frac` of the way from hip to shoulder, `out` in front of it. */
const trunkFront = (hip: Pt, td: number, frac: number, out: number) => add(along(hip, td, L.trunk * frac), mul(dir(td + 90), out));
/** Hip-hinge stance used by the bent-over rigs. */
function hinge(ankleX: number, shankDeg: number, thighDeg: number, td: number) {
  const g = legs(ankleX, shankDeg, thighDeg);
  const shoulder = along(g.hip, td, L.trunk);
  return { g, shoulder };
}

// ───────────────────────────────── rigs

export const RIGS_X_DB_PULL: Record<string, Rig> = {
  // Hinged to ~45°, knees soft; both dumbbells rowed from a dead hang to the lower ribs.
  db_bent_over_row: {
    key: "db_bent_over_row",
    concentricFirst: true,
    highlight: ["trunk", "upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const td = 50;
      const { g, shoulder } = hinge(92, 10, -44, td);
      // Elbow drives back past the line of the back; dumbbell ends beside the lower ribs.
      const { elbow, hand } = rowArm(shoulder, phase(p, 0, 1), trunkFront(g.hip, td, 0.4, 4));
      const { neck, head } = headFrom(shoulder, td, -12);
      return { joints: { ...g, shoulder, neck, head, elbow, hand }, props: [FLOOR, { kind: "dumbbell", a: hand }] };
    },
    bar: loadOf,
  },

  // Chest on a ~40° incline pad, toes on the floor behind; dumbbells rowed up beside the pad.
  chest_supported_db_row: {
    key: "chest_supported_db_row",
    concentricFirst: true,
    highlight: ["trunk", "upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const td = 50;
      const hip = { x: 74, y: 110 };
      const shoulder = along(hip, td, L.trunk);
      const lg = proneLegs(hip);
      const { elbow, hand } = rowArm(shoulder, phase(p, 0, 1), trunkFront(hip, td, 0.42, 6), 177);
      const { neck, head } = headFrom(shoulder, td, -6);
      return {
        joints: { ...lg, hip, shoulder, neck, head, elbow, hand },
        props: [FLOOR, pronePad(hip, td, 0.78), { kind: "dumbbell", a: hand }],
      };
    },
    bar: loadOf,
  },

  // Hinged close to horizontal; soft-elbowed arms sweep from the hang up to about torso height.
  db_reverse_fly: {
    key: "db_reverse_fly",
    concentricFirst: true,
    highlight: ["shoulder", "upper_arm"],
    angles: [{ at: "shoulder", from: "hip", to: "elbow", label: "כתף" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const td = 74;
      const { g, shoulder } = hinge(80, 9, -56, td);
      const upper = lerp(178, 102, p);
      const elbow = along(shoulder, upper, L.upperArm);
      const hand = along(elbow, upper - 16, L.forearm); // fixed, soft elbow bend
      const { neck, head } = headFrom(shoulder, td, -8);
      return { joints: { ...g, shoulder, neck, head, elbow, hand }, props: [FLOOR, { kind: "dumbbell", a: hand }] };
    },
  },

  // Replaces the shrug: hinged near horizontal, elbows flared high, dumbbells pulled to the chest line.
  db_rear_delt_row: {
    key: "db_rear_delt_row",
    concentricFirst: true,
    highlight: ["shoulder", "upper_arm", "trunk"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const td = 72;
      const { g, shoulder } = hinge(88, 9, -54, td);
      // Top: elbow high above the back (flared wide), dumbbell level with the chest.
      const { elbow, hand } = rowArm(shoulder, phase(p, 0, 1), along(along(shoulder, 322, L.upperArm), 186, L.forearm), 178);
      const { neck, head } = headFrom(shoulder, td, -8);
      return { joints: { ...g, shoulder, neck, head, elbow, hand }, props: [FLOOR, { kind: "dumbbell", a: hand }] };
    },
    bar: loadOf,
  },

  // Reclined on a ~55° incline bench, arms hanging; upper arm stays vertical while the elbow bends.
  incline_db_curl: {
    key: "incline_db_curl",
    concentricFirst: true,
    highlight: ["upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder", "elbow"],
    pose(p) {
      const td = -34;
      const hip = { x: 112, y: 128 };
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, 10);
      const lg = seatedLegs(hip, hip.x + 46);
      const elbow = along(shoulder, 180, L.upperArm);
      const hand = along(elbow, lerp(178, 40, p), L.forearm);
      const back = mul(dir(td - 90), 7);
      const padTop = add(along(hip, td, L.trunk + 14), back);
      const padLow = add(hip, back);
      return {
        joints: { ...lg, hip, shoulder, neck, head, elbow, hand },
        props: [
          FLOOR,
          { kind: "bench", a: padTop, b: padLow },
          { kind: "bench", a: { x: padLow.x - 2, y: hip.y + 7 }, b: { x: hip.x + 22, y: hip.y + 7 } },
          { kind: "dumbbell", a: hand },
        ],
      };
    },
    bar: loadOf,
  },

  // Seated, leaning forward, the working elbow braced on the inner thigh near the knee.
  concentration_curl: {
    key: "concentration_curl",
    concentricFirst: true,
    highlight: ["upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder", "elbow"],
    pose(p) {
      const hip = { x: 64, y: 134 };
      const lg = seatedLegs(hip, hip.x + 50);
      const elbow = add(lerpPt(hip, lg.knee, 0.8), { x: 0, y: -5 }); // resting on the inner thigh
      const td = trunkToReach(hip, elbow, L.upperArm, 30, 75);
      const shoulder = along(hip, td, L.trunk);
      const toShoulder = sub(shoulder, elbow);
      const backDeg = (Math.atan2(toShoulder.x, -toShoulder.y) * 180) / Math.PI; // elbow → shoulder
      // From a dead hang to the dumbbell up in front of the shoulder.
      const hand = along(elbow, lerp(182, backDeg + 40, p), L.forearm);
      const { neck, head } = headFrom(shoulder, td, 10);
      return {
        joints: { ...lg, hip, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "bench", a: { x: hip.x - 34, y: hip.y + 4 }, b: { x: hip.x + 14, y: hip.y + 4 } }, { kind: "dumbbell", a: hand }],
      };
    },
    bar: loadOf,
  },

  // Seated at a preacher pad that slopes down and forward; upper arm stays on the pad.
  db_preacher_curl: {
    key: "db_preacher_curl",
    concentricFirst: true,
    highlight: ["upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder", "elbow"],
    pose(p) {
      const hip = { x: 58, y: 132 };
      const lg = seatedLegs(hip, hip.x + 40);
      const td = 16;
      const shoulder = along(hip, td, L.trunk);
      const armDeg = 138; // pad angle: upper arm points down and forward
      const elbow = along(shoulder, armDeg, L.upperArm);
      // Nearly straight at the bottom, then up until the forearm is about vertical.
      const hand = along(elbow, lerp(armDeg + 16, 6, p), L.forearm);
      const { neck, head } = headFrom(shoulder, td, 8);
      const under = mul(dir(armDeg + 90), 5); // underside of the upper arm
      const padHi = add(along(shoulder, armDeg, 3), under);
      const padLo = add(along(shoulder, armDeg, L.upperArm + 5), under);
      const col = { x: lg.knee.x + 12, y: padLo.y + 6 };
      return {
        joints: { ...lg, hip, shoulder, neck, head, elbow, hand },
        props: [
          FLOOR,
          { kind: "bench", a: { x: hip.x - 30, y: hip.y + 4 }, b: { x: hip.x + 16, y: hip.y + 4 } },
          { kind: "post", a: padLo, b: col },
          { kind: "post", a: col, b: { x: col.x, y: GROUND } },
          { kind: "mat", a: padHi, b: padLo },
          { kind: "dumbbell", a: hand },
        ],
      };
    },
    bar: loadOf,
  },

  // Chest on an incline pad with the arms hanging vertically past its top edge.
  spider_curl: {
    key: "spider_curl",
    concentricFirst: true,
    highlight: ["upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder", "elbow"],
    pose(p) {
      const td = 46;
      const hip = { x: 70, y: 108 };
      const shoulder = along(hip, td, L.trunk);
      const lg = proneLegs(hip);
      const elbow = along(shoulder, 178, L.upperArm);
      const hand = along(elbow, lerp(180, 36, p), L.forearm);
      const { neck, head } = headFrom(shoulder, td, -4);
      return {
        joints: { ...lg, hip, shoulder, neck, head, elbow, hand },
        props: [FLOOR, pronePad(hip, td, 0.66), { kind: "dumbbell", a: hand }],
      };
    },
    bar: loadOf,
  },

  // Kneeling at a flat bench, forearms on the pad and wrists past its edge: only the wrist moves.
  db_wrist_curl: {
    key: "db_wrist_curl",
    concentricFirst: true,
    highlight: ["forearm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder", "elbow", "hand"],
    pose(p) {
      // Kneeling: shins on the floor behind, thighs upright.
      const knee = { x: 58, y: GROUND - 4 };
      const ankle = { x: knee.x - L.shank, y: GROUND - 4 };
      const heel = { x: ankle.x - 4, y: ankle.y - 6 };
      const toe = { x: ankle.x - 12, y: GROUND };
      const hip = along(knee, 6, L.thigh);
      const padY = 120; // top of the bench pad
      const elbowY = padY - 3;
      const td = 42;
      const shoulder = along(hip, td, L.trunk);
      const elbow = { x: shoulder.x + Math.sqrt(L.upperArm ** 2 - (elbowY - shoulder.y) ** 2), y: elbowY };
      const hand = { x: elbow.x + L.forearm, y: elbowY }; // wrist just past the end of the pad
      // The hand pivots at the wrist: from hanging down (extended) to curled up.
      const grip = along(hand, lerp(168, 42, p), 11);
      const { neck, head } = headFrom(shoulder, td, 6);
      return {
        joints: { toe, heel, ankle, knee, hip, shoulder, neck, head, elbow, hand },
        props: [
          FLOOR,
          { kind: "bench", a: { x: elbow.x - 26, y: padY }, b: { x: hand.x - 4, y: padY } },
          { kind: "limb", a: hand, b: grip },
          { kind: "dumbbell", a: grip },
        ],
      };
    },
    bar: loadOf,
  },

  // High plank on two dumbbells; the near arm rows while the far arm and the toes hold the plank.
  renegade_row: {
    key: "renegade_row",
    concentricFirst: true,
    highlight: ["trunk", "upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const toe = { x: 26, y: GROUND };
      const ankle = { x: toe.x + 3, y: GROUND - 5 };
      const heel = { x: ankle.x - 4, y: ankle.y - 6 };
      const floorHand = { x: 0, y: GROUND - 6 };
      const shoulderY = floorHand.y - (ARM - 0.5);
      const body = L.shank + L.thigh + L.trunk;
      const dx = Math.sqrt(body ** 2 - (ankle.y - shoulderY) ** 2);
      const u = { x: dx / body, y: -(ankle.y - shoulderY) / body };
      const knee = add(ankle, mul(u, L.shank));
      const hip = add(knee, mul(u, L.thigh));
      const shoulder = add(hip, mul(u, L.trunk));
      const td = (Math.atan2(u.x, -u.y) * 180) / Math.PI;
      const plant = { x: shoulder.x, y: floorHand.y };
      const { elbow, hand } = rowArm(shoulder, phase(p, 0, 1), trunkFront(hip, td, 0.42, 5));
      const { neck, head } = headFrom(shoulder, td, 12);
      return {
        joints: { toe, heel, ankle, knee, hip, shoulder, neck, head, elbow, hand },
        props: [
          FLOOR,
          { kind: "dumbbell", a: { x: plant.x + 2, y: GROUND - 5 } },
          { kind: "limb", a: shoulder, b: { x: plant.x + 2, y: GROUND - 6 } },
          { kind: "dumbbell", a: hand },
        ],
      };
    },
    bar: (f) => f.props.filter((q) => q.kind === "dumbbell")[1].a,
  },

  // Prone on an incline bench; straight arms rise from the hang to overhead, in line with the trunk.
  prone_y_raise: {
    key: "prone_y_raise",
    concentricFirst: true,
    highlight: ["shoulder", "upper_arm"],
    angles: [{ at: "shoulder", from: "hip", to: "elbow", label: "כתף" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const td = 50;
      const hip = { x: 64, y: 110 };
      const shoulder = along(hip, td, L.trunk);
      const lg = proneLegs(hip);
      const a = lerp(178, td - 10, p);
      const elbow = along(shoulder, a, L.upperArm);
      const hand = along(elbow, a, L.forearm);
      const { neck, head } = headFrom(shoulder, td, 20); // neutral neck, eyes to the floor
      return {
        joints: { ...lg, hip, shoulder, neck, head, elbow, hand },
        props: [FLOOR, pronePad(hip, td, 0.68), { kind: "dumbbell", a: hand }],
      };
    },
  },

  // Standing; the elbows travel back so the dumbbells slide straight up the front of the body.
  db_drag_curl: {
    key: "db_drag_curl",
    concentricFirst: true,
    highlight: ["upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const g = legs(92, 0, 0);
      const shoulder = along(g.hip, 0, L.trunk);
      const start = along(shoulder, 174, ARM - 0.5); // against the front of the thighs
      const end = { x: shoulder.x + 9, y: shoulder.y + 20 }; // lower chest
      const hand = { x: lerp(start.x, end.x, p), y: lerp(start.y, end.y, p) };
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1); // elbow drifts back
      const { neck, head } = headFrom(shoulder, 0);
      return { joints: { ...g, shoulder, neck, head, elbow, hand }, props: [FLOOR, { kind: "dumbbell", a: hand }] };
    },
    bar: loadOf,
  },

  // Standing curl with an overhand grip; upper arms stay pinned to the sides.
  db_reverse_curl: {
    key: "db_reverse_curl",
    concentricFirst: true,
    highlight: ["forearm", "upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder", "elbow"],
    pose(p) {
      const g = legs(92, 0, 0);
      const shoulder = along(g.hip, 0, L.trunk);
      const elbow = along(shoulder, 178, L.upperArm);
      const hand = along(elbow, lerp(175, 40, p), L.forearm);
      const { neck, head } = headFrom(shoulder, 0);
      return { joints: { ...g, shoulder, neck, head, elbow, hand }, props: [FLOOR, { kind: "dumbbell", a: hand }] };
    },
    bar: loadOf,
  },

  // From the hang position the hips drive tall onto the toes, then the elbows pull the dumbbells high.
  db_high_pull: {
    key: "db_high_pull",
    concentricFirst: true,
    highlight: ["shoulder", "upper_arm", "trunk"],
    angles: [
      { at: "hip", from: "knee", to: "shoulder", label: "ירך" },
      { at: "elbow", from: "shoulder", to: "hand", label: "מרפק" },
    ],
    tracked: "bar",
    fixed: ["toe"],
    pose(p) {
      const legP = phase(p, 0, 0.62);
      const armP = phase(p, 0.38, 1);
      const rise = phase(p, 0.3, 0.7);
      // Foot pivots on the ball of the foot as the heel comes up.
      const toe = { x: 112, y: GROUND };
      // The flat foot (footPlanted) is turned rigidly about the toe, up to ~22°.
      const flat = footPlanted(92);
      const th = rad(lerp(0, 22, rise));
      const turn = (q: Pt) => {
        const v = sub(q, toe);
        return { x: toe.x + v.x * Math.cos(th) - v.y * Math.sin(th), y: toe.y + v.x * Math.sin(th) + v.y * Math.cos(th) };
      };
      const ankle = turn(flat.ankle);
      const heel = turn(flat.heel);
      // Hang: soft knees, hips back, trunk ~40° forward. Top: tall, stacked over the forefoot.
      const g0 = legs(92, 14, -40);
      const hipTop = { x: ankle.x + 2, y: ankle.y - (L.shank + L.thigh - 0.8) };
      const hip0 = g0.hip;
      const hip = { x: lerp(hip0.x, hipTop.x, legP), y: lerp(hip0.y, hipTop.y, legP) };
      const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
      const td = lerp(40, -3, legP);
      const shoulder = along(hip, td, L.trunk);
      // Top: elbows lead, high and out (about shoulder height); dumbbells at chest height.
      const high = add(shoulder, { x: 5, y: 16 });
      const eTop = ik2(shoulder, high, L.upperArm, L.forearm, -1);
      const uTop = angleOf(sub(eTop, shoulder));
      const fTop = angleOf(sub(high, eTop)) + 360;
      const elbow = along(shoulder, lerp(180, uTop, armP), L.upperArm);
      const hand = along(elbow, lerp(180, fTop, armP), L.forearm);
      const { neck, head } = headFrom(shoulder, td, -td * 0.5);
      return { joints: { toe, heel, ankle, knee, hip, shoulder, neck, head, elbow, hand }, props: [FLOOR, { kind: "dumbbell", a: hand }] };
    },
    bar: loadOf,
  },
};
