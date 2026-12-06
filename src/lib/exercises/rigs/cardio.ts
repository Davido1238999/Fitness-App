/*
 * Schematic animations for cardio machines and mobility drills:
 * incline treadmill walk, stationary bike, rowing machine, half-kneeling
 * hip flexor stretch, open-book thoracic rotation and supine hamstring
 * stretch. Same conventions as ../rigs.ts (200 × ~180 canvas, y grows
 * downward, the figure faces +x, fixed limb lengths).
 *
 * The app plays p back and forth (0 → 1 → 0), so cyclic motions are laid
 * out to look right in both directions where possible (the rower's
 * legs → body → arms order reverses naturally on the recovery).
 */
import { L, GROUND, dir, add, sub, mul, dist, lerp, lerpPt, ik2, along, headFrom, ARM, FLOOR } from "../rig-geometry";
import type { Rig, Prop, Pt } from "../rig-geometry";

// ───────────────────────────────── local helpers (shared ones come from ../rig-geometry)

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** Smoothstep of p over the window [a, b]: 0 before, 1 after. */
function phase(p: number, a: number, b: number) {
  const t = clamp01((p - a) / (b - a));
  return t * t * (3 - 2 * t);
}
const unit = (v: Pt) => mul(v, 1 / Math.hypot(v.x, v.y));

// ───────────────────────────────── incline treadmill walk

const TM_INCLINE = 7; // degrees of belt incline (front higher)
const TM_X0 = 30; // rear end of the deck
const TM_X1 = 168; // front end of the deck
const TM_Y0 = 170; // belt height at the rear end
const TM_TAN = Math.tan((TM_INCLINE * Math.PI) / 180);
const beltY = (x: number) => TM_Y0 - (x - TM_X0) * TM_TAN;
const TM_HIP_X = 96;
const TM_STRIDE = 19;

/**
 * Foot on the belt. s runs from -1 (far behind the hip) to +1 (far in front).
 * Behind the hip the heel peels off and the foot pivots on the toes; in front
 * the toes lift a little for the heel strike. Position-based, so the pose is
 * the same whichever way p is played.
 */
function treadmillFoot(s: number) {
  const ax = TM_HIP_X + TM_STRIDE * s;
  const incl = TM_INCLINE;
  const flatAnkle = { x: ax, y: beltY(ax) - 4 };
  const sole = (deg: number) => ({ x: Math.cos((deg * Math.PI) / 180), y: -Math.sin((deg * Math.PI) / 180) });
  const up = (deg: number) => ({ x: -Math.sin((deg * Math.PI) / 180), y: -Math.cos((deg * Math.PI) / 180) });
  const flatSole = sole(incl);
  const flatHeel = add(flatAnkle, add(mul(flatSole, -L.heelBack), mul(up(incl), -4)));
  const flatToe = add(flatHeel, mul(flatSole, L.foot));
  const heelRaise = clamp01((-0.35 - s) / 0.65) * 32; // toe-off
  const toeLift = clamp01((s - 0.55) / 0.45) * 12; // heel strike
  if (heelRaise > 0) {
    const d = incl - heelRaise;
    const heel = sub(flatToe, mul(sole(d), L.foot));
    const ankle = add(heel, add(mul(sole(d), L.heelBack), mul(up(d), 4)));
    return { ankle, heel, toe: flatToe };
  }
  if (toeLift > 0) {
    const d = incl + toeLift;
    const ankle = add(flatHeel, add(mul(sole(d), L.heelBack), mul(up(d), 4)));
    return { ankle, heel: flatHeel, toe: add(flatHeel, mul(sole(d), L.foot)) };
  }
  return { ankle: flatAnkle, heel: flatHeel, toe: flatToe };
}

