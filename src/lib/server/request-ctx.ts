import "server-only";
import { randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { io } from "next/cache";
import { headers } from "next/headers";

/** Who made the request, for the audit log. Shape matches the SQL `p_ctx` argument. */
export type RequestCtx = { ip: string | null; ua: string | null; request_id: string };

export function ctxFromHeaders(h: Headers): RequestCtx {
  const raw = h.get("x-nf-client-connection-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "";
  const ip = raw.trim();
  const ua = h.get("user-agent");
  return {
    ip: isIP(ip) ? ip : null,
    ua: ua ? ua.slice(0, 300) : null,
    request_id: randomUUID(),
  };
}

/** For Server Components / Server Actions. Route handlers should use ctxFromHeaders(req.headers). */
export async function requestCtx(): Promise<RequestCtx> {
  const h = await headers();
  await io(); // the request id is random: never part of a prerender
  return ctxFromHeaders(h);
}
