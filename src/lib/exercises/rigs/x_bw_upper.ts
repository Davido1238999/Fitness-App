/*
 * Schematic animations for bodyweight upper-body exercises: push-up
 * variations, pike and dive-bomber push-ups, bench dips, inverted row,
 * chin-up, negative pull-up, bodyweight triceps extension and dead hang.
 * Same conventions as ../rigs.ts (200 × ~180 canvas, y grows downward,
 * the figure faces +x, fixed limb lengths).
 */
import { L, GROUND, rad, dir, add, sub, mul, dist, lerp, lerpPt, ik2, along, headFrom, trunkDeg, ARM, FLOOR } from "../rig-geometry";
import type { Rig, Prop, Pt, Frame } from "../rig-geometry";

// ───────────────────────────────── local helpers (shared ones come from ../rig-geometry)

/** Arm length used for a "straight" arm (a hair short so the IK never snaps). */
const REACH = ARM - 0.1;
/** Toe → shoulder along a rigid plank body (the foot is drawn short, as in the push-up rig). */
const PLANK = 4 + L.shank + L.thigh + L.trunk;

/** Rigid body line pivoting on the toes; `elev` is the angle above horizontal (negative: head lower than feet). */
function plankLine(toe: Pt, elev: number) {
  const u = { x: Math.cos(rad(elev)), y: -Math.sin(rad(elev)) };
  const ankle = add(toe, mul(u, 4));
  const knee = add(ankle, mul(u, L.shank));
  const hip = add(knee, mul(u, L.thigh));
  const shoulder = add(hip, mul(u, L.trunk));
  const neck = add(shoulder, mul(u, L.neck));
  const head = add(neck, mul(u, L.headR));
  const heel = add(ankle, { x: -2, y: -5 });
  return { toe, ankle, heel, knee, hip, shoulder, neck, head };
}
/** Elevation at which the plank's shoulder sits at height `y`. */
const elevForShoulderY = (toe: Pt, y: number) => (Math.asin((toe.y - y) / PLANK) * 180) / Math.PI;

/** Foot hanging off a free shank (toes pointed by `plantar` degrees). */
function freeFoot(knee: Pt, ankle: Pt, plantar = 0) {
  const s = mul(sub(ankle, knee), 1 / dist(ankle, knee));
  const a = rad(plantar);
  const f0 = { x: s.y, y: -s.x };
  const f = { x: f0.x * Math.cos(a) + s.x * Math.sin(a), y: f0.y * Math.cos(a) + s.y * Math.sin(a) };
  return { toe: add(add(ankle, mul(f, L.foot - L.heelBack - 2)), mul(s, 3)), heel: add(add(ankle, mul(f, -L.heelBack)), mul(s, 3)) };
}

/** Bisection for a monotonic f on [lo, hi]. */
function solve(f: (x: number) => number, lo: number, hi: number) {
  let flo = f(lo);
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (Math.sign(fm) === Math.sign(flo)) { lo = mid; flo = fm; } else hi = mid;
  }
  return (lo + hi) / 2;
}
const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

/**
 * Push-up family on a rigid body line. Hands are planted at `handY` (floor or
 * bench top), `handAhead` px in front of the shoulder at the top (negative:
 * behind it, toward the feet). p = 0: arms straight; p = 1: shoulder at `bottomY`.
 */
function pushupRig(key: string, o: {
  toe: Pt; handY: number; handAhead: number; bottomY: number;
  highlight: Rig["highlight"]; extra?: (hand: Pt) => Prop[];
}): Rig {
  const topY = o.handY - Math.sqrt(REACH * REACH - o.handAhead * o.handAhead);
  const eTop = elevForShoulderY(o.toe, topY);
  const eBottom = elevForShoulderY(o.toe, o.bottomY);
  const hand = { x: plankLine(o.toe, eTop).shoulder.x + o.handAhead, y: o.handY };
  return {
    key,
    concentricFirst: false,
    highlight: o.highlight,
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "shoulder",
    fixed: ["toe", "hand"],
    pose(p) {
      const b = plankLine(o.toe, lerp(eTop, eBottom, p));
      const elbow = ik2(b.shoulder, hand, L.upperArm, L.forearm, 1); // elbow points back toward the feet
      return { joints: { ...b, elbow, hand }, props: [FLOOR, ...(o.extra ? o.extra(hand) : [])] };
    },
  };
}

