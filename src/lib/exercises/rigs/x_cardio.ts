/*
 * Schematic animations for the cardio / conditioning expansion: running and
 * sprinting strides, cardio machines (elliptical, stair climber, air bike,
 * SkiErg), rope and plyometric drills done in place, and floor drills
 * (burpee, mountain climber, bear crawl, inchworm). Same conventions as
 * ../rigs.ts: 200 × 190 view, y grows downward, the figure faces +x, limb
 * lengths come from L and never change.
 *
 * The app plays p back and forth (0 → 1 → 0) with a short hold at both ends,
 * so alternating drills (running, high knees, mountain climbers…) go from
 * one side's pose at p = 0 to the mirrored pose at p = 1: played back, the
 * legs simply swap again. Continuous machines (air bike, jump rope) run one
 * full revolution from p = 0 to p = 1, which starts and ends on the same pose.
 * Only the near arm is a figure segment; the far arm, when it matters, is
 * drawn as grey "limb" props behind the body.
 */
import {
  L, GROUND, add, sub, mul, dist, lerp, lerpPt, ik2, along, footPlanted, headFrom, ARM, FLOOR,
  type Rig, type Prop, type Pt,
} from "../rig-geometry";

// ───────────────────────────────── local helpers

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** Smoothstep of p over the window [a, b]: 0 before, 1 after. */
function phase(p: number, a: number, b: number) {
  const t = clamp01((p - a) / (b - a));
  return t * t * (3 - 2 * t);
}
/** 0 → 1 → 0 hump over [0, 1]. */
const bump = (t: number) => Math.sin(Math.PI * clamp01(t));
const unit = (v: Pt) => mul(v, 1 / Math.hypot(v.x, v.y));
const lowest = (...pts: Pt[]) => Math.max(...pts.map((q) => q.y));

/**
 * Foot under an ankle: `shankDeg` is the knee → ankle direction, `pf` the
 * plantar flexion (positive: toes point down, negative: toes pulled up).
 */
function footAt(ankle: Pt, shankDeg: number, pf: number) {
  const td = shankDeg - 90 + pf;
  const base = along(ankle, td + 90, 4);
  return { heel: along(base, td + 180, L.heelBack), toe: along(base, td, L.foot - L.heelBack) };
}

/**
 * A leg hanging from the hip. `a`: thigh angle in front of straight down,
 * `k`: knee flexion, `pf`: plantar flexion of the foot.
 */
function legFK(hip: Pt, a: number, k: number, pf: number) {
  const knee = along(hip, 180 - a, L.thigh);
  const s = 180 - a + k;
  const ankle = along(knee, s, L.shank);
  return { knee, ankle, ...footAt(ankle, s, pf) };
}
type Leg = ReturnType<typeof legFK>;
const shiftLeg = (g: Leg, d: Pt): Leg => ({ knee: add(g.knee, d), ankle: add(g.ankle, d), heel: add(g.heel, d), toe: add(g.toe, d) });

/** Foot standing on its toes, heel lifted `lift` px off the surface. */
function ballFoot(toe: Pt, lift: number) {
  const b = Math.asin(Math.min(0.97, lift / L.foot));
  const u = { x: Math.cos(b), y: Math.sin(b) }; // heel → toe
  const heel = sub(toe, mul(u, L.foot));
  const n = { x: u.y, y: -u.x }; // top of the foot
  return { heel, toe, ankle: add(add(heel, mul(u, L.heelBack)), mul(n, 4)) };
}

/** Arm by angles: `upper` absolute direction of the upper arm, `flex` elbow flexion. */
function armFK(shoulder: Pt, upper: number, flex: number) {
  const elbow = along(shoulder, upper, L.upperArm);
  return { elbow, hand: along(elbow, upper - flex, L.forearm) };
}
/** Arm reaching a hand target (pulled into reach if needed), elbow pointing back / down. */
function armTo(shoulder: Pt, target: Pt, side: 1 | -1 = 1) {
  const d = dist(shoulder, target);
  const hand = d > ARM - 0.6 ? add(shoulder, mul(unit(sub(target, shoulder)), ARM - 0.6)) : target;
  return { elbow: ik2(shoulder, hand, L.upperArm, L.forearm, side), hand };
}
/** The far arm, drawn grey behind the body. */
const farArm = (shoulder: Pt, a: { elbow: Pt; hand: Pt }): Prop[] => [
  { kind: "limb", a: shoulder, b: a.elbow },
  { kind: "limb", a: a.elbow, b: a.hand },
];
/** A smooth curve drawn as a few cable segments (quadratic Bézier a → c → b). */
function curve(a: Pt, c: Pt, b: Pt, n = 8): Prop[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(add(add(mul(a, (1 - t) ** 2), mul(c, 2 * t * (1 - t))), mul(b, t * t)));
  }
  return pts.slice(1).map((q, i) => ({ kind: "cable", a: pts[i], b: q }) as Prop);
}
/** A circle drawn as cable segments (flywheel / fan housings). */
function ring(c: Pt, r: number, n = 14): Prop[] {
  const out: Prop[] = [];
  for (let i = 0; i < n; i++) {
    const a0 = (2 * Math.PI * i) / n, a1 = (2 * Math.PI * (i + 1)) / n;
    out.push({ kind: "cable", a: { x: c.x + r * Math.cos(a0), y: c.y + r * Math.sin(a0) }, b: { x: c.x + r * Math.cos(a1), y: c.y + r * Math.sin(a1) } });
  }
  return out;
}

// ───────────────────────────────── running and sprinting

