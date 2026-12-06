/*
 * Schematic animations for pressing and shoulder exercises:
 * incline dumbbell press, cable fly, dips, seated dumbbell shoulder press,
 * lateral raise and face pull. Same conventions as ../rigs.ts (200 × ~180
 * canvas, y grows downward, the figure faces +x, fixed limb lengths).
 *
 * Side view only: movements that happen across the body (fly, lateral raise)
 * are drawn as their projection onto a believable side-view arc.
 */
import { L, GROUND, dir, add, sub, mul, lerp, lerpPt, ik2, along, footPlanted, headFrom, legs, ARM, FLOOR } from "../rig-geometry";
import type { Rig, Prop, Pt, Frame } from "../rig-geometry";

// ───────────────────────────────── local helpers (shared ones come from ../rig-geometry)

const ANK = 92;

/** Seated legs: feet flat on the floor in front of the hip, knee solved by IK. */
function seatedLegs(hip: Pt, ankleX: number) {
  const f = footPlanted(ankleX);
  const knee = ik2(f.ankle, hip, L.shank, L.thigh, 1);
  return { ...f, knee };
}
const findLoad = (f: Frame) => f.props.find((p) => p.kind === "dumbbell" || p.kind === "bar")!.a;

// ───────────────────────────────── rigs

