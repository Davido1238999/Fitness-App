import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { can, PERMISSIONS, ROLE_PERMS, ROLES } from "@/lib/admin/permissions";

/** Parses public._role_can() from the migration so the TS mirror cannot drift. */
function sqlMatrix() {
  const sql = readFileSync("supabase/migrations/0003_admin.sql", "utf8");
  const fn = sql.slice(sql.indexOf("create function public._role_can"), sql.indexOf("create function public._require"));
  const groups = [...fn.matchAll(/when p_perm in \(([\s\S]*?)\) then ([^\n]+)/g)].map((m) => ({
    perms: [...m[1].matchAll(/'([a-z_.]+)'/g)].map((x) => x[1]),
    rule: m[2].trim(),
  }));
  const allow = (role: string, rule: string) =>
    rule === "true" ? true : rule === "p_role >= 'admin'" ? role !== "support" : rule === "p_role = 'owner'" ? role === "owner" : false;
  return { groups, allow };
}

describe("permissions", () => {
  it("match the SQL _role_can table", () => {
    const { groups, allow } = sqlMatrix();
    const sqlPerms = groups.flatMap((g) => g.perms).sort();
    expect(sqlPerms).toEqual([...PERMISSIONS].sort());
    for (const g of groups) for (const p of g.perms) for (const r of ROLES) expect([r, p, can(r, p as never)]).toEqual([r, p, allow(r, g.rule)]);
  });

  it("are monotonic by role", () => {
    for (const p of ROLE_PERMS.support) expect(ROLE_PERMS.admin.has(p)).toBe(true);
    for (const p of ROLE_PERMS.admin) expect(ROLE_PERMS.owner.has(p)).toBe(true);
    expect(can(null, "users.view")).toBe(false);
  });
});