type Pose3 = [a: number, k: number, pf: number];
interface Gait {
  key: string;
  /** Leg reaching forward just before the foot lands, and the trailing leg at toe-off. */
  front: Pose3; back: Pose3;
  /** Extra knee bend of the support leg under the hip, and the swing leg's heel tuck. */
  stanceBend: number; swingTuck: number;
  lean: number; arm: number; armFlex: number; flight: number;
}

/**
 * One stride: the near leg comes down from the front, takes the body's weight
 * under the hip and pushes off behind, while the far leg tucks its heel and
 * swings through to the front. The airborne (flight) phase is at both ends.
 */
function gaitRig(g: Gait): Rig {
  const HIP_X = 92;
  return {
    key: g.key,
    concentricFirst: true,
    highlight: ["thigh", "shank", "hip"],
    angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
    tracked: "ankle",
    fixed: [],
    pose(p) {
      const e = p;
      const b = bump(e);
      // Support leg: the knee straightens quickly to meet the floor, then
      // yields a little under the hip with the foot flat.
      const aN = lerp(g.front[0], g.back[0], e);
      const kN = lerp(g.front[1], g.back[1], phase(e, 0, 0.5)) + g.stanceBend * b;
      const flatPf = aN - kN; // pf that sets the sole level for this shank
      const pfN = lerp(lerp(g.front[2], g.back[2], e), flatPf, b);
      const nearL = legFK({ x: 0, y: 0 }, aN, kN, pfN);
      const farL = legFK({ x: 0, y: 0 },
        lerp(g.back[0], g.front[0], e), lerp(g.back[1], g.front[1], e) + g.swingTuck * Math.pow(b, 0.8), lerp(g.back[2], g.front[2], e) + 15 * b);
      const lift = g.flight * Math.cos(Math.PI * e) ** 2;
      const hipY = GROUND - lift - lowest(nearL.toe, nearL.heel, farL.toe, farL.heel);
      const hip = { x: HIP_X, y: hipY };
      const near = shiftLeg(nearL, hip), far = shiftLeg(farL, hip);
      const td = g.lean;
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -td * 0.6);
      // Arms swing opposite to the legs: near leg in front → near arm behind.
      const c = Math.cos(Math.PI * e);
      const { elbow, hand } = armFK(shoulder, 180 + g.arm * c, g.armFlex);
      const arm2 = armFK(shoulder, 180 - g.arm * c, g.armFlex);
      return {
        joints: {
          hip, knee: near.knee, ankle: near.ankle, heel: near.heel, toe: near.toe,
          knee2: far.knee, ankle2: far.ankle, heel2: far.heel, toe2: far.toe,
          shoulder, neck, head, elbow, hand,
        },
        props: [FLOOR, ...farArm(shoulder, arm2)],
      };
    },
  };
}

const running = gaitRig({
  key: "running",
  front: [30, 22, -6], back: [-22, 12, 26],
  stanceBend: 22, swingTuck: 80, lean: 7, arm: 32, armFlex: 88, flight: 4,
});

const sprint_intervals = gaitRig({
  key: "sprint_intervals",
  front: [72, 82, -4], back: [-28, 6, 34],
  stanceBend: 20, swingTuck: 95, lean: 15, arm: 52, armFlex: 82, flight: 7,
});

// ───────────────────────────────── in-place alternating drills

interface InPlace {
  key: string;
  /** Thigh angle, knee bend and foot of the working leg at its top. */
  up: Pose3;
  /** Support leg (on the ball of the foot). */
  down: Pose3;
  /** Overlap of the two legs' windows (0.5 = one after the other, smaller = overlapping). */
  win: number;
  hop: number; arm: number; armFlex: number; lean: number;
  highlight: Rig["highlight"];
}

/** Near leg up at p = 0, far leg up at p = 1. */
function inPlaceRig(c: InPlace): Rig {
  const HIP_X = 98;
  const mix = (t: number): Pose3 => [lerp(c.down[0], c.up[0], t), lerp(c.down[1], c.up[1], t), lerp(c.down[2], c.up[2], t)];
  return {
    key: c.key,
    concentricFirst: true,
    highlight: c.highlight,
    angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
    tracked: "knee",
    fixed: [],
    pose(p) {
      const tn = 1 - phase(p, 0, c.win);
      const tf = phase(p, 1 - c.win, 1);
      const nearL = legFK({ x: 0, y: 0 }, ...mix(tn));
      const farL = legFK({ x: 0, y: 0 }, ...mix(tf));
      const lift = c.hop * Math.cos(Math.PI * p) ** 2;
      const hip = { x: HIP_X, y: GROUND - lift - lowest(nearL.toe, nearL.heel, farL.toe, farL.heel) };
      const near = shiftLeg(nearL, hip), far = shiftLeg(farL, hip);
      const td = c.lean;
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -td * 0.5);
      // Opposite arm to the rising knee drives forward.
      const s = Math.cos(Math.PI * p);
      const { elbow, hand } = armFK(shoulder, 180 + c.arm * s, c.armFlex);
      const arm2 = armFK(shoulder, 180 - c.arm * s, c.armFlex);
      return {
        joints: {
          hip, knee: near.knee, ankle: near.ankle, heel: near.heel, toe: near.toe,
          knee2: far.knee, ankle2: far.ankle, heel2: far.heel, toe2: far.toe,
          shoulder, neck, head, elbow, hand,
        },
        props: [FLOOR, ...farArm(shoulder, arm2)],
      };
    },
  };
}

const high_knees = inPlaceRig({
  key: "high_knees", up: [88, 88, 8], down: [0, 6, 28], win: 0.62, hop: 3, arm: 36, armFlex: 85, lean: 1,
  highlight: ["thigh", "hip"],
});

