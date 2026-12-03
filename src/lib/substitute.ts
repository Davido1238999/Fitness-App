import type { Exercise, Profile } from "./types";

/**
 * Replacement exercises: same main muscles, doable with the user's
 * equipment, and not loading a limitation they listed. Ranked by muscle
 * overlap, then same movement pattern.
 */
export function substitutes(ex: Exercise, all: Exercise[], profile: Profile | null, limit = 5) {
  const equip = new Set(profile?.equipment ?? []);
  const limits = new Set(profile?.limitations ?? []);
  return all
    .filter((c) => c.id !== ex.id)
    .map((c) => {
      const overlap = c.primary.filter((m) => ex.primary.includes(m)).length;
      if (!overlap) return null;
      const missing = c.equipment.filter((e) => e !== "bodyweight" && !equip.has(e));
      const risky = c.stresses.filter((s) => limits.has(s));
      const score = overlap * 10 + (c.movement === ex.movement ? 5 : 0) + c.secondary.filter((m) => ex.secondary.includes(m)).length - missing.length * 20 - risky.length * 30;
      return { ex: c, score, missing, risky };
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function fitsProfile(ex: Exercise, profile: Profile | null) {
  const equip = new Set(profile?.equipment ?? []);
  const missing = ex.equipment.filter((e) => e !== "bodyweight" && e !== "mat" && !equip.has(e));
  const risky = ex.stresses.filter((s) => (profile?.limitations ?? []).includes(s));
  return { missing, risky };
}
