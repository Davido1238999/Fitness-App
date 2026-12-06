/*
 * Schematic animations for lower-body machines, cable hip drills, back
 * extension benches, two cable/bench core drills and the sled push.
 * Same conventions as ../rigs.ts: 200 × ~190 view, y grows downward, the
 * figure faces +x, ground at GROUND, limb lengths from L kept constant on
 * every frame (checked by scripts/validate-rigs.ts).
 */
import {
  L, GROUND, dir, add, sub, mul, dist, lerp, ik2, along, footPlanted, headFrom, straightArm, ARM, FLOOR,
  type Rig, type Pt,
} from "../rig-geometry";

// ───────────────────────────────── local helpers (shared ones come from ../rig-geometry)

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const unit = (v: Pt) => mul(v, 1 / Math.hypot(v.x, v.y));

/**
 * Foot hanging off the shank (no ground contact): at a right angle to the
 * shank, toes pointing where they point when standing; `plantar` tips the
 * toes further away from the shin (degrees).
 */
function freeFoot(knee: Pt, ankle: Pt, plantar = 0) {
  const s = mul(sub(ankle, knee), 1 / dist(ankle, knee));
  const a = (plantar * Math.PI) / 180;
  const f0 = { x: s.y, y: -s.x };
  const f = { x: f0.x * Math.cos(a) + s.x * Math.sin(a), y: f0.y * Math.cos(a) + s.y * Math.sin(a) };
  return { toe: add(add(ankle, mul(f, L.foot - L.heelBack - 2)), mul(s, 3)), heel: add(add(ankle, mul(f, -L.heelBack)), mul(s, 3)) };
}

/** Sole flat on a surface whose toe-ward direction is `footDeg` (90 = level, toes to +x). */
function soleOn(ankle: Pt, footDeg: number) {
  const f = dir(footDeg);
  const up = dir(footDeg - 90);
  const sole = add(ankle, mul(up, -4));
  return { sole, heel: add(sole, mul(f, -L.heelBack)), toe: add(sole, mul(f, L.foot - L.heelBack)) };
}

/** Foot balanced on the ball: the toe point stays on the ground, the heel lifted `lift` degrees. */
function onBall(toe: Pt, lift: number) {
  const back = dir(-90 + lift); // from the toe back toward the heel, tipped up
  const ankle = add(toe, mul(back, L.foot - L.heelBack));
  return { toe, ankle, heel: add(ankle, mul(back, L.heelBack)) };
}

/** Hand resting on the chest (arms crossed), `front` = direction the chest faces. */
function handOnChest(shoulder: Pt, td: number) {
  return add(along(shoulder, td + 180, 14), mul(dir(td + 90), 8));
}

// ───────────────────────────────── hack squat

// Back on a sled that rides a rail inclined ~45°; feet well ahead on an angled platform, so the body
// lies along the incline at the top and the hips slide down the rail behind the feet.
const HS_RAIL = -42; // direction of the back pad / rail, pointing up toward the head
const HS_ANKLE: Pt = { x: 148, y: 162 };
const HS_FOOT = 72; // platform tipped 18° (toes higher)
const HS_BOTTOM: Pt = { x: HS_ANKLE.x - 27, y: HS_ANKLE.y - 18 }; // hips at the bottom: thighs about parallel to the platform
const HS_TRAVEL = 48.5;