const butt_kicks: Rig = {
  ...inPlaceRig({
    key: "butt_kicks", up: [8, 142, 42], down: [0, 6, 26], win: 0.6, hop: 3, arm: 26, armFlex: 90, lean: 3,
    highlight: ["thigh", "shank"],
  }),
  angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
  tracked: "ankle",
};

const a_skip = inPlaceRig({
  key: "a_skip", up: [90, 90, -8], down: [0, 10, 18], win: 0.58, hop: 4, arm: 48, armFlex: 88, lean: -1,
  highlight: ["thigh", "hip"],
});

// ───────────────────────────────── jumping jacks

/*
 * Drawn from the FRONT (the one non-side view in this group): a jumping jack
 * happens in the frontal plane, so seen side-on the legs and arms would hide
 * behind the body. Near limbs are the figure's right side (toward +x), the far
 * arm is drawn as grey limb props. Hop in the middle, land with the feet wide
 * while the arms sweep out and up into the X shape.
 */
const JJ_X = 100;
const JJ_LEG = L.shank + L.thigh - 0.05; // legs long and straight

const jumping_jacks: Rig = {
  key: "jumping_jacks",
  concentricFirst: true,
  highlight: ["shoulder", "upper_arm", "thigh"],
  angles: [{ at: "shoulder", from: "hip", to: "elbow", label: "כתף" }],
  tracked: "hand",
  fixed: [],
  pose(p) {
    const e = phase(p, 0.08, 0.92);
    const lift = 7 * bump(p);
    const spread = lerp(5, 25, e);
    const ankleY = GROUND - 4 - lift;
    const hip = { x: JJ_X, y: ankleY - Math.sqrt(JJ_LEG ** 2 - spread ** 2) };
    const ankle = { x: JJ_X + spread, y: ankleY };
    const ankle2 = { x: JJ_X - spread, y: ankleY };
    const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
    const knee2 = ik2(ankle2, hip, L.shank, L.thigh, 1);
    // Feet seen from the front: short, toes turned slightly out.
    const heel = { x: ankle.x, y: ankleY + 4 }, toe = { x: ankle.x + 7, y: ankleY + 4 };
    const heel2 = { x: ankle2.x, y: ankleY + 4 }, toe2 = { x: ankle2.x - 7, y: ankleY + 4 };
    const shoulder = { x: JJ_X, y: hip.y - L.trunk };
    const { neck, head } = headFrom(shoulder, 0);
    const upper = lerp(166, 50, e);
    const flex = lerp(4, 8, e);
    const { elbow, hand } = armFK(shoulder, upper, flex);
    const elbow2 = along(shoulder, -upper, L.upperArm);
    const hand2 = along(elbow2, -(upper - flex), L.forearm);
    return {
      joints: { hip, knee, ankle, heel, toe, knee2, ankle2, heel2, toe2, shoulder, neck, head, elbow, hand },
      props: [FLOOR, ...farArm(shoulder, { elbow: elbow2, hand: hand2 })],
    };
  },
};

// ───────────────────────────────── jump rope

const jump_rope: Rig = {
  key: "jump_rope",
  concentricFirst: true,
  highlight: ["shank", "forearm"],
  angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
  tracked: "hand",
  fixed: [],
  pose(p) {
    // One full turn of the rope: overhead → in front → under the feet → behind.
    const phi = 2 * Math.PI * p;
    const lift = 6 * ((1 - Math.cos(phi)) / 2) ** 2;
    const land = 1 - lift / 6;
    const nearL = legFK({ x: 0, y: 0 }, 5 + 6 * land, 10 + 14 * land, 22 - 8 * land);
    const farL = legFK({ x: 0, y: 0 }, 3 + 6 * land, 8 + 14 * land, 22 - 8 * land);
    const hip = { x: 98, y: GROUND - lift - lowest(nearL.toe, nearL.heel, farL.toe, farL.heel) };
    const near = shiftLeg(nearL, hip), far = shiftLeg(shiftLeg(farL, { x: 3, y: 0 }), hip);
    const td = 2;
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, -2);
    // Elbows by the sides, hands a little in front at hip height; the wrists turn the rope.
    const rest = armFK(shoulder, 176, 36).hand;
    const { elbow, hand } = armTo(shoulder, add(rest, { x: 2.5 * Math.sin(phi), y: -2.5 * Math.cos(phi) }));
    // The rope's loop sweeps an ellipse around the body in the sagittal plane.
    const E = { x: hip.x + 2, y: 90.5 };
    const B = { x: E.x + 64 * Math.sin(phi), y: E.y - 87.5 * Math.cos(phi) };
    // The rope bows outward from the centre of its circle, trailing the turn.
    const tangent = unit({ x: 64 * Math.cos(phi), y: 87.5 * Math.sin(phi) });
    const mid = lerpPt(hand, B, 0.5);
    const ctrl = add(add(E, mul(sub(mid, E), 1.45)), mul(tangent, -10));
    return {
      joints: {
        hip, knee: near.knee, ankle: near.ankle, heel: near.heel, toe: near.toe,
        knee2: far.knee, ankle2: far.ankle, heel2: far.heel, toe2: far.toe,
        shoulder, neck, head, elbow, hand,
      },
      props: [FLOOR, ...curve(hand, ctrl, B)],
    };
  },
};

// ───────────────────────────────── shadow boxing

const SB_LEAD_ANKLE = 122; // far (lead) foot in front
const SB_REAR_TOE: Pt = { x: 92, y: GROUND };