export const RIGS_PUSH: Record<string, Rig> = {
  // Lying on a ~30° incline bench, dumbbells pressed straight up over the upper chest.
  incline_db_press: {
    key: "incline_db_press",
    concentricFirst: false,
    highlight: ["trunk", "upper_arm", "shoulder"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["shoulder", "hip", "ankle", "toe", "heel"],
    pose(p) {
      const td = -60; // trunk 30° above horizontal, head toward -x
      const hip = { x: 104, y: 130 };
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, 8);
      const legsJ = seatedLegs(hip, hip.x + 46);
      // Top: arm straight up over the shoulder. Bottom: elbow drops to about the bench
      // line while the forearm stays close to vertical under the dumbbell.
      const elbow = along(shoulder, lerp(3, 125, p), L.upperArm);
      const hand = along(elbow, lerp(3, 12, p), L.forearm);
      // Back pad runs along the trunk, just behind it; the seat sits under the hip.
      const back = mul(dir(td - 90), 7);
      const padTop = add(along(hip, td, L.trunk + 16), back);
      const padLow = add(hip, back);
      return {
        joints: { ...legsJ, hip, shoulder, neck, head, elbow, hand },
        props: [
          FLOOR,
          { kind: "bench", a: padTop, b: padLow },
          { kind: "bench", a: { x: padLow.x - 2, y: hip.y + 7 }, b: { x: hip.x + 22, y: hip.y + 7 } },
          { kind: "dumbbell", a: hand },
        ],
      };
    },
    bar: findLoad,
  },

  // Staggered stance between two cable stacks; arms sweep from open (behind the
  // body line) to meeting in front of the chest with a fixed, soft elbow bend.
  cable_fly: {
    key: "cable_fly",
    concentricFirst: true,
    highlight: ["trunk", "shoulder", "upper_arm"],
    angles: [{ at: "shoulder", from: "hip", to: "elbow", label: "כתף" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "toe2", "heel2", "ankle2", "hip", "shoulder"],
    pose(p) {
      const front = footPlanted(112);
      const toe2 = { x: 66, y: GROUND };
      const ankle2 = { x: toe2.x - 13, y: GROUND - 8 };
      const heel2 = { x: ankle2.x - 4, y: ankle2.y - 3 };
      const hip = { x: 92, y: GROUND - 4 - 76 };
      const knee = ik2(front.ankle, hip, L.shank, L.thigh, 1);
      const knee2 = ik2(ankle2, hip, L.shank, L.thigh, 1);
      const td = 14; // slight forward lean
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td);
      // Horizontal adduction seen from the side: the hand stays at chest height. Open, the
      // arm is out to the side, so from the side the hand sits by the chest with the elbow
      // drawn back behind the torso; it then sweeps forward until the hands meet in front
      // of the chest with a soft elbow.
      const start = add(shoulder, { x: 2, y: 24 });
      const ctrl = add(shoulder, { x: 24, y: 28 });
      const end = add(shoulder, { x: 49, y: 16 });
      const hand = lerpPt(lerpPt(start, ctrl, p), lerpPt(ctrl, end, p), p);
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1); // elbow back and below the hand line
      // Cable comes from a stack behind, at shoulder height.
      const anchor = { x: 6, y: shoulder.y + 4 };
      return {
        joints: { ...front, knee, hip, ankle2, knee2, toe2, heel2, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "cable", a: hand, b: anchor }],
      };
    },
  },

  // Supported on parallel bars, slight forward lean, knees bent with the feet behind.
  dips: {
    key: "dips",
    concentricFirst: false,
    highlight: ["trunk", "upper_arm", "shoulder"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "shoulder",
    fixed: ["hand"],
    pose(p) {
      const hand = { x: 96, y: 92 };
      const top = { x: hand.x + 1, y: hand.y - (ARM - 1) };
      const bottom = { x: hand.x + 19, y: hand.y - 35 }; // shoulder ≈ elbow height, elbow ~90°
      const shoulder = lerpPt(top, bottom, p);
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1); // elbow points back
      const lean = lerp(10, 26, p);
      const hip = along(shoulder, 180 + lean, L.trunk);
      const knee = along(hip, 172 + lean * 0.4, L.thigh);
      const ankle = along(knee, -112 + lean * 0.4, L.shank);
      const toe = along(ankle, 165 + lean * 0.4, 12);
      const { neck, head } = headFrom(shoulder, lean, -lean * 0.4);
      return {
        joints: { hand, shoulder, elbow, hip, knee, ankle, toe, neck, head },
        props: [
          FLOOR,
          // Uprights at both ends of the parallel bar.
          { kind: "post", a: { x: hand.x - 38, y: hand.y }, b: { x: hand.x - 38, y: GROUND } },
          { kind: "post", a: { x: hand.x + 38, y: hand.y }, b: { x: hand.x + 38, y: GROUND } },
          { kind: "pullbar", a: hand },
        ],
      };
    },
  },

  // Seated on an upright bench, dumbbells from shoulder height to lockout overhead.
  db_shoulder_press: {
    key: "db_shoulder_press",
    concentricFirst: true,
    highlight: ["shoulder", "upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "bar",
    fixed: ["hip", "shoulder", "ankle", "toe", "heel"],
    pose(p) {
      const hip = { x: 82, y: 134 };
      const td = -3;
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td);
      const legsJ = seatedLegs(hip, hip.x + 46);
      // Start: dumbbell just above shoulder level with the elbow a little in front of
      // the body; the forearm stays near vertical under the weight up to lockout.
      const elbow = along(shoulder, lerp(118, 3, p), L.upperArm);
      const hand = along(elbow, lerp(-12, 2, p), L.forearm);
      const seatY = hip.y + 6;
      return {
        joints: { ...legsJ, hip, shoulder, neck, head, elbow, hand },
        props: [
          FLOOR,
          { kind: "bench", a: { x: hip.x - 16, y: seatY }, b: { x: hip.x + 22, y: seatY } },
          // Upright back rest.
          { kind: "mat", a: { x: hip.x - 8, y: seatY - 2 }, b: { x: hip.x - 11, y: seatY - 62 } },
          { kind: "dumbbell", a: hand },
        ],
      };
    },
    bar: findLoad,
  },

  // Standing; arm rises in the scapular plane (slightly forward) to shoulder height.
  lateral_raise: {
    key: "lateral_raise",
    concentricFirst: true,
    highlight: ["shoulder", "upper_arm"],
    angles: [{ at: "shoulder", from: "hip", to: "elbow", label: "כתף" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "hip", "shoulder"],
    pose(p) {
      const g = legs(ANK, 0, 0);
      const td = 3;
      const shoulder = along(g.hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td);
      const upper = lerp(174, 94, p);
      const elbow = along(shoulder, upper, L.upperArm);
      const hand = along(elbow, upper - 8, L.forearm); // soft elbow
      return {
        joints: { ...g, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "dumbbell", a: hand }],
      };
    },
  },

  // Standing facing a cable at face height; rope pulled to the face, elbows high and back.
  face_pull: {
    key: "face_pull",
    concentricFirst: true,
    highlight: ["shoulder", "upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "hand",
    fixed: ["toe", "heel", "ankle", "toe2", "heel2", "ankle2", "hip", "shoulder"],
    pose(p) {
      const front = footPlanted(98);
      const back = footPlanted(70);
      const hip = { x: 80, y: GROUND - 4 - 79 };
      const knee = ik2(front.ankle, hip, L.shank, L.thigh, 1);
      const knee2 = ik2(back.ankle, hip, L.shank, L.thigh, 1);
      const td = -5; // slight lean back against the load
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td);
      const anchor = { x: 196, y: shoulder.y - 14 };
      const toAnchor = sub(anchor, shoulder);
      const reach = mul(toAnchor, (ARM - 2) / Math.hypot(toAnchor.x, toAnchor.y));
      const start = add(shoulder, reach);
      // Rope ends up at the face; the hands travel on a slight arc so the elbows stay
      // at shoulder height or higher the whole way (never dropping into a row).
      const end = add(shoulder, { x: 1, y: -24 });
      const ctrl = add(shoulder, { x: 40, y: -34 });
      const hand = lerpPt(lerpPt(start, ctrl, p), lerpPt(ctrl, end, p), p);
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
      return {
        joints: {
          ...front, knee, hip,
          ankle2: back.ankle, toe2: back.toe, heel2: back.heel, knee2,
          shoulder, neck, head, elbow, hand,
        },
        props: [FLOOR, { kind: "cable", a: hand, b: anchor }],
      };
    },
  },
};