// ───────────────────────────────── hanging (bar overhead)

const HANG_BAR = { x: 100, y: 15 };

/**
 * Hanging body under a bar: hands fixed on the bar, knees bent with the feet
 * behind (keeps the feet in view and the swing out). `shoulder` is the shoulder
 * joint, `lean` tips the trunk back (hips forward) in degrees.
 */
function hangingBody(shoulder: Pt, lean: number, legsForward = 0) {
  const down = 180 - lean;
  const hip = along(shoulder, down, L.trunk);
  const knee = along(hip, down - 22 - legsForward, L.thigh); // thighs a little forward
  const ankle = along(knee, down + 75 - legsForward, L.shank); // shins tucked back, knees ~85°
  const { toe, heel } = freeFoot(knee, ankle, 75); // relaxed feet, toes pointing back
  return { hip, knee, ankle, toe, heel };
}

// ───────────────────────────────── rigs

export const RIGS_X_BW_UPPER: Record<string, Rig> = {
  // Hands a little wider and further forward than a standard push-up; deep bottom.
  wide_pushup: pushupRig("wide_pushup", {
    toe: { x: 24, y: GROUND }, handY: GROUND, handAhead: 6, bottomY: GROUND - 15,
    highlight: ["trunk", "upper_arm", "shoulder"],
  }),

  // Hands together under the sternum: they sit behind the shoulder line, elbows tight to the ribs.
  diamond_pushup: pushupRig("diamond_pushup", {
    toe: { x: 22, y: GROUND }, handY: GROUND, handAhead: -5, bottomY: GROUND - 20,
    highlight: ["upper_arm", "forearm", "trunk"],
  }),

  // Hands on a bench: the body is inclined, arms roughly perpendicular to it.
  incline_pushup: (() => {
    const toe = { x: 16, y: GROUND };
    const handY = GROUND - 41;
    return pushupRig("incline_pushup", {
      toe, handY, handAhead: 20, bottomY: handY - 15,
      highlight: ["trunk", "upper_arm", "shoulder"],
      extra: (hand) => [{ kind: "bench", a: { x: hand.x - 5, y: handY + 1 }, b: { x: hand.x + 33, y: handY + 1 } }],
    });
  })(),

  // Feet up on a bench behind, hands on the floor: the body slopes down to the head.
  decline_pushup: pushupRig("decline_pushup", {
    toe: { x: 24, y: GROUND - 58 }, handY: GROUND, handAhead: -4, bottomY: GROUND - 21,
    highlight: ["upper_arm", "shoulder", "trunk"],
    extra: () => [{ kind: "bench", a: { x: -8, y: GROUND - 57 }, b: { x: 26, y: GROUND - 57 } }],
  }),

  // Kneeling on a mat, shins raised behind; the body pivots on the knees.
  knee_pushup: (() => {
    const knee = { x: 64, y: GROUND - 4 };
    const len = L.thigh + L.trunk;
    const topY = GROUND - Math.sqrt(REACH * REACH - 9);
    const eTop = (Math.asin((knee.y - topY) / len) * 180) / Math.PI;
    const eBottom = (Math.asin((knee.y - (GROUND - 16)) / len) * 180) / Math.PI;
    const ankle = along(knee, -52, L.shank);
    const { toe, heel } = freeFoot(knee, ankle, 70);
    const line = (e: number) => {
      const u = { x: Math.cos(rad(e)), y: -Math.sin(rad(e)) };
      const hip = add(knee, mul(u, L.thigh));
      const shoulder = add(hip, mul(u, L.trunk));
      const neck = add(shoulder, mul(u, L.neck));
      return { hip, shoulder, neck, head: add(neck, mul(u, L.headR)) };
    };
    const hand = { x: line(eTop).shoulder.x + 3, y: GROUND };
    return {
      key: "knee_pushup",
      concentricFirst: false,
      highlight: ["trunk", "upper_arm", "shoulder"],
      angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
      tracked: "shoulder",
      fixed: ["knee", "ankle", "toe", "hand"],
      pose(p) {
        const b = line(lerp(eTop, eBottom, p));
        const elbow = ik2(b.shoulder, hand, L.upperArm, L.forearm, 1);
        return {
          joints: { ankle, toe, heel, knee, ...b, elbow, hand },
          props: [FLOOR, { kind: "mat", a: { x: 18, y: GROUND - 2 }, b: { x: 176, y: GROUND - 2 } }],
        };
      },
    } satisfies Rig;
  })(),

  // Inverted V: hips high; the head travels down to just in front of the hands.
  pike_pushup: (() => {
    const hand = { x: 128, y: GROUND };
    const ankle = { x: 28, y: GROUND - 17 };
    const toe = { x: ankle.x + 15, y: GROUND };
    const heel = { x: ankle.x - 4, y: ankle.y + 4 };
    // Top: legs nearly straight, arms in line with the trunk (hips at the apex of the V).
    const hipTop = ik2(ankle, hand, L.shank + L.thigh - 0.05, L.trunk + REACH, -1);
    const aTop = (Math.atan2(hand.x - hipTop.x, hand.y - hipTop.y) * 180) / Math.PI; // trunk tilt from vertical
    // Bottom: shoulders just in front of the hands, head lands ahead of them; hips stay high, legs nearly straight.
    const aBottom = 48;
    const hipBottom = sub({ x: hand.x + 6, y: GROUND - 28 }, mul({ x: Math.sin(rad(aBottom)), y: Math.cos(rad(aBottom)) }, L.trunk));
    const dirOf = (v: Pt) => (Math.atan2(v.x, -v.y) * 180) / Math.PI;
    const dir0 = dirOf(sub(hipTop, ankle)), dir1 = dirOf(sub(hipBottom, ankle));
    return {
      key: "pike_pushup",
      concentricFirst: false,
      highlight: ["shoulder", "upper_arm"],
      angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
      tracked: "head",
      fixed: ["toe", "heel", "ankle", "hand"],
      pose(p) {
        // Hip swings on an arc around the ankle so the legs stay nearly straight throughout.
        const hip = add(ankle, mul(dir(lerp(dir0, dir1, p)), lerp(dist(ankle, hipTop), dist(ankle, hipBottom), p)));
        const td = 180 - lerp(aTop, aBottom, p); // trunk direction, hip → shoulder (down and forward)
        const shoulder = along(hip, td, L.trunk);
        const { neck, head } = headFrom(shoulder, td);
        const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
        const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
        return { joints: { toe, heel, ankle, knee, hip, shoulder, neck, head, elbow, hand }, props: [FLOOR] };
      },
    } satisfies Rig;
  })(),

  // Body rigid under a racked bar, pivoting on the heels; chest pulled up to the bar.
  inverted_row: (() => {
    const heel = { x: 22, y: GROUND };
    const ankle = { x: 25, y: GROUND - 5 };
    const toe = { x: 31, y: GROUND - 25 };
    const BODY = L.shank + L.thigh + L.trunk;
    const sh = (e: number) => add(ankle, mul({ x: Math.cos(rad(e)), y: -Math.sin(rad(e)) }, BODY));
    const eTop = 27;
    const sTop = sh(eTop);
    const uTop = { x: Math.cos(rad(eTop)), y: -Math.sin(rad(eTop)) };
    // Bar sits over the lower chest at the top: a little toward the hips and just above the chest.
    const bar = add(add(sTop, mul(uTop, -10)), mul({ x: uTop.y, y: -uTop.x }, 9));
    const eBottom = solve((e) => dist(sh(e), bar) - REACH, 0, eTop);
    return {
      key: "inverted_row",
      concentricFirst: true,
      highlight: ["trunk", "upper_arm"],
      angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
      tracked: "shoulder",
      fixed: ["heel", "ankle", "toe", "hand"],
      pose(p) {
        const e = lerp(eBottom, eTop, p);
        const u = { x: Math.cos(rad(e)), y: -Math.sin(rad(e)) };
        const knee = add(ankle, mul(u, L.shank));
        const hip = add(knee, mul(u, L.thigh));
        const shoulder = add(hip, mul(u, L.trunk));
        const { neck, head } = headFrom(shoulder, trunkDeg(hip, shoulder), -6);
        const elbow = ik2(shoulder, bar, L.upperArm, L.forearm, -1); // elbow drives down past the torso
        return {
          joints: { heel, ankle, toe, knee, hip, shoulder, neck, head, elbow, hand: bar },
          props: [
            FLOOR,
            { kind: "post", a: { x: bar.x + 5, y: bar.y - 26 }, b: { x: bar.x + 5, y: GROUND } },
            { kind: "bar", a: bar },
          ],
        };
      },
      bar: (f: Frame) => f.props.find((q) => q.kind === "bar")!.a,
    } satisfies Rig;
  })(),

  // Under-hand grip: elbows drive down in front of the body, slight lean back.
  chin_up: {
    key: "chin_up",
    concentricFirst: true,
    highlight: ["upper_arm", "trunk"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "shoulder",
    fixed: ["hand"],
    pose(p) {
      const hand = HANG_BAR;
      const shoulder = { x: hand.x - lerp(3, 19, smooth(p)), y: hand.y + lerp(REACH - 0.2, 11, p) };
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1); // in front of the body
      const lean = lerp(4, 12, p);
      const legs = hangingBody(shoulder, lean, lerp(0, 8, p));
      const { neck, head } = headFrom(shoulder, -lean * 0.4);
      return { joints: { hand, elbow, shoulder, neck, head, ...legs }, props: [{ kind: "pullbar", a: hand }] };
    },
  },

  // Starts at the top (chin over the bar) and lowers slowly to a full hang.
  negative_pullup: {
    key: "negative_pullup",
    concentricFirst: false,
    highlight: ["trunk", "upper_arm"],
    angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
    tracked: "shoulder",
    fixed: ["hand"],
    pose(p) {
      const hand = HANG_BAR;
      const q = 1 - p; // 1 at the top
      const shoulder = { x: hand.x - lerp(1, 18, smooth(q)), y: hand.y + lerp(REACH - 0.2, 11, q) };
      const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
      const lean = lerp(3, 10, q);
      const legs = hangingBody(shoulder, lean, lerp(0, 4, q));
      const { neck, head } = headFrom(shoulder, -lean * 0.5);
      return { joints: { hand, elbow, shoulder, neck, head, ...legs }, props: [{ kind: "pullbar", a: hand }] };
    },
  },

  // Back to the bench, hands on its edge; hips sink straight down close to the bench.
  bench_dips: (() => {
    const benchTop = GROUND - 42;
    const hand = { x: 66, y: benchTop - 1 };
    const heel = { x: 143, y: GROUND };
    const ankle = { x: 146, y: GROUND - 5 };
    const toe = { x: 150, y: GROUND - 25 };
    const sTop = { x: hand.x + 5, y: hand.y - Math.sqrt(REACH * REACH - 25) };
    const sBottom = { x: hand.x + 9, y: hand.y - 39 }; // elbow ≈ 90°
    return {
      key: "bench_dips",
      concentricFirst: false,
      highlight: ["upper_arm", "shoulder"],
      angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
      tracked: "hip",
      fixed: ["hand", "heel", "ankle", "toe"],
      pose(p) {
        const shoulder = lerpPt(sTop, sBottom, p);
        const td = 180 - lerp(9, 7, p); // trunk upright, hips just in front of the bench edge
        const hip = along(shoulder, td, L.trunk);
        const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
        const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1); // elbows point straight back
        const { neck, head } = headFrom(shoulder, td - 180);
        return {
          joints: { heel, ankle, toe, knee, hip, shoulder, neck, head, elbow, hand },
          props: [FLOOR, { kind: "bench", a: { x: 14, y: benchTop }, b: { x: hand.x + 4, y: benchTop } }],
        };
      },
    } satisfies Rig;
  })(),

  // Pike → swoop low between the hands → upward-facing dog; hands and toes planted.
  dive_bomber_pushup: (() => {
    const hand = { x: 150, y: GROUND };
    const toe = { x: 22, y: GROUND };
    const ankle = { x: 24, y: GROUND - 5 };
    const heel = { x: 19, y: GROUND - 9 };
    // Legs stay straight: the hip moves on a circle around the ankle (θ = leg angle above horizontal).
    const LEG = L.shank + L.thigh - 0.05;
    const hipAt = (th: number) => add(ankle, mul({ x: Math.cos(rad(th)), y: -Math.sin(rad(th)) }, LEG));
    const angOf = (v: Pt) => (Math.atan2(v.x, -v.y) * 180) / Math.PI; // dir() angle of a vector
    const thOf = (hip: Pt) => (Math.atan2(ankle.y - hip.y, hip.x - ankle.x) * 180) / Math.PI;
    // Key poses: [leg angle, trunk direction (dir() degrees, hip → shoulder)].
    const pike = ik2(ankle, hand, LEG, L.trunk + REACH, -1);
    const dogHip = hipAt(16);
    const dogShoulder = ik2(dogHip, hand, L.trunk, REACH, -1);
    const key = (th: number, shoulder: Pt) => [th, angOf(sub(shoulder, hipAt(th)))];
    const k = [
      [thOf(pike), angOf(sub(hand, pike))], // pike: arms in line with the trunk
      key(31, { x: hand.x - 6, y: GROUND - 40 }), // dive: hips come down, chest heads for the hands
      key(12, { x: hand.x + 3, y: GROUND - 15 }), // swoop: chest skims the floor just past the hands
      [16, angOf(sub(dogShoulder, dogHip))], // up-dog: hips low, chest lifted, arms straight
    ];
    /** Catmull-Rom through the keys, evenly spaced over p. */
    const curve = (p: number, i: number) => {
      const n = k.length - 1;
      const seg = Math.min(n - 1, Math.floor(p * n));
      const t = p * n - seg;
      const at = (j: number) => k[Math.max(0, Math.min(n, j))][i];
      const p0 = at(seg - 1), p1 = at(seg), p2 = at(seg + 1), p3 = at(seg + 2);
      const m1 = seg === 0 ? p2 - p1 : (p2 - p0) / 2;
      const m2 = seg + 1 === n ? p2 - p1 : (p3 - p1) / 2;
      const t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * p1 + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2 + (t3 - t2) * m2;
    };
    return {
      key: "dive_bomber_pushup",
      concentricFirst: true,
      highlight: ["trunk", "upper_arm", "shoulder"],
      angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
      tracked: "shoulder",
      fixed: ["toe", "heel", "ankle", "hand"],
      pose(p) {
        const hip = hipAt(curve(p, 0));
        let shoulder = along(hip, curve(p, 1), L.trunk);
        if (dist(shoulder, hand) > REACH) {
          // Never past a straight arm: take the reachable trunk angle nearest the planned one.
          const a = ik2(hip, hand, L.trunk, REACH, 1), b = ik2(hip, hand, L.trunk, REACH, -1);
          shoulder = dist(a, shoulder) < dist(b, shoulder) ? a : b;
        }
        const knee = ik2(ankle, hip, L.shank, L.thigh, 1);
        const elbow = ik2(shoulder, hand, L.upperArm, L.forearm, 1);
        const { neck, head } = headFrom(shoulder, trunkDeg(hip, shoulder), lerp(0, -45, smooth((p - 0.5) / 0.5)));
        return { joints: { toe, heel, ankle, knee, hip, shoulder, neck, head, elbow, hand }, props: [FLOOR] };
      },
    } satisfies Rig;
  })(),

  // From the bottom of a push-up, press hard enough that the hands leave the floor.
  plyo_pushup: (() => {
    const toe = { x: 24, y: GROUND };
    const handAhead = 4;
    const topY = GROUND - Math.sqrt(REACH * REACH - handAhead * handAhead);
    const eTop = elevForShoulderY(toe, topY);
    const hand0 = { x: plankLine(toe, eTop).shoulder.x + handAhead, y: GROUND };
    const eBottom = elevForShoulderY(toe, GROUND - 15);
    const eFly = elevForShoulderY(toe, topY - 9);
    return {
      key: "plyo_pushup",
      concentricFirst: true,
      highlight: ["trunk", "upper_arm", "shoulder"],
      angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
      tracked: "shoulder",
      fixed: ["toe"],
      pose(p) {
        const b = plankLine(toe, lerp(eBottom, eFly, p));
        const d = dist(b.shoulder, hand0);
        let hand = hand0;
        if (d > REACH) {
          // Airborne: arms stay nearly straight and the hands lift off the floor.
          hand = add(b.shoulder, mul(sub(hand0, b.shoulder), REACH / d));
        }
        const elbow = ik2(b.shoulder, hand, L.upperArm, L.forearm, 1);
        return { joints: { ...b, elbow, hand }, props: [FLOOR] };
      },
    } satisfies Rig;
  })(),

  // Inclined plank with the hands on a bench edge; the elbows bend and the head dips below the hands.
  bw_triceps_extension: (() => {
    const toe = { x: 10, y: GROUND };
    // Top: arms straight and reaching forward-down past the head (shoulders flexed ~130°
    // relative to the trunk), hands on the bench edge.
    const eTop = 32;
    const hand = add(plankLine(toe, eTop).shoulder, mul({ x: Math.cos(rad(30)), y: Math.sin(rad(30)) }, REACH));
    const benchTop = hand.y + 1;
    // Bottom: the body has pivoted down until the shoulder is as close to the hands as it gets;
    // the head ends level with the hands, just in front of the bench edge.
    const eBottom = (Math.atan2(toe.y - hand.y, hand.x - toe.x) * 180) / Math.PI + 1;
    return {
      key: "bw_triceps_extension",
      concentricFirst: false,
      highlight: ["upper_arm"],
      angles: [{ at: "elbow", from: "shoulder", to: "hand", label: "מרפק" }],
      tracked: "head",
      fixed: ["toe", "hand"],
      pose(p) {
        const b = plankLine(toe, lerp(eTop, eBottom, p));
        const elbow = ik2(b.shoulder, hand, L.upperArm, L.forearm, 1); // elbow points down toward the floor
        return {
          joints: { ...b, elbow, hand },
          props: [FLOOR, { kind: "bench", a: { x: hand.x - 4, y: benchTop }, b: { x: hand.x + 30, y: benchTop } }],
        };
      },
    } satisfies Rig;
  })(),

  // Hanging still; shoulders gently drawn down and back away from the ears.
  dead_hang: {
    key: "dead_hang",
    concentricFirst: true,
    isStatic: true,
    highlight: ["upper_arm", "forearm", "trunk"],
    angles: [{ at: "shoulder", from: "hip", to: "elbow", label: "כתף" }],
    tracked: "shoulder",
    fixed: ["hand"],
    pose(p) {
      const hand = HANG_BAR;
      const shoulder = along(hand, 180 + lerp(1, 4, p), REACH); // a touch back as the shoulder blades set
      const elbow = add(hand, mul(sub(shoulder, hand), L.forearm / REACH));
      const legs = hangingBody(shoulder, lerp(2, 4, p));
      // Passive hang: head sunk between the shoulders; active: neck long.
      const neck = add(shoulder, { x: 0, y: -lerp(5, 8.5, p) });
      const head = add(neck, { x: 0, y: -L.headR });
      return { joints: { hand, elbow, shoulder, neck, head, ...legs }, props: [{ kind: "pullbar", a: hand }] };
    },
  },
};
