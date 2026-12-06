/*
 * Schematic animations for bodyweight lower-body drills: squats, lunges,
 * jumps, single-leg work and hamstring / glute isolation on the floor.
 * Same conventions as ../rigs.ts: 200 × 190 view, y grows downward, the
 * figure faces +x, limb lengths come from L and never change.
 *
 * Jumps are built in two parts: while a foot is on the floor the pose is
 * built upward from the planted toe (so contact never slides), and once the
 * body leaves the floor it is built downward from the hip. The take-off pose
 * joins the two. The app plays p back and forth, so jumping drills that
 * alternate legs (jump lunge, skater) run from one landing at p = 0 to the
 * mirrored landing at p = 1, with the flight in between.
 */
import {
  L, GROUND, dir, add, sub, mul, dist, lerp, ik2, along, footPlanted, headFrom, trunkDeg, legs, ARM, FLOOR,
  type Rig, type Prop, type Pt,
} from "../rig-geometry";

// ───────────────────────────────── local helpers

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** Smoothstep of p over [a, b]. */
function phase(p: number, a: number, b: number) {
  const t = clamp01((p - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Monotone cubic interpolation through [t, value] keys (no overshoot, flat at both ends). */
function track(keys: [number, number][], p: number): number {
  const n = keys.length;
  if (p <= keys[0][0]) return keys[0][1];
  if (p >= keys[n - 1][0]) return keys[n - 1][1];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  const m: number[] = [0];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  m.push(0);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  let i = 0;
  while (p > keys[i + 1][0]) i++;
  const h = keys[i + 1][0] - keys[i][0];
  const s = (p - keys[i][0]) / h;
  const s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * keys[i][1] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * keys[i + 1][1] + (s3 - s2) * h * m[i + 1];
}
const trackPt = (keys: [number, Pt][], p: number): Pt => ({
  x: track(keys.map(([t, v]) => [t, v.x] as [number, number]), p),
  y: track(keys.map(([t, v]) => [t, v.y] as [number, number]), p),
});

/**
 * Foot from the ankle. `fd` is the absolute direction of the sole from heel to
 * toe (90 = flat on the floor facing +x); the sole sits 4 below the ankle.
 */
function footAt(ankle: Pt, fd: number) {
  const s = dir(fd), dn = dir(fd + 90);
  return {
    toe: add(add(ankle, mul(s, L.foot - L.heelBack)), mul(dn, 4)),
    heel: add(add(ankle, mul(s, -L.heelBack)), mul(dn, 4)),
  };
}
/** Ankle for a foot whose toe is at `toe` with sole direction `fd` (inverse of footAt). */
function ankleFromToe(toe: Pt, fd: number) {
  return sub(sub(toe, mul(dir(fd), L.foot - L.heelBack)), mul(dir(fd + 90), 4));
}
/** Foot hanging off a free shank: `plantar` points the toes further away from the shin. */
function freeFoot(knee: Pt, ankle: Pt, plantar = 0) {
  const v = sub(ankle, knee);
  const shankDown = (Math.atan2(v.x, -v.y) * 180) / Math.PI; // absolute direction knee → ankle
  return footAt(ankle, shankDown - 90 + plantar);
}
/** Absolute direction (deg, see dir) from a to b. */
const heading = (a: Pt, b: Pt) => (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI;

const REACH = L.shank + L.thigh - 1.5;
/** Leg from hip to an ankle target; a target out of reach is pulled in along the leg (the foot leaves the floor). */
function legTo(hip: Pt, target: Pt, reach = REACH) {
  const d = dist(hip, target);
  const ankle = d > reach ? add(hip, mul(sub(target, hip), reach / d)) : target;
  return { ankle, knee: ik2(ankle, hip, L.shank, L.thigh, 1) };
}
/** Arm by angles: upper arm direction and elbow flexion (forearm turns toward the front of the arm). */
function armAngles(shoulder: Pt, upper: number, bend: number) {
  const elbow = along(shoulder, upper, L.upperArm);
  return { elbow, hand: along(elbow, upper - bend, L.forearm) };
}
/** Arm reaching for a point; `side` picks where the elbow goes. */
function armTo(shoulder: Pt, target: Pt, side: 1 | -1) {
  const d = dist(shoulder, target);
  const hand = d > ARM - 0.5 ? add(shoulder, mul(sub(target, shoulder), (ARM - 0.5) / d)) : target;
  return { hand, elbow: ik2(shoulder, hand, L.upperArm, L.forearm, side) };
}
const floorAt = (y: number): Prop => ({ kind: "floor", a: { x: 0, y } });
const MAT: Prop = { kind: "mat", a: { x: 14, y: GROUND }, b: { x: 186, y: GROUND } };

/**
 * Two-footed jump seen from the side. Ground phase (p ≤ T): built up from the
 * planted toe with keyed foot, shank and thigh angles. Air phase: built down
 * from the hip, starting exactly at the take-off pose.
 */
interface JumpSpec {
  ground: number;
  toe: Pt;
  T: number;
  fd: [number, number][]; // sole direction while the toe is planted
  shank: [number, number][]; // ankle → knee
  thigh: [number, number][]; // knee → hip
  /** Air keys (t > T): hip offset from the take-off hip, hip → knee, knee → ankle, toe point. */
  air: { t: number; hip: Pt; thigh: number; shank: number; plantar: number }[];
  trunk: [number, number][];
}
function jumpLegs(s: JumpSpec, p: number) {
  const groundAt = (q: number) => {
    const fd = track(s.fd, q);
    const ankle = ankleFromToe(s.toe, fd);
    const knee = along(ankle, track(s.shank, q), L.shank);
    const hip = along(knee, track(s.thigh, q), L.thigh);
    return { ankle, knee, hip, fd, ...footAt(ankle, fd) };
  };
  if (p <= s.T) return groundAt(p);
  const t0 = groundAt(s.T);
  // Unwrap the take-off angles so they interpolate the short way toward the first air key.
  const near = (v: number, ref: number) => v + 360 * Math.round((ref - v) / 360);
  const thigh0 = near(heading(t0.hip, t0.knee), s.air[0].thigh), shank0 = near(heading(t0.knee, t0.ankle), s.air[0].shank);
  const plantar0 = t0.fd - shank0 + 90;
  const keys = [{ t: s.T, hip: { x: 0, y: 0 }, thigh: thigh0, shank: shank0, plantar: plantar0 }, ...s.air];
  const off = trackPt(keys.map((k) => [k.t, k.hip] as [number, Pt]), p);
  const hip = add(t0.hip, off);
  const knee = along(hip, track(keys.map((k) => [k.t, k.thigh] as [number, number]), p), L.thigh);
  const shank = track(keys.map((k) => [k.t, k.shank] as [number, number]), p);
  const ankle = along(knee, shank, L.shank);
  const fd = shank - 90 + track(keys.map((k) => [k.t, k.plantar] as [number, number]), p);
  return { ankle, knee, hip, fd, ...footAt(ankle, fd) };
}

// ───────────────────────────────── shared poses

const ANK = 90;
const MID = ANK + 7;

/** Feet-together standing jump ground (jump squat, tuck jump): floor lowered so the flight fits the view. */
const JG = 186;

/** Split stance used by the lunge family: front ankle, back toe on the floor (heel up). */
const LUNGE_FRONT = 128;
const BACK_FD = 127; // sole direction of the rear foot on the ball of the foot
const LUNGE_BACK_TOE: Pt = { x: 54, y: GROUND };
const LUNGE_BACK_ANKLE = ankleFromToe(LUNGE_BACK_TOE, BACK_FD);
const LUNGE_HIP: Pt = { x: 88, y: 128 };

// ───────────────────────────────── rigs

export const RIGS_X_BW_LOWER: Record<string, Rig> = {
  // Air squat: hips back and down to thighs about parallel, arms rise forward as a counterweight.
  air_squat: {
    key: "air_squat",
    concentricFirst: false,
    highlight: ["thigh", "hip"],
    angles: [
      { at: "knee", from: "ankle", to: "hip", label: "ברך" },
      { at: "hip", from: "knee", to: "shoulder", label: "ירך" },
    ],
    tracked: "hip",
    fixed: ["toe", "heel", "ankle"],
    pose(p) {
      const g = legs(ANK, lerp(0, 32, p), lerp(0, -93, p));
      // Shoulders drift just ahead of mid-foot as the arms reach forward.
      const sx = lerp(ANK, MID + 4, p);
      const dx = Math.max(-L.trunk, Math.min(L.trunk, sx - g.hip.x));
      const td = (Math.asin(dx / L.trunk) * 180) / Math.PI;
      const shoulder = along(g.hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -td * 0.55);
      const { elbow, hand } = armAngles(shoulder, lerp(178, 88, p), lerp(6, 0, p));
      return { joints: { ...g, shoulder, neck, head, elbow, hand }, props: [FLOOR] };
    },
  },

  // Jump squat: loaded half squat with the arms back → triple extension, arms drive up, airborne on pointed toes.
  jump_squat: (() => {
    const spec: JumpSpec = {
      ground: JG,
      toe: { x: ANK + 20, y: JG },
      T: 0.5,
      fd: [[0, 90], [0.28, 92], [0.5, 124]],
      shank: [[0, 26], [0.5, 1]],
      thigh: [[0, -80], [0.5, 1]],
      air: [{ t: 1, hip: { x: 1, y: -9 }, thigh: 182, shank: 182, plantar: 44 }],
      trunk: [[0, 36], [0.5, 4], [1, 4]],
    };
    return {
      key: "jump_squat",
      concentricFirst: true,
      highlight: ["thigh", "hip", "shank"],
      angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
      tracked: "hip",
      fixed: [],
      pose(p) {
        const lg = jumpLegs(spec, p);
        const td = track(spec.trunk, p);
        const shoulder = along(lg.hip, td, L.trunk);
        const { neck, head } = headFrom(shoulder, td, -td * 0.5);
        const { elbow, hand } = armAngles(shoulder, track([[0, 228], [0.5, 96], [1, 72]], p), track([[0, 8], [0.5, 14], [1, 14]], p));
        const { fd: _fd, ...joints } = lg;
        void _fd;
        return { joints: { ...joints, shoulder, neck, head, elbow, hand }, props: [floorAt(JG)] };
      },
    } satisfies Rig;
  })(),

  // Reverse lunge: the rear leg steps back, both knees bend to about 90°, rear knee just above the floor.
  reverse_lunge: {
    key: "reverse_lunge",
    concentricFirst: false,
    highlight: ["thigh", "hip"],
    angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך קדמית" }],
    tracked: "hip",
    fixed: ["toe", "heel", "ankle"],
    pose(p) {
      const front = footPlanted(LUNGE_FRONT);
      const u = phase(p, 0, 0.62); // rear foot travels back
      const hipX = lerp(LUNGE_FRONT, LUNGE_HIP.x, phase(p, 0.04, 0.75));
      const hipY = lerp(GROUND - 4 - REACH, LUNGE_HIP.y, phase(p, 0.12, 1));
      // Keep the hip within reach of the planted front foot.
      let hip = { x: hipX, y: hipY };
      const dF = dist(hip, front.ankle);
      if (dF > REACH) hip = add(front.ankle, mul(sub(hip, front.ankle), REACH / dF));
      const knee = ik2(front.ankle, hip, L.shank, L.thigh, 1);
      const fd2 = lerp(90, BACK_FD, u) + 22 * Math.sin(Math.PI * u);
      const flatAnkle = { x: LUNGE_FRONT, y: GROUND - 4 };
      const target = {
        x: lerp(flatAnkle.x, LUNGE_BACK_ANKLE.x, u),
        y: lerp(flatAnkle.y, LUNGE_BACK_ANKLE.y, u) - 14 * Math.sin(Math.PI * u),
      };
      const r = legTo(hip, target);
      const f2 = footAt(r.ankle, fd2);
      const td = lerp(0, 6, p);
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -td * 0.5);
      const { elbow, hand } = armAngles(shoulder, lerp(180, 172, p), lerp(8, 20, p));
      return {
        joints: { ...front, knee, hip, ankle2: r.ankle, knee2: r.knee, toe2: f2.toe, heel2: f2.heel, shoulder, neck, head, elbow, hand },
        props: [FLOOR],
      };
    },
  },

  // Jump lunge: low lunge → explosive jump, legs scissor in the air → low lunge on the other leg.
  jump_lunge: {
    key: "jump_lunge",
    concentricFirst: true,
    highlight: ["thigh", "hip"],
    angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
    tracked: "hip",
    fixed: [],
    pose(p) {
      const air = Math.sin(Math.PI * p);
      const hip = { x: LUNGE_HIP.x, y: LUNGE_HIP.y - 42 * air };
      // The legs pass each other slightly out of step, so the scissor reads in mid-air.
      const u = phase(p, 0.2, 0.8);
      const v = phase(p, 0.1, 0.7);
      const frontAnkle = { x: LUNGE_FRONT, y: GROUND - 4 };
      // role 0 = front foot flat, role 1 = rear foot on the ball.
      const leg = (role: number) => {
        const lift = 16 * Math.sin(Math.PI * clamp01((p - 0.2) / 0.6));
        const target = {
          x: lerp(frontAnkle.x, LUNGE_BACK_ANKLE.x, role),
          y: lerp(frontAnkle.y, LUNGE_BACK_ANKLE.y, role) - lift,
        };
        const r = legTo(hip, target);
        const off = clamp01((target.y - r.ankle.y) / 10) + lift / 16; // how far off the floor
        const fd = lerp(90, BACK_FD, role) + 30 * clamp01(off);
        return { ...r, ...footAt(r.ankle, fd) };
      };
      const a = leg(u);
      const b = leg(1 - v);
      const td = 4 + 4 * air;
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -3);
      // Near arm opposite to the near leg: back while that leg is in front.
      const { elbow, hand } = armAngles(shoulder, lerp(214, 146, u), 70);
      return {
        joints: {
          ankle: a.ankle, knee: a.knee, toe: a.toe, heel: a.heel, hip,
          ankle2: b.ankle, knee2: b.knee, toe2: b.toe, heel2: b.heel,
          shoulder, neck, head, elbow, hand,
        },
        props: [FLOOR],
      };
    },
  },

  // Box jump: dip with the arms back → jump up and forward, knees tuck → soft half-squat landing on the box.
  box_jump: (() => {
    const BOX = { x: 136, top: 146 };
    const ankle0 = { x: 52, y: GROUND - 4 };
    const land = { x: 124, y: BOX.top - 4 };
    return {
      key: "box_jump",
      concentricFirst: true,
      highlight: ["thigh", "hip"],
      angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
      tracked: "hip",
      fixed: [],
      pose(p) {
        const T = 0.3;
        let ankle: Pt, fd: number;
        if (p <= T) {
          fd = track([[0, 90], [0.14, 92], [T, 122]], p);
          ankle = ankleFromToe({ x: ankle0.x + 20, y: GROUND }, fd);
        } else {
          const a0 = ankleFromToe({ x: ankle0.x + 20, y: GROUND }, 122);
          ankle = trackPt([[T, a0], [0.55, { x: 100, y: 122 }], [0.8, land], [1, land]], p);
          fd = track([[T, 122], [0.55, 140], [0.74, 100], [0.8, 90], [1, 90]], p);
        }
        // Hip path: dip → over the toes at take-off → peak → landing → half squat on the box.
        const hipT = trackPt([
          [0, { x: 32, y: 123 }], [T, { x: 64, y: 88 }], [0.55, { x: 86, y: 80 }],
          [0.8, { x: 104, y: 88 }], [1, { x: 102, y: 96 }],
        ], p);
        let hip = hipT;
        const d = dist(hip, ankle);
        if (d > REACH) hip = add(ankle, mul(sub(hip, ankle), REACH / d));
        const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
        const td = track([[0, 36], [T, 14], [0.55, 22], [0.8, 26], [1, 34]], p);
        const shoulder = along(hip, td, L.trunk);
        const { neck, head } = headFrom(shoulder, td, -td * 0.5);
        const { elbow, hand } = armAngles(shoulder, track([[0, 234], [T, 88], [0.55, 74], [1, 86]], p), track([[0, 6], [T, 16], [1, 24]], p));
        return {
          joints: { ankle, knee, hip, ...footAt(ankle, fd), shoulder, neck, head, elbow, hand },
          props: [FLOOR, { kind: "step", a: { x: BOX.x, y: BOX.top }, b: { x: BOX.x + 18, y: GROUND } }],
        };
      },
    } satisfies Rig;
  })(),

  // Wall sit: back flat on the wall, thighs parallel, knees over ankles, arms crossed; only the breath moves.
  wall_sit: {
    key: "wall_sit",
    concentricFirst: true,
    isStatic: true,
    highlight: ["thigh"],
    angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
    tracked: "hip",
    fixed: ["toe", "heel", "ankle", "knee", "hip"],
    pose(p) {
      const WALL = 44;
      const hip = { x: WALL + 7, y: GROUND - 4 - L.shank };
      const knee = { x: hip.x + L.thigh, y: hip.y };
      const f = footPlanted(knee.x);
      // Breathing: the chest lifts a touch (trunk tips back onto the wall by under a degree).
      const breath = Math.sin(Math.PI * p);
      const td = -0.8 * breath;
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, 4);
      // Arms folded across the chest: elbow in front of the ribs, hand up near the opposite shoulder.
      const { elbow, hand } = armAngles(shoulder, td + 162 - 2 * breath, 145);
      return {
        joints: { ...f, knee, hip, shoulder, neck, head, elbow, hand },
        props: [FLOOR, { kind: "post", a: { x: WALL, y: 20 }, b: { x: WALL, y: GROUND } }],
      };
    },
  },

  // Single-leg glute bridge: one foot planted, the other leg held straight in line with the working thigh.
  single_leg_glute_bridge: (() => {
    const shoulder = { x: 50, y: GROUND - 7 };
    const endDeg = 67;
    const topHip = add(shoulder, mul(dir(endDeg), L.trunk));
    const kneeTopY = GROUND - 4 - L.shank;
    const ankleX = topHip.x + Math.sqrt(L.thigh ** 2 - (kneeTopY - topHip.y) ** 2);
    return {
      key: "single_leg_glute_bridge",
      concentricFirst: true,
      highlight: ["hip", "thigh"],
      angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
      tracked: "hip",
      fixed: ["shoulder", "toe", "heel", "ankle"],
      pose(p) {
        const f = footPlanted(ankleX);
        const td = lerp(95, endDeg, p); // direction shoulder → hip
        const hip = add(shoulder, mul(dir(td), L.trunk));
        const knee = ik2(f.ankle, hip, L.shank, L.thigh, 1);
        // Free leg: straight, along the working thigh.
        const u = heading(hip, knee) - lerp(0, 4, p);
        const knee2 = along(hip, u, L.thigh);
        const ankle2 = along(knee2, u, L.shank);
        const f2 = freeFoot(knee2, ankle2, 20);
        const neck = { x: shoulder.x - L.neck, y: shoulder.y - 2 };
        const head = { x: neck.x - L.headR + 1, y: neck.y - 5 };
        const hand = { x: shoulder.x + ARM - 1, y: GROUND - 3 };
        const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, -1);
        return {
          joints: { ...f, knee, hip, ankle2, knee2, toe2: f2.toe, heel2: f2.heel, shoulder, neck, head, elbow, hand },
          props: [FLOOR, MAT],
        };
      },
    } satisfies Rig;
  })(),

  // Skater jump: single-leg landing in a forward-hinged half squat, other leg swept behind → bound → land on the other leg.
  skater_jump: {
    key: "skater_jump",
    concentricFirst: true,
    highlight: ["hip", "thigh"],
    angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
    tracked: "hip",
    fixed: [],
    pose(p) {
      const air = Math.sin(Math.PI * p);
      const hip = { x: 78, y: 124 - 30 * air };
      const u = phase(p, 0.15, 0.85);
      const v = phase(p, 0.06, 0.76); // the swing leg comes through a little ahead, so the switch reads in the air
      const stance = { x: 104, y: GROUND - 4 };
      const trail = { x: 56, y: 158 };
      const leg = (role: number) => {
        const lift = 14 * Math.sin(Math.PI * clamp01((p - 0.15) / 0.7));
        const target = { x: lerp(stance.x, trail.x, role), y: lerp(stance.y, trail.y, role) - lift };
        const r = legTo(hip, target);
        const fd = lerp(90, 150, role) + 24 * clamp01(lift / 14);
        return { ...r, ...footAt(r.ankle, fd) };
      };
      const a = leg(u);
      const b = leg(1 - v);
      const td = lerp(40, 24, air);
      const shoulder = along(hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -td * 0.5);
      // The near arm swings back while the near leg is the stance leg, across the front after the switch.
      const { elbow, hand } = armAngles(shoulder, lerp(240, 112, u), lerp(12, 30, u));
      return {
        joints: {
          ankle: a.ankle, knee: a.knee, toe: a.toe, heel: a.heel, hip,
          ankle2: b.ankle, knee2: b.knee, toe2: b.toe, heel2: b.heel,
          shoulder, neck, head, elbow, hand,
        },
        props: [FLOOR],
      };
    },
  },

  // Donkey kick: on all fours, one leg drives up with the knee held at 90°, sole toward the ceiling.
  donkey_kick: (() => {
    const hand = { x: 136, y: GROUND - 2 };
    const shoulder = { x: hand.x, y: hand.y - ARM + 0.5 };
    const hipY = GROUND - 3 - L.thigh;
    const hip = { x: shoulder.x - Math.sqrt(L.trunk ** 2 - (hipY - shoulder.y) ** 2), y: hipY };
    const td = trunkDeg(hip, shoulder);
    return {
      key: "donkey_kick",
      concentricFirst: true,
      highlight: ["hip"],
      angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
      tracked: "ankle",
      fixed: ["hand", "shoulder", "hip", "knee2", "ankle2"],
      pose(p) {
        const thighDeg = lerp(180, 262, p); // hip → knee, from under the hip to in line with the back
        const knee = along(hip, thighDeg, L.thigh);
        const ankle = along(knee, thighDeg + 90, L.shank); // knee held at 90°
        const { toe, heel } = freeFoot(knee, ankle, lerp(90, 4, p));
        const knee2 = along(hip, 180, L.thigh);
        const ankle2 = along(knee2, 270, L.shank);
        const f2 = freeFoot(knee2, ankle2, 90);
        const elbow = add(shoulder, mul(sub(hand, shoulder), L.upperArm / dist(hand, shoulder)));
        const { neck, head } = headFrom(shoulder, td, 18);
        return {
          joints: { ankle, knee, toe, heel, hip, ankle2, knee2, toe2: f2.toe, heel2: f2.heel, shoulder, neck, head, elbow, hand },
          props: [FLOOR, MAT],
        };
      },
    } satisfies Rig;
  })(),

  // Pistol squat: deep single-leg squat, free leg held straight out in front, arms forward.
  pistol_squat: {
    key: "pistol_squat",
    concentricFirst: false,
    highlight: ["thigh", "hip"],
    angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
    tracked: "hip",
    fixed: ["toe", "heel", "ankle"],
    pose(p) {
      const g = legs(74, lerp(0, 38, p), lerp(0, -106, p));
      const td = lerp(2, 46, p);
      const shoulder = along(g.hip, td, L.trunk);
      const { neck, head } = headFrom(shoulder, td, -td * 0.6);
      const freeDeg = lerp(156, 84, p); // free leg: just off the floor → straight out in front
      const knee2 = along(g.hip, freeDeg, L.thigh);
      const ankle2 = along(knee2, freeDeg, L.shank);
      const f2 = freeFoot(knee2, ankle2, lerp(10, -10, p));
      const { elbow, hand } = armAngles(shoulder, lerp(110, 88, p), 0);
      return {
        joints: { ...g, ankle2, knee2, toe2: f2.toe, heel2: f2.heel, shoulder, neck, head, elbow, hand },
        props: [FLOOR],
      };
    },
  },

  // Nordic curl: tall kneeling, ankles anchored; the body lowers forward as one line from the knees.
  nordic_curl: (() => {
    const knee = { x: 68, y: GROUND - 5 };
    const ankle = { x: knee.x - L.shank, y: GROUND - 6 };
    return {
      key: "nordic_curl",
      concentricFirst: false,
      highlight: ["thigh"],
      angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
      tracked: "shoulder",
      fixed: ["knee", "ankle"],
      pose(p) {
        const lean = lerp(2, 68, p); // knee → head line, from upright to well forward
        const hip = along(knee, lean, L.thigh);
        const shoulder = along(hip, lean, L.trunk);
        const { neck, head } = headFrom(shoulder, lean, 6);
        const { toe, heel } = freeFoot(knee, ankle, 90);
        // Arms: folded at the chest while upright, reaching to catch near the floor at the bottom.
        // Folded: elbow in front of the ribs. Catch: the push-up position the hands land in at the bottom.
        const caught = armTo(shoulder, { x: shoulder.x + 18, y: GROUND - 3 }, 1);
        const cUpper = heading(shoulder, caught.elbow);
        const cBend = cUpper - heading(caught.elbow, caught.hand);
        const w = phase(p, 0.45, 1);
        const { elbow, hand } = armAngles(shoulder, lerp(lean + 162, cUpper, w), lerp(145, cBend, w));
        const roller = { x: ankle.x + 2, y: ankle.y - 9 };
        return {
          joints: { ankle, knee, toe, heel, hip, shoulder, neck, head, elbow, hand },
          props: [FLOOR, MAT, { kind: "post", a: roller, b: { x: roller.x - 10, y: GROUND } }, { kind: "dumbbell", a: roller }],
        };
      },
    } satisfies Rig;
  })(),

  // Broad jump: hinge with the arms swung back → explosive take-off forward → legs swing through → soft landing in a half squat.
  broad_jump: (() => {
    const T = 0.36, TL = 0.74;
    const take: JumpSpec = {
      ground: GROUND,
      toe: { x: 50, y: GROUND },
      T,
      fd: [[0, 90], [0.22, 94], [T, 124]],
      shank: [[0, 24], [T, 38]],
      thigh: [[0, -66], [T, 36]],
      air: [],
      trunk: [],
    };
    const t0 = jumpLegs(take, T);
    // Landing, built up from the landing toe: feet flat, knees and hips absorb into a half squat.
    const landToe = { x: 146, y: GROUND };
    const landAt = (q: number) => {
      const fd = 90;
      const ankle = ankleFromToe(landToe, fd);
      const knee = along(ankle, track([[TL, 14], [1, 34]], q), L.shank);
      const hip = along(knee, track([[TL, -34], [1, -74]], q), L.thigh);
      return { ankle, knee, hip, fd, ...footAt(ankle, fd) };
    };
    const l0 = landAt(TL);
    const near = (v: number, ref: number) => v + 360 * Math.round((ref - v) / 360);
    const lThigh = near(heading(l0.hip, l0.knee), 150), lShank = near(heading(l0.knee, l0.ankle), 190);
    const spec: JumpSpec = {
      ...take,
      air: [
        { t: 0.55, hip: { x: (l0.hip.x - t0.hip.x) * 0.55, y: -22 }, thigh: 176, shank: 214, plantar: 24 },
        { t: TL, hip: sub(l0.hip, t0.hip), thigh: lThigh, shank: lShank, plantar: l0.fd - lShank + 90 },
      ],
    };
    return {
      key: "broad_jump",
      concentricFirst: true,
      highlight: ["hip", "thigh"],
      angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
      tracked: "hip",
      fixed: [],
      pose(p) {
        const lg = p <= TL ? jumpLegs(spec, p) : landAt(p);
        const td = track([[0, 56], [T, 40], [0.55, 26], [TL, 30], [1, 42]], p);
        const shoulder = along(lg.hip, td, L.trunk);
        const { neck, head } = headFrom(shoulder, td, -Math.max(0, td - 20) * 0.6);
        const { elbow, hand } = armAngles(shoulder, track([[0, 236], [T, 68], [0.55, 70], [TL, 104], [1, 116]], p), track([[0, 4], [T, 10], [1, 12]], p));
        const { fd: _fd, ...joints } = lg;
        void _fd;
        return { joints: { ...joints, shoulder, neck, head, elbow, hand }, props: [FLOOR] };
      },
    } satisfies Rig;
  })(),

  // Tuck jump: quarter squat → jump → knees pulled up toward the chest, hands meet the knees.
  tuck_jump: (() => {
    const spec: JumpSpec = {
      ground: JG,
      toe: { x: ANK + 20, y: JG },
      T: 0.36,
      fd: [[0, 90], [0.18, 92], [0.36, 124]],
      shank: [[0, 18], [0.36, 1]],
      thigh: [[0, -52], [0.36, 1]],
      air: [{ t: 1, hip: { x: 0, y: -9 }, thigh: 74, shank: 196, plantar: 40 }],
      trunk: [[0, 24], [0.36, 4], [1, 16]],
    };
    return {
      key: "tuck_jump",
      concentricFirst: true,
      highlight: ["thigh", "hip"],
      angles: [{ at: "hip", from: "knee", to: "shoulder", label: "ירך" }],
      tracked: "knee",
      fixed: [],
      pose(p) {
        const lg = jumpLegs(spec, p);
        const td = track(spec.trunk, p);
        const shoulder = along(lg.hip, td, L.trunk);
        const { neck, head } = headFrom(shoulder, td, -td * 0.4);
        const swung = armAngles(shoulder, track([[0, 186], [0.36, 92], [1, 100]], p), track([[0, 8], [0.36, 20], [1, 30]], p));
        const w = phase(p, 0.55, 1);
        const target = { x: lerp(swung.hand.x, lg.knee.x + 1, w), y: lerp(swung.hand.y, lg.knee.y - 4, w) };
        const { elbow, hand } = armTo(shoulder, target, 1);
        const { fd: _fd, ...joints } = lg;
        void _fd;
        return { joints: { ...joints, shoulder, neck, head, elbow, hand }, props: [floorAt(JG)] };
      },
    } satisfies Rig;
  })(),

  // Sissy squat: up on the toes, knees travel far forward while the hips stay open (knees-to-head straight line).
  sissy_squat: (() => {
    const toe = { x: 108, y: GROUND };
    const POST_X = 136;
    return {
      key: "sissy_squat",
      concentricFirst: false,
      highlight: ["thigh"],
      angles: [{ at: "knee", from: "ankle", to: "hip", label: "ברך" }],
      tracked: "knee",
      fixed: ["toe"],
      pose(p) {
        const fd = lerp(90, 132, p); // heel rises onto the ball of the foot
        const ankle = ankleFromToe(toe, fd);
        const heel = footAt(ankle, fd).heel;
        const knee = along(ankle, lerp(0, 70, p), L.shank);
        const line = lerp(0, -32, p); // thigh and trunk stay in one line, leaning back
        const hip = along(knee, line, L.thigh);
        const shoulder = along(hip, line, L.trunk);
        const { neck, head } = headFrom(shoulder, line, -line * 0.4);
        // Near hand rests lightly on the upright and slides down it.
        const { elbow, hand } = armTo(shoulder, { x: POST_X, y: shoulder.y + 34 }, -1);
        return {
          joints: { toe, ankle, heel, knee, hip, shoulder, neck, head, elbow, hand },
          props: [FLOOR, { kind: "post", a: { x: POST_X + 2, y: 40 }, b: { x: POST_X + 2, y: GROUND } }],
        };
      },
    } satisfies Rig;
  })(),
};