const shadow_boxing: Rig = {
  key: "shadow_boxing",
  concentricFirst: true,
  highlight: ["shoulder", "upper_arm", "forearm", "trunk"],
  angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
  tracked: "hand",
  fixed: ["ankle2", "heel2", "toe2", "toe"],
  pose(p) {
    // Rear-hand cross: the rear heel turns up, the hips and shoulder drive
    // forward and the arm shoots straight out at shoulder height.
    const e = phase(p, 0, 1);
    const rear = ballFoot(SB_REAR_TOE, lerp(5, 12, e));
    const lead = footPlanted(SB_LEAD_ANKLE);
    const hip = { x: lerp(97, 102, e), y: 97 + 1.5 * Math.sin(Math.PI * p) };
    const knee = ik2(rear.ankle, hip, L.shank, L.thigh, 1);
    const knee2 = ik2(lead.ankle, hip, L.shank, L.thigh, 1);
    const td = lerp(6, 16, e);
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, -td * 0.7);
    // Guard: fist by the chin, elbow tucked. Punch: full extension, fist at shoulder height.
    const upper = lerp(156, 84, e);
    const { elbow, hand } = armFK(shoulder, upper, lerp(146, 0, phase(p, 0.1, 1)));
    const lead2 = armFK(shoulder, 150, 128);
    return {
      joints: {
        hip, knee, ankle: rear.ankle, heel: rear.heel, toe: rear.toe,
        knee2, ankle2: lead.ankle, heel2: lead.heel, toe2: lead.toe,
        shoulder, neck, head, elbow, hand,
      },
      props: [FLOOR, ...farArm(shoulder, lead2)],
    };
  },
};

// ───────────────────────────────── elliptical trainer

const EL_C: Pt = { x: 104, y: 156 }; // centre of the foot path
const EL_RX = 26, EL_RY = 9;
const EL_PIVOT: Pt = { x: 150, y: 150 }; // lower pivot of the moving handles
const EL_HANDLE = 84;
const EL_HIP: Pt = { x: 104, y: 80 };

function elFoot(theta: number) {
  // Point of the foot path; the foot rests flat on its plate.
  const plate = { x: EL_C.x + EL_RX * Math.cos(theta), y: EL_C.y + EL_RY * Math.sin(theta) };
  const ankle = { x: plate.x - 4, y: plate.y - 4 };
  return { plate, ankle, heel: { x: ankle.x - L.heelBack, y: plate.y }, toe: { x: ankle.x + L.foot - L.heelBack, y: plate.y } };
}
const elHandle = (theta: number) => along(EL_PIVOT, -16 - 10 * Math.cos(theta), EL_HANDLE);

const elliptical: Rig = {
  key: "elliptical",
  concentricFirst: true,
  highlight: ["thigh", "hip"],
  angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
  tracked: "ankle",
  fixed: [],
  pose(p) {
    // Near foot: front → bottom → back of the ellipse (the pushing half); the
    // far foot goes round the top. The handles swing opposite to the feet.
    const theta = Math.PI * p;
    const near = elFoot(theta), far = elFoot(theta + Math.PI);
    const hip = { x: EL_HIP.x, y: EL_HIP.y + 1.5 * Math.sin(theta) };
    const knee = ik2(near.ankle, hip, L.shank, L.thigh, 1);
    const knee2 = ik2(far.ankle, hip, L.shank, L.thigh, 1);
    const td = 5;
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, -4);
    const h1 = elHandle(theta), h2 = elHandle(theta + Math.PI);
    const grip = (h: Pt) => lerpPt(h, EL_PIVOT, 4 / EL_HANDLE);
    const { elbow, hand } = armTo(shoulder, grip(h1));
    const arm2 = armTo(shoulder, grip(h2));
    const plate = (f: ReturnType<typeof elFoot>): Prop => ({ kind: "cable", a: { x: f.heel.x - 2, y: f.plate.y + 1 }, b: { x: f.toe.x + 2, y: f.plate.y + 1 } });
    // The pedal arm links the plate to the bottom of its handle.
    const link = (f: ReturnType<typeof elFoot>): Prop => ({ kind: "cable", a: { x: f.toe.x, y: f.plate.y + 1 }, b: EL_PIVOT });
    return {
      joints: {
        hip, knee, ankle: near.ankle, heel: near.heel, toe: near.toe,
        knee2, ankle2: far.ankle, heel2: far.heel, toe2: far.toe,
        shoulder, neck, head, elbow, hand,
      },
      props: [
        FLOOR,
        { kind: "bench", a: { x: 46, y: 170 }, b: { x: 176, y: 170 } },
        { kind: "post", a: { x: 168, y: 92 }, b: { x: 168, y: 170 } },
        { kind: "post", a: EL_PIVOT, b: h2 },
        ...farArm(shoulder, arm2),
        plate(far), link(far), plate(near), link(near),
        { kind: "post", a: EL_PIVOT, b: h1 },
      ],
    };
  },
};

// ───────────────────────────────── stair climber (step mill)

const ST_HIGH: Pt = { x: 112, y: 142 }; // top of the step under the near foot at p = 0 (ankle x)
const ST_PITCH: Pt = { x: -28, y: 20 }; // the staircase turns down and back by one step per stride
const ST_HIP: Pt = { x: 95, y: 80 };
const ST_RAIL = (x: number): Pt => ({ x, y: 70 - (x - 40) * 0.11 });
const ST_HAND = ST_RAIL(128);

function stairFoot(ankleX: number, top: number) {
  const f = footPlanted(ankleX, top);
  return f;
}

