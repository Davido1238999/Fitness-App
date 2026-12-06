import "server-only";
import { notFound } from "next/navigation";
import { iapConfigured } from "@/lib/server/apple/api";
import { requireAdmin, type AdminCtx } from "./dal";
import { DEMO } from "./demo";
import { can, type Permission } from "./permissions";
import { getRepo } from "./repo";
import { RepoError, type AuditFilters, type CodeStatus, type StoreEnv, type UserFilters } from "./repo/types";

/*
 * Read functions for the admin pages (Server Components). Each one authorizes first
 * (redirects to /admin/login or /admin/mfa, or renders 403) and then reads through the
 * repo; the SQL functions check the role again. Call them inside a <Suspense> boundary:
 * they read cookies and must run at request time.
 */

async function guarded<T>(perm: Permission, fn: (admin: AdminCtx) => Promise<T>): Promise<T> {
  const admin = await requireAdmin(perm);
  try {
    return await fn(admin);
  } catch (e) {
    if (e instanceof RepoError && e.kind === "not_found") notFound();
    throw e;
  }
}

/** The signed-in admin for the shell (name, role badge, which nav items to show). */
export async function loadShell() {
  const admin = await requireAdmin("users.view");
  return { admin: { id: admin.id, email: admin.email, role: admin.role, displayName: admin.displayName, needsPassword: admin.needsPassword === true }, demo: DEMO };
}

export async function loadOverview(env: StoreEnv = "Production") {
  return guarded("users.view", async (a) => {
    const repo = await getRepo();
    const [kpis, recent] = await Promise.all([
      repo.kpis(a, env),
      repo.auditList(a, {}, null, 8),
    ]);
    return { kpis, recent };
  });
}

export async function loadUsers(filters: UserFilters) {
  return guarded("users.view", async (a) => (await getRepo()).searchUsers(a, filters));
}

export async function loadUser(userId: string) {
  return guarded("users.view", async (a) => {
    const repo = await getRepo();
    const [detail, activity, ai] = await Promise.all([
      repo.userDetail(a, userId),
      repo.userActivity(a, userId),
      repo.userAiUsage(a, userId, 30),
    ]);
    const batches = can(a.role, "codes.assign") ? (await repo.listOfferBatches(a)).filter((b) => !b.archived_at) : [];
    const offers = can(a.role, "promo_offers.grant") ? (await repo.listPromoOffers(a)).filter((o) => o.active) : [];
    return { detail, activity, ai, batches, offers, role: a.role, selfId: a.id };
  });
}

export async function loadSubscriptions(f: { env: StoreEnv | null; type: string | null; cursor: number | null }) {
  return guarded("users.view", async (a) => {
    const repo = await getRepo();
    return { overview: await repo.subscriptionsOverview(a, f), apple: repo.appleStatus() };
  });
}

export async function loadPromotions() {
  return guarded("promotions.view", async (a) => (await getRepo()).listPromotions(a));
}

export async function loadPromotion(id: string) {
  return guarded("promotions.view", async (a) => (await getRepo()).getPromotion(a, id));
}

/** Choices for the promotion editor: active promotional offers, open batches, URL allowlist. */
export async function loadPromotionEditorOptions() {
  return guarded("promotions.view", async (a) => {
    const repo = await getRepo();
    const [offers, batches, settings] = await Promise.all([repo.listPromoOffers(a), repo.listOfferBatches(a), repo.getSettings(a)]);
    return {
      offers: offers.filter((o) => o.active),
      batches: batches.filter((b) => !b.archived_at),
      urlAllowlist: settings.promotions.value.url_allowlist,
    };
  });
}

export async function loadOfferBatches() {
  return guarded("codes.view", async (a) => (await getRepo()).listOfferBatches(a));
}

export async function loadOfferBatch(id: string, status: CodeStatus | null = null) {
  return guarded("codes.view", async (a) => (await getRepo()).getOfferBatch(a, id, status));
}

export async function loadPromoOffers() {
  return guarded("promo_offers.view", async (a) => ({ offers: await (await getRepo()).listPromoOffers(a), iapConfigured: iapConfigured() }));
}

export async function loadPromoOffer(id: string) {
  return guarded("promo_offers.view", async (a) => ({ offer: await (await getRepo()).getPromoOffer(a, id), iapConfigured: iapConfigured() }));
}

export async function loadAudit(filters: AuditFilters, cursor: number | null) {
  return guarded("audit.view_user", async (a) => {
    const rows = await (await getRepo()).auditList(a, filters, cursor, 50);
    return { rows, next: rows.length === 50 ? rows[rows.length - 1].id : null, full: can(a.role, "audit.view") };
  });
}

export async function loadAdmins() {
  return guarded("admins.manage", async (a) => (await getRepo()).listAdmins(a));
}

export async function loadSettings() {
  return guarded("settings.view", async (a) => {
    const repo = await getRepo();
    return { settings: await repo.getSettings(a), apple: repo.appleStatus(), role: a.role };
  });
}
