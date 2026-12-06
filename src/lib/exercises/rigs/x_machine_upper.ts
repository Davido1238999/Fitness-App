/*
 * Schematic animations for machine, cable and Smith exercises of the upper body:
 * chest / incline / shoulder press machines, cable flies, Smith bench press,
 * landmine press, machine and T-bar rows, assisted pull-up, straight-arm
 * pulldown, cable and preacher curls, rope pushdown, overhead cable extension
 * and the seated dip machine. Same conventions as ../rigs.ts (200 × ~180
 * canvas, y grows downward, the figure faces +x, fixed limb lengths).
 *
 * Machine handles move on an arc around the lever pivot, which is drawn as a
 * station upright ("post") from the pivot to the hands.
 */
import { L, GROUND, dir, add, sub, mul, dist, lerp, lerpPt, ik2, along, footPlanted, headFrom, legs, ARM, FLOOR } from "../rig-geometry";
import type { Rig, Prop, Pt } from "../rig-geometry";

// ───────────────────────────────── local helpers (shared ones come from ../rig-geometry)

/** Seated legs: feet flat on the floor in front of the hip, knee solved by IK. */
function seatedLegs(hip: Pt, ankleX: number) {
  const f = footPlanted(ankleX);
  const knee = ik2(f.ankle, hip, L.shank, L.thigh, 1);
  return { ...f, knee };
}

/** Keeps a hand target within reach of the shoulder so the arm keeps its length. */
function reach(shoulder: Pt, hand: Pt, max = ARM - 0.6): Pt {
  const d = dist(shoulder, hand);
  return d <= max ? hand : add(shoulder, mul(sub(hand, shoulder), max / d));
}

/**
 * Circular handle path from S to E around a lever pivot placed on the
 * perpendicular bisector of S→E, `off` units to the left (+) or right (−)
 * of the direction of travel. Returns the pivot and the point at progress p.
 */
function leverArc(S: Pt, E: Pt, off: number) {
  const m = lerpPt(S, E, 0.5);
  const d = dist(S, E);
  const u = mul(sub(E, S), 1 / d);
  const n = { x: u.y, y: -u.x }; // left of the travel direction on screen (y down)
  const C = add(m, mul(n, off));
  const R = dist(C, S);
  const aS = Math.atan2(S.y - C.y, S.x - C.x);
  let dA = Math.atan2(E.y - C.y, E.x - C.x) - aS;
  while (dA > Math.PI) dA -= 2 * Math.PI;
  while (dA < -Math.PI) dA += 2 * Math.PI;
  return { pivot: C, at: (p: number): Pt => ({ x: C.x + R * Math.cos(aS + dA * p), y: C.y + R * Math.sin(aS + dA * p) }) };
}

/** Seat, backrest and station upright for the seated machines. */
function seatProps(hip: Pt, td: number, seatY: number, backTop = L.trunk + 8, pivot?: Pt): Prop[] {
  const back = mul(dir(td - 90), 7);
  const padLow = add(add(hip, back), { x: 0, y: 2 });
  const padTop = add(along(hip, td, backTop), back);
  const frameTop = { x: padTop.x - 4, y: padTop.y - 4 };
  const props: Prop[] = [
    { kind: "bench", a: { x: hip.x - 18, y: seatY }, b: { x: hip.x + 24, y: seatY } },
    { kind: "mat", a: padLow, b: padTop },
    { kind: "post", a: { x: padLow.x - 4, y: GROUND }, b: frameTop },
  ];
  // Frame beam from the top of the upright to the lever pivot.
  if (pivot) props.push({ kind: "post", a: frameTop, b: pivot });
  return props;
}

// ───────────────────────────────── shared seated station

const SEAT_Y = 140;
const SEAT_HIP: Pt = { x: 62, y: SEAT_Y - 5 };

// Machine chest press: trunk upright on the back pad, handles from beside the chest to near lockout.
const CP_TD = -6;
const CP_SH = along(SEAT_HIP, CP_TD, L.trunk);
const CP_START = add(CP_SH, { x: 22, y: 12 });
const CP_END = add(CP_SH, along({ x: 0, y: 0 }, 95, ARM - 1.5));
const CP_ARC = leverArc(CP_START, CP_END, 46); // pivot above the hands: plate-loaded style lever

