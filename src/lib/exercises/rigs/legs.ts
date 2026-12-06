/*
 * Schematic animations for leg machines, split squats and two core drills.
 * Same conventions as ../rigs.ts: 200 x ~180 canvas, y grows downward,
 * the figure faces +x, ground at GROUND. Limb lengths come from L and are
 * kept constant on every frame (checked by scripts/validate-rigs.ts).
 */
import {
  L, GROUND, dir, add, sub, mul, dist, lerp, lerpPt, ik2, along, footPlanted, headFrom, trunkDeg, straightArm, ARM, FLOOR,
  type Rig, type Prop, type Pt,
} from "../rig-geometry";

// ───────────────────────────────── local helpers (shared ones come from ../rig-geometry)

/**
 * Foot hanging off the shank (no ground contact). The foot sits at a right
 * angle to the shank, pointing the way the toes point when standing; `plantar`
 * tips the toes further away from the shin (degrees).
 */
function freeFoot(knee: Pt, ankle: Pt, plantar = 0) {
  const s = mul(sub(ankle, knee), 1 / dist(ankle, knee));
  const a = (plantar * Math.PI) / 180;
  // Standing: shank points down (0,1), foot points forward (1,0) → f = (s.y, -s.x), then tipped by `plantar`.
  const f0 = { x: s.y, y: -s.x };
  const f = { x: f0.x * Math.cos(a) + s.x * Math.sin(a), y: f0.y * Math.cos(a) + s.y * Math.sin(a) };
  return { toe: add(add(ankle, mul(f, L.foot - L.heelBack - 2)), mul(s, 3)), heel: add(add(ankle, mul(f, -L.heelBack)), mul(s, 3)) };
}

// ───────────────────────────────── rigs