const stair_climber: Rig = {
  key: "stair_climber",
  concentricFirst: true,
  highlight: ["thigh", "hip"],
  angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
  tracked: "ankle",
  fixed: ["hand"],
  pose(p) {
    // Near foot rides its step down while the leg presses straight; the far
    // foot lifts the knee high and steps onto the next step up.
    const o = mul(ST_PITCH, p);
    const nearTop = add(ST_HIGH, o);
    const near = stairFoot(nearTop.x, nearTop.y);
    const lowTop = add(ST_HIGH, ST_PITCH);
    // Swing: straight up off the low step (knee high), then forward onto the
    // step that is coming down to meet it, which it then rides.
    const LAND = 0.8;
    const t = phase(p, 0, LAND);
    const landTop = add(ST_HIGH, mul(ST_PITCH, LAND - 1));
    const ctrl = { x: lowTop.x + 4, y: 100 };
    const swing = add(add(mul(lowTop, (1 - t) ** 2), mul(ctrl, 2 * t * (1 - t))), mul(landTop, t * t));
    const farTop = p < LAND ? swing : add(ST_HIGH, mul(ST_PITCH, p - 1));
    const flat = footPlanted(farTop.x, farTop.y);
    // Toes hang a little while the foot is in the air, level again on landing.
    const tip = 14 * bump(t);
    const far = { ...flat, heel: add(flat.heel, { x: 1, y: -tip * 0.4 }), toe: add(flat.toe, { x: -2, y: tip * 0.5 }) };
    const hip = { x: ST_HIP.x, y: ST_HIP.y + 1.5 * bump(p) };
    const knee = ik2(near.ankle, hip, L.shank, L.thigh, 1);
    const knee2 = ik2(far.ankle, hip, L.shank, L.thigh, 1);
    const td = 8;
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, -6);
    const { elbow, hand } = armTo(shoulder, ST_HAND);
    const steps: Prop[] = [];
    // Always the same four steps (the app interpolates props by index); the
    // lowest one sinks into the floor (zero height) as the staircase turns.
    for (let k = -2; k <= 1; k++) {
      const top = add(add(ST_HIGH, mul(ST_PITCH, k)), o);
      steps.push({ kind: "step", a: { x: top.x + 12, y: Math.min(top.y, GROUND) } });
    }
    return {
      joints: {
        hip, knee, ankle: near.ankle, heel: near.heel, toe: near.toe,
        knee2, ankle2: far.ankle, heel2: far.heel, toe2: far.toe,
        shoulder, neck, head, elbow, hand,
      },
      props: [
        FLOOR,
        ...steps,
        { kind: "post", a: ST_RAIL(40), b: ST_RAIL(176) },
        { kind: "post", a: ST_RAIL(176), b: { x: 176, y: GROUND } },
      ],
    };
  },
};

// ───────────────────────────────── air bike

const AB_HIP: Pt = { x: 70, y: 96 };
const AB_CRANK: Pt = { x: 108, y: 152 };
const AB_R = 16;
const AB_PIVOT: Pt = { x: 124, y: 144 };
const AB_HANDLE = 72;
const AB_FAN: Pt = { x: 160, y: 128 };

function abFoot(theta: number) {
  const pedal = add(AB_CRANK, mul({ x: Math.cos(theta), y: Math.sin(theta) }, AB_R));
  const ankle = add(pedal, { x: -8, y: -6 });
  return { pedal, ankle, heel: add(ankle, { x: -6, y: 3 }), toe: add(pedal, { x: 9, y: 1 }) };
}
/** Handle top: forward when that side's pedal is at the back. */
const abHandle = (theta: number) => along(AB_PIVOT, -6 - 11 * Math.cos(theta), AB_HANDLE);

const assault_bike: Rig = {
  key: "assault_bike",
  concentricFirst: true,
  highlight: ["thigh", "upper_arm", "shoulder"],
  angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
  tracked: "ankle",
  fixed: ["hip", "shoulder"],
  pose(p) {
    // One crank revolution; the arms push and pull the linked handles.
    const theta = -Math.PI / 2 + 2 * Math.PI * p;
    const near = abFoot(theta), far = abFoot(theta + Math.PI);
    const hip = AB_HIP;
    const knee = ik2(near.ankle, hip, L.shank, L.thigh, 1);
    const knee2 = ik2(far.ankle, hip, L.shank, L.thigh, 1);
    const td = 14;
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, -10);
    const h1 = abHandle(theta), h2 = abHandle(theta + Math.PI);
    const { elbow, hand } = armTo(shoulder, h1);
    const arm2 = armTo(shoulder, h2);
    return {
      joints: {
        hip, knee, ankle: near.ankle, heel: near.heel, toe: near.toe,
        knee2, ankle2: far.ankle, heel2: far.heel, toe2: far.toe,
        shoulder, neck, head, elbow, hand,
      },
      props: [
        FLOOR,
        { kind: "bench", a: { x: hip.x - 20, y: hip.y + 6 }, b: { x: hip.x + 4, y: hip.y + 6 } },
        { kind: "cable", a: { x: hip.x - 2, y: hip.y + 10 }, b: AB_CRANK },
        { kind: "cable", a: AB_CRANK, b: AB_FAN },
        { kind: "cable", a: { x: 40, y: 174 }, b: { x: 184, y: 174 } },
        { kind: "cable", a: { x: 66, y: 120 }, b: { x: 52, y: 174 } },
        { kind: "cable", a: AB_FAN, b: { x: 172, y: 174 } },
        ...ring(AB_FAN, 22),
        { kind: "post", a: AB_PIVOT, b: h2 },
        ...farArm(shoulder, arm2),
        { kind: "cable", a: AB_CRANK, b: far.pedal },
        { kind: "cable", a: AB_CRANK, b: near.pedal },
        { kind: "post", a: AB_PIVOT, b: h1 },
      ],
    };
  },
};

