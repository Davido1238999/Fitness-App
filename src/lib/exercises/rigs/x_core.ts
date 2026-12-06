/*
 * Schematic animations for the core / abs expansion: side plank, hollow hold,
 * bicycle crunch, lying leg raise, bird dog, superman, reverse crunch, V-up,
 * sit-up, plank up-down, toe-touch crunch, flutter kicks, barbell rollout,
 * hanging leg raise and L-sit. Same conventions as ../rigs.ts: 200 × 190
 * canvas, y grows downward, the figure faces +x, ground at GROUND, limb
 * lengths from L kept constant on every frame (scripts/validate-rigs.ts).
 *
 * Supine drills lie with the head to the left and the feet to the right;
 * prone and quadruped drills face +x. Alternating drills (bicycle crunch,
 * flutter kicks) are laid out so that playing p back and forth swaps the legs.
 */
import { L, GROUND, dir, add, sub, mul, dist, lerp, lerpPt, ik2, along, headFrom, trunkDeg, straightArm, ARM, FLOOR } from "../rig-geometry";
import type { Rig, Prop, Pt } from "../rig-geometry";

// ───────────────────────────────── local helpers (shared ones come from ../rig-geometry)

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** Smoothstep of p over the window [a, b]: 0 before, 1 after. */
function phase(p: number, a: number, b: number) {
  const t = clamp01((p - a) / (b - a));
  return t * t * (3 - 2 * t);
}
const LEG = L.thigh + L.shank;
/** Mat line along the floor, shared by the floor drills. */
const MAT: Prop = { kind: "mat", a: { x: 6, y: GROUND }, b: { x: 194, y: GROUND } };

/**
 * Foot hanging off the shank (no ground contact). The foot sits at a right
 * angle to the shank, toes on the front side of the leg; `plantar` tips the
 * toes further away from the shin (degrees), pointing them.
 */
function freeFoot(knee: Pt, ankle: Pt, plantar = 0) {
  const s = mul(sub(ankle, knee), 1 / dist(ankle, knee));
  const a = (plantar * Math.PI) / 180;
  const f0 = { x: s.y, y: -s.x };
  const f = { x: f0.x * Math.cos(a) + s.x * Math.sin(a), y: f0.y * Math.cos(a) + s.y * Math.sin(a) };
  return { toe: add(add(ankle, mul(f, L.foot - L.heelBack - 2)), mul(s, 3)), heel: add(add(ankle, mul(f, -L.heelBack)), mul(s, 3)) };
}

/** Straight leg from the hip in the absolute direction `deg` (soft, straight knee). */
function straightLeg(hip: Pt, deg: number) {
  const knee = along(hip, deg, L.thigh);
  const ankle = along(knee, deg, L.shank);
  return { knee, ankle };
}

/** Head of a figure lying on its back with the head to the left: rests on the mat, or lifts with the shoulders. */
function supineHead(shoulder: Pt, td: number, tuck = 0) {
  return headFrom(shoulder, td, tuck);
}

const SUP_Y = GROUND - 6; // hip / shoulder height when lying on the mat

// ───────────────────────────────── side plank (seen from the front)

/*
 * Facing the camera: the feet are stacked on the left, the body rises to the
 * right toward the supporting forearm. The support arm (upper arm vertical,
 * forearm on the mat) is drawn grey behind the figure; the top arm moves
 * from resting on the hip to reaching for the ceiling. The hips lift from
 * the mat until the body forms a straight line.
 */
const SP_ANKLE: Pt = { x: 30, y: GROUND - 4 };
const SP_ELBOW: Pt = (() => {
  // Elbow placed so that the straight body (134 long) ends exactly above it.
  const shoulderY = GROUND - 3 - L.upperArm;
  const dy = SP_ANKLE.y - shoulderY;
  return { x: SP_ANKLE.x + Math.sqrt((LEG + L.trunk) ** 2 - dy * dy), y: GROUND - 3 };
})();