const hack_squat: Rig = {
  key: "hack_squat",
  concentricFirst: false,
  highlight: ["thigh", "hip"],
  angles: [
    { at: "knee", from: "ankle", to: "hip", label: "ברך" },
    { at: "hip", from: "knee", to: "shoulder", label: "ירך" },
  ],
  tracked: "hip",
  fixed: ["ankle", "heel", "toe"],
  pose(p) {
    const ankle = HS_ANKLE;
    const foot = soleOn(ankle, HS_FOOT);
    const hip = along(HS_BOTTOM, HS_RAIL, lerp(HS_TRAVEL, 0, p));
    const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
    const shoulder = along(hip, HS_RAIL, L.trunk);
    const { neck, head } = headFrom(shoulder, HS_RAIL, 20);
    // Arms long beside the body, hands on the side handles of the sled next to the hips.
    const hand = add(along(shoulder, HS_RAIL + 180, ARM - 3), mul(dir(HS_RAIL + 90), 7));
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, -1);
    const back = dir(HS_RAIL - 90);
    const hipTop = along(HS_BOTTOM, HS_RAIL, HS_TRAVEL);
    const railFoot = add(along(HS_BOTTOM, HS_RAIL + 180, 12), mul(back, 9));
    const plateBack = add(foot.sole, mul(dir(HS_FOOT), -12));
    const plateFront = add(foot.sole, mul(dir(HS_FOOT), 28));
    return {
      joints: { ankle, heel: foot.heel, toe: foot.toe, knee, hip, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        // Fixed rail, the back pad riding on it, the angled foot platform on its stand.
        { kind: "cable", a: railFoot, b: add(along(hipTop, HS_RAIL, L.trunk + 4), mul(back, 9)) },
        { kind: "mat", a: add(along(shoulder, HS_RAIL, 8), mul(back, 5)), b: add(along(hip, HS_RAIL + 180, 6), mul(back, 5)) },
        { kind: "mat", a: add(plateBack, { x: 0, y: 2 }), b: add(plateFront, { x: 0, y: 2 }) },
        { kind: "post", a: add(plateBack, { x: 6, y: 4 }), b: { x: plateBack.x + 6, y: GROUND } },
        { kind: "post", a: railFoot, b: { x: railFoot.x, y: GROUND } },
      ],
    };
  },
};

// ───────────────────────────────── Smith machine squat

const SM_ANK = 108;
const SM_BAR_X = 96; // the guided bar runs on this vertical line, over the heels (feet set forward)

const smith_squat: Rig = {
  key: "smith_squat",
  concentricFirst: false,
  highlight: ["thigh", "hip"],
  angles: [
    { at: "knee", from: "ankle", to: "hip", label: "ברך" },
    { at: "hip", from: "knee", to: "shoulder", label: "ירך" },
  ],
  tracked: "bar",
  fixed: ["toe", "heel", "ankle"],
  pose(p) {
    const f = footPlanted(SM_ANK);
    const knee = along(f.ankle, lerp(4, 22, p), L.shank);
    const hip = along(knee, lerp(-10, -98, p), L.thigh);
    // The bar sits 4 px behind the shoulder on the upper back and must stay on x = SM_BAR_X:
    // solve the trunk angle so that hip.x + 52·sin(td) − 4·cos(td) = SM_BAR_X.
    let td = 0;
    for (let i = 0; i < 6; i++) {
      const s = (SM_BAR_X + 4 * Math.cos((td * Math.PI) / 180) - hip.x) / L.trunk;
      td = (Math.asin(Math.max(-1, Math.min(1, s))) * 180) / Math.PI;
    }
    const shoulder = along(hip, td, L.trunk);
    const bar = add(shoulder, mul(dir(td - 90), 4));
    const { neck, head } = headFrom(shoulder, td, -td * 0.5);
    // Hands on the bar outside the shoulders: in side view just behind and above it, elbows under the bar.
    const hand = add(shoulder, mul(dir(td - 38), 15));
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, -1);
    return {
      joints: { ...f, knee, hip, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        // Guide rail of the Smith frame, then the bar riding on it.
        { kind: "post", a: { x: SM_BAR_X, y: 6 }, b: { x: SM_BAR_X, y: GROUND } },
        { kind: "bar", a: bar },
      ],
    };
  },
  bar(f) {
    return f.props.find((pr) => pr.kind === "bar")!.a;
  },
};

// ───────────────────────────────── belt squat

const BS_PLAT = GROUND - 10; // top of the raised platform
const BS_ANK = 92;
const BS_HAND: Pt = { x: 136, y: 62 };