const treadmill_walk: Rig = {
  key: "treadmill_walk",
  concentricFirst: true,
  highlight: ["shank", "hip"],
  angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
  tracked: "ankle",
  fixed: [],
  pose(p) {
    // One step: the near leg goes from heel strike in front to toe-off behind
    // while the far leg swings through. Played back, the legs swap roles.
    const s1 = Math.cos(Math.PI * p);
    const near = treadmillFoot(s1);
    const far = treadmillFoot(-s1);
    // The hip rides highest at mid-stance, lowest at double support.
    // Height is capped so both legs reach their feet with a nearly straight knee.
    const reachY = (a: Pt) => a.y - Math.sqrt((L.shank + L.thigh - 1.5) ** 2 - (a.x - TM_HIP_X) ** 2);
    const hip = { x: TM_HIP_X, y: Math.max(reachY(near.ankle), reachY(far.ankle), beltY(TM_HIP_X) - 4 - 80.5) };
    const knee = ik2(near.ankle, hip, L.shank, L.thigh, 1);
    const knee2 = ik2(far.ankle, hip, L.shank, L.thigh, 1);
    const td = 6; // slight lean into the incline, upright, hands off the rails
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, -4);
    // The near arm swings opposite to the near leg.
    const upper = 180 + 26 * s1;
    const elbow = along(shoulder, upper, L.upperArm);
    const hand = along(elbow, upper - 38, L.forearm);
    const consoleTop = { x: TM_X1 - 6, y: 84 };
    return {
      joints: {
        ankle: near.ankle, heel: near.heel, toe: near.toe, knee, hip,
        ankle2: far.ankle, heel2: far.heel, toe2: far.toe, knee2,
        shoulder, neck, head, elbow, hand,
      },
      props: [
        FLOOR,
        // Deck (inclined belt on legs), upright to the console, side handrail.
        { kind: "bench", a: { x: TM_X0, y: beltY(TM_X0) }, b: { x: TM_X1, y: beltY(TM_X1) } },
        { kind: "cable", a: { x: TM_X1 - 4, y: beltY(TM_X1 - 4) }, b: consoleTop },
        { kind: "cable", a: consoleTop, b: { x: TM_X1 - 46, y: 100 } },
      ],
    };
  },
};

// ───────────────────────────────── stationary bike

const BK_HIP: Pt = { x: 76, y: 94 };
const BK_CRANK: Pt = { x: 114, y: 154 };
const BK_R = 17;
const BK_BAR: Pt = { x: 140, y: 72 };

function bikeFoot(theta: number) {
  const pedal = add(BK_CRANK, mul({ x: Math.cos(theta), y: Math.sin(theta) }, BK_R));
  // Ball of the foot on the pedal, foot roughly level with a slight toe-down.
  const ankle = add(pedal, { x: -8, y: -6 });
  return { pedal, ankle, heel: add(ankle, { x: -6, y: 3 }), toe: add(pedal, { x: 9, y: 1 }) };
}

const bike: Rig = {
  key: "bike",
  concentricFirst: true,
  highlight: ["thigh"],
  angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
  tracked: "ankle",
  fixed: ["hip", "shoulder", "hand"],
  pose(p) {
    // One full crank revolution, clockwise on screen (forward pedalling).
    const theta = -Math.PI / 2 + 2 * Math.PI * p;
    const near = bikeFoot(theta);
    const far = bikeFoot(theta + Math.PI);
    const hip = BK_HIP;
    const knee = ik2(near.ankle, hip, L.shank, L.thigh, 1);
    const knee2 = ik2(far.ankle, hip, L.shank, L.thigh, 1);
    const td = 36;
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, -22);
    const hand = BK_BAR;
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
    const stem = { x: BK_BAR.x - 4, y: BK_BAR.y + 8 };
    return {
      joints: {
        ankle: near.ankle, heel: near.heel, toe: near.toe, knee, hip,
        ankle2: far.ankle, heel2: far.heel, toe2: far.toe, knee2,
        shoulder, neck, head, elbow, hand,
      },
      props: [
        FLOOR,
        // Saddle on its post, frame tube to the crank, stem to the handlebar, crank arms.
        // The sit bones rest on the back of the saddle, so the thigh clears its nose.
        { kind: "bench", a: { x: hip.x - 20, y: hip.y + 6 }, b: { x: hip.x + 4, y: hip.y + 6 } },
        { kind: "cable", a: { x: hip.x + 2, y: hip.y + 10 }, b: BK_CRANK },
        { kind: "cable", a: BK_CRANK, b: stem },
        { kind: "cable", a: stem, b: BK_BAR },
        { kind: "cable", a: BK_CRANK, b: near.pedal },
        { kind: "cable", a: BK_CRANK, b: far.pedal },
      ],
    };
  },
};

// ───────────────────────────────── rowing machine

const RW_RAIL_Y = 156;
const RW_HIP_Y = RW_RAIL_Y - 6;
const RW_ANKLE: Pt = { x: 128, y: 156 };
const RW_FLY: Pt = { x: 176, y: 132 }; // flywheel housing top / chain exit
const RW_CATCH_HIP_X = RW_ANKLE.x - 36;
const RW_FINISH_HIP_X = RW_ANKLE.x - 80.3;
const RW_LEAN_CATCH = 26;
const RW_LEAN_FINISH = -22;

