import "server-only";
import { DEMO } from "../demo";
import { supabaseRepo } from "./supabase";
import type { AdminRepo } from "./types";

export type { AdminRepo } from "./types";
export { RepoError } from "./types";

/** The admin data seam: in-memory fixtures in demo mode (development only), Supabase otherwise. */
export async function getRepo(): Promise<AdminRepo> {
  if (process.env.NODE_ENV !== "production") {
    if (DEMO) return (await import("./demo")).demoRepo;
  }
  return supabaseRepo;
}