const belt_squat: Rig = {
  key: "belt_squat",
  concentricFirst: false,
  highlight: ["thigh", "hip"],
  angles: [
    { at: "knee", from: "ankle", to: "hip", label: "ברך" },
    { at: "hip", from: "knee", to: "shoulder", label: "ירך" },
  ],
  tracked: "hip",
  fixed: ["toe", "heel", "ankle", "hand"],
  pose(p) {
    const f = footPlanted(BS_ANK, BS_PLAT);
    // The load hangs from the hips, so they sink almost straight down and the trunk stays tall.
    const hip = { x: lerp(BS_ANK - 1, BS_ANK - 10, p), y: lerp(f.ankle.y - (L.shank + L.thigh - 1.5), f.ankle.y - 40, p) };
    const knee = ik2(f.ankle, hip, L.shank, L.thigh, 1);
    const td = lerp(3, 14, p);
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, -td * 0.5);
    const hand = BS_HAND;
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
    const belt = add(hip, { x: 2, y: 4 });
    return {
      joints: { ...f, knee, hip, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        // Platform (two halves side by side, the cable drops between them) and the front rail.
        { kind: "step", a: { x: BS_ANK - 18, y: BS_PLAT } },
        { kind: "step", a: { x: BS_ANK + 18, y: BS_PLAT } },
        { kind: "post", a: { x: BS_HAND.x + 2, y: BS_HAND.y - 4 }, b: { x: BS_HAND.x + 2, y: GROUND } },
        { kind: "post", a: { x: BS_HAND.x - 8, y: BS_HAND.y }, b: { x: BS_HAND.x + 8, y: BS_HAND.y } },
        { kind: "cable", a: belt, b: { x: belt.x, y: BS_PLAT } },
        { kind: "dumbbell", a: belt },
      ],
    };
  },
  bar(f) {
    return f.props.find((pr) => pr.kind === "dumbbell")!.a;
  },
};

// ───────────────────────────────── seated leg curl

const seated_leg_curl: Rig = {
  key: "seated_leg_curl",
  concentricFirst: true,
  highlight: ["thigh"],
  angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
  tracked: "ankle",
  fixed: ["hip", "knee", "shoulder"],
  pose(p) {
    const seatY = 118;
    const hip = { x: 62, y: seatY - 6 };
    const knee = { x: hip.x + L.thigh, y: hip.y };
    const td = -14; // leaning back on the back pad
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, 10);
    const shankDeg = lerp(94, 200, p); // legs out straight → heels pulled down and under the seat
    const ankle = along(knee, shankDeg, L.shank);
    const { toe, heel } = freeFoot(knee, ankle, 6);
    const hand = along(shoulder, 170, ARM - 4);
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
    // Roller under the back of the lower leg, lever to the pivot beside the knee; thigh pad on top.
    const back = dir(shankDeg + 90);
    const pad = add(along(knee, shankDeg, L.shank - 6), mul(back, 6));
    const trunkBack = dir(td - 90);
    return {
      joints: { ankle, heel, toe, knee, hip, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        { kind: "bench", a: { x: hip.x - 18, y: seatY }, b: { x: knee.x - 10, y: seatY } },
        { kind: "mat", a: add(along(hip, td, 48), mul(trunkBack, 5)), b: add(hip, mul(trunkBack, 5)) },
        { kind: "mat", a: { x: knee.x - 20, y: knee.y - 6.5 }, b: { x: knee.x - 2, y: knee.y - 6.5 } },
        { kind: "cable", a: pad, b: knee },
        { kind: "dumbbell", a: pad },
      ],
    };
  },
};

// ───────────────────────────────── glute-ham raise

const GH_KNEE: Pt = { x: 66, y: 130 };

const glute_ham_raise: Rig = {
  key: "glute_ham_raise",
  concentricFirst: true,
  highlight: ["thigh", "hip"],
  angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
  tracked: "shoulder",
  fixed: ["knee", "ankle", "toe", "heel"],
  pose(p) {
    const knee = GH_KNEE;
    // Shins back toward the foot plate, ankles locked under the roller.
    const ankle = along(knee, -86, L.shank);
    const { toe, heel } = freeFoot(knee, ankle, 0);
    // Knee to shoulder stays one straight line (hips extended): from level and face down to upright.
    const a = lerp(88, 4, p);
    const hip = along(knee, a, L.thigh);
    const shoulder = along(hip, a, L.trunk);
    const { neck, head } = headFrom(shoulder, a, -6);
    const hand = handOnChest(shoulder, a);
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, -1);
    const plateX = ankle.x - 6;
    return {
      joints: { ankle, heel, toe, knee, hip, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        // Thigh pad just above the knees, the vertical foot plate and the ankle roller behind.
        { kind: "bench", a: { x: knee.x - 6, y: knee.y + 3 }, b: { x: knee.x + 26, y: knee.y + 3 } },
        { kind: "post", a: { x: plateX, y: ankle.y - 8 }, b: { x: plateX, y: GROUND } },
        { kind: "mat", a: add(ankle, { x: -4, y: -6 }), b: add(ankle, { x: 6, y: -6 }) },
        { kind: "post", a: { x: plateX, y: GROUND - 2 }, b: { x: knee.x + 16, y: GROUND - 2 } },
      ],
    };
  },
};