const side_plank: Rig = {
  key: "side_plank",
  concentricFirst: true,
  highlight: ["trunk", "hip"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "קו גוף" }],
  tracked: "hip",
  fixed: ["ankle", "toe", "heel"],
  pose(p) {
    const ankle = SP_ANKLE;
    // Bottom: hip resting on the mat. Top: hip on the straight line ankle → shoulder.
    const hipLow = { x: ankle.x + Math.sqrt(LEG * LEG - 4), y: GROUND - 6 };
    const shoulderTop = { x: SP_ELBOW.x, y: SP_ELBOW.y - L.upperArm };
    const hipTop = lerpPt(ankle, shoulderTop, LEG / (LEG + L.trunk));
    const t = phase(p, 0, 1);
    // The leg pivots about the feet from the low hip to the top hip.
    const a0 = Math.atan2(hipLow.y - ankle.y, hipLow.x - ankle.x);
    const a1 = Math.atan2(hipTop.y - ankle.y, hipTop.x - ankle.x);
    const a = lerp(a0, a1, t);
    const hip = { x: ankle.x + LEG * Math.cos(a), y: ankle.y + LEG * Math.sin(a) };
    const knee = lerpPt(ankle, hip, L.shank / LEG);
    // Shoulder: 52 from the hip, 30 above the planted elbow.
    const shoulder = ik2(hip, SP_ELBOW, L.trunk, L.upperArm, -1);
    const td = trunkDeg(hip, shoulder);
    const { neck, head } = headFrom(shoulder, td, -4);
    // Top arm: hand resting on the hip → reaching straight up to the ceiling.
    const rest = add(hip, mul(dir(td - 90), 5));
    const restDeg = trunkDeg(shoulder, rest) + 360;
    const armDeg = lerp(restDeg, 360, t);
    const reach = lerp(dist(shoulder, rest), ARM - 0.6, t);
    const hand = along(shoulder, armDeg, reach);
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, -1);
    // Outer edge of the stacked feet on the mat.
    const heel = { x: ankle.x - 3, y: GROUND };
    const toe = { x: ankle.x + 6, y: GROUND - 1 };
    return {
      joints: { ankle, heel, toe, knee, hip, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        MAT,
        { kind: "limb", a: shoulder, b: SP_ELBOW },
        { kind: "limb", a: SP_ELBOW, b: { x: SP_ELBOW.x + 13, y: GROUND - 2 } },
      ],
    };
  },
};

// ───────────────────────────────── hollow body hold

const HH_HIP: Pt = { x: 102, y: SUP_Y };

