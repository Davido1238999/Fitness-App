/*
 * Schematic animations for pulling and arm-isolation exercises:
 * lat pulldown, one-arm dumbbell row, seated cable row, hammer curl and
 * overhead triceps extension. Same conventions as ../rigs.ts (200 × ~180
 * canvas, y grows downward, the figure faces +x, fixed limb lengths).
 */
import { L, GROUND, dir, add, mul, lerp, lerpPt, ik2, along, footPlanted, headFrom, legs, ARM, FLOOR } from "../rig-geometry";
import type { Rig, Prop, Pt, Frame } from "../rig-geometry";

// ───────────────────────────────── local helpers (shared ones come from ../rig-geometry)

const ANK = 92;

/** Upright standing legs (straight knees, vertical shins). */
const standingLegs = (ankleX: number) => legs(ankleX, 0, 0);
const loadOf = (f: Frame) => f.props.find((p) => p.kind === "dumbbell")!.a;

// ───────────────────────────────── seated lat pulldown

const PD_SEAT_Y = 136;
const PD_HIP: Pt = { x: 70, y: PD_SEAT_Y - 4 };
const PD_ANKLE_X = 114;
const pdTrunk = (p: number) => lerp(-9, -15, p); // slight lean back that grows a little during the pull
const pdStartHand = (() => {
  const s = along(PD_HIP, pdTrunk(0), L.trunk);
  return along(s, 9, ARM - 0.5); // arms straight up to the bar, slightly in front of the face
})();
const pdEndHand = (() => {
  const td = pdTrunk(1);
  const s = along(PD_HIP, td, L.trunk);
  // Bar at the collarbone: just in front of and slightly above the shoulder joint.
  return add(add(s, mul(dir(td + 90), 15)), mul(dir(td), 3));
})();
const PD_ANCHOR: Pt = { x: pdStartHand.x, y: 2 };

// ───────────────────────────────── one-arm dumbbell row

const ROW_BENCH_Y = 144;
const ROW_KNEE2: Pt = { x: 66, y: ROW_BENCH_Y - 4 };
const ROW_HIP: Pt = { x: ROW_KNEE2.x, y: ROW_KNEE2.y - L.thigh }; // kneeling thigh is vertical
const ROW_TRUNK = 76; // back nearly parallel to the floor, shoulders a little higher than the hips
const ROW_SHOULDER = along(ROW_HIP, ROW_TRUNK, L.trunk);

// ───────────────────────────────── seated cable row

const CR_SEAT_Y = 150;
const CR_HIP: Pt = { x: 58, y: CR_SEAT_Y - 5 };
const CR_PLATE_X = 156; // centre of the foot platform / pulley housing
const CR_PLATE_TOP = 124;
const CR_ANKLE: Pt = { x: CR_PLATE_X - 18 - 5, y: 152 };
const crTrunk = (p: number) => lerp(12, -4, p); // slight forward reach at the stretch, upright at the finish
const crStartHand = (() => {
  const s = along(CR_HIP, crTrunk(0), L.trunk);
  return along(s, 98, ARM - 0.5); // arms straight forward toward the pulley
})();
const crEndHand = (() => {
  const td = crTrunk(1);
  return add(lerpPt(CR_HIP, along(CR_HIP, td, L.trunk), 0.42), mul(dir(td + 90), 9)); // handle at the belly
})();
const CR_ANCHOR: Pt = { x: CR_PLATE_X - 12, y: CR_PLATE_TOP + 6 };

// ───────────────────────────────── seated overhead triceps extension

const OT_SEAT_Y = 136;
const OT_HIP: Pt = { x: 76, y: OT_SEAT_Y - 4 };