// ───────────────────────────────── seated calf raise

const SC_HIP: Pt = { x: 72, y: 112 };
const SC_TOE: Pt = { x: 132, y: 148 };

const seated_calf_raise: Rig = {
  key: "seated_calf_raise",
  concentricFirst: true,
  highlight: ["shank"],
  angles: [{ at: "ankle", from: "knee", to: "toe", label: "קרסול" }],
  tracked: "heel",
  fixed: ["hip", "toe", "shoulder"],
  pose(p) {
    const hip = SC_HIP;
    const toe = SC_TOE;
    // The foot pivots on the ball at the step's edge: heels from below the step to as high as possible.
    const footDeg = lerp(-110, -56, p);
    const ankle = add(toe, mul(dir(footDeg), L.foot - L.heelBack));
    const heel = add(ankle, mul(dir(footDeg), L.heelBack));
    // Thigh pad rides on the knees, so the knee rises a little with the heel.
    const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
    const td = 4;
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, 6);
    const kneeTop = add(knee, { x: -6, y: -7 });
    const hand = add(kneeTop, { x: -14, y: -1 });
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
    return {
      joints: { ankle, heel, toe, knee, hip, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        { kind: "bench", a: { x: hip.x - 26, y: hip.y + 6 }, b: { x: hip.x + 16, y: hip.y + 6 } },
        { kind: "step", a: { x: toe.x + 12, y: toe.y } },
        // Knee pad on its lever, the weight plates at the lever's end.
        { kind: "mat", a: add(kneeTop, { x: -14, y: 2 }), b: add(kneeTop, { x: 8, y: 0 }) },
        { kind: "cable", a: add(kneeTop, { x: 8, y: 0 }), b: add(kneeTop, { x: 30, y: 2 }) },
        { kind: "dumbbell", a: add(kneeTop, { x: 30, y: 2 }) },
        { kind: "post", a: { x: toe.x + 30, y: toe.y }, b: { x: toe.x + 30, y: 100 } },
      ],
    };
  },
};

// ───────────────────────────────── leg press calf raise

const LP_HIP: Pt = { x: 70, y: 136 };
const LP_TD = -58;
const LP_RAIL = 48;

const leg_press_calf_raise: Rig = {
  key: "leg_press_calf_raise",
  concentricFirst: true,
  highlight: ["shank"],
  angles: [{ at: "ankle", from: "knee", to: "toe", label: "קרסול" }],
  tracked: "toe",
  fixed: ["hip", "shoulder", "knee", "ankle"],
  pose(p) {
    const hip = LP_HIP;
    const shoulder = along(hip, LP_TD, L.trunk);
    const { neck, head } = headFrom(shoulder, LP_TD, 22);
    // Legs almost straight and still; only the ankles move.
    const ankle = along(hip, LP_RAIL, L.shank + L.thigh - 1.2);
    const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
    const n = dir(LP_RAIL); // away from the body, along the sled rail
    const t = dir(LP_RAIL - 90); // along the plate, toward the toes
    // Foot axis: from heels dropped below the plate's edge (dorsiflexed) to pointed (plantarflexed).
    const th = (lerp(-14, 30, p) * Math.PI) / 180;
    const fAxis = add(mul(t, Math.cos(th)), mul(n, Math.sin(th)));
    const g = add(mul(t, -Math.sin(th)), mul(n, Math.cos(th))); // sole side
    const sole = add(ankle, mul(g, 4));
    const heel = add(sole, mul(fAxis, -L.heelBack));
    const toe = add(sole, mul(fAxis, L.foot - L.heelBack));
    // The plate rests on the toes (balls of the feet) and moves with them along the rail.
    const push = (toe.x - ankle.x) * n.x + (toe.y - ankle.y) * n.y;
    const plateEdge = add(add(ankle, mul(n, push)), mul(t, 6));
    const hand = along(shoulder, 136, ARM - 6);
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, -1);
    const back = dir(LP_TD - 90);
    const railStart = add(add(along(hip, LP_RAIL, 46), mul(t, -12)), mul(n, 4));
    return {
      joints: { ankle, heel, toe, knee, hip, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        { kind: "bench", a: { x: hip.x - 26, y: hip.y + 4 }, b: { x: hip.x + 22, y: hip.y + 4 } },
        { kind: "mat", a: add(along(shoulder, LP_TD, 14), mul(back, 5)), b: add(hip, mul(back, 5)) },
        { kind: "cable", a: railStart, b: add(railStart, mul(n, 62)) },
        { kind: "mat", a: plateEdge, b: add(plateEdge, mul(t, 44)) },
      ],
    };
  },
};

