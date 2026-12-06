/*
 * Admin roles and permissions. Mirror of public._role_can() in 0003_admin.sql:
 * keep both in sync (a unit test compares them). No secrets; safe in client components,
 * where it is used only to hide controls. The database re-checks every action.
 */

export const ROLES = ["support", "admin", "owner"] as const; // ascending power
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "users.view",
  "users.note",
  "users.suspend",
  "users.block",
  "users.delete",
  "subs.sync",
  "subs.resolve_conflict",
  "promotions.view",
  "promotions.manage",
  "codes.view",
  "codes.manage",
  "codes.assign",
  "codes.reveal",
  "promo_offers.view",
  "promo_offers.manage",
  "promo_offers.grant",
  "audit.view_user",
  "audit.view",
  "settings.view",
  "settings.manage",
  "settings.pricing",
  "admins.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL: readonly Permission[] = [
  "users.view",
  "users.note",
  "users.suspend",
  "subs.sync",
  "promotions.view",
  "codes.view",
  "promo_offers.view",
  "audit.view_user",
  "settings.view",
];
const ADMIN: readonly Permission[] = [
  "users.block",
  "users.delete",
  "subs.resolve_conflict",
  "promotions.manage",
  "codes.manage",
  "codes.assign",
  "codes.reveal",
  "promo_offers.manage",
  "promo_offers.grant",
  "audit.view",
  "settings.manage",
];
const OWNER: readonly Permission[] = ["settings.pricing", "admins.manage"];

export const ROLE_PERMS: Record<Role, ReadonlySet<Permission>> = {
  support: new Set(ALL),
  admin: new Set([...ALL, ...ADMIN]),
  owner: new Set([...ALL, ...ADMIN, ...OWNER]),
};

export function can(role: Role | null | undefined, perm: Permission): boolean {
  return role ? ROLE_PERMS[role].has(perm) : false;
}

export const ROLE_LABELS: Record<Role, string> = { owner: "בעלים", admin: "מנהל", support: "תמיכה" };

export function isRole(v: unknown): v is Role {
  return typeof v === "string" && (ROLES as readonly string[]).includes(v);
}