// Incline machine press: backrest reclined ~25°, handles pressed up and forward.
const IP_TD = -24;
const IP_SH = along(SEAT_HIP, IP_TD, L.trunk);
const IP_START = add(IP_SH, { x: 22, y: 2 });
const IP_END = along(IP_SH, 66, ARM - 1.5); // roughly perpendicular to the backrest
const IP_ARC = leverArc(IP_START, IP_END, 50);

// Machine shoulder press: handles from shoulder height to overhead.
const SP_TD = -5;
const SP_SH = along(SEAT_HIP, SP_TD, L.trunk);
const SP_START = add(SP_SH, { x: 21, y: -12 });
const SP_END = along(SP_SH, 4, ARM - 1.5);
const SP_ARC = leverArc(SP_START, SP_END, 60); // pivot behind the backrest

// Machine row: chest against a pad, arms long to the handles, then elbows driven back.
const MR_HIP: Pt = { x: 58, y: SEAT_Y - 5 };
const MR_TD = 6;
const MR_SH = along(MR_HIP, MR_TD, L.trunk);
const MR_START = along(MR_SH, 96, ARM - 1);
const MR_END = add(lerpPt(MR_HIP, MR_SH, 0.62), mul(dir(MR_TD + 90), 13));
const MR_ARC = leverArc(MR_START, MR_END, -70); // lever hangs from a pivot above

// Seated dip machine: handles beside the ribs pushed down beside the hips.
const DM_TD = -2;
const DM_SH = along(SEAT_HIP, DM_TD, L.trunk);
const DM_PIVOT: Pt = { x: DM_SH.x - 44, y: DM_SH.y + 30 };

// ───────────────────────────────── standing stations

const ANK = 92;

// T-bar row: hinge with the bar anchored on the floor behind, plates at the handle end.
const TB_FOOT = footPlanted(104);
const TB_KNEE = along(TB_FOOT.ankle, 12, L.shank);
const TB_HIP = along(TB_KNEE, -20, L.thigh);
const TB_TD = 60; // torso about 30° above horizontal
const TB_SH = along(TB_HIP, TB_TD, L.trunk);
const TB_ANCHOR: Pt = { x: 8, y: GROUND - 3 };
const TB_START = { x: TB_SH.x + 3, y: TB_SH.y + ARM - 1 };
const TB_R = dist(TB_ANCHOR, TB_START);
const TB_END = (() => {
  const t = add(lerpPt(TB_HIP, TB_SH, 0.62), mul(dir(TB_TD + 90), 11)); // lower chest / upper belly
  return add(TB_ANCHOR, mul(sub(t, TB_ANCHOR), TB_R / dist(t, TB_ANCHOR)));
})();
const TB_A0 = Math.atan2(TB_START.y - TB_ANCHOR.y, TB_START.x - TB_ANCHOR.x);
const TB_A1 = Math.atan2(TB_END.y - TB_ANCHOR.y, TB_END.x - TB_ANCHOR.x);

// Landmine press (staggered stance): the bar end travels on a circle around the floor anchor in front.
const LM_FRONT = footPlanted(104);
const LM_BACK = footPlanted(56);
const LM_HIP: Pt = { x: 82, y: GROUND - 4 - 78 };
const LM_TD = 12;
const LM_SH = along(LM_HIP, LM_TD, L.trunk);
// The anchor sits beyond the right edge so the bar reads as long (~3.5 arm lengths)
// and the press finishes up and forward (~30° above horizontal), not straight ahead.
const LM_ANCHOR: Pt = { x: 280, y: GROUND - 2 };
const LM_START = add(LM_SH, { x: 12, y: 10 });
const LM_R = dist(LM_ANCHOR, LM_START);
const LM_END = (() => {
  // Intersection of the bar circle with the arm's reach (upper solution).
  const r0 = ARM - 2;
  const d = dist(LM_SH, LM_ANCHOR);
  const a = (r0 * r0 - LM_R * LM_R + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, r0 * r0 - a * a));
  const u = mul(sub(LM_ANCHOR, LM_SH), 1 / d);
  const m = add(LM_SH, mul(u, a));
  const c1 = add(m, mul({ x: -u.y, y: u.x }, h));
  const c2 = add(m, mul({ x: u.y, y: -u.x }, h));
  return c1.y < c2.y ? c1 : c2;
})();
const LM_A0 = Math.atan2(LM_START.y - LM_ANCHOR.y, LM_START.x - LM_ANCHOR.x);
const LM_A1 = Math.atan2(LM_END.y - LM_ANCHOR.y, LM_END.x - LM_ANCHOR.x);

