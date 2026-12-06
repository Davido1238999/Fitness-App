import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/*
 * Server-side Supabase clients.
 *
 *   serviceDb()  service-role client (bypasses RLS). Used only by server code that has
 *                already authorized the caller. Never sent to a browser.
 *   anonAuth()   a fresh anon-key client per call, for GoTrue calls made on behalf of a
 *                user (password sign-in, OTP, MFA, getClaims). A fresh client per call keeps
 *                one request's session from leaking into another.
 *
 * Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY (server only).
 */

export class ConfigError extends Error {
  constructor(public missing: string) {
    super(`Missing server configuration: ${missing}`);
  }
}

export function supabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) throw new ConfigError("NEXT_PUBLIC_SUPABASE_URL");
  return url.replace(/\/+$/, "");
}

export function anonKey(): string {
  const key = process.env.SUPABASE_ANON_KEY;
  if (!key) throw new ConfigError("SUPABASE_ANON_KEY");
  return key;
}

export function serviceConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

let service: SupabaseClient | null = null;

export function serviceDb(): SupabaseClient {
  if (service) return service;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new ConfigError("SUPABASE_SERVICE_ROLE_KEY");
  service = createClient(supabaseUrl(), key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return service;
}

export function anonAuth(): SupabaseClient {
  return createClient(supabaseUrl(), anonKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** A Postgres/PostgREST error as returned by supabase-js. */
export type PgError = { code?: string; message: string; details?: string | null; hint?: string | null };

export class DbError extends Error {
  constructor(public code: string | undefined, message: string) {
    super(message);
  }
}

/** Calls a Postgres function with the service role and throws DbError on failure. */
export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await serviceDb().rpc(fn, args);
  if (error) throw new DbError((error as PgError).code, (error as PgError).message);
  return data as T;
}