// ───────────────────────────────── cable glute kickback

const CK_STANCE = 92;
const CK_POST = 156;
const CK_HAND: Pt = { x: CK_POST - 3, y: 80 };

const cable_glute_kickback: Rig = {
  key: "cable_glute_kickback",
  concentricFirst: true,
  highlight: ["hip", "thigh"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "ankle",
  fixed: ["ankle2", "heel2", "toe2", "knee2", "hip", "shoulder", "hand"],
  pose(p) {
    // Standing leg (far side), soft knee; trunk tipped forward, hands on the frame.
    const f2 = footPlanted(CK_STANCE);
    const hip = { x: CK_STANCE - 4, y: f2.ankle.y - (L.shank + L.thigh - 2.5) };
    const knee2 = ik2(f2.ankle, hip, L.shank, L.thigh, 1);
    const td = 24;
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, -10);
    const hand = CK_HAND;
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
    // Working leg: from just in front of the hip to ~30° of hip extension behind the trunk line.
    // The knee opens from soft to almost straight as the leg goes back; the foot stays off the floor.
    const legDeg = lerp(180, 236, p);
    const ankle = along(hip, legDeg, lerp(L.shank + L.thigh - 20, L.shank + L.thigh - 3, p));
    const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
    const { toe, heel } = freeFoot(knee, ankle, lerp(-6, 18, p));
    const pulley = { x: CK_POST, y: GROUND - 6 };
    return {
      joints: { ankle, heel, toe, knee, hip, ankle2: f2.ankle, heel2: f2.heel, toe2: f2.toe, knee2, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        { kind: "post", a: { x: CK_POST, y: 30 }, b: { x: CK_POST, y: GROUND } },
        { kind: "cable", a: add(ankle, { x: 1, y: 1 }), b: pulley },
      ],
    };
  },
};

// ───────────────────────────────── cable pull-through

const PT_ANK = 118;
const PT_PULLEY: Pt = { x: 22, y: GROUND - 6 };

const cable_pull_through: Rig = {
  key: "cable_pull_through",
  concentricFirst: true,
  highlight: ["hip", "thigh"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "hip",
  fixed: ["toe", "heel", "ankle"],
  pose(p) {
    const q = 1 - p; // q = 1: hinged back at the bottom, q = 0: standing tall
    const f = footPlanted(PT_ANK);
    const knee = along(f.ankle, lerp(4, 14, q), L.shank);
    const hip = along(knee, lerp(-3, -42, q), L.thigh);
    const td = lerp(-3, 70, q);
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, -Math.max(0, td - 20) * 0.6);
    // Straight arms: rope between the thighs at the bottom, in front of the hips at the top.
    const { elbow, hand } = straightArm(shoulder, along(shoulder, lerp(172, 218, q), 10));
    return {
      joints: { ...f, knee, hip, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        { kind: "post", a: { x: PT_PULLEY.x, y: 40 }, b: { x: PT_PULLEY.x, y: GROUND } },
        { kind: "cable", a: hand, b: PT_PULLEY },
      ],
    };
  },
};

// ───────────────────────────────── 45° back extension

const BE_ANKLE: Pt = { x: 40, y: 150 };
const BE_LEG = 45;

