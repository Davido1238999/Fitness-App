// Exports the shared data the iOS app bundles: exercise library, sampled
// animation frames and USDA reference foods. Run: node scripts/export-ios-data.mjs
import { createJiti } from "jiti";
import { writeFileSync } from "node:fs";

const jiti = createJiti(import.meta.url);
const { LIBRARY } = await jiti.import("../src/lib/exercises/library.ts");
const { RIGS } = await jiti.import("../src/lib/exercises/rigs.ts");
const { REF } = await jiti.import("../src/lib/foods.ts");

const STEPS = 24; // pose(p) sampled at p = 0, 1/24 … 1; the app interpolates between samples
const r1 = (n) => Math.round(n * 10) / 10;
const pt = (p) => (p ? [r1(p.x), r1(p.y)] : null);
const rigs = {};
for (const [key, rig] of Object.entries(RIGS)) {
  const frames = [];
  for (let i = 0; i <= STEPS; i++) {
    const f = rig.pose(i / STEPS);
    const joints = Object.fromEntries(Object.entries(f.joints).map(([k, v]) => [k, pt(v)]));
    const props = f.props.map((p) => ({ kind: p.kind, a: pt(p.a), b: pt(p.b) }));
    const bar = rig.bar ? pt(rig.bar(f)) : null;
    frames.push({ joints, props, bar });
  }
  rigs[key] = {
    concentric_first: rig.concentricFirst, highlight: rig.highlight, angles: rig.angles,
    tracked: rig.tracked, is_static: !!rig.isStatic, frames,
  };
}

const out = {
  exercises: LIBRARY,
  rigs,
  reference_foods: REF,
};
writeFileSync("ios/FITFLOW/Resources/library.json", JSON.stringify(out));
console.log(`exercises ${LIBRARY.length}, rigs ${Object.keys(rigs).length}, foods ${REF.length}`);
