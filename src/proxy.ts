import { NextResponse, type NextRequest } from "next/server";
import { DEMO } from "@/lib/admin/demo";

/*
 * Proxy for /admin only. It does no authorization (every page and Server Action checks
 * the session and role itself through requireAdmin). It:
 *  - sets security headers (nonce CSP, no framing, noindex, no-store) on every /admin response
 *  - refreshes the admin's Supabase access token shortly before it expires, writing the new
 *    httpOnly cookies on the response and on the forwarded request
 *  - sends requests without a session to /admin/login
 *
 * Must not import server-only modules. Cookie names mirror src/lib/admin/session.ts.
 */

const PROD = process.env.NODE_ENV === "production";
const COOKIE_AT = PROD ? "__Host-ffa_at" : "ffa_at";
const COOKIE_RT = PROD ? "__Host-ffa_rt" : "ffa_rt";
const PUBLIC = ["/admin/login", "/admin/confirm", "/admin/mfa"];

function maxAge() {
  const n = Number(process.env.ADMIN_SESSION_MAX_HOURS);
  return (Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), 24) : 12) * 3600;
}

function csp(nonce: string) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${PROD ? "" : " 'unsafe-eval'"}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");
}

function secure(res: NextResponse, policy: string) {
  res.headers.set("Content-Security-Policy", policy);
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("Referrer-Policy", "same-origin");
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Content-Type-Options", "nosniff");
  return res;
}

function jwtExp(token: string): number | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const json = JSON.parse(Buffer.from(part.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    return typeof json.exp === "number" ? json.exp : null;
  } catch {
    return null;
  }
}

async function refresh(rt: string): Promise<{ access_token: string; refresh_token: string } | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const res = await fetch(`${url.replace(/\/+$/, "")}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: rt }),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { access_token?: string; refresh_token?: string };
    return j.access_token && j.refresh_token ? { access_token: j.access_token, refresh_token: j.refresh_token } : null;
  } catch {
    return null;
  }
}

function toLogin(req: NextRequest, policy: string, clear: boolean) {
  const res = NextResponse.redirect(new URL("/admin/login", req.url));
  if (clear) {
    res.cookies.delete({ name: COOKIE_AT, path: "/", secure: PROD });
    res.cookies.delete({ name: COOKIE_RT, path: "/", secure: PROD });
  }
  return secure(res, policy);
}

export async function proxy(req: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = csp(nonce);
  const path = req.nextUrl.pathname;
  const isPublic = PUBLIC.some((p) => path === p || path.startsWith(p + "/"));

  let tokens: { access_token: string; refresh_token: string } | null = null;
  if (!DEMO) {
    const at = req.cookies.get(COOKIE_AT)?.value;
    const rt = req.cookies.get(COOKIE_RT)?.value;
    if (!rt) {
      if (!isPublic) return toLogin(req, policy, Boolean(at));
    } else {
      const exp = at ? jwtExp(at) : null;
      if (!at || !exp || exp * 1000 - Date.now() < 120_000) {
        tokens = await refresh(rt);
        if (!tokens) {
          if (!isPublic) return toLogin(req, policy, true);
        } else {
          req.cookies.set(COOKIE_AT, tokens.access_token);
          req.cookies.set(COOKIE_RT, tokens.refresh_token);
        }
      }
    }
  }

  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const res = NextResponse.next({ request: { headers } });
  if (tokens) {
    const opts = { httpOnly: true, secure: PROD, sameSite: "strict" as const, path: "/", maxAge: maxAge() };
    res.cookies.set(COOKIE_AT, tokens.access_token, opts);
    res.cookies.set(COOKIE_RT, tokens.refresh_token, opts);
  }
  return secure(res, policy);
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