export const RIGS_PULL: Record<string, Rig> = {
  lat_pulldown: {
    key: "lat_pulldown",
    concentricFirst: true,
    highlight: ["trunk", "upper_arm"],
    angles: [
      { at: "elbow", from: "shoulder", to: "hand", label: "מרפק" },
      { at: "shoulder", from: "hip", to: "elbow", label: "כתף" },
    ],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "knee", "hip"],
    pose(p) {
      const f = footPlanted(PD_ANKLE_X);
      const knee = ik2(f.ankle, PD_HIP, L.shank, L.thigh, 1);
      const td = pdTrunk(p);
      const shoulder = along(PD_HIP, td, L.trunk);
      const hand = lerpPt(pdStartHand, pdEndHand, p);
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
      // Neutral neck; the chin lifts slightly so the bar clears the face.
      const { neck, head } = headFrom(shoulder, td, lerp(0, 8, p));
      return {
        joints: { ...f, knee, hip: PD_HIP, shoulder, neck, head, elbow, hand },
        props: [
          FLOOR,
          { kind: "bench", a: { x: 46, y: PD_SEAT_Y }, b: { x: 90, y: PD_SEAT_Y } },
          { kind: "cable", a: hand, b: PD_ANCHOR },
        ],
      };
    },
  },

  db_row: {
    key: "db_row",
    concentricFirst: true,
    highlight: ["trunk", "upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder", "knee2", "ankle2"],
    pose(p) {
      // Support side: knee and shin resting on the bench.
      const knee2 = ROW_KNEE2;
      const ankle2 = { x: knee2.x - L.shank, y: knee2.y };
      const toe2 = { x: ankle2.x - 14, y: ROW_BENCH_Y - 1 };
      const heel2 = { x: ankle2.x + 1, y: ankle2.y - 6 };
      // Standing leg beside the bench, knee softly bent.
      const f = footPlanted(90); // just past the end of the bench
      const knee = ik2(f.ankle, ROW_HIP, L.shank, L.thigh, 1);
      const shoulder = ROW_SHOULDER;
      // Working arm: hangs straight, then pulls the dumbbell back toward the hip.
      const hang = { x: shoulder.x + 2, y: shoulder.y + ARM - 0.5 };
      const top = add(lerpPt(ROW_HIP, shoulder, 0.4), mul(dir(ROW_TRUNK + 90), 15)); // dumbbell beside the lower ribs, toward the hip
      const hand = lerpPt(hang, top, p);
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
      const { neck, head } = headFrom(shoulder, ROW_TRUNK, 8);
      // Support arm (far side): straight, from the shoulder down to the bench pad.
      const support = { x: shoulder.x + 16, y: ROW_BENCH_Y - 2 };
      return {
        joints: { ...f, knee, hip: ROW_HIP, knee2, ankle2, toe2, heel2, shoulder, neck, head, elbow, hand },
        props: [
          FLOOR,
          // The bench runs under the torso: the knee and the far hand both rest on it.
          { kind: "bench", a: { x: 14, y: ROW_BENCH_Y }, b: { x: shoulder.x + 28, y: ROW_BENCH_Y } },
          { kind: "limb", a: shoulder, b: support },
          { kind: "dumbbell", a: hand },
        ],
      };
    },
    bar: loadOf,
  },

  seated_cable_row: {
    key: "seated_cable_row",
    concentricFirst: true,
    highlight: ["trunk", "upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "knee", "hip"],
    pose(p) {
      // Feet pressed against the platform, knees slightly bent.
      const ankle = CR_ANKLE;
      const heel = { x: ankle.x + 3, y: ankle.y + 6 };
      const toe = { x: heel.x + 3, y: heel.y - 25 };
      const knee = ik2(ankle, CR_HIP, L.shank, L.thigh, 1);
      const td = crTrunk(p);
      const shoulder = along(CR_HIP, td, L.trunk);
      const hand = lerpPt(crStartHand, crEndHand, p);
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
      const { neck, head } = headFrom(shoulder, td, -td * 0.6);
      return {
        joints: { toe, heel, ankle, knee, hip: CR_HIP, shoulder, neck, head, elbow, hand },
        props: [
          FLOOR,
          { kind: "bench", a: { x: 20, y: CR_SEAT_Y }, b: { x: 84, y: CR_SEAT_Y } },
          { kind: "step", a: { x: CR_PLATE_X, y: CR_PLATE_TOP }, b: { x: CR_PLATE_X + 18, y: GROUND } },
          { kind: "cable", a: hand, b: CR_ANCHOR },
        ],
      };
    },
  },

  hammer_curl: {
    key: "hammer_curl",
    concentricFirst: true,
    highlight: ["upper_arm", "forearm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder", "elbow"],
    pose(p) {
      const g = standingLegs(ANK);
      const shoulder = along(g.hip, 0, L.trunk);
      const elbow = along(shoulder, 179, L.upperArm); // elbow pinned at the side
      const hand = along(elbow, lerp(174, 28, p), L.forearm);
      const { neck, head } = headFrom(shoulder, 0);
      return { joints: { ...g, shoulder, neck, head, elbow, hand }, props: [FLOOR, { kind: "dumbbell", a: hand }] };
    },
    bar: loadOf,
  },

  overhead_triceps_ext: {
    key: "overhead_triceps_ext",
    concentricFirst: false,
    highlight: ["upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["toe", "heel", "ankle", "knee", "hip", "shoulder", "elbow"],
    pose(p) {
      // Seated on a bench with a stable, upright back (keeps the dumbbell inside the frame).
      const f = footPlanted(OT_HIP.x + L.thigh + 4);
      const knee = ik2(f.ankle, OT_HIP, L.shank, L.thigh, 1);
      const shoulder = along(OT_HIP, 0, L.trunk);
      const upperDeg = 10; // upper arm beside the head, elbow pointing up and slightly forward
      const elbow = along(shoulder, upperDeg, L.upperArm);
      // p = 0 arms extended overhead, p = 1 dumbbell lowered behind the head (~45° at the elbow).
      const hand = along(elbow, lerp(upperDeg - 6, upperDeg - 135, p), L.forearm);
      const { neck, head } = headFrom(shoulder, 0, 6);
      return {
        joints: { ...f, knee, hip: OT_HIP, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "bench", a: { x: OT_HIP.x - 26, y: OT_SEAT_Y }, b: { x: OT_HIP.x + 16, y: OT_SEAT_Y } }, { kind: "dumbbell", a: hand }],
      };
    },
    bar: loadOf,
  },
};
