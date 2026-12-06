import { randomUUID } from "node:crypto";
import { can } from "../permissions";
import { buildFixtures, DEMO_ADMIN_ID, DEMO_NOW, type DemoStore } from "../fixtures";
import { parseSetting, SETTING_SCHEMAS, PRO_MONTHLY, type SettingKey } from "@/lib/settings-schema";
import { maskCode } from "../format";
import {
  RepoError,
  type Actor,
  type AdminRepo,
  type AuditRow,
  type DayCount,
  type Kpis,
  type SettingsWithMeta,
  type SubFlags,
  type UserRow,
} from "./types";

/*
 * In-memory AdminRepo over seeded fixtures, for ADMIN_DEMO=1 in development.
 * Changes live in this dev process only. Never loaded in production.
 */

if (process.env.NODE_ENV === "production") {
  throw new Error("The demo repository must never load in production");
}

const g = globalThis as unknown as { __fitflowDemoStore?: DemoStore };
function store(): DemoStore {
  g.__fitflowDemoStore ??= buildFixtures();
  return g.__fitflowDemoStore;
}

const DAY = 86_400_000;
const now = () => DEMO_NOW;
const iso = (ms: number) => new Date(ms).toISOString();

function actorInfo(a: Actor) {
  const s = store();
  const admin = s.admins.find((x) => x.user_id === a.id);
  const r = process.env.ADMIN_DEMO_ROLE;
  const role = a.id === DEMO_ADMIN_ID ? (r === "admin" || r === "support" ? r : "owner") : (admin?.role ?? "support");
  return { email: a.id === DEMO_ADMIN_ID ? "demo@fitflow.local" : (admin?.email ?? null), role };
}

function req(a: Actor, perm: Parameters<typeof can>[1]) {
  if (!can(actorInfo(a).role, perm)) throw new RepoError(`forbidden:${perm}`, "forbidden");
}

function audit(a: Actor | null, action: string, target_type: string, target_id: string | null, before: unknown, after: unknown, reason: string | null = null) {
  const s = store();
  const info = a ? actorInfo(a) : null;
  const row: AuditRow = {
    id: ++s.seq,
    at: new Date().toISOString(),
    actor_id: a?.id ?? null,
    actor_email: info?.email ?? null,
    actor_role: info?.role ?? null,
    action,
    target_type,
    target_id,
    before: before ?? null,
    after: after ?? null,
    reason,
    ip: a?.ctx.ip ?? null,
    user_agent: a?.ctx.ua ?? null,
    request_id: a?.ctx.request_id ?? null,
  };
  s.audit.push(row);
}

function effective(userId: string) {
  const st = store().status.get(userId);
  if (!st) return "active" as const;
  if (st.state === "suspended" && st.suspended_until && Date.parse(st.suspended_until) <= now()) return "active" as const;
  return st.state;
}

function isPro(sub: DemoStore["subs"][number]) {
  return (
    (sub.state === "active" && (!sub.expires_at || Date.parse(sub.expires_at) > now())) ||
    (sub.state === "grace" && (!sub.grace_expires_at || Date.parse(sub.grace_expires_at) > now()))
  );
}

function flags(userId: string): SubFlags {
  const subs = store().subs.filter((x) => x.user_id === userId);
  const sorted = [...subs].sort((x, y) => Number(isPro(y)) - Number(isPro(x)) || (y.expires_at ?? "").localeCompare(x.expires_at ?? ""));
  return {
    is_pro: subs.some(isPro),
    in_trial: subs.some((x) => isPro(x) && x.offer_type === 1 && x.offer_discount_type === "FREE_TRIAL"),
    ever_subscribed: subs.length > 0,
    billing_issue: subs.some((x) => x.state === "grace" || x.state === "billing_retry"),
    product_id: sorted[0]?.product_id ?? null,
    expires_at: sorted.map((x) => x.expires_at).filter(Boolean).sort().pop() ?? null,
    auto_renew: sorted[0]?.auto_renew ?? null,
  };
}

function aiSum(userId: string, days: number) {
  const since = iso(now() - days * DAY).slice(0, 10);
  return store()
    .ai.filter((x) => x.user_id === userId && x.day > since)
    .reduce((t, x) => t + x.n, 0);
}

function userOrThrow(id: string) {
  const u = store().users.find((x) => x.id === id);
  if (!u) throw new RepoError("user_not_found", "not_found");
  return u;
}

function isAdminUser(id: string) {
  return store().admins.some((x) => x.user_id === id && !x.disabled_at);
}

function byDay(days: number, f: (day: string) => number): DayCount[] {
  const out: DayCount[] = [];
  for (let d = days - 1; d >= 0; d--) {
    const day = iso(now() - d * DAY).slice(0, 10);
    out.push({ day, n: f(day) });
  }
  return out;
}

