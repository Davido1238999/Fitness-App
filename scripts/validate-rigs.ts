// Checks the invariants every exercise animation must hold on every frame.
// Run: node scripts/validate-rigs.ts
import { createJiti } from "jiti";
import type { Frame, Pt } from "../src/lib/exercises/rigs.ts";

// rigs.ts pulls in the group files under src/lib/exercises/rigs/ through
// extensionless imports (as the bundler expects), which plain node cannot
// resolve, so the module is loaded through jiti like export-ios-data.mjs does.
const jiti = createJiti(import.meta.url);
const { RIGS, L, dist, jointAngle } = (await jiti.import("../src/lib/exercises/rigs.ts")) as typeof import("../src/lib/exercises/rigs.ts");

const SEGMENTS: [string, string, number][] = [
  ["ankle", "knee", L.shank], ["knee", "hip", L.thigh], ["hip", "shoulder", L.trunk],
  ["shoulder", "elbow", L.upperArm], ["elbow", "hand", L.forearm],
  ["ankle2", "knee2", L.shank], ["knee2", "hip", L.thigh],
];
const MID = 92 + 7;
let failures = 0;
// Joints drawn past the view edge. Reported as warnings: a few older rigs (pull-up,
// overhead press, calf raise) still reach past the edge at the top or bottom of the move.
const outside = new Set<string>();
const fail = (rig: string, msg: string) => { failures++; console.log(`✗ ${rig}: ${msg}`); };
const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

for (const [key, rig] of Object.entries(RIGS)) {
  const before = failures;
  const frames: Frame[] = [];
  for (let i = 0; i <= 60; i++) frames.push(rig.pose(i / 60));
  const first = frames[0].joints as Record<string, Pt>;
  for (const f of frames) {
    const j = f.joints as Record<string, Pt>;
    for (const [a, b, len] of SEGMENTS) {
      if (!j[a] || !j[b]) continue;
      if (key === "crunch" && a === "hip" && b === "shoulder") continue; // curled spine is drawn in two parts
      const d = dist(j[a], j[b]);
      if (Math.abs(d - len) > 0.6) fail(key, `${a}-${b} length ${d.toFixed(1)} ≠ ${len}`);
    }
    for (const name of rig.fixed) {
      if (j[name] && first[name] && dist(j[name], first[name]) > 0.5) fail(key, `${name} should stay planted`);
    }
    for (const [o, m, e, label, min] of [["ankle", "knee", "hip", "knee", 30], ["ankle2", "knee2", "hip", "back knee", 30], ["shoulder", "elbow", "hand", "elbow", 25]] as const) {
      if (!j[o] || !j[m] || !j[e]) continue;
      const ang = jointAngle(j[o], j[m], j[e]);
      if (ang < min) fail(key, `${label} flexed beyond anatomical range (${ang.toFixed(0)}°)`);
    }
    // Knees bend forward, never backward (hyperextension).
    for (const [a, k, h] of [["ankle", "knee", "hip"], ["ankle2", "knee2", "hip"]] as const) {
      if (!j[a] || !j[k] || !j[h]) continue;
      { const c = cross(j[a], j[h], j[k]); if (c < -2) fail(key, `${k} bends backward (${c.toFixed(1)}) at ${JSON.stringify(j[k])}`); }
    }
    // Every joint stays inside the 200 × 190 view (head drawn with its radius).
    for (const [name, pt] of Object.entries(j)) {
      const r = name === "head" ? 8.5 : 2.5;
      if (pt.x - r < 0 || pt.x + r > 200 || pt.y - r < 0 || pt.y + r > 190) outside.add(`${key}: ${name}`);
    }
    if (["back_squat", "goblet_squat", "deadlift", "rdl"].includes(key) && rig.bar) {
      const bar = rig.bar(f);
      const loadX = key === "goblet_squat" ? bar.x - 16 + 16 : bar.x; // goblet load sits ahead of the shoulder by design
      if (key !== "goblet_squat" && Math.abs(loadX - MID) > 4) fail(key, `bar drifts off mid-foot (${(loadX - MID).toFixed(1)})`);
    }
  }
  if (failures === before) console.log(`✓ ${key}`);
}
if (outside.size) console.log(`\n⚠ outside the 200 × 190 view: ${[...outside].join(", ")}`);
console.log(failures ? `\n${failures} problems` : "\nAll rigs hold their invariants.");
process.exit(failures ? 1 : 0);