// ───────────────────────────────── SkiErg

const SK_ANKLE = 96;
const SK_PULLEY: Pt = { x: 168, y: 14 };

const ski_erg: Rig = {
  key: "ski_erg",
  concentricFirst: true,
  highlight: ["upper_arm", "trunk", "shoulder"],
  angles: [{ at: "shoulder", from: "hip", to: "elbow", label: "כתף" }],
  tracked: "hand",
  fixed: ["ankle", "heel", "toe"],
  pose(p) {
    // Arms start the pull, then the hips hinge and the knees soften; the
    // handles finish past the hips. The recovery reverses back to tall.
    const arms = phase(p, 0, 0.8);
    const body = phase(p, 0.15, 1);
    const f = footPlanted(SK_ANKLE);
    const knee = along(f.ankle, lerp(2, 24, body), L.shank);
    const hip = along(knee, lerp(-2, -30, body), L.thigh);
    const td = lerp(0, 52, body);
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, -td * 0.55);
    const { elbow, hand } = armFK(shoulder, lerp(62, 196, arms), lerp(10, 6, arms) + 10 * bump(arms));
    return {
      joints: { ankle: f.ankle, heel: f.heel, toe: f.toe, knee, hip, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        { kind: "post", a: { x: 176, y: 6 }, b: { x: 176, y: GROUND } },
        { kind: "cable", a: SK_PULLEY, b: hand },
      ],
    };
  },
};

// ───────────────────────────────── floor drills: plank geometry

/** Body (ankle → shoulder) length with straight legs and trunk. */
const BODY = L.shank + L.thigh + L.trunk;
/** Ankle above a toe planted on the floor, foot tipped up by `deg` (0 = flat). */
function toeAnkle(toe: Pt, deg: number) {
  const b = (deg * Math.PI) / 180;
  const u = { x: Math.cos(b), y: Math.sin(b) };
  const n = { x: u.y, y: -u.x };
  const heel = sub(toe, mul(u, L.foot));
  return { heel, ankle: add(add(heel, mul(u, L.heelBack)), mul(n, 4)) };
}
/** A straight body from `ankle` at angle `deg` (from straight up, toward +x). */
function bodyLine(ankle: Pt, deg: number, kneeFlex = 0) {
  const knee = along(ankle, deg, L.shank);
  const hip = along(knee, deg - kneeFlex, L.thigh);
  const shoulder = along(hip, deg, L.trunk);
  return { knee, hip, shoulder };
}
/** Angle of a straight body from the ankle that puts the shoulder at height y. */
const bodyDegFor = (ankle: Pt, shoulderY: number) => (Math.acos((ankle.y - shoulderY) / BODY) * 180) / Math.PI;

// ───────────────────────────────── mountain climber

const MC_TOE: Pt = { x: 26, y: GROUND };
const MC_FOOT = 62; // foot tipped up onto the toes
const MC_ANK = toeAnkle(MC_TOE, MC_FOOT);
const MC_DEG = bodyDegFor(MC_ANK.ankle, GROUND - 2 - (ARM - 0.8));
const MC_LINE = bodyLine(MC_ANK.ankle, MC_DEG);
const MC_HAND: Pt = { x: MC_LINE.shoulder.x, y: GROUND - 2 };