// Assisted pull-up: hands fixed on high handles, knees on a pad that rises with the body.
const AP_HAND: Pt = { x: 104, y: 16 };

// Machine preacher curl.
const PC_HIP: Pt = { x: 62, y: SEAT_Y - 5 };
const PC_TD = 14;
const PC_SH = along(PC_HIP, PC_TD, L.trunk);
const PC_UPPER = 128; // upper arm sloping down and forward along the pad
const PC_ELBOW = along(PC_SH, PC_UPPER, L.upperArm);

// ───────────────────────────────── rigs

export const RIGS_X_MACHINE_UPPER: Record<string, Rig> = {
  machine_chest_press: {
    key: "machine_chest_press",
    concentricFirst: true,
    highlight: ["trunk", "upper_arm", "shoulder"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const legsJ = seatedLegs(SEAT_HIP, SEAT_HIP.x + 44);
      const { neck, head } = headFrom(CP_SH, CP_TD);
      const hand = reach(CP_SH, CP_ARC.at(p));
      const elbow = ik2(CP_SH, hand, L.upperArm, L.forearm, 1);
      return {
        joints: { ...legsJ, hip: SEAT_HIP, shoulder: CP_SH, neck, head, elbow, hand },
        props: [
          FLOOR,
          ...seatProps(SEAT_HIP, CP_TD, SEAT_Y, L.trunk + 8, CP_ARC.pivot),
          { kind: "post", a: CP_ARC.pivot, b: hand }, // lever arm
          { kind: "post", a: { x: hand.x, y: hand.y - 7 }, b: { x: hand.x, y: hand.y + 7 } }, // vertical handle
        ],
      };
    },
  },

  incline_machine_press: {
    key: "incline_machine_press",
    concentricFirst: true,
    highlight: ["trunk", "upper_arm", "shoulder"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const legsJ = seatedLegs(SEAT_HIP, SEAT_HIP.x + 46);
      const { neck, head } = headFrom(IP_SH, IP_TD, 10);
      const hand = reach(IP_SH, IP_ARC.at(p));
      const elbow = ik2(IP_SH, hand, L.upperArm, L.forearm, 1);
      return {
        joints: { ...legsJ, hip: SEAT_HIP, shoulder: IP_SH, neck, head, elbow, hand },
        props: [
          FLOOR,
          ...seatProps(SEAT_HIP, IP_TD, SEAT_Y, L.trunk + 14, IP_ARC.pivot),
          { kind: "post", a: IP_ARC.pivot, b: hand },
          { kind: "post", a: add(hand, mul(dir(IP_TD + 90), -7)), b: add(hand, mul(dir(IP_TD + 90), 7)) },
        ],
      };
    },
  },

  // Staggered stance between low pulleys; soft-elbow arms sweep from beside the hips
  // up and forward until the hands meet at upper-chest height.
  low_to_high_cable_fly: {
    key: "low_to_high_cable_fly",
    concentricFirst: true,
    highlight: ["trunk", "shoulder", "upper_arm"],
    angles: [{ at: "shoulder", from: "hip", to: "elbow", label: "כתף" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "toe2", "heel2", "ankle2", "hip", "shoulder"],
    pose(p) {
      const front = footPlanted(108);
      const back = footPlanted(64);
      const hip = { x: 86, y: GROUND - 4 - 79 };
      const knee = ik2(front.ankle, hip, L.shank, L.thigh, 1);
      const knee2 = ik2(back.ankle, hip, L.shank, L.thigh, 1);
      const td = 6;
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td);
      const upper = lerp(168, 80, p); // from beside the hips to upper-chest height
      const elbow = along(shoulder, upper, L.upperArm);
      const hand = along(elbow, upper - 14, L.forearm); // fixed soft bend
      const anchor = { x: 8, y: GROUND - 6 };
      return {
        joints: { ...front, knee, hip, ankle2: back.ankle, toe2: back.toe, heel2: back.heel, knee2, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "post", a: { x: 6, y: GROUND }, b: { x: 6, y: 40 } }, { kind: "cable", a: hand, b: anchor }],
      };
    },
  },

  // Flat bench under a guided bar: the bar runs straight up and down between the rails.
  smith_bench_press: {
    key: "smith_bench_press",
    concentricFirst: false,
    highlight: ["trunk", "upper_arm", "shoulder"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["shoulder", "hip", "ankle", "heel", "toe"],
    pose(p) {
      const BY = 128;
      const shoulder = { x: 62, y: BY - 6 };
      const hip = { x: shoulder.x + L.trunk, y: shoulder.y + 2 };
      const ankle = { x: hip.x + 40, y: GROUND - 4 };
      const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
      const toe = { x: ankle.x + 14, y: GROUND };
      const heel = { x: ankle.x - 6, y: GROUND };
      const bx = shoulder.x + 12; // over the lower chest the whole way
      const top = { x: bx, y: shoulder.y - Math.sqrt((ARM - 1) ** 2 - 12 * 12) };
      const chest = { x: bx, y: shoulder.y - 13 };
      const bar = lerpPt(top, chest, p);
      const elbow = ik2(shoulder, bar, L.upperArm, L.forearm, 1);
      const neck = { x: shoulder.x - L.neck, y: shoulder.y };
      const head = { x: neck.x - L.headR, y: neck.y - 1 };
      return {
        joints: { shoulder, hip, knee, ankle, toe, heel, elbow, hand: bar, neck, head },
        props: [
          FLOOR,
          { kind: "post", a: { x: bx, y: GROUND }, b: { x: bx, y: 18 } }, // guide rail
          { kind: "post", a: { x: bx - 16, y: 18 }, b: { x: bx + 16, y: 18 } },
          { kind: "bench", a: { x: 34, y: BY }, b: { x: 130, y: BY } },
          { kind: "bar", a: bar },
        ],
      };
    },
    bar: (f) => f.props.find((p) => p.kind === "bar")!.a,
  },

  machine_shoulder_press: {
    key: "machine_shoulder_press",
    concentricFirst: true,
    highlight: ["shoulder", "upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const legsJ = seatedLegs(SEAT_HIP, SEAT_HIP.x + 44);
      const { neck, head } = headFrom(SP_SH, SP_TD);
      const hand = reach(SP_SH, SP_ARC.at(p));
      const elbow = ik2(SP_SH, hand, L.upperArm, L.forearm, 1);
      return {
        joints: { ...legsJ, hip: SEAT_HIP, shoulder: SP_SH, neck, head, elbow, hand },
        props: [
          FLOOR,
          ...seatProps(SEAT_HIP, SP_TD, SEAT_Y, L.trunk + 8, SP_ARC.pivot),
          { kind: "post", a: SP_ARC.pivot, b: hand },
          { kind: "post", a: { x: hand.x - 6, y: hand.y }, b: { x: hand.x + 6, y: hand.y } },
        ],
      };
    },
  },

  // Staggered stance, one hand on the end of a bar anchored on the floor in front;
  // the end is pressed up and forward on its arc until the arm is long.
  landmine_press: {
    key: "landmine_press",
    concentricFirst: true,
    highlight: ["shoulder", "upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "toe2", "heel2", "ankle2", "hip", "shoulder"],
    pose(p) {
      const knee = ik2(LM_FRONT.ankle, LM_HIP, L.shank, L.thigh, 1);
      const knee2 = ik2(LM_BACK.ankle, LM_HIP, L.shank, L.thigh, 1);
      const { neck, head } = headFrom(LM_SH, LM_TD);
      const a = lerp(LM_A0, LM_A1, p);
      const hand = reach(LM_SH, { x: LM_ANCHOR.x + LM_R * Math.cos(a), y: LM_ANCHOR.y + LM_R * Math.sin(a) });
      const elbow = ik2(LM_SH, hand, L.upperArm, L.forearm, 1);
      // Bar sleeve just past the hand (toward the lifter) with the plate on it.
      const u = mul(sub(hand, LM_ANCHOR), 1 / LM_R);
      const sleeve = add(hand, mul(u, -30));
      // Visible part of the bar: from the hand end to where it leaves the canvas.
      const exitT = (199 - hand.x) / (LM_ANCHOR.x - hand.x);
      const barOut = lerpPt(hand, LM_ANCHOR, exitT);
      return {
        joints: { ...LM_FRONT, knee, hip: LM_HIP, ankle2: LM_BACK.ankle, toe2: LM_BACK.toe, heel2: LM_BACK.heel, knee2, shoulder: LM_SH, neck, head, elbow, hand },
        props: [FLOOR, { kind: "post", a: barOut, b: add(hand, mul(u, 4)) }, { kind: "bar", a: sleeve }],
      };
    },
  },

  machine_row: {
    key: "machine_row",
    concentricFirst: true,
    highlight: ["trunk", "upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const legsJ = seatedLegs(MR_HIP, MR_HIP.x + 46);
      const { neck, head } = headFrom(MR_SH, MR_TD);
      const hand = reach(MR_SH, MR_ARC.at(p));
      const elbow = ik2(MR_SH, hand, L.upperArm, L.forearm, 1);
      // Chest pad in front of the sternum on its own upright.
      const padC = add(lerpPt(MR_HIP, MR_SH, 0.72), mul(dir(MR_TD + 90), 9));
      const padTop = along(padC, MR_TD, 14);
      const padLow = along(padC, MR_TD + 180, 14);
      return {
        joints: { ...legsJ, hip: MR_HIP, shoulder: MR_SH, neck, head, elbow, hand },
        props: [
          FLOOR,
          { kind: "bench", a: { x: MR_HIP.x - 20, y: SEAT_Y }, b: { x: MR_HIP.x + 22, y: SEAT_Y } },
          { kind: "post", a: { x: 162, y: GROUND }, b: { x: 162, y: MR_ARC.pivot.y - 6 } }, // machine frame
          { kind: "post", a: { x: 162, y: MR_ARC.pivot.y - 6 }, b: MR_ARC.pivot },
          { kind: "mat", a: padTop, b: padLow },
          { kind: "post", a: padLow, b: { x: padLow.x + 10, y: padLow.y + 18 } },
          { kind: "post", a: MR_ARC.pivot, b: hand },
        ],
      };
    },
  },

  t_bar_row: {
    key: "t_bar_row",
    concentricFirst: true,
    highlight: ["trunk", "upper_arm"],
    angles: [
      { at: "elbow", from: "shoulder", to: "hand", label: "מרפק" },
      { at: "hip", from: "knee", to: "shoulder", label: "ירך" },
    ],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const a = lerp(TB_A0, TB_A1, p);
      const hand = reach(TB_SH, { x: TB_ANCHOR.x + TB_R * Math.cos(a), y: TB_ANCHOR.y + TB_R * Math.sin(a) });
      const elbow = ik2(TB_SH, hand, L.upperArm, L.forearm, 1);
      const { neck, head } = headFrom(TB_SH, TB_TD, -26);
      const u = mul(sub(hand, TB_ANCHOR), 1 / TB_R);
      const plate = add(hand, mul(u, -16)); // plates loaded just behind the handle
      return {
        joints: { ...TB_FOOT, knee: TB_KNEE, hip: TB_HIP, shoulder: TB_SH, neck, head, elbow, hand },
        props: [
          FLOOR,
          { kind: "post", a: TB_ANCHOR, b: add(hand, mul(u, 3)) },
          { kind: "post", a: { x: hand.x - 6, y: hand.y }, b: { x: hand.x + 6, y: hand.y } }, // handle
          { kind: "bar", a: plate },
        ],
      };
    },
    bar: (f) => f.props.find((p) => p.kind === "bar")!.a,
  },

  assisted_pullup: {
    key: "assisted_pullup",
    concentricFirst: true,
    highlight: ["trunk", "upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "shoulder",
    fixed: ["hand"],
    pose(p) {
      const hand = AP_HAND;
      const shoulder = { x: hand.x - lerp(8, 14, p), y: hand.y + lerp(55.4, 20, p) };
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
      const td = lerp(-4, -10, p);
      const hip = along(shoulder, 180 + td, L.trunk);
      const knee = along(hip, 176, L.thigh);
      const ankle = along(knee, -88, L.shank); // shins resting back along the pad
      const toe = add(ankle, { x: -9, y: 3 });
      const heel = add(ankle, { x: 1, y: -6 });
      const { neck, head } = headFrom(shoulder, td, lerp(0, -4, p));
      const padY = knee.y + 4;
      return {
        joints: { hand, shoulder, elbow, hip, knee, ankle, toe, heel, neck, head },
        props: [
          FLOOR,
          { kind: "post", a: { x: 22, y: GROUND }, b: { x: 22, y: hand.y - 4 } }, // machine upright
          { kind: "post", a: { x: 22, y: hand.y - 4 }, b: { x: hand.x, y: hand.y - 4 } },
          { kind: "post", a: { x: hand.x, y: hand.y - 4 }, b: hand },
          { kind: "mat", a: { x: ankle.x - 6, y: padY }, b: { x: knee.x + 6, y: padY } },
          { kind: "post", a: { x: knee.x - 8, y: padY + 2 }, b: { x: 22, y: 150 } }, // pad lever on its pivot
        ],
      };
    },
  },

  straight_arm_pulldown: {
    key: "straight_arm_pulldown",
    concentricFirst: true,
    highlight: ["trunk", "upper_arm"],
    angles: [{ at: "shoulder", from: "hip", to: "elbow", label: "כתף" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const g = legs(78, 8, -14);
      const td = 24; // slight hip hinge
      const shoulder = along(g.hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -10);
      const upper = lerp(76, 174, p); // hands start at about eye level
      const elbow = along(shoulder, upper, L.upperArm);
      const hand = along(elbow, upper - 6, L.forearm); // elbows soft and fixed
      const anchor = { x: 190, y: 4 };
      return {
        joints: { ...g, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "post", a: { x: 194, y: GROUND }, b: { x: 194, y: 4 } }, { kind: "cable", a: hand, b: anchor }],
      };
    },
  },

  cable_curl: {
    key: "cable_curl",
    concentricFirst: true,
    highlight: ["upper_arm", "forearm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder", "elbow"],
    pose(p) {
      const g = legs(ANK, 0, 0);
      const shoulder = along(g.hip, 0, L.trunk);
      const elbow = along(shoulder, 178, L.upperArm); // upper arm pinned to the side
      const hand = along(elbow, lerp(168, 32, p), L.forearm);
      const { neck, head } = headFrom(shoulder, 0);
      const anchor = { x: 150, y: GROUND - 8 };
      return {
        joints: { ...g, shoulder, neck, head, elbow, hand },
        props: [
          FLOOR,
          { kind: "post", a: { x: 156, y: GROUND }, b: { x: 156, y: 60 } },
          { kind: "cable", a: hand, b: anchor },
          { kind: "post", a: { x: hand.x, y: hand.y - 4 }, b: { x: hand.x, y: hand.y + 4 } }, // straight bar end-on
        ],
      };
    },
  },

  machine_preacher_curl: {
    key: "machine_preacher_curl",
    concentricFirst: true,
    highlight: ["upper_arm", "forearm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder", "elbow"],
    pose(p) {
      const legsJ = seatedLegs(PC_HIP, PC_HIP.x + 46);
      const { neck, head } = headFrom(PC_SH, PC_TD, 6);
      // From an almost straight arm down the pad to a full curl toward the shoulder.
      const hand = along(PC_ELBOW, lerp(PC_UPPER + 26, -8, p), L.forearm);
      // Arm pad under the upper arm, sloping down-forward from the armpit to just past the elbow.
      const below = mul(dir(PC_UPPER + 90), 5);
      const padTop = add(along(PC_SH, PC_UPPER, 4), below);
      const padLow = add(along(PC_SH, PC_UPPER, L.upperArm + 6), below);
      return {
        joints: { ...legsJ, hip: PC_HIP, shoulder: PC_SH, neck, head, elbow: PC_ELBOW, hand },
        props: [
          FLOOR,
          { kind: "bench", a: { x: PC_HIP.x - 18, y: SEAT_Y }, b: { x: PC_HIP.x + 22, y: SEAT_Y } },
          { kind: "post", a: { x: 142, y: GROUND }, b: { x: 142, y: padLow.y + 4 } },
          { kind: "post", a: { x: 142, y: padLow.y + 4 }, b: padLow },
          { kind: "mat", a: padTop, b: padLow },
          { kind: "post", a: add(PC_ELBOW, below), b: hand }, // lever turning about the elbow
        ],
      };
    },
  },

  rope_pushdown: {
    key: "rope_pushdown",
    concentricFirst: true,
    highlight: ["upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder", "elbow"],
    pose(p) {
      const g = legs(84, 6, -6);
      const td = 10; // slight forward lean
      const shoulder = along(g.hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -6);
      const elbow = along(shoulder, 176, L.upperArm); // elbow tucked at the side
      const hand = along(elbow, lerp(74, 178, p), L.forearm);
      const anchor = { x: 128, y: 6 };
      // Rope ends: together at the chest, split apart at the bottom (seen as a short fork).
      const split = lerp(1, 6, p);
      return {
        joints: { ...g, shoulder, neck, head, elbow, hand },
        props: [
          FLOOR,
          { kind: "post", a: { x: 150, y: GROUND }, b: { x: 150, y: 4 } },
          { kind: "post", a: { x: 150, y: 4 }, b: { x: anchor.x, y: 4 } },
          { kind: "cable", a: add(hand, { x: -split, y: -2 }), b: anchor },
          { kind: "cable", a: add(hand, { x: split, y: -2 }), b: anchor },
        ],
      };
    },
  },

  overhead_cable_triceps: {
    key: "overhead_cable_triceps",
    concentricFirst: true,
    highlight: ["upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "toe2", "heel2", "ankle2", "hip", "shoulder", "elbow"],
    pose(p) {
      const front = footPlanted(104);
      const back = footPlanted(62);
      const hip = { x: 82, y: GROUND - 4 - 78 };
      const knee = ik2(front.ankle, hip, L.shank, L.thigh, 1);
      const knee2 = ik2(back.ankle, hip, L.shank, L.thigh, 1);
      const td = 32; // torso leaning into the cable's pull
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -20);
      const upper = 56; // upper arms beside the head, pointing forward and up
      const elbow = along(shoulder, upper, L.upperArm);
      const hand = along(elbow, lerp(upper - 126, upper - 4, p), L.forearm);
      const anchor = { x: 8, y: 52 };
      return {
        joints: { ...front, knee, hip, ankle2: back.ankle, toe2: back.toe, heel2: back.heel, knee2, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "post", a: { x: 4, y: GROUND }, b: { x: 4, y: 20 } }, { kind: "cable", a: hand, b: anchor }],
      };
    },
  },

  seated_dip_machine: {
    key: "seated_dip_machine",
    concentricFirst: true,
    highlight: ["upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder"],
    pose(p) {
      const legsJ = seatedLegs(SEAT_HIP, SEAT_HIP.x + 44);
      const { neck, head } = headFrom(DM_SH, DM_TD);
      // Elbows bent behind the body with the handles beside the ribs, pressed down
      // until the arms are long beside the hips.
      const upper = lerp(-132, -176, p);
      const elbow = along(DM_SH, upper, L.upperArm);
      const hand = along(elbow, lerp(112, 178, p), L.forearm);
      return {
        joints: { ...legsJ, hip: SEAT_HIP, shoulder: DM_SH, neck, head, elbow, hand },
        props: [
          FLOOR,
          ...seatProps(SEAT_HIP, DM_TD, SEAT_Y),
          { kind: "post", a: { x: hand.x - 4, y: hand.y }, b: { x: hand.x + 9, y: hand.y } }, // handle
          { kind: "post", a: DM_PIVOT, b: hand }, // lever to the pivot behind the backrest
        ],
      };
    },
  },
};