/** Lower-rib contact point for the handle at the finish. */
function ribs(hip: Pt, td: number) {
  return add(along(hip, td, L.trunk * 0.58), mul(dir(td + 90), 7));
}
const RW_FINISH_HIP = { x: RW_FINISH_HIP_X, y: RW_HIP_Y };
const RW_HANDLE_Y = ribs(RW_FINISH_HIP, RW_LEAN_FINISH).y;

const rower: Rig = {
  key: "rower",
  concentricFirst: true,
  highlight: ["thigh", "trunk", "upper_arm"],
  angles: [
    { at: "knee", from: "ankle", to: "hip", label: "ברך" },
    { at: "hip", from: "knee", to: "shoulder", label: "ירך" },
  ],
  tracked: "hand",
  fixed: ["ankle", "heel", "toe"],
  pose(p) {
    // Drive: legs, then body swing, then arms. The recovery reverses the order.
    const legs = phase(p, 0, 0.55);
    const body = phase(p, 0.3, 0.75);
    const arms = phase(p, 0.6, 1);
    const hip = { x: lerp(RW_CATCH_HIP_X, RW_FINISH_HIP_X, legs), y: RW_HIP_Y };
    const ankle = RW_ANKLE;
    const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
    // Feet strapped to the angled foot stretcher.
    const heel = add(ankle, { x: -3, y: 5 });
    const toe = add(heel, mul(dir(48), L.foot));
    const td = lerp(RW_LEAN_CATCH, RW_LEAN_FINISH, body);
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, -td * 0.6);
    // Straight arms keep the handle on a level path until the arms bend in.
    const reach = ARM - 0.8;
    const dy = RW_HANDLE_Y - shoulder.y;
    const straight = { x: shoulder.x + Math.sqrt(reach * reach - dy * dy), y: RW_HANDLE_Y };
    const hand = lerpPt(straight, ribs(hip, td), arms);
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
    return {
      joints: { ankle, heel, toe, knee, hip, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        { kind: "bench", a: { x: 14, y: RW_RAIL_Y }, b: { x: RW_FLY.x - 6, y: RW_RAIL_Y } },
        { kind: "step", a: RW_FLY },
        { kind: "cable", a: hand, b: { x: RW_FLY.x - 10, y: RW_FLY.y + 6 } },
      ],
    };
  },
};

// ───────────────────────────────── half-kneeling hip flexor stretch

// The near leg is the kneeling one (its hip flexors are stretched); the far leg steps forward.
const HF_KNEE: Pt = { x: 74, y: GROUND - 4 };
const HF_FRONT_ANKLE: Pt = { x: 122, y: GROUND - 4 };

const hip_flexor_stretch: Rig = {
  key: "hip_flexor_stretch",
  concentricFirst: false,
  highlight: ["thigh", "hip"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "hip",
  fixed: ["knee", "ankle", "toe", "heel", "ankle2", "toe2", "heel2"],
  pose(p) {
    const knee = HF_KNEE;
    const ankle = { x: knee.x - L.shank, y: GROUND - 5 };
    // Top of the back foot rests on the mat.
    const heel = add(ankle, { x: 1, y: -5 });
    const toe = { x: ankle.x - 17, y: GROUND - 1 };
    // Pelvis tucks and glides forward; the trunk stays tall.
    const hip = along(knee, lerp(0, 22, p), L.thigh);
    const ankle2 = HF_FRONT_ANKLE;
    const knee2 = ik2(ankle2, hip, L.shank, L.thigh, 1);
    const heel2 = { x: ankle2.x - L.heelBack, y: GROUND };
    const toe2 = { x: ankle2.x + L.foot - L.heelBack, y: GROUND };
    const td = lerp(0, -4, p);
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td);
    // The arm on the kneeling side reaches overhead to deepen the stretch.
    const upper = lerp(176, 4, p);
    const elbow = along(shoulder, upper, L.upperArm);
    const hand = along(elbow, upper - lerp(6, 4, p), L.forearm);
    return {
      joints: { ankle, heel, toe, knee, hip, ankle2, knee2, heel2, toe2, shoulder, neck, head, elbow, hand },
      props: [FLOOR, { kind: "mat", a: { x: 14, y: GROUND }, b: { x: 160, y: GROUND } }],
    };
  },
};

// ───────────────────────────────── open-book thoracic rotation

/*
 * Seen from above: the figure lies on its side on the mat, head to the left,
 * hips and knees bent to 90° with the knees stacked in front. The top arm
 * starts reaching forward over the bottom arm and sweeps along the floor
 * over the head to open behind the back like a book. The view is top-down
 * so the arm stays at full length through the whole arc.
 */
