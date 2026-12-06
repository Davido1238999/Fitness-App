import { io } from "next/cache";

/* searchParams helpers for server pages. */
export type SP = Record<string, string | string[] | undefined>;

export function one(sp: SP, key: string): string | null {
  const v = sp[key];
  const s = Array.isArray(v) ? v[0] : v;
  return s && s.trim() ? s.trim() : null;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Builds `base?query` from current params plus changes (null removes a key). */
export function hrefWith(base: string, current: Record<string, string | null | undefined>, changes: Record<string, string | null | undefined> = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...current, ...changes })) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

/**
 * The time of this request, for Server Components (each admin page renders once per request,
 * after its data reads). Kept out of component bodies so render code stays pure.
 */
export async function requestTime(): Promise<number> {
  await io();
  return Date.now();
}