const mountain_climber: Rig = {
  key: "mountain_climber",
  concentricFirst: true,
  highlight: ["thigh", "hip", "trunk"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "knee",
  fixed: ["shoulder", "hand"],
  pose(p) {
    // Near knee driven under the chest at p = 0, far knee at p = 1. The legs
    // switch with a quick hop; the hips lift a touch as the knees pass under
    // the body, then settle back level with the shoulders.
    const e = phase(p, 0, 1);
    const shoulder = MC_LINE.shoulder;
    const td = MC_DEG + 5 * bump(e);
    const hip = along(shoulder, td + 180, L.trunk);
    // Tucked: toes tap the floor under the hips with the knee drawn up toward
    // the chest; the foot keeps its tipped-up angle and travels in an arc.
    const tuckToe = { x: MC_LINE.hip.x - 4, y: GROUND };
    const legAt = (t: number) => {
      // t = 0 tucked, 1 extended
      if (t > 0.999) return { knee: ik2(MC_ANK.ankle, hip, L.shank, L.thigh, 1), ankle: MC_ANK.ankle, heel: MC_ANK.heel, toe: MC_TOE };
      const toe = add(lerpPt(tuckToe, MC_TOE, t), { x: 0, y: -24 * bump(t) });
      const { ankle, heel } = toeAnkle(toe, MC_FOOT);
      const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
      return { knee, ankle, heel, toe };
    };
    const near = legAt(e), far = legAt(1 - e);
    const { neck, head } = headFrom(shoulder, td, -16);
    const { elbow, hand } = armTo(shoulder, MC_HAND);
    return {
      joints: {
        hip, knee: near.knee, ankle: near.ankle, heel: near.heel, toe: near.toe,
        knee2: far.knee, ankle2: far.ankle, heel2: far.heel, toe2: far.toe,
        shoulder, neck, head, elbow, hand,
      },
      props: [FLOOR],
    };
  },
};

// ───────────────────────────────── bear crawl

const BC_STRIDE = 12; // body travel per step
const BC_SH: Pt = { x: 120, y: GROUND - 2 - 56.2 };
const BC_HIP_Y = 121;

const bear_crawl: Rig = {
  key: "bear_crawl",
  concentricFirst: true,
  highlight: ["shoulder", "upper_arm", "trunk", "thigh"],
  angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
  tracked: "ankle",
  fixed: ["hand", "ankle2", "heel2", "toe2"],
  pose(p) {
    // Knees hover just off the floor, back flat. Near hand and far foot stay
    // planted while the body creeps forward and the near foot with the far
    // hand steps ahead; played back, the same pair steps back again.
    const e = phase(p, 0, 1);
    const dx = lerp(-BC_STRIDE / 2, BC_STRIDE / 2, e);
    const shoulder = { x: BC_SH.x + dx, y: BC_SH.y + 0.3 * bump(p) };
    const hip = { x: shoulder.x - Math.sqrt(L.trunk ** 2 - (BC_HIP_Y - shoulder.y) ** 2), y: BC_HIP_Y };
    const td = (Math.atan2(shoulder.x - hip.x, -(shoulder.y - hip.y)) * 180) / Math.PI;
    const { neck, head } = headFrom(shoulder, td, -30);
    // Planted: near hand under the shoulder at p = 0 (+6 ahead), far foot likewise.
    const hand = { x: BC_SH.x, y: GROUND - 2 };
    const { elbow } = armTo(shoulder, hand);
    const footBase = { x: BC_SH.x - 82, y: GROUND };
    const farToe = { x: footBase.x + BC_STRIDE / 2 + 4, y: GROUND };
    const far = toeAnkle(farToe, 58);
    const nearToe = { x: footBase.x - BC_STRIDE / 2 - 4 + 2 * BC_STRIDE * e, y: GROUND - 7 * bump(p) };
    const near = toeAnkle(nearToe, 58);
    const knee = ik2(near.ankle, hip, L.shank, L.thigh, 1);
    const knee2 = ik2(far.ankle, hip, L.shank, L.thigh, 1);
    // Far hand swings forward with the near foot.
    const farHand = { x: BC_SH.x - 6 - BC_STRIDE / 2 + 2 * BC_STRIDE * e, y: GROUND - 2 - 7 * bump(p) };
    return {
      joints: {
        hip, knee, ankle: near.ankle, heel: near.heel, toe: nearToe,
        knee2, ankle2: far.ankle, heel2: far.heel, toe2: farToe,
        shoulder, neck, head, elbow, hand,
      },
      props: [FLOOR, ...farArm(shoulder, armTo(shoulder, farHand))],
    };
  },
};

// ───────────────────────────────── burpee

const BP_STAND = 104; // ankle x while standing / squatting
const BP_HAND: Pt = { x: 132, y: GROUND - 2 };
const BP_FOOT = 62;
const BP_TOE: Pt = { x: 22, y: GROUND };
const BP_ANK = toeAnkle(BP_TOE, BP_FOOT);
const BP_DEG = bodyDegFor(BP_ANK.ankle, 123);
const BP_PLANK = bodyLine(BP_ANK.ankle, BP_DEG);
const BP_LOW_DEG = bodyDegFor(BP_ANK.ankle, 150);
// Deep squat with the hands down in front of the feet.
const BP_SQ_SHANK = 40, BP_SQ_THIGH = -95, BP_SQ_TRUNK = 70;

const burpee: Rig = {
  key: "burpee",
  concentricFirst: false,
  highlight: ["thigh", "trunk", "upper_arm", "shoulder"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "hip",
  fixed: [],
  pose(p) {
    const jump = 6 * bump(p / 0.12);
    const down = phase(p, 0.08, 0.27); // stand → squat, hands to the floor
    const back = phase(p, 0.29, 0.48); // feet jump back to a plank
    const chest = phase(p, 0.56, 1); // chest lowers to the floor
    let ankle: Pt, heel: Pt, toe: Pt, knee: Pt, hip: Pt, shoulder: Pt, td: number;
    let elbow: Pt, hand: Pt;
    if (back <= 0) {
      const f = footPlanted(BP_STAND);
      const fl = { ankle: add(f.ankle, { x: 0, y: -jump }), heel: add(f.heel, { x: 0, y: -jump }), toe: add(f.toe, { x: 0, y: -jump }) };
      ankle = fl.ankle; heel = fl.heel; toe = fl.toe;
      knee = along(ankle, lerp(2, BP_SQ_SHANK, down), L.shank);
      hip = along(knee, lerp(-2, BP_SQ_THIGH, down), L.thigh);
      td = lerp(0, BP_SQ_TRUNK, down);
      shoulder = along(hip, td, L.trunk);
      // Arms come down from the overhead reach and plant in front of the feet.
      const fk = armFK(shoulder, lerp(60, 150, phase(p, 0.06, 0.2)), lerp(0, 8, down));
      const tgt = lerpPt(fk.hand, BP_HAND, phase(p, 0.15, 0.27));
      ({ elbow, hand } = armTo(shoulder, tgt));
    } else if (chest <= 0) {
      // Hands planted; the feet jump back in an arc while the hips swing up and over.
      const f0 = footPlanted(BP_STAND);
      const knee0 = along(f0.ankle, BP_SQ_SHANK, L.shank);
      const hip0 = along(knee0, BP_SQ_THIGH, L.thigh);
      const sh0 = along(hip0, BP_SQ_TRUNK, L.trunk);
      const footDeg = lerp(0, BP_FOOT, back);
      const toeP = add(lerpPt(f0.toe, BP_TOE, back), { x: 0, y: -12 * bump(back) });
      const a = toeAnkle(toeP, footDeg);
      ankle = a.ankle; heel = a.heel; toe = toeP;
      const hipT = add(lerpPt(hip0, BP_PLANK.hip, back), { x: 0, y: -10 * bump(back) });
      const shT = lerpPt(sh0, BP_PLANK.shoulder, back);
      const d = dist(ankle, hipT);
      hip = d > BODY - L.trunk - 0.4 ? add(ankle, mul(unit(sub(hipT, ankle)), BODY - L.trunk - 0.4)) : hipT;
      shoulder = add(hip, mul(unit(sub(shT, hip)), L.trunk));
      td = (Math.atan2(shoulder.x - hip.x, -(shoulder.y - hip.y)) * 180) / Math.PI;
      knee = ik2(ankle, hip, L.shank, L.thigh, 1);
      ({ elbow, hand } = armTo(shoulder, BP_HAND));
    } else {
      // Body stays straight and pivots about the ankle while the elbows bend.
      ankle = BP_ANK.ankle; heel = BP_ANK.heel; toe = BP_TOE;
      td = lerp(BP_DEG, BP_LOW_DEG, chest);
      ({ knee, hip, shoulder } = bodyLine(ankle, td));
      ({ elbow, hand } = armTo(shoulder, BP_HAND));
    }
    const { neck, head } = headFrom(shoulder, td, -Math.max(0, td - 10) * 0.35);
    return {
      joints: { ankle, heel, toe, knee, hip, shoulder, neck, head, elbow, hand },
      props: [FLOOR],
    };
  },
};

// ───────────────────────────────── inchworm

const IW_TOE: Pt = { x: 46, y: GROUND };
const IW_FOOT_END = 62;
const IW_PLANK = bodyDegFor(toeAnkle(IW_TOE, IW_FOOT_END).ankle, GROUND - 2 - (ARM - 0.8));
/** Hand windows of the walk-out (fractions of the walk), alternating hands. */
const IW_NEAR: [number, number][] = [[0, 0.125], [0.25, 0.375], [0.5, 0.625], [0.75, 0.875]];
const IW_FAR: [number, number][] = [[0.125, 0.25], [0.375, 0.5], [0.625, 0.75], [0.875, 1]];

/** Body during the fold (f: 0 → 1) and the walk-out (u: 0 → 1). */
function iwBody(f: number, u: number) {
  const footDeg = lerp(0, IW_FOOT_END, phase(u, 0.35, 1));
  const { ankle, heel } = toeAnkle(IW_TOE, footDeg);
  const legDeg = u > 0 ? lerp(-6, IW_PLANK, u) : lerp(0, -6, f);
  const kneeFlex = u > 0 ? lerp(12, 0, u) : lerp(0, 12, f);
  const trunk = u > 0 ? lerp(154, IW_PLANK, u) : lerp(0, 154, f);
  const knee = along(ankle, legDeg + kneeFlex, L.shank);
  const hip = along(knee, legDeg - kneeFlex * 0.4, L.thigh);
  const shoulder = along(hip, trunk, L.trunk);
  return { ankle, heel, knee, hip, shoulder, trunk };
}
/** Where a straight arm from this shoulder meets the floor. */
const iwReach = (sh: Pt): Pt => ({ x: sh.x + Math.sqrt(Math.max(0, (ARM - 0.8) ** 2 - (GROUND - 2 - sh.y) ** 2)), y: GROUND - 2 });

const inchworm: Rig = {
  key: "inchworm",
  concentricFirst: false,
  highlight: ["thigh", "trunk", "shoulder"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "hip",
  fixed: ["toe"],
  pose(p) {
    // Fold forward with nearly straight legs until the hands reach the floor,
    // then walk the hands out one at a time to a high plank. The toes stay
    // put; the heels peel up near the end.
    const fold = phase(p, 0, 0.3);
    const w = clamp01((p - 0.3) / 0.7);
    const uOf = (ww: number) => phase(ww, 0, 0.9);
    const body = iwBody(fold, uOf(w));
    const { ankle, heel, knee, hip, shoulder, trunk } = body;
    const toe = IW_TOE;
    const { neck, head } = headFrom(shoulder, trunk, trunk > 90 ? -(trunk - 90) * 0.6 : 0);
    // The hands keep a nearly straight arm to the floor and step forward in
    // turn: each lifts briefly during its window while the body creeps after it.
    const handAt = (wins: [number, number][]) => {
      const base = iwReach(shoulder);
      for (const [a, b] of wins) {
        if (w >= a && w <= b) {
          const t = (w - a) / (b - a);
          return add(base, { x: 2 * bump(t), y: -7 * bump(t) });
        }
      }
      return base;
    };
    let elbow: Pt, hand: Pt, farHand: Pt;
    if (w <= 0) {
      const hang = armFK(shoulder, lerp(180, 162, fold), 6).hand;
      const tgt = lerpPt(hang, iwReach(shoulder), phase(p, 0.12, 0.3));
      ({ elbow, hand } = armTo(shoulder, tgt));
      farHand = add(tgt, { x: -2, y: 0 });
    } else {
      ({ elbow, hand } = armTo(shoulder, handAt(IW_NEAR)));
      farHand = handAt(IW_FAR);
    }
    return {
      joints: { ankle, heel, toe, knee, hip, shoulder, neck, head, elbow, hand },
      props: [FLOOR, ...farArm(shoulder, armTo(shoulder, farHand))],
    };
  },
};

export const RIGS_X_CARDIO: Record<string, Rig> = {
  running,
  sprint_intervals,
  elliptical,
  stair_climber,
  jump_rope,
  jumping_jacks,
  high_knees,
  butt_kicks,
  burpee,
  mountain_climber,
  bear_crawl,
  assault_bike,
  ski_erg,
  shadow_boxing,
  a_skip,
  inchworm,
};