const back_extension: Rig = {
  key: "back_extension",
  concentricFirst: true,
  highlight: ["trunk", "hip"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "shoulder",
  fixed: ["ankle", "heel", "toe", "knee", "hip"],
  pose(p) {
    const ankle = BE_ANKLE;
    const knee = along(ankle, BE_LEG, L.shank);
    const hip = along(knee, BE_LEG, L.thigh);
    // Foot flat on the angled foot plate, heels under the roller.
    const foot = soleOn(ankle, 128);
    // Trunk from hanging down in front of the pad to one straight line with the legs.
    const td = lerp(158, BE_LEG, p);
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, 0);
    const hand = handOnChest(shoulder, td);
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, -1);
    const front = dir(BE_LEG + 90); // the side of the legs that faces the pad
    const padA = add(along(hip, BE_LEG + 180, 18), mul(front, 6));
    const padB = add(along(hip, BE_LEG, 2), mul(front, 6));
    const plateA = add(foot.sole, mul(dir(128), -10));
    return {
      joints: { ankle, heel: foot.heel, toe: foot.toe, knee, hip, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        // Hip pad, frame down to the floor, foot plate and the heel roller.
        { kind: "mat", a: padA, b: padB },
        { kind: "post", a: add(padA, mul(front, 3)), b: { x: padA.x + 14, y: GROUND } },
        { kind: "mat", a: add(plateA, { x: 0, y: 2 }), b: add(foot.toe, { x: 2, y: 3 }) },
        { kind: "post", a: add(plateA, { x: 2, y: 4 }), b: { x: plateA.x + 2, y: GROUND } },
        { kind: "mat", a: add(ankle, { x: -10, y: -4 }), b: add(ankle, { x: -2, y: -10 }) },
      ],
    };
  },
};

// ───────────────────────────────── reverse hyperextension

const RH_PAD = 84;
const RH_HIP: Pt = { x: 108, y: RH_PAD - 6 };

const reverse_hyper: Rig = {
  key: "reverse_hyper",
  concentricFirst: true,
  highlight: ["hip", "thigh"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "ankle",
  fixed: ["hip", "shoulder", "hand"],
  pose(p) {
    // Face down on the pad, head toward +x; hips right at the back edge.
    const hip = RH_HIP;
    const shoulder = { x: hip.x + L.trunk, y: hip.y };
    const neck = { x: shoulder.x + L.neck, y: shoulder.y - 1 };
    const head = { x: neck.x + L.headR - 1, y: neck.y + 2 };
    const hand = { x: shoulder.x + 12, y: RH_PAD + 22 };
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, -1);
    // Straight legs swing from hanging down to level with the trunk.
    const legDeg = lerp(182, 268, p);
    const ankle = along(hip, legDeg, L.shank + L.thigh - 1.5);
    const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
    const { toe, heel } = freeFoot(knee, ankle, 30);
    // Pendulum hanging under the pad, strapped around the ankles.
    const pivot = { x: hip.x + 4, y: RH_PAD + 14 };
    const strap = add(ankle, mul(unit(sub(pivot, ankle)), 4));
    return {
      joints: { ankle, heel, toe, knee, hip, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        { kind: "bench", a: { x: hip.x + 2, y: RH_PAD }, b: { x: 192, y: RH_PAD } },
        { kind: "cable", a: pivot, b: strap },
        { kind: "dumbbell", a: strap },
      ],
    };
  },
};

// ───────────────────────────────── kneeling cable crunch

const CC_KNEE: Pt = { x: 66, y: GROUND - 4 };
const CC_PULLEY: Pt = { x: 176, y: 22 };

const cable_crunch: Rig = {
  key: "cable_crunch",
  concentricFirst: true,
  highlight: ["trunk"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "כפיפת גו" }],
  tracked: "shoulder",
  fixed: ["knee", "ankle", "toe", "heel", "hip"],
  pose(p) {
    const knee = CC_KNEE;
    const ankle = { x: knee.x - L.shank, y: GROUND - 5 };
    const heel = add(ankle, { x: 1, y: -5 });
    const toe = { x: ankle.x - 17, y: GROUND - 1 };
    // Hips stay put over the knees; the spine rounds forward and down.
    const hip = along(knee, 12, L.thigh);
    const td = lerp(16, 84, p);
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, lerp(0, 42, p));
    // Rope ends held beside the head, elbows pointing down toward the thighs.
    const hand = add(along(shoulder, td, 13), mul(dir(td + 90), 9));
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
    return {
      joints: { ankle, heel, toe, knee, hip, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        { kind: "mat", a: { x: 14, y: GROUND }, b: { x: 110, y: GROUND } },
        { kind: "post", a: { x: CC_PULLEY.x + 4, y: CC_PULLEY.y - 6 }, b: { x: CC_PULLEY.x + 4, y: GROUND } },
        { kind: "cable", a: hand, b: CC_PULLEY },
      ],
    };
  },
};

// ───────────────────────────────── decline sit-up

const DS_HIP: Pt = { x: 92, y: 118 };
const DS_SLOPE = 22; // bench decline, head end low