export const RIGS_LEGS: Record<string, Rig> = {
  // 45° leg press: reclined on the seat, feet on the sled plate, the sled travels along its rail.
  leg_press: {
    key: "leg_press",
    concentricFirst: false,
    highlight: ["thigh", "hip"],
    angles: [
      { at: "knee", from: "ankle", to: "hip", label: "ברך" },
      { at: "hip", from: "knee", to: "shoulder", label: "ירך" },
    ],
    tracked: "ankle",
    fixed: ["hip", "shoulder"],
    pose(p) {
      const hip = { x: 70, y: 136 };
      const td = -58; // back resting on the reclined pad
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, 22);
      const rail = 48; // sled direction (up and away)
      const reach = lerp(L.shank + L.thigh - 4, 46, p); // knees soft at the top, deep but pelvis down at the bottom
      const ankle = along(hip, rail, reach);
      const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
      // Sole flat on the plate: the plate is perpendicular to the rail.
      const n = dir(rail);
      const t = dir(rail - 90); // along the plate, toward the toes
      const sole = add(ankle, mul(n, 4));
      const heel = add(sole, mul(t, -L.heelBack));
      const toe = add(sole, mul(t, L.foot - L.heelBack));
      const plateA = add(sole, mul(t, -16));
      const plateB = add(sole, mul(t, 30));
      // Hands hold the handles beside the seat.
      const hand = along(shoulder, 136, ARM - 6);
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, -1);
      // Rail the sled rides on: fixed, under the plate's lower edge.
      const railStart = add(add(along(hip, rail, 40), mul(t, -16)), mul(n, 4));
      const railEnd = add(railStart, mul(n, 72));
      const back = dir(td - 90); // behind the trunk
      return {
        joints: { ankle, heel, toe, knee, hip, shoulder, neck, head, elbow, hand },
        props: [
          FLOOR,
          { kind: "bench", a: { x: hip.x - 26, y: hip.y + 4 }, b: { x: hip.x + 22, y: hip.y + 4 } },
          { kind: "mat", a: add(along(shoulder, td, 14), mul(back, 5)), b: add(hip, mul(back, 5)) },
          { kind: "cable", a: railStart, b: railEnd },
          { kind: "mat", a: plateA, b: plateB },
        ],
      };
    },
  },

  // Lying (prone) leg curl: face down on the bench, knees just past its end, the pad curls toward the glutes.
  leg_curl: {
    key: "leg_curl",
    concentricFirst: true,
    highlight: ["thigh"],
    angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
    tracked: "ankle",
    fixed: ["hip", "knee", "shoulder"],
    pose(p) {
      // Prone with the front of the body toward the floor puts the head toward +x.
      const padY = 124;
      const hip = { x: 106, y: padY - 6 };
      const shoulder = { x: hip.x + L.trunk, y: hip.y - 2 };
      const knee = { x: hip.x - L.thigh, y: hip.y + 1 };
      const shankDeg = lerp(-88, 24, p); // from nearly straight back to ~65° knee angle
      const ankle = along(knee, shankDeg, L.shank);
      const { toe, heel } = freeFoot(knee, ankle, 30);
      const neck = { x: shoulder.x + L.neck, y: shoulder.y - 1 };
      const head = { x: neck.x + L.headR - 1, y: neck.y + 2 };
      // Forearms down to the handles under the front of the pad.
      const hand = { x: shoulder.x + 14, y: padY + 24 };
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, -1);
      // Roller pad sits on the back of the lower leg; the lever arm pivots at the knee.
      const back = dir(shankDeg + 90);
      const pad = add(along(knee, shankDeg, L.shank - 6), mul(back, 6));
      const pivot = add(knee, { x: 0, y: -6 });
      return {
        joints: { ankle, heel, toe, knee, hip, shoulder, neck, head, elbow, hand },
        props: [
          FLOOR,
          { kind: "bench", a: { x: knee.x + 8, y: padY }, b: { x: 194, y: padY } },
          { kind: "cable", a: pad, b: pivot },
          { kind: "dumbbell", a: pad },
        ],
      };
    },
  },

  // Seated leg extension: back against the pad, knee at the machine pivot, shin pad lifts to almost straight.
  leg_extension: {
    key: "leg_extension",
    concentricFirst: true,
    highlight: ["thigh"],
    angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
    tracked: "ankle",
    fixed: ["hip", "knee", "shoulder"],
    pose(p) {
      const seatY = 122;
      const hip = { x: 70, y: seatY - 6 };
      const knee = { x: hip.x + L.thigh, y: hip.y };
      const td = -10;
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, 8);
      const shankDeg = lerp(176, 98, p); // from ~95° at the knee to nearly straight
      const ankle = along(knee, shankDeg, L.shank);
      const { toe, heel } = freeFoot(knee, ankle, 10);
      // Hands grip the handles at the sides of the seat.
      const hand = along(shoulder, 172, ARM - 4);
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
      // Shin pad on the front of the lower leg, lever arm to the pivot beside the knee.
      const front = dir(shankDeg - 90);
      const pad = add(along(knee, shankDeg, L.shank - 5), mul(front, 6));
      const back = dir(td - 90);
      return {
        joints: { ankle, heel, toe, knee, hip, shoulder, neck, head, elbow, hand },
        props: [
          FLOOR,
          { kind: "bench", a: { x: hip.x - 16, y: seatY }, b: { x: knee.x - 2, y: seatY } },
          { kind: "mat", a: add(along(hip, td, 46), mul(back, 5)), b: add(hip, mul(back, 5)) },
          { kind: "cable", a: pad, b: knee },
          { kind: "dumbbell", a: pad },
        ],
      };
    },
  },

  // Bulgarian split squat: rear instep on a bench, front foot a long step ahead, dumbbells at the sides.
  bulgarian_split_squat: {
    key: "bulgarian_split_squat",
    concentricFirst: false,
    highlight: ["thigh", "hip"],
    angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך קדמית" }],
    tracked: "hip",
    fixed: ["toe", "heel", "ankle", "ankle2", "toe2"],
    pose(p) {
      const benchY = GROUND - 44;
      const front = footPlanted(128);
      // Rear foot: laces down on the bench, toes pointing back.
      const ankle2 = { x: 52, y: benchY - 5 };
      const toe2 = { x: ankle2.x - 18, y: benchY - 1 };
      const heel2 = { x: ankle2.x + 3, y: ankle2.y - 4 };
      const hipTop = { x: 96, y: GROUND - 4 - 72 };
      const hipBottom = { x: 90, y: GROUND - 4 - 42 };
      const hip = lerpPt(hipTop, hipBottom, p);
      const knee = ik2(front.ankle, hip, L.shank, L.thigh, 1);
      const knee2 = ik2(ankle2, hip, L.shank, L.thigh, 1);
      const td = lerp(4, 16, p); // slight forward lean on the way down
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -td * 0.6);
      // Arms hang straight down with a dumbbell in each hand.
      const { elbow, hand } = straightArm(shoulder, add(shoulder, { x: 0, y: 10 }));
      return {
        joints: { ...front, knee, hip, ankle2, knee2, toe2, heel2, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "bench", a: { x: 14, y: benchY }, b: { x: 60, y: benchY } }, { kind: "dumbbell", a: hand }],
      };
    },
    bar(f) {
      return f.props.find((pr) => pr.kind === "dumbbell")!.a;
    },
  },

  // Hanging knee raise: dead hang, knees drawn up past hip height with the pelvis curling under.
  hanging_knee_raise: {
    key: "hanging_knee_raise",
    concentricFirst: true,
    highlight: ["trunk", "hip"],
    angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
    tracked: "knee",
    fixed: ["hand"],
    pose(p) {
      // Bar a little below the top edge so the whole hang fits in the 190-high view.
      const bar = { x: 102, y: 13 };
      const hand = bar;
      const shoulder = { x: bar.x - 4, y: bar.y + ARM - 1 };
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
      // Posterior pelvic tilt: the hips swing slightly forward under the bar.
      const down = 180 - lerp(0, 12, p);
      const hip = along(shoulder, down, L.trunk);
      const thighDeg = lerp(172, 62, p); // thighs from hanging to above horizontal
      const knee = along(hip, thighDeg, L.thigh);
      // Knees bent about 90° with the feet tucked back at the bottom (keeps the swing out and the
      // feet inside the view); shins hang under the knees at the top.
      // The knee bends just enough to keep the ankle above ANKLE_MAX_Y.
      const ANKLE_MAX_Y = 164;
      const room = ANKLE_MAX_Y - knee.y;
      const tucked = room >= L.shank ? 0 : 180 + (Math.acos(Math.max(-1, room / L.shank)) * 180) / Math.PI;
      const shankDeg = Math.max(lerp(196, 172, p), tucked);
      const ankle = along(knee, shankDeg, L.shank);
      const { toe, heel } = freeFoot(knee, ankle, lerp(80, 35, p)); // toes pointed back while the knees hang bent
      const { neck, head } = headFrom(shoulder, down - 180);
      return {
        joints: { hand, elbow, shoulder, neck, head, hip, knee, ankle, toe, heel },
        props: [{ kind: "pullbar", a: bar }],
      };
    },
  },

  // Dead bug: on the back, arm and the opposite leg reach away while the other leg holds the 90° tabletop.
  dead_bug: {
    key: "dead_bug",
    concentricFirst: true,
    highlight: ["trunk"],
    angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
    tracked: "ankle",
    fixed: ["hip", "shoulder", "ankle2"],
    pose(p) {
      const y = GROUND - 6;
      const shoulder = { x: 56, y };
      const hip = { x: shoulder.x + L.trunk, y };
      const neck = { x: shoulder.x - L.neck, y: y - 1 };
      const head = { x: neck.x - L.headR + 1, y: y - 3 };
      // Arm: from pointing at the ceiling to reaching overhead, just off the floor.
      const { elbow, hand } = straightArm(shoulder, along(shoulder, lerp(2, -66, p), 10));
      // Working leg: tabletop (thigh vertical, shin level) → long and low, hovering above the floor.
      const knee = along(hip, lerp(0, 76, p), L.thigh);
      const ankle = along(knee, lerp(90, 84, p), L.shank);
      const { toe, heel } = freeFoot(knee, ankle, 0);
      // Other leg holds the tabletop.
      const knee2 = along(hip, 0, L.thigh);
      const ankle2 = along(knee2, 90, L.shank);
      const f2 = freeFoot(knee2, ankle2, 0);
      return {
        joints: { shoulder, hip, neck, head, elbow, hand, knee, ankle, toe, heel, knee2, ankle2, toe2: f2.toe, heel2: f2.heel },
        props: [FLOOR, { kind: "mat", a: { x: 14, y: GROUND }, b: { x: 196, y: GROUND } }],
      };
    },
  },
};
