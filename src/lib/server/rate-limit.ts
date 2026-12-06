import "server-only";
import { rpc, serviceConfigured } from "./supabase";

export class RateLimitError extends Error {
  constructor(public bucket: string) {
    super("rate_limited");
  }
}

// Dev-only fallback when Supabase is not configured.
const memory = new Map<string, number>();

/** Fixed-window limiter backed by public.hit_rate_limit. Throws RateLimitError when over. */
export async function limit(bucket: string, max: number, windowSec: number): Promise<void> {
  if (serviceConfigured()) {
    const ok = await rpc<boolean>("hit_rate_limit", { p_bucket: bucket, p_limit: max, p_window_seconds: windowSec });
    if (!ok) throw new RateLimitError(bucket);
    return;
  }
  if (process.env.NODE_ENV === "production") return; // no store: fail open rather than break production
  const k = `${bucket}:${Math.floor(Date.now() / 1000 / windowSec)}`;
  const n = (memory.get(k) ?? 0) + 1;
  memory.set(k, n);
  if (memory.size > 5000) memory.clear();
  if (n > max) throw new RateLimitError(bucket);
}