const decline_situp: Rig = {
  key: "decline_situp",
  concentricFirst: true,
  highlight: ["trunk"],
  angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
  tracked: "shoulder",
  fixed: ["hip", "knee", "ankle"],
  pose(p) {
    const hip = DS_HIP;
    // Thighs up toward the knee pad, shins hooked down under the rollers.
    const knee = along(hip, 62, L.thigh);
    const ankle = along(knee, 160, L.shank);
    const { toe, heel } = freeFoot(knee, ankle, 18);
    // Trunk from lying back along the bench to upright over the hips.
    const td = lerp(-90 - DS_SLOPE, 6, p);
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, lerp(20, -6, p));
    const hand = handOnChest(shoulder, td);
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, -1);
    // Bench surface under the back (fixed: it follows the lying trunk line), then the leg frame.
    const bd = -90 - DS_SLOPE;
    const under = dir(bd - 90);
    const benchLow = add(along(hip, bd, L.trunk + 24), mul(under, 4.5));
    const benchHigh = add(along(hip, bd + 180, 10), mul(under, 4.5));
    const roller = add(ankle, mul(dir(160 + 90), -5));
    return {
      joints: { ankle, heel, toe, knee, hip, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        { kind: "bench", a: benchLow, b: benchHigh },
        { kind: "post", a: benchHigh, b: add(knee, { x: 4, y: 10 }) },
        { kind: "post", a: add(knee, { x: 4, y: 10 }), b: add(roller, { x: 4, y: 6 }) },
        { kind: "mat", a: add(roller, { x: -2, y: -5 }), b: add(roller, { x: 8, y: 2 }) },
        { kind: "post", a: add(roller, { x: 4, y: 6 }), b: { x: roller.x + 4, y: GROUND } },
      ],
    };
  },
};

// ───────────────────────────────── Pallof press

const PP_ANK = 84;

const pallof_press: Rig = {
  key: "pallof_press",
  concentricFirst: true,
  highlight: ["trunk"],
  angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
  tracked: "hand",
  fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
  pose(p) {
    // Athletic stance, side-on to the cable: the anchor is beside the body, so in a side view
    // it sits right behind the chest and the cable stretches straight out with the hands.
    const f = footPlanted(PP_ANK);
    const knee = along(f.ankle, 8, L.shank);
    const hip = along(knee, -10, L.thigh);
    const td = 3;
    const shoulder = along(hip, td, L.trunk);
    const { neck, head } = headFrom(shoulder, td, -2);
    const sternum = add(shoulder, { x: 12, y: 14 });
    const reach = { x: shoulder.x + Math.sqrt((ARM - 1) ** 2 - 14 ** 2), y: shoulder.y + 14 };
    const t = clamp01(p);
    const hand = { x: lerp(sternum.x, reach.x, t), y: sternum.y };
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
    const anchor = { x: shoulder.x + 2, y: sternum.y };
    return {
      joints: { ...f, knee, hip, shoulder, neck, head, elbow, hand },
      props: [
        FLOOR,
        { kind: "post", a: { x: anchor.x, y: 26 }, b: { x: anchor.x, y: GROUND } },
        { kind: "cable", a: anchor, b: hand },
        { kind: "dumbbell", a: hand },
      ],
    };
  },
  bar(f) {
    return f.props.find((pr) => pr.kind === "dumbbell")!.a;
  },
};

// ───────────────────────────────── sled push

const SP_HIP: Pt = { x: 80, y: 110 };
const SP_TD = 46;
const SP_LIFT = 32; // heel lift: the push is driven from the balls of the feet