const hollow_hold: Rig = {
  key: "hollow_hold",
  concentricFirst: false,
  isStatic: true,
  highlight: ["trunk"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "ankle",
  fixed: ["hip"],
  pose(p) {
    // Lower back pressed into the mat, shoulder blades and legs lifted.
    // A small breathing dip: arms and legs sink a little lower and return.
    const dip = Math.sin(Math.PI * p);
    const hip = HH_HIP;
    const td = lerp(-73, -76, dip);
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = supineHead(shoulder, td, 18);
    const legDeg = lerp(66, 71, dip);
    const { knee, ankle } = straightLeg(hip, legDeg);
    const { toe, heel } = freeFoot(knee, ankle, 70);
    // Arms overhead beside the ears, in line with the lifted trunk.
    const armDeg = lerp(-52, -57, dip);
    const elbow = along(shoulder, armDeg, L.upperArm);
    const hand = along(elbow, armDeg, L.forearm);
    return {
      joints: { hip, knee, ankle, toe, heel, shoulder, neck, head, elbow, hand },
      props: [FLOOR, MAT],
    };
  },
};

// ───────────────────────────────── bicycle crunch

const BC_HIP: Pt = { x: 96, y: SUP_Y };

/** Leg of the bicycle: s = 0 knee pulled in toward the chest, s = 1 long and low. */
function bikeLeg(hip: Pt, s: number) {
  const knee = along(hip, lerp(-18, 80, s), L.thigh);
  const ankle = along(knee, lerp(98, 84, s), L.shank);
  const { toe, heel } = freeFoot(knee, ankle, lerp(30, 55, s));
  return { knee, ankle, toe, heel };
}

const bicycle_crunch: Rig = {
  key: "bicycle_crunch",
  concentricFirst: true,
  highlight: ["trunk"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "knee",
  fixed: ["hip"],
  pose(p) {
    const hip = BC_HIP;
    const s = phase(p, 0, 1);
    // Near leg extends while the far leg is drawn in, then they swap back.
    const near = bikeLeg(hip, s);
    const far = bikeLeg(hip, 1 - s);
    // Shoulders stay off the mat; the trunk curls a little more toward each bent knee.
    const curl = Math.abs(Math.cos(Math.PI * p));
    const td = lerp(-66, -58, curl);
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = supineHead(shoulder, td, 16);
    // Fingertips lightly behind the head, elbow out to the side (pointing forward in this view).
    const hand = add(head, mul(dir(td - 90), 3));
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
    return {
      joints: {
        hip, shoulder, neck, head, elbow, hand,
        knee: near.knee, ankle: near.ankle, toe: near.toe, heel: near.heel,
        knee2: far.knee, ankle2: far.ankle, toe2: far.toe, heel2: far.heel,
      },
      props: [FLOOR, MAT],
    };
  },
};

// ───────────────────────────────── lying leg raise

const LR_HIP: Pt = { x: 92, y: SUP_Y };
const LR_SHOULDER: Pt = { x: LR_HIP.x - L.trunk, y: SUP_Y };

const lying_leg_raise: Rig = {
  key: "lying_leg_raise",
  concentricFirst: true,
  highlight: ["trunk", "hip"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "ankle",
  fixed: ["hip", "shoulder", "hand"],
  pose(p) {
    const hip = LR_HIP;
    const shoulder = LR_SHOULDER;
    const { neck, head } = supineHead(shoulder, -90, 2);
    // Arms long on the mat beside the body, palms down.
    const { elbow, hand } = straightArm(shoulder, { x: shoulder.x + ARM, y: GROUND - 2 });
    // Straight legs from hovering just above the mat to vertical.
    const legDeg = lerp(84, 2, p);
    const { knee, ankle } = straightLeg(hip, legDeg);
    const { toe, heel } = freeFoot(knee, ankle, 20);
    return {
      joints: { hip, shoulder, neck, head, elbow, hand, knee, ankle, toe, heel },
      props: [FLOOR, MAT],
    };
  },
};

// ───────────────────────────────── bird dog

const BD_KNEE: Pt = { x: 91, y: GROUND - 4 };
const BD_HIP: Pt = { x: BD_KNEE.x, y: BD_KNEE.y - L.thigh };
const BD_SHOULDER: Pt = (() => {
  // Hands under the shoulders: the shoulder sits one straight arm above the mat.
  const y = GROUND - 2 - (ARM - 0.5);
  return { x: BD_HIP.x + Math.sqrt(L.trunk ** 2 - (BD_HIP.y - y) ** 2), y };
})();

const bird_dog: Rig = {
  key: "bird_dog",
  concentricFirst: true,
  highlight: ["trunk", "hip", "shoulder"],
  angles: [{ at: "hip", from: "knee2", to: "shoulder", label: "ירך" }],
  tracked: "hand",
  fixed: ["knee", "ankle", "toe", "heel", "hip", "shoulder"],
  pose(p) {
    // Near side: knee planted under the hip, shin and the top of the foot on the mat.
    const knee = BD_KNEE;
    const hip = BD_HIP;
    const ankle = { x: knee.x - L.shank, y: GROUND - 5 };
    const heel = add(ankle, { x: 1, y: -5 });
    const toe = { x: ankle.x - 16, y: GROUND - 1 };
    const shoulder = BD_SHOULDER;
    const td = trunkDeg(hip, shoulder);
    const { neck, head } = headFrom(shoulder, td, 6);
    const t = phase(p, 0, 1);
    // Near arm: from the mat under the shoulder to reaching forward, just above shoulder height.
    // The elbow softens a little as the arm swings through, then the arm is long again.
    const armDeg = lerp(180, 70, t);
    const hand = along(shoulder, armDeg, ARM - 0.6 - 8 * Math.sin(Math.PI * t));
    // Any bend points the elbow back/down (flexion), never forward/up (hyperextension).
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
    // Far leg: from kneeling beside the near leg to straight back at hip height, heel pushing back.
    const thigh2 = lerp(180, 279, t);
    const knee2 = along(hip, thigh2, L.thigh);
    const ankle2 = along(knee2, lerp(270, 279, t), L.shank);
    const sDir = dir(lerp(270, 279, t));
    // Foot flexed (toes toward the floor) once the leg is long; resting on its top at the start.
    const footDeg = lerp(270, 180 + 9, t);
    const toe2 = add(add(ankle2, mul(dir(footDeg), lerp(16, 13, t))), mul(sDir, 2 * t));
    const heel2 = add(ankle2, mul(dir(footDeg + 180), 4));
    return {
      joints: { knee, hip, ankle, heel, toe, knee2, ankle2, toe2, heel2, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        MAT,
        // Far hand stays on the mat under the shoulder.
        { kind: "limb", a: shoulder, b: { x: shoulder.x + 1, y: GROUND - 2 } },
      ],
    };
  },
};

// ───────────────────────────────── superman

/*
 * Prone, facing +x, arms reaching overhead. The belly stays on the mat while
 * the chest and arms and the straight legs lift a little.
 */
const SM_HIP: Pt = { x: 89, y: SUP_Y };

const superman: Rig = {
  key: "superman",
  concentricFirst: true,
  highlight: ["trunk", "hip"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "hand",
  fixed: ["hip"],
  pose(p) {
    const hip = SM_HIP;
    const td = lerp(90, 76, p);
    const shoulder = along(hip, td, L.trunk);
    // Gaze stays on the floor: the neck continues the line of the spine.
    const { neck, head } = headFrom(shoulder, td, lerp(-8, 0, p));
    const legDeg = lerp(-92, -80, p);
    const { knee, ankle } = straightLeg(hip, legDeg);
    // Feet relaxed and pointed, the tops of the feet toward the mat (drawn short to fit the view).
    const toe = along(ankle, legDeg - 10, 4);
    const heel = along(ankle, legDeg + 90, 4);
    // Arms overhead resting on the mat (elbows barely soft, touching the mat), then long and lifted.
    const armDeg = lerp(92, 70, p);
    const reach = lerp(ARM - 0.6, ARM - 0.3, p);
    const hand = along(shoulder, armDeg, reach);
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
    return {
      joints: { hip, knee, ankle, toe, heel, shoulder, neck, head, elbow, hand },
      props: [FLOOR, MAT],
    };
  },
};

// ───────────────────────────────── reverse crunch

const RC_SHOULDER: Pt = { x: 48, y: SUP_Y };

const reverse_crunch: Rig = {
  key: "reverse_crunch",
  concentricFirst: true,
  highlight: ["trunk", "hip"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "knee",
  fixed: ["shoulder", "elbow", "hand"],
  pose(p) {
    const shoulder = RC_SHOULDER;
    // The pelvis curls up off the mat: the hip rises and drifts toward the head.
    const sd = lerp(90, 76, p); // direction shoulder → hip: the pelvis peels just off the mat
    const hip = along(shoulder, sd, L.trunk);
    const { neck, head } = supineHead(shoulder, -90, 2);
    // Arms long on the mat, palms down.
    const { elbow, hand } = straightArm(shoulder, { x: shoulder.x + ARM, y: GROUND - 2 });
    // Tabletop (thighs vertical, shins level) → knees drawn toward the chest.
    const knee = along(hip, lerp(0, -44, p), L.thigh);
    const ankle = along(knee, lerp(90, 70, p), L.shank);
    const { toe, heel } = freeFoot(knee, ankle, 20);
    return {
      joints: { shoulder, neck, head, elbow, hand, hip, knee, ankle, toe, heel },
      props: [FLOOR, MAT],
    };
  },
};

// ───────────────────────────────── V-up

const VU_HIP: Pt = { x: 106, y: SUP_Y };

const v_up: Rig = {
  key: "v_up",
  concentricFirst: true,
  highlight: ["trunk", "hip"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "hand",
  fixed: ["hip"],
  pose(p) {
    // Balanced on the seat; trunk and straight legs rise together into a V.
    const hip = VU_HIP;
    const t = phase(p, 0, 1);
    const td = lerp(-89, -38, t);
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = supineHead(shoulder, td, lerp(4, 14, t));
    const legDeg = lerp(84, 40, t);
    const { knee, ankle } = straightLeg(hip, legDeg);
    const { toe, heel } = freeFoot(knee, ankle, lerp(10, 50, t));
    // Arms sweep from overhead (hovering off the mat) up and over to reach for the shins.
    const reachTo = lerpPt(knee, ankle, 0.55);
    const finalDeg = (Math.atan2(reachTo.x - shoulder.x, -(reachTo.y - shoulder.y)) * 180) / Math.PI;
    const armDeg = lerp(-60, finalDeg, t);
    const elbow = along(shoulder, armDeg, L.upperArm);
    const hand = along(elbow, armDeg, L.forearm);
    return {
      joints: { hip, knee, ankle, toe, heel, shoulder, neck, head, elbow, hand },
      props: [FLOOR, MAT],
    };
  },
};

// ───────────────────────────────── sit-up

const SU_HIP: Pt = { x: 104, y: SUP_Y };
const SU_ANKLE: Pt = { x: SU_HIP.x + 60, y: GROUND - 4 };

const sit_up: Rig = {
  key: "sit_up",
  concentricFirst: true,
  highlight: ["trunk", "hip"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "shoulder",
  fixed: ["hip", "ankle", "toe", "heel"],
  pose(p) {
    const hip = SU_HIP;
    const ankle = SU_ANKLE;
    const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
    const heel = { x: ankle.x - L.heelBack, y: GROUND };
    const toe = { x: ankle.x + L.foot - L.heelBack, y: GROUND };
    // Trunk curls from flat on the mat all the way up until it sits tall over the hips.
    const td = lerp(-90, 4, phase(p, 0, 1));
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = supineHead(shoulder, td, 14 * Math.sin(Math.PI * p));
    // Arms crossed on the chest: hand on the front of the opposite shoulder.
    const hand = add(along(hip, td, L.trunk - 24), mul(dir(td + 90), 9));
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, -1);
    return {
      joints: { hip, knee, ankle, heel, toe, shoulder, neck, head, elbow, hand },
      props: [FLOOR, MAT],
    };
  },
};

// ───────────────────────────────── plank up-down

const PU_TOE: Pt = { x: 28, y: GROUND };
const PU_ANKLE: Pt = { x: PU_TOE.x + 2, y: GROUND - 4 };
const PU_BODY = L.shank + L.thigh + L.trunk;
/** Shoulder on the straight body line pivoting about the ankle, at height y. */
function plankShoulder(y: number): Pt {
  const dy = PU_ANKLE.y - y;
  return { x: PU_ANKLE.x + Math.sqrt(PU_BODY * PU_BODY - dy * dy), y };
}
const PU_LOW_Y = GROUND - 3 - L.upperArm; // forearm plank: elbows under the shoulders
const PU_HIGH_Y = GROUND - 2 - (ARM - 0.6); // straight-arm plank: hands under the shoulders
const PU_FOREARM_HAND: Pt = { x: plankShoulder(PU_LOW_Y).x + L.forearm, y: GROUND - 2 };
const PU_HIGH_HAND: Pt = { x: plankShoulder(PU_HIGH_Y).x, y: GROUND - 2 };

/** Hand of one arm: on the forearm-plank spot, lifted and set down under the shoulder during [a, b]. */
function upDownHand(p: number, a: number, b: number): Pt {
  const t = phase(p, a, b);
  const h = lerpPt(PU_FOREARM_HAND, PU_HIGH_HAND, t);
  return { x: h.x, y: h.y - 7 * Math.sin(Math.PI * t) };
}

const plank_up_down: Rig = {
  key: "plank_up_down",
  concentricFirst: true,
  highlight: ["trunk", "upper_arm", "shoulder"],
  angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
  tracked: "shoulder",
  fixed: ["toe", "ankle"],
  pose(p) {
    // One arm presses up, then the other: the shoulders climb in two steps.
    const mid = (PU_LOW_Y + PU_HIGH_Y) / 2;
    const sy = lerp(lerp(PU_LOW_Y, mid, phase(p, 0.18, 0.5)), PU_HIGH_Y, phase(p, 0.68, 1));
    const shoulder = plankShoulder(sy);
    const u = mul(sub(shoulder, PU_ANKLE), 1 / PU_BODY);
    const ankle = PU_ANKLE;
    const knee = add(ankle, mul(u, L.shank));
    const hip = add(knee, mul(u, L.thigh));
    const neck = add(shoulder, mul(u, L.neck));
    const head = add(neck, mul(u, L.headR));
    const heel = add(ankle, { x: -2, y: -5 });
    const hand = upDownHand(p, 0, 0.3);
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
    // Far arm (grey): still on its forearm while the near arm presses, then follows.
    // The far shoulder stays low (the body tilts) until both hands are down, so the far
    // elbow stays on the mat instead of floating while the near arm presses.
    const shoulder2 = plankShoulder(lerp(PU_LOW_Y, PU_HIGH_Y, phase(p, 0.68, 1)));
    const hand2 = upDownHand(p, 0.5, 0.8);
    const elbow2 = ik2(shoulder2, hand2, L.upperArm, L.forearm, 1);
    return {
      joints: { toe: PU_TOE, ankle, heel, knee, hip, shoulder, neck, head, elbow, hand },
      props: [FLOOR, MAT, { kind: "limb", a: shoulder2, b: elbow2 }, { kind: "limb", a: elbow2, b: hand2 }],
    };
  },
};

// ───────────────────────────────── toe-touch crunch

const TT_HIP: Pt = { x: 112, y: SUP_Y };

const toe_touch_crunch: Rig = {
  key: "toe_touch_crunch",
  concentricFirst: true,
  highlight: ["trunk"],
  angles: [],
  tracked: "hand",
  fixed: ["hip", "knee", "ankle"],
  pose(p) {
    const hip = TT_HIP;
    // Legs straight up toward the ceiling.
    const { knee, ankle } = straightLeg(hip, -6);
    const { toe, heel } = freeFoot(knee, ankle, 60);
    // Shoulder blades curl off the mat as the hands reach up for the toes.
    const td = lerp(-90, -56, p);
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = supineHead(shoulder, td, lerp(4, 18, p));
    const { elbow, hand } = straightArm(shoulder, lerpPt(along(shoulder, 4, 20), toe, p));
    return {
      joints: { hip, knee, ankle, toe, heel, shoulder, neck, head, elbow, hand },
      props: [FLOOR, MAT],
    };
  },
};

// ───────────────────────────────── flutter kicks

const FK_HIP: Pt = { x: 92, y: SUP_Y };
const FK_SHOULDER: Pt = { x: FK_HIP.x - L.trunk, y: SUP_Y };

const flutter_kicks: Rig = {
  key: "flutter_kicks",
  concentricFirst: true,
  highlight: ["trunk", "hip"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "ankle",
  fixed: ["hip", "shoulder", "hand"],
  pose(p) {
    const hip = FK_HIP;
    const shoulder = FK_SHOULDER;
    const { neck, head } = supineHead(shoulder, -90, 6);
    // Hands tucked under the hips, palms down.
    const { elbow, hand } = straightArm(shoulder, { x: shoulder.x + ARM, y: GROUND - 2 });
    // Straight legs flutter: one rises to ~25° while the other stays low, then they swap.
    const s = phase(p, 0, 1);
    const near = straightLeg(hip, lerp(82, 64, s));
    const far = straightLeg(hip, lerp(64, 82, s));
    const f1 = freeFoot(near.knee, near.ankle, 75);
    const f2 = freeFoot(far.knee, far.ankle, 75);
    return {
      joints: {
        hip, shoulder, neck, head, elbow, hand,
        knee: near.knee, ankle: near.ankle, toe: f1.toe, heel: f1.heel,
        knee2: far.knee, ankle2: far.ankle, toe2: f2.toe, heel2: f2.heel,
      },
      props: [FLOOR, MAT],
    };
  },
};

// ───────────────────────────────── barbell rollout

const RO_KNEE: Pt = { x: 46, y: GROUND - 4 };
const RO_BAR_Y = GROUND - 11; // plate resting on the floor
const RO_START_X = 100;
const RO_END_X = 186;

const barbell_rollout: Rig = {
  key: "barbell_rollout",
  concentricFirst: false,
  highlight: ["trunk", "upper_arm", "shoulder"],
  angles: [{ at: "shoulder", from: "hip", to: "hand", label: "כתף" }],
  tracked: "bar",
  fixed: ["knee", "ankle", "toe", "heel"],
  pose(p) {
    const knee = RO_KNEE;
    // Shins on the mat, toes tucked.
    const ankle = { x: knee.x - L.shank, y: GROUND - 5 };
    const toe = { x: ankle.x - 3, y: GROUND };
    const heel = { x: ankle.x + 1, y: ankle.y - 9 };
    const t = phase(p, 0, 1);
    const bar = { x: lerp(RO_START_X, RO_END_X, t), y: RO_BAR_Y };
    // Hips open as the bar rolls out; the body lengthens toward a long line above the floor.
    const hip = along(knee, lerp(12, 76, t), L.thigh);
    const shoulder = ik2(hip, bar, L.trunk, ARM - 0.6, -1);
    const td = trunkDeg(hip, shoulder);
    const { neck, head } = headFrom(shoulder, td, lerp(40, 14, t));
    const { elbow, hand } = straightArm(shoulder, bar);
    return {
      joints: { knee, ankle, toe, heel, hip, shoulder, neck, head, elbow, hand },
      props: [FLOOR, MAT, { kind: "bar", a: bar }],
    };
  },
  bar(f) {
    return f.props.find((pr) => pr.kind === "bar")!.a;
  },
};

// ───────────────────────────────── hanging leg raise

const HL_BAR: Pt = { x: 88, y: 5 };

const hanging_leg_raise: Rig = {
  key: "hanging_leg_raise",
  concentricFirst: true,
  highlight: ["trunk", "hip"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "ankle",
  fixed: ["hand"],
  pose(p) {
    const hand = HL_BAR;
    const shoulder = { x: HL_BAR.x - 3, y: HL_BAR.y + Math.sqrt(ARM * ARM - 9) };
    const { elbow } = straightArm(shoulder, hand);
    // The pelvis tilts under and the hips drift a little forward as the legs rise.
    const down = 180 - lerp(2, 14, p);
    const hip = along(shoulder, down, L.trunk);
    // Straight legs: from just in front of the body to horizontal.
    const legDeg = lerp(145, 86, p);
    const { knee, ankle } = straightLeg(hip, legDeg);
    const { toe, heel } = freeFoot(knee, ankle, lerp(0, 30, p));
    const { neck, head } = headFrom(shoulder, down - 180);
    return {
      joints: { hand, elbow, shoulder, neck, head, hip, knee, ankle, toe, heel },
      props: [{ kind: "pullbar", a: HL_BAR }],
    };
  },
};

// ───────────────────────────────── L-sit on dip bars

const LS_HIP: Pt = { x: 84, y: 80 };
const LS_TD = 8;
const LS_SHOULDER = along(LS_HIP, LS_TD, L.trunk);
const LS_HAND: Pt = { x: LS_SHOULDER.x, y: LS_SHOULDER.y + ARM - 0.6 };

const l_sit: Rig = {
  key: "l_sit",
  concentricFirst: true,
  highlight: ["trunk", "hip", "thigh"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "ankle",
  fixed: ["hand", "elbow", "shoulder", "hip"],
  pose(p) {
    const hip = LS_HIP;
    const shoulder = LS_SHOULDER;
    // Arms locked, shoulders pressed down away from the ears.
    const { elbow, hand } = straightArm(shoulder, LS_HAND);
    const { neck, head } = headFrom(shoulder, LS_TD, -4);
    // Straight legs lift from hanging below the bars to level with the hips.
    const legDeg = lerp(168, 88, phase(p, 0, 1));
    const { knee, ankle } = straightLeg(hip, legDeg);
    const { toe, heel } = freeFoot(knee, ankle, lerp(30, 75, p));
    const barY = LS_HAND.y + 2;
    return {
      joints: { hip, knee, ankle, toe, heel, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        { kind: "pullbar", a: { x: LS_HAND.x, y: barY } },
        { kind: "post", a: { x: LS_HAND.x - 32, y: barY }, b: { x: LS_HAND.x - 32, y: GROUND } },
        { kind: "post", a: { x: LS_HAND.x + 32, y: barY }, b: { x: LS_HAND.x + 32, y: GROUND } },
      ],
    };
  },
};

export const RIGS_X_CORE: Record<string, Rig> = {
  side_plank,
  hollow_hold,
  bicycle_crunch,
  lying_leg_raise,
  bird_dog,
  superman,
  reverse_crunch,
  v_up,
  sit_up,
  plank_up_down,
  toe_touch_crunch,
  flutter_kicks,
  barbell_rollout,
  hanging_leg_raise,
  l_sit,
};