const TR_HIP: Pt = { x: 128, y: 100 };

const thoracic_rotation: Rig = {
  key: "thoracic_rotation",
  concentricFirst: false,
  highlight: ["trunk", "shoulder"],
  angles: [{ at: "shoulder", from: "hip", to: "hand", label: "כתף" }],
  tracked: "hand",
  fixed: ["hip", "knee", "ankle", "toe", "heel", "shoulder"],
  pose(p) {
    const hip = TR_HIP;
    // Spine along the floor toward the head (−x); the front of the body faces up the page.
    const shoulder = along(hip, -90, L.trunk);
    const { neck, head } = headFrom(shoulder, -90, lerp(0, -30, phase(p, 0.2, 1)));
    // Thighs forward (up the page) at 90°, shins back toward the feet.
    const knee = along(hip, 0, L.thigh);
    const ankle = along(knee, 90, L.shank);
    const heel = along(ankle, 200, 5);
    const toe = along(ankle, 10, 18);
    // The far (bottom) leg lies just under the near one, a touch lower on the page.
    const knee2 = along(hip, 8, L.thigh);
    const ankle2 = along(knee2, 98, L.shank);
    const heel2 = along(ankle2, 208, 5);
    const toe2 = along(ankle2, 18, 18);
    // Arm: straight, from pointing forward (0°) over the head to behind the back.
    const sweep = lerp(8, -172, p);
    const elbow = along(shoulder, sweep, L.upperArm);
    const hand = along(elbow, sweep + 4, L.forearm);
    return {
      joints: { hip, shoulder, neck, head, knee, ankle, heel, toe, knee2, ankle2, heel2, toe2, elbow, hand },
      // The mat seen from above, as a low-contrast filled pad (no floor line in a top-down view).
      props: [{ kind: "pad", a: { x: 14, y: 30 }, b: { x: 186, y: 168 } }],
    };
  },
};

// ───────────────────────────────── supine hamstring stretch with a strap

const HS_HIP: Pt = { x: 106, y: GROUND - 6 };
const HS_SHOULDER: Pt = { x: HS_HIP.x - L.trunk, y: GROUND - 6 };

const hamstring_stretch: Rig = {
  key: "hamstring_stretch",
  concentricFirst: false,
  highlight: ["thigh"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "ankle",
  fixed: ["hip", "shoulder", "ankle2", "knee2", "heel2", "toe2"],
  pose(p) {
    const hip = HS_HIP;
    const shoulder = HS_SHOULDER;
    const neck = { x: shoulder.x - L.neck, y: shoulder.y - 1 };
    const head = { x: neck.x - L.headR, y: neck.y - 2 };
    // Resting leg straight along the mat, toes up.
    const ankle2 = { x: hip.x + Math.sqrt((L.thigh + L.shank - 0.15) ** 2 - 4), y: GROUND - 4 };
    const knee2 = ik2(ankle2, hip, L.shank, L.thigh, 1);
    const heel2 = { x: ankle2.x + 1, y: GROUND };
    const toe2 = { x: ankle2.x + 5, y: GROUND - 17 };
    // Working leg: nearly straight (soft knee), raised from ~35° to ~80° off the mat.
    const legDeg = lerp(57, 10, p);
    const ankle = along(hip, legDeg, L.thigh + L.shank - 1.2);
    const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
    const legDir = unit(sub(ankle, hip));
    const toesDir = { x: legDir.y, y: -legDir.x }; // dorsiflexed: toes point back toward the head
    const toe = add(add(ankle, mul(toesDir, 16)), mul(legDir, 3));
    const heel = add(ankle, mul(legDir, 5));
    // Both hands hold the strap looped over the sole, elbows soft.
    const strapFoot = add(ankle, mul(legDir, 6));
    const towardFoot = unit(sub(strapFoot, shoulder));
    const hand = add(shoulder, mul(towardFoot, Math.min(ARM - 6, dist(shoulder, strapFoot) - 20)));
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
    return {
      joints: { hip, shoulder, neck, head, knee, ankle, heel, toe, knee2, ankle2, heel2, toe2, elbow, hand },
      props: [
        FLOOR,
        { kind: "mat", a: { x: 14, y: GROUND }, b: { x: 196, y: GROUND } },
        { kind: "cable", a: hand, b: strapFoot },
      ],
    };
  },
};

export const RIGS_CARDIO: Record<string, Rig> = {
  treadmill_walk,
  bike,
  rower,
  hip_flexor_stretch,
  thoracic_rotation,
  hamstring_stretch,
};