/** Foot at `down` degrees below level, toes forward, heel lifted behind the ankle (matches onBall). */
function footAt(ankle: Pt, down: number) {
  const f = { x: Math.cos((down * Math.PI) / 180), y: Math.sin((down * Math.PI) / 180) };
  return { ankle, toe: add(ankle, mul(f, L.foot - L.heelBack)), heel: add(ankle, mul(f, -L.heelBack)) };
}
const smooth = (t: number) => t * t * (3 - 2 * t);
const segDeg = (a: Pt, b: Pt) => (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI;
const wrap = (d: number) => ((d % 360) + 360) % 360;

// Stance endpoints: ball of the foot on the ground under the hips (front) and far behind (back).
const SP_ANKLE_Y = onBall({ x: 0, y: GROUND }, SP_LIFT).ankle.y;
const SP_REACH = L.shank + L.thigh - 1.5;
const SP_BACK_X = SP_HIP.x - Math.sqrt(SP_REACH ** 2 - (SP_ANKLE_Y - SP_HIP.y) ** 2);
const SP_FRONT_X = SP_HIP.x + 4;
const SP_STANCE = 0.55;
/** Thigh and shank directions for a planted ankle. */
function legDirs(ankle: Pt) {
  const knee = ik2(ankle, SP_HIP, L.shank, L.thigh, 1);
  return { thigh: wrap(segDeg(SP_HIP, knee)), shank: wrap(segDeg(knee, ankle)) };
}
const SP_KEYS = (() => {
  const back = legDirs({ x: SP_BACK_X, y: SP_ANKLE_Y });
  const front = legDirs({ x: SP_FRONT_X, y: SP_ANKLE_Y });
  // Swing keyframes: heel flicks up behind, then the knee drives forward, then the foot reaches down to land.
  return [
    { s: 0, ...back, down: SP_LIFT },
    { s: 0.35, thigh: 195, shank: 265, down: 62 },
    { s: 0.7, thigh: 140, shank: 235, down: 48 },
    { s: 1, ...front, down: SP_LIFT },
  ];
})();

/** One leg over a full stride; phase 0 = foot just planted under the hips. */
function sledLeg(phase: number) {
  const ph = ((phase % 1) + 1) % 1;
  if (ph <= SP_STANCE) {
    // Planted on the ball: the foot drives back along the ground until the leg is long behind the body.
    const ax = lerp(SP_FRONT_X, SP_BACK_X, ph / SP_STANCE);
    const ball = onBall({ x: ax + (L.foot - L.heelBack) * Math.cos((SP_LIFT * Math.PI) / 180), y: GROUND }, SP_LIFT);
    return { ...ball, knee: ik2(ball.ankle, SP_HIP, L.shank, L.thigh, 1) };
  }
  const s = (ph - SP_STANCE) / (1 - SP_STANCE);
  let i = 0;
  while (i < SP_KEYS.length - 2 && s > SP_KEYS[i + 1].s) i++;
  const k0 = SP_KEYS[i];
  const k1 = SP_KEYS[i + 1];
  const t = smooth((s - k0.s) / (k1.s - k0.s));
  const knee = along(SP_HIP, lerp(k0.thigh, k1.thigh, t), L.thigh);
  const ankle = along(knee, lerp(k0.shank, k1.shank, t), L.shank);
  return { ...footAt(ankle, lerp(k0.down, k1.down, t)), knee };
}

const sled_push: Rig = {
  key: "sled_push",
  concentricFirst: true,
  highlight: ["thigh", "hip"],
  angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
  tracked: "knee",
  fixed: ["hip", "shoulder", "hand"],
  pose(p) {
    // One full stride per p: the near leg plants and drives back, then swings through; the far leg
    // runs half a stride behind. p = 0 and p = 1 are the same pose.
    const hip = SP_HIP;
    const near = sledLeg(p);
    const far = sledLeg(p + 0.5);
    const knee = near.knee;
    const knee2 = far.knee;
    const shoulder = along(hip, SP_TD, L.trunk);
    const { neck, head } = headFrom(shoulder, SP_TD, -26);
    // Arms long to the upright handles.
    const hand = along(shoulder, 104, ARM - 3);
    const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
    const sledY = GROUND - 12;
    return {
      joints: {
        ankle: near.ankle, heel: near.heel, toe: near.toe, knee, hip,
        ankle2: far.ankle, heel2: far.heel, toe2: far.toe, knee2,
        shoulder, neck, head, elbow, hand,
      },
      props: [
        FLOOR,
        { kind: "post", a: add(hand, { x: 0, y: -4 }), b: { x: hand.x, y: sledY } },
        { kind: "step", a: { x: hand.x + 4, y: sledY } },
        { kind: "dumbbell", a: { x: hand.x + 10, y: sledY - 4 } },
      ],
    };
  },
};

// ───────────────────────────────── export

export const RIGS_X_MACHINE_LOWER: Record<string, Rig> = {
  hack_squat,
  smith_squat,
  belt_squat,
  seated_leg_curl,
  glute_ham_raise,
  seated_calf_raise,
  leg_press_calf_raise,
  cable_glute_kickback,
  cable_pull_through,
  back_extension,
  reverse_hyper,
  cable_crunch,
  decline_situp,
  pallof_press,
  sled_push,
};

