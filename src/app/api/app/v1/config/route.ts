import { connection } from "next/server";
import { getSettings } from "@/lib/server/settings";

/*
 * GET /api/app/v1/config: public, before sign-in. Maintenance and version gates plus the
 * support address. Cached briefly by clients and CDNs.
 */
export async function GET() {
  await connection(); // request time: settings change without a deploy
  const s = await getSettings();
  return Response.json(
    {
      maintenance: { active: s.maintenance.active, message: s.maintenance.message, blocks_app: s.maintenance.blocks_app },
      app_version: s.app_version,
      support_email: s.support.email ?? process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? null,
    },
    { headers: { "Cache-Control": "public, max-age=30" } },
  );
}