export const demoRepo: AdminRepo = {
  demo: true,

  async kpis(a, env) {
    req(a, "users.view");
    const s = store();
    const subs = env === "Production" ? s.subs : [];
    const pro = subs.filter(isPro);
    const price = s.settings.pricing;
    const gross = pro
      .filter((x) => x.offer_discount_type !== "FREE_TRIAL")
      .reduce((t, x) => {
        const p = price.products[x.product_id as typeof PRO_MONTHLY];
        return t + (p ? p.price / p.months : 0);
      }, 0);
    const churn = s.events.filter((e) => ["EXPIRED", "GRACE_PERIOD_EXPIRED", "REFUND", "REVOKE"].includes(e.type) && Date.parse(e.signed_at) > now() - 30 * DAY).length;
    const today = iso(now()).slice(0, 10);
    const aiByUser = new Map<string, number>();
    for (const x of s.ai) if (x.day > iso(now() - 7 * DAY).slice(0, 10)) aiByUser.set(x.user_id, (aiByUser.get(x.user_id) ?? 0) + x.n);
    const byProduct: Record<string, number> = {};
    for (const x of pro) byProduct[x.product_id] = (byProduct[x.product_id] ?? 0) + 1;
    const k: Kpis = {
      users_total: s.users.length,
      users_new_7d: s.users.filter((u) => Date.parse(u.created_at) > now() - 7 * DAY).length,
      users_new_30d: s.users.filter((u) => Date.parse(u.created_at) > now() - 30 * DAY).length,
      suspended: [...s.status.values()].filter((x) => x.state === "suspended" && x.suspended_until && Date.parse(x.suspended_until) > now()).length,
      blocked: [...s.status.values()].filter((x) => x.state === "blocked").length,
      pro_active: pro.length,
      pro_by_product: byProduct,
      trials_active: pro.filter((x) => x.offer_type === 1 && x.offer_discount_type === "FREE_TRIAL").length,
      free_offer_active: pro.filter((x) => (x.offer_type === 2 || x.offer_type === 3) && x.offer_discount_type === "FREE_TRIAL").length,
      billing_issues: subs.filter((x) => x.state === "grace" || x.state === "billing_retry").length,
      auto_renew_off: pro.filter((x) => x.auto_renew === false).length,
      churn_30d: churn,
      churn_rate_30d: churn + pro.length ? Math.round((churn / (churn + pro.length)) * 10000) / 10000 : null,
      mrr_gross: Math.round(gross * 100) / 100,
      mrr_net: Math.round((gross / (1 + price.vat_rate)) * (1 - price.commission_rate) * 100) / 100,
      currency: price.currency,
      ai_today: s.ai.filter((x) => x.day === today).reduce((t, x) => t + x.n, 0),
      ai_7d: [...aiByUser.values()].reduce((t, n) => t + n, 0),
      signups_by_day: byDay(30, (day) => s.users.filter((u) => u.created_at.slice(0, 10) === day).length),
      ai_by_day: byDay(30, (day) => s.ai.filter((x) => x.day === day).reduce((t, x) => t + x.n, 0)),
      top_ai_users: [...aiByUser.entries()].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([user_id, n]) => ({ user_id, n })),
      attention: {
        ban_sync: [...s.status.values()].filter((x) => x.ban_sync === "failed").length,
        link_conflicts: s.subs.filter((x) => x.link_conflict_user_id).length,
        unmatched_redemptions_30d: s.unmatched.length,
        failed_notifications_24h: s.notifications.filter((x) => !x.processed_at && Date.parse(x.received_at) > now() - DAY).length,
        last_notification_at: s.notifications.map((x) => x.received_at).sort().pop() ?? null,
        suspensions_ending_7d: [...s.status.values()].filter((x) => x.state === "suspended" && x.suspended_until && Date.parse(x.suspended_until) > now() && Date.parse(x.suspended_until) < now() + 7 * DAY).length,
        promotions_ending_48h: s.promotions
          .filter((p) => p.active && !p.archived_at && p.ends_at && Date.parse(p.ends_at) > now() && Date.parse(p.ends_at) < now() + 2 * DAY)
          .map((p) => ({ id: p.id, name: p.internal_name, ends_at: p.ends_at! })),
        low_batches: s.batches
          .filter((b) => !b.archived_at && b.kind === "one_time")
          .map((b) => {
            const all = s.codes.filter((c) => c.batch_id === b.id);
            return { id: b.id, label: b.label, available: all.filter((c) => c.status === "available").length, total: all.length };
          })
          .filter((x) => x.total > 0 && x.available < Math.max(Math.floor(x.total / 10), 5))
          .map(({ id, label, available }) => ({ id, label, available })),
      },
    };
    return k;
  },

  async searchUsers(a, f) {
    req(a, "users.view");
    const s = store();
    const q = f.q?.trim().toLowerCase();
    const limit = Math.min(Math.max(f.limit ?? 50, 1), 100);
    const rows: UserRow[] = s.users
      .map((u) => {
        const fl = flags(u.id);
        return {
          id: u.id,
          email: u.email,
          display_name: u.display_name,
          created_at: u.created_at,
          last_sign_in_at: u.last_sign_in_at,
          state: effective(u.id),
          suspended_until: s.status.get(u.id)?.suspended_until ?? null,
          is_pro: fl.is_pro,
          in_trial: fl.in_trial,
          product_id: fl.product_id,
          is_admin: isAdminUser(u.id),
          ai_7d: aiSum(u.id, 7),
        };
      })
      .filter(
        (r) =>
          (!q ||
            r.id === q ||
            r.email?.toLowerCase().includes(q) ||
            r.display_name?.toLowerCase().includes(q) ||
            s.subs.some((x) => x.user_id === r.id && x.original_transaction_id === q)) &&
          (!f.state || r.state === f.state) &&
          (f.pro == null || r.is_pro === f.pro) &&
          (f.trial == null || r.in_trial === f.trial) &&
          (!f.from || r.created_at >= f.from) &&
          (!f.to || r.created_at < f.to) &&
          (!f.banSync || ["failed", "pending"].includes(s.status.get(r.id)?.ban_sync ?? "none")),
      )
      .sort((x, y) => y.created_at.localeCompare(x.created_at) || y.id.localeCompare(x.id))
      .filter((r) => !f.cursor || r.created_at < f.cursor.created_at || (r.created_at === f.cursor.created_at && r.id < f.cursor.id))
      .slice(0, limit);
    const last = rows[rows.length - 1];
    return { rows, next: rows.length === limit && last ? { created_at: last.created_at, id: last.id } : null };
  },

  async userDetail(a, userId) {
    req(a, "users.view");
    const s = store();
    const u = userOrThrow(userId);
    const st = s.status.get(userId);
    return {
      id: u.id,
      email: u.email,
      created_at: u.created_at,
      last_sign_in_at: u.last_sign_in_at,
      confirmed_at: u.created_at,
      banned_until: st?.state === "blocked" && st.ban_sync === "applied" ? "2126-12-06T00:00:00Z" : null,
      profile: { display_name: u.display_name, goal: u.goal, experience: u.experience, units: "metric", timezone: u.timezone },
      status: st ? { user_id: userId, ...st, effective: effective(userId) } : null,
      is_admin: isAdminUser(userId),
      flags: flags(userId),
      subscriptions: s.subs.filter((x) => x.user_id === userId),
      events: s.events.filter((e) => e.user_id === userId).sort((x, y) => y.signed_at.localeCompare(x.signed_at)),
      assignments: s.assignments
        .filter((x) => x.user_id === userId)
        .map((x) => {
          const b = s.batches.find((y) => y.id === x.batch_id)!;
          const c = s.codes.find((y) => y.id === x.code_id)!;
          return { id: x.id, batch: b.label, batch_id: b.id, is_free: b.is_free, status: x.status, assigned_at: x.assigned_at, revealed_at: x.revealed_at, redeemed_at: x.redeemed_at, code_masked: maskCode(c.code) };
        }),
      grants: s.grants
        .filter((x) => x.user_id === userId)
        .map((x) => ({ id: x.id, offer: s.promoOffers.find((o) => o.id === x.promo_offer_id)?.label ?? "", offer_id: x.promo_offer_id, expires_at: x.expires_at, max: x.max_redemptions, revoked_at: x.revoked_at })),
      signatures: s.signatures
        .filter((x) => x.user_id === userId)
        .map((x) => ({ offer: s.promoOffers.find((o) => o.id === x.promo_offer_id)?.label ?? "", created_at: x.created_at, redeemed_at: x.redeemed_at })),
      notes: s.notes.filter((x) => x.user_id === userId).sort((x, y) => y.created_at.localeCompare(x.created_at)),
      audit: s.audit.filter((x) => x.target_type === "user" && x.target_id === userId).slice(-50).reverse().map((r) => ({ ...r, ip: null, user_agent: null })),
    };
  },

  async userActivity(a, userId) {
    req(a, "users.view");
    userOrThrow(userId);
    const seed = parseInt(userId.slice(-4), 16);
    return {
      workouts_completed_total: (seed * 7) % 90,
      workouts_30d: seed % 14,
      last_workout_date: iso(now() - (seed % 6) * DAY).slice(0, 10),
      sets_30d: (seed * 13) % 300,
      nutrition_days_30d: seed % 28,
      water_days_30d: (seed * 3) % 30,
      habit_days_30d: (seed * 5) % 30,
      measurements_total: seed % 12,
      photos_total: seed % 7,
      plans_total: 1 + (seed % 3),
      last_activity_date: iso(now() - (seed % 3) * DAY).slice(0, 10),
    };
  },

  async userAiUsage(a, userId, days) {
    req(a, "users.view");
    const since = iso(now() - Math.min(Math.max(days, 1), 90) * DAY).slice(0, 10);
    return store()
      .ai.filter((x) => x.user_id === userId && x.day > since)
      .sort((x, y) => x.day.localeCompare(y.day))
      .map((x) => ({ day: x.day, n: x.n }));
  },

  async auditList(a, f, cursor, limit) {
    req(a, "audit.view_user");
    const all = can(actorInfo(a).role, "audit.view");
    return store()
      .audit.filter(
        (l) =>
          (all || l.target_type === "user") &&
          (!f.actor_id || l.actor_id === f.actor_id) &&
          (!f.action || l.action === f.action) &&
          (!f.target_type || l.target_type === f.target_type) &&
          (!f.target_id || l.target_id === f.target_id) &&
          (!f.from || l.at >= f.from) &&
          (!f.to || l.at < f.to) &&
          (cursor == null || l.id < cursor),
      )
      .sort((x, y) => y.id - x.id)
      .slice(0, Math.min(Math.max(limit, 1), 200));
  },

  async listPromotions(a) {
    req(a, "promotions.view");
    return store().promotions.map(({ targets, ...p }) => ({ ...p, target_count: targets.length }));
  },
  async getPromotion(a, id) {
    req(a, "promotions.view");
    const s = store();
    const p = s.promotions.find((x) => x.id === id);
    if (!p) throw new RepoError("not_found", "not_found");
    return { ...p, targets: p.targets.map((t) => ({ id: t, email: s.users.find((u) => u.id === t)?.email ?? null })) };
  },
  async listOfferBatches(a) {
    req(a, "codes.view");
    const s = store();
    return s.batches.map((b) => {
      const cs = s.codes.filter((c) => c.batch_id === b.id);
      const n = (st: string) => cs.filter((c) => c.status === st).length;
      return {
        ...b,
        total: cs.length,
        available: n("available"),
        assigned: n("assigned"),
        exported: n("exported"),
        redeemed: n("redeemed"),
        void: n("void"),
        open_assignments: s.assignments.filter((x) => x.batch_id === b.id && (x.status === "assigned" || x.status === "revealed")).length,
      };
    });
  },
  async getOfferBatch(a, id, status) {
    req(a, "codes.view");
    const s = store();
    const b = s.batches.find((x) => x.id === id);
    if (!b) throw new RepoError("not_found", "not_found");
    const all = s.codes.filter((c) => c.batch_id === id);
    const n = (st: string) => all.filter((c) => c.status === st).length;
    return {
      ...b,
      counts: { total: all.length, available: n("available"), assigned: n("assigned"), exported: n("exported"), redeemed: n("redeemed"), void: n("void") },
      codes: all
        .filter((c) => !status || c.status === status)
        .slice(0, 200)
        .map((c) => ({ id: c.id, status: c.status, imported_at: c.imported_at, exported_at: c.exported_at, redeemed_at: c.redeemed_at, code_masked: maskCode(c.code) })),
      assignments: s.assignments
        .filter((x) => x.batch_id === id)
        .map((x) => ({ id: x.id, user_id: x.user_id, email: s.users.find((u) => u.id === x.user_id)?.email ?? null, status: x.status, assigned_at: x.assigned_at, revealed_at: x.revealed_at, redeemed_at: x.redeemed_at, revoked_at: x.revoked_at, note: x.note, code_id: x.code_id })),
    };
  },
  async listPromoOffers(a) {
    req(a, "promo_offers.view");
    const s = store();
    return s.promoOffers.map((o) => ({
      ...o,
      grants_active: s.grants.filter((x) => x.promo_offer_id === o.id && !x.revoked_at && Date.parse(x.expires_at) > now()).length,
      signatures: s.signatures.filter((x) => x.promo_offer_id === o.id).length,
      redeemed: s.signatures.filter((x) => x.promo_offer_id === o.id && x.redeemed_at).length,
    }));
  },
  async getPromoOffer(a, id) {
    req(a, "promo_offers.view");
    const s = store();
    const o = s.promoOffers.find((x) => x.id === id);
    if (!o) throw new RepoError("not_found", "not_found");
    return { ...o, grants: s.grants.filter((x) => x.promo_offer_id === id) };
  },
  async subscriptionsOverview(a, f) {
    req(a, "users.view");
    const s = store();
    return {
      health: {
        last_notification_at: s.notifications.map((x) => x.received_at).sort().pop() ?? null,
        last_test_at: s.notifications.filter((x) => x.notification_type === "TEST").map((x) => x.received_at).sort().pop() ?? null,
        failed_24h: s.notifications.filter((x) => !x.processed_at && Date.parse(x.received_at) > now() - DAY).length,
        received_24h: s.notifications.filter((x) => Date.parse(x.received_at) > now() - DAY).length,
        recent_failures: s.notifications.filter((x) => !x.processed_at),
      },
      events: s.events
        .filter((e) => (!f.env || e.environment === f.env) && (!f.type || e.type === f.type) && (f.cursor == null || e.id < f.cursor))
        .sort((x, y) => y.id - x.id)
        .slice(0, 50)
        .map((e) => ({ ...e, email: s.users.find((u) => u.id === e.user_id)?.email ?? null })),
      conflicts: s.subs
        .filter((x) => x.link_conflict_user_id)
        .map((x) => ({
          environment: x.environment,
          original_transaction_id: x.original_transaction_id,
          product_id: x.product_id,
          state: x.state,
          user_id: x.user_id,
          user_email: s.users.find((u) => u.id === x.user_id)?.email ?? null,
          conflict_user_id: x.link_conflict_user_id!,
          conflict_email: s.users.find((u) => u.id === x.link_conflict_user_id)?.email ?? null,
          updated_at: x.updated_at,
        })),
      unmatched: s.unmatched.map((x) => ({ ...x, email: null })),
    };
  },
  async listAdmins(a) {
    req(a, "users.view");
    return store().admins;
  },
  async getSettings(a) {
    req(a, "settings.view");
    const s = store();
    const out = {} as Record<SettingKey, unknown>;
    for (const key of Object.keys(SETTING_SCHEMAS) as SettingKey[]) {
      out[key] = { value: parseSetting(key, s.settings[key]), updated_at: s.settingsMeta[key] ?? null, updated_by: null };
    }
    return out as SettingsWithMeta;
  },
  async findUserByEmail(a, email) {
    req(a, "users.view");
    return store().users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase())?.id ?? null;
  },
  appleStatus() {
    return { iapConfigured: false, appIdConfigured: false, acceptSandbox: true };
  },

  async setAccountState(a, userId, state, until, reason, userMessage) {
    if (userId === a.id) throw new RepoError("cannot_target_self", "forbidden");
    userOrThrow(userId);
    const s = store();
    const before = s.status.get(userId) ?? { state: "active" as const, suspended_until: null, reason: null, user_message: null, ban_sync: "none" as const, ban_error: null, changed_at: iso(now()) };
    const from = effective(userId);
    req(a, state === "blocked" || from === "blocked" ? "users.block" : "users.suspend");
    if (actorInfo(a).role !== "owner" && isAdminUser(userId)) throw new RepoError("target_is_admin", "forbidden");
    if (reason.trim().length < 3) throw new RepoError("reason_required", "invalid");
    if (state === "suspended" && (!until || Date.parse(until) <= Date.now() || Date.parse(until) > Date.now() + 366 * DAY)) {
      throw new RepoError("invalid_until", "invalid");
    }
    const ban_change = state === "blocked" && from !== "blocked" ? "ban" : state !== "blocked" && from === "blocked" ? "unban" : null;
    const after = {
      ...before,
      state,
      suspended_until: state === "suspended" ? until : null,
      reason: reason.trim(),
      user_message: state === "active" ? null : userMessage?.trim() || null,
      ban_sync: ban_change ? ("pending" as const) : before.ban_sync,
      ban_error: null,
      changed_at: new Date().toISOString(),
    };
    s.status.set(userId, after);
    audit(a, `account.${state}`, "user", userId, before, after, reason);
    return { state, until: after.suspended_until, ban_change };
  },
  async syncBan(a, userId) {
    req(a, "users.block");
    const st = store().status.get(userId);
    if (st) Object.assign(st, { ban_sync: "applied", ban_error: null });
    audit(a, "account.ban_synced", "user", userId, null, { error: null });
    return true;
  },
  async addNote(a, userId, body) {
    req(a, "users.note");
    userOrThrow(userId);
    const id = randomUUID();
    store().notes.push({ id, user_id: userId, body: body.trim(), created_at: new Date().toISOString(), author: actorInfo(a).email });
    audit(a, "user.note", "user", userId, null, { note_id: id });
    return id;
  },
  async deleteUser(a, userId, reason) {
    req(a, "users.delete");
    if (userId === a.id) throw new RepoError("cannot_target_self", "forbidden");
    if (isAdminUser(userId)) throw new RepoError("target_is_admin", "forbidden");
    userOrThrow(userId);
    const s = store();
    audit(a, "user.delete", "user", userId, { subscriptions: s.subs.filter((x) => x.user_id === userId).map((x) => x.original_transaction_id) }, null, reason);
    s.users = s.users.filter((u) => u.id !== userId);
    s.status.delete(userId);
    for (const x of s.subs) if (x.user_id === userId) x.user_id = null;
    s.assignments = s.assignments.map((x) => (x.user_id === userId ? { ...x, user_id: null } : x));
    s.grants = s.grants.filter((x) => x.user_id !== userId);
    s.notes = s.notes.filter((x) => x.user_id !== userId);
  },

  async resolveLinkConflict(a, env, otid, keepCurrent) {
    req(a, "subs.resolve_conflict");
    const sub = store().subs.find((x) => x.environment === env && x.original_transaction_id === otid);
    if (!sub?.link_conflict_user_id) throw new RepoError("no_conflict", "not_found");
    const before = { user_id: sub.user_id, conflict: sub.link_conflict_user_id };
    if (!keepCurrent) sub.user_id = sub.link_conflict_user_id;
    sub.link_conflict_user_id = null;
    audit(a, "subscription.link_resolved", "subscription", `${env}:${otid}`, before, { user_id: sub.user_id });
  },
  async syncSubscription(a, env, otid) {
    req(a, "subs.sync");
    audit(a, "subscription.sync", "subscription", `${env}:${otid}`, null, null);
    return ["duplicate"];
  },
  async replayNotifications(a, env, days) {
    req(a, "subs.sync");
    audit(a, "subscription.replay", "subscription", env, null, { days });
    return { applied: 0, duplicate: 3, stale: 0, recorded: 1, failed: 0, truncated: 0 };
  },
  async sendTestNotification(a, env) {
    req(a, "settings.manage");
    audit(a, "apple.test_notification", "setting", env, null, null);
    const n = new Date().toISOString();
    store().notifications.unshift({ notification_uuid: randomUUID(), notification_type: "TEST", subtype: null, environment: env, signed_at: n, original_transaction_id: null, received_at: n, attempts: 1, processed_at: n, outcome: "recorded", last_error: null });
    return { delivered: true };
  },

  async importOfferCodes(a, batch, codes) {
    req(a, "codes.manage");
    if (codes.length < 1 || codes.length > 50000) throw new RepoError("invalid_code_count", "invalid");
    if (batch.kind === "custom" && codes.length !== 1) throw new RepoError("custom_needs_one_code", "invalid");
    const s = store();
    const id = randomUUID();
    const nowIso = new Date().toISOString();
    s.batches.unshift({ ...batch, id, is_free: batch.benefit === "free", created_at: nowIso, archived_at: null });
    const existing = new Set(s.codes.map((c) => c.code));
    let inserted = 0;
    for (const code of codes) {
      if (existing.has(code)) continue;
      existing.add(code);
      s.codes.push({ id: randomUUID(), batch_id: id, code, status: "available", imported_at: nowIso, exported_at: null, redeemed_at: null });
      inserted++;
    }
    audit(a, "offer_codes.import", "offer_batch", id, null, { label: batch.label, inserted, duplicates: codes.length - inserted });
    return { batch_id: id, inserted, duplicates: codes.length - inserted };
  },
  async addOfferCodes(a, batchId, codes) {
    req(a, "codes.manage");
    const s = store();
    const b = s.batches.find((x) => x.id === batchId);
    if (!b || b.kind !== "one_time" || b.archived_at) throw new RepoError("batch_unavailable", "invalid");
    const existing = new Set(s.codes.map((c) => c.code));
    let inserted = 0;
    for (const code of codes) {
      if (existing.has(code)) continue;
      existing.add(code);
      s.codes.push({ id: randomUUID(), batch_id: batchId, code, status: "available", imported_at: new Date().toISOString(), exported_at: null, redeemed_at: null });
      inserted++;
    }
    audit(a, "offer_codes.add", "offer_batch", batchId, null, { inserted, duplicates: codes.length - inserted });
    return { inserted, duplicates: codes.length - inserted };
  },
  async assignOfferCode(a, userId, batchId, note) {
    req(a, "codes.assign");
    userOrThrow(userId);
    if (effective(userId) === "blocked") throw new RepoError("user_blocked", "invalid");
    const s = store();
    const b = s.batches.find((x) => x.id === batchId);
    if (!b || b.archived_at || (b.codes_expire_at && Date.parse(b.codes_expire_at) <= now())) throw new RepoError("batch_unavailable", "invalid");
    if (s.assignments.some((x) => x.batch_id === batchId && x.user_id === userId && (x.status === "assigned" || x.status === "revealed"))) {
      throw new RepoError("already_assigned", "conflict");
    }
    const c = b.kind === "one_time" ? s.codes.find((x) => x.batch_id === batchId && x.status === "available") : s.codes.find((x) => x.batch_id === batchId && x.status !== "void");
    if (!c) throw new RepoError("batch_exhausted", "invalid");
    if (b.kind === "one_time") c.status = "assigned";
    const id = randomUUID();
    s.assignments.push({ id, code_id: c.id, batch_id: batchId, user_id: userId, single_use: b.kind === "one_time", status: "assigned", note, assigned_at: new Date().toISOString(), revealed_at: null, redeemed_at: null, revoked_at: null });
    audit(a, "offer_code.assign", "user", userId, null, { assignment_id: id, batch_id: batchId, code_id: c.id, label: b.label, is_free: b.is_free });
    return { assignment_id: id, code_masked: maskCode(c.code) };
  },
  async revokeOfferAssignment(a, assignmentId, reason) {
    req(a, "codes.assign");
    const s = store();
    const x = s.assignments.find((y) => y.id === assignmentId);
    if (!x || (x.status !== "assigned" && x.status !== "revealed")) throw new RepoError("not_revocable", "invalid");
    const prev = x.status;
    Object.assign(x, { status: "revoked", revoked_at: new Date().toISOString() });
    if (x.single_use) {
      const c = s.codes.find((y) => y.id === x.code_id);
      const seen = prev === "revealed" || s.audit.some((l) => l.action === "offer_code.reveal" && l.target_id === x.code_id);
      if (c) c.status = seen ? "void" : "available";
    }
    audit(a, "offer_code.revoke", "user", x.user_id, { assignment_id: x.id, status: prev }, null, reason);
  },
  async revealOfferCode(a, codeId) {
    req(a, "codes.reveal");
    const c = store().codes.find((x) => x.id === codeId);
    if (!c) throw new RepoError("not_found", "not_found");
    const single = store().batches.find((b) => b.id === c.batch_id)?.kind === "one_time";
    audit(a, "offer_code.reveal", "offer_code", codeId, null, { status_before: c.status });
    if (c.status === "available" && single) Object.assign(c, { status: "exported", exported_at: new Date().toISOString() });
    return c.code;
  },
  async exportOfferCodes(a, batchId, count) {
    req(a, "codes.manage");
    if (count < 1 || count > 10000) throw new RepoError("invalid_count", "invalid");
    const picked = store()
      .codes.filter((c) => c.batch_id === batchId && c.status === "available")
      .slice(0, count);
    for (const c of picked) Object.assign(c, { status: "exported", exported_at: new Date().toISOString() });
    audit(a, "offer_codes.export", "offer_batch", batchId, null, { count: picked.length });
    return picked.map((_, i) => `DEMO${String(i + 1).padStart(8, "0")}`);
  },
  async exportedOfferCodes(a, batchId) {
    req(a, "codes.manage");
    const list = store().codes.filter((c) => c.batch_id === batchId && c.status === "exported");
    audit(a, "offer_codes.reexport", "offer_batch", batchId, null, { count: list.length });
    return list.map((_, i) => `DEMO${String(i + 1).padStart(8, "0")}`);
  },
  async voidOfferCodes(a, batchId, reason) {
    req(a, "codes.manage");
    const list = store().codes.filter((c) => c.batch_id === batchId && c.status === "available");
    for (const c of list) c.status = "void";
    audit(a, "offer_codes.void", "offer_batch", batchId, null, { count: list.length }, reason);
    return list.length;
  },
  async archiveOfferBatch(a, batchId) {
    req(a, "codes.manage");
    const b = store().batches.find((x) => x.id === batchId && !x.archived_at);
    if (!b) throw new RepoError("not_found", "not_found");
    b.archived_at = new Date().toISOString();
    audit(a, "offer_batch.archive", "offer_batch", batchId, null, null);
  },

  async upsertPromoOffer(a, id, data) {
    req(a, "promo_offers.manage");
    const s = store();
    const nowIso = new Date().toISOString();
    if (!id) {
      if (s.promoOffers.some((o) => o.product_id === data.product_id && o.apple_offer_id === data.apple_offer_id)) throw new RepoError("duplicate", "conflict");
      const o = { id: randomUUID(), ...data, created_at: nowIso, updated_at: nowIso };
      s.promoOffers.push(o);
      audit(a, "promo_offer.save", "promo_offer", o.id, null, o);
      return o.id;
    }
    const o = s.promoOffers.find((x) => x.id === id);
    if (!o) throw new RepoError("not_found", "not_found");
    const before = { ...o };
    Object.assign(o, { label: data.label, description: data.description, active: data.active, updated_at: nowIso });
    audit(a, "promo_offer.save", "promo_offer", id, before, o);
    return id;
  },
  async grantPromoOffer(a, g0) {
    req(a, "promo_offers.grant");
    if (Date.parse(g0.expiresAt) > Date.now() + 366 * DAY) throw new RepoError("invalid_expiry", "invalid");
    const s = store();
    const id = randomUUID();
    s.grants.unshift({
      id,
      promo_offer_id: g0.offerId,
      user_id: g0.userId,
      email: g0.userId ? (s.users.find((u) => u.id === g0.userId)?.email ?? null) : null,
      segment: g0.segment,
      starts_at: g0.startsAt ?? new Date().toISOString(),
      expires_at: g0.expiresAt,
      max_redemptions: g0.max,
      note: g0.note,
      created_at: new Date().toISOString(),
      revoked_at: null,
      redeemed: 0,
    });
    audit(a, "promo_offer.grant", g0.userId ? "user" : "promo_offer", g0.userId ?? g0.offerId, null, { grant_id: id, offer: g0.offerId, segment: g0.segment, expires_at: g0.expiresAt, max: g0.max });
    return id;
  },
  async revokePromoGrant(a, grantId) {
    req(a, "promo_offers.grant");
    const x = store().grants.find((y) => y.id === grantId && !y.revoked_at);
    if (!x) throw new RepoError("not_found", "not_found");
    x.revoked_at = new Date().toISOString();
    audit(a, "promo_offer.revoke_grant", "promo_grant", grantId, x, null);
  },

  async upsertPromotion(a, id, data, targets) {
    req(a, "promotions.manage");
    const s = store();
    const nowIso = new Date().toISOString();
    if (data.audience === "users" && (targets.length < 1 || targets.length > 500)) throw new RepoError("targets_required", "invalid");
    const fields = { ...data, starts_at: data.starts_at ?? nowIso, targets: data.audience === "users" ? targets : [] };
    if (!id) {
      const p = { ...fields, id: randomUUID(), active: false, created_at: nowIso, updated_at: nowIso, archived_at: null, impressions: 0, clicks: 0, dismissals: 0 };
      s.promotions.unshift(p);
      audit(a, "promotion.save", "promotion", p.id, null, p);
      return p.id;
    }
    const p = s.promotions.find((x) => x.id === id && !x.archived_at);
    if (!p) throw new RepoError("not_found", "not_found");
    const before = { ...p };
    Object.assign(p, fields, { updated_at: nowIso });
    audit(a, "promotion.save", "promotion", id, before, p);
    return id;
  },
  async setPromotionActive(a, id, active) {
    req(a, "promotions.manage");
    const p = store().promotions.find((x) => x.id === id && !x.archived_at);
    if (!p) throw new RepoError("not_found", "not_found");
    p.active = active;
    audit(a, active ? "promotion.activate" : "promotion.deactivate", "promotion", id, null, { active });
  },
  async archivePromotion(a, id) {
    req(a, "promotions.manage");
    const p = store().promotions.find((x) => x.id === id && !x.archived_at);
    if (!p) throw new RepoError("not_found", "not_found");
    Object.assign(p, { archived_at: new Date().toISOString(), active: false });
    audit(a, "promotion.archive", "promotion", id, null, null);
  },

  async setSetting(a, key, value) {
    req(a, key === "pricing" || key === "ai" ? "settings.pricing" : "settings.manage");
    const s = store();
    const before = s.settings[key];
    (s.settings as Record<SettingKey, unknown>)[key] = value;
    s.settingsMeta[key] = new Date().toISOString();
    audit(a, "setting.update", "setting", key, before, value);
  },
  async upsertAdminByEmail(a, email, role, displayName) {
    req(a, "admins.manage");
    const s = store();
    let u = s.users.find((x) => x.email.toLowerCase() === email.toLowerCase());
    if (u && !s.admins.some((x) => x.user_id === u!.id)) throw new RepoError("account_exists", "invalid");
    const invited = !u;
    if (!u) {
      u = { id: randomUUID(), email: email.toLowerCase(), display_name: displayName, created_at: new Date().toISOString(), last_sign_in_at: null, goal: null, experience: null, timezone: "Asia/Jerusalem" };
      s.users.push(u);
    }
    await this.upsertAdmin(a, u.id, role, displayName);
    return { userId: u.id, invitePath: invited ? "/admin/confirm?token_hash=DEMO-LINK-NOT-REAL&type=invite" : null };
  },
  async upsertAdmin(a, userId, role, displayName) {
    req(a, "admins.manage");
    if (userId === a.id) throw new RepoError("cannot_target_self", "forbidden");
    const s = store();
    const u = userOrThrow(userId);
    const existing = s.admins.find((x) => x.user_id === userId);
    const before = existing ? { ...existing } : null;
    if (existing) {
      if (existing.role === "owner" && role !== "owner" && s.admins.filter((x) => x.role === "owner" && !x.disabled_at).length <= 1) {
        throw new RepoError("last_owner", "invalid");
      }
      Object.assign(existing, { role, display_name: displayName.slice(0, 60), disabled_at: null });
    } else {
      s.admins.push({ user_id: userId, email: u.email, role, display_name: displayName.slice(0, 60), created_at: new Date().toISOString(), disabled_at: null, last_sign_in_at: null });
    }
    audit(a, "admin.upsert", "admin", userId, before, s.admins.find((x) => x.user_id === userId));
  },
  async disableAdmin(a, userId) {
    req(a, "admins.manage");
    if (userId === a.id) throw new RepoError("cannot_target_self", "forbidden");
    const s = store();
    const x = s.admins.find((y) => y.user_id === userId && !y.disabled_at);
    if (!x) throw new RepoError("not_found", "not_found");
    if (x.role === "owner" && s.admins.filter((y) => y.role === "owner" && !y.disabled_at).length <= 1) throw new RepoError("last_owner", "invalid");
    x.disabled_at = new Date().toISOString();
    audit(a, "admin.disable", "admin", userId, null, x);
  },
};
