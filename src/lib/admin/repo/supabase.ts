import "server-only";
import { appStoreApi, iapConfigured } from "@/lib/server/apple/api";
import {
  AppleUnavailableError,
  refreshFromApple,
  replayNotificationHistory,
  requestTestNotification,
  testNotificationDelivered,
} from "@/lib/server/apple/sync";
import { invalidateSettings } from "@/lib/server/settings";
import { ConfigError, DbError, rpc, serviceDb } from "@/lib/server/supabase";
import { parseSetting, SETTING_SCHEMAS, type SettingKey } from "@/lib/settings-schema";
import {
  RepoError,
  type Actor,
  type AdminRepo,
  type AuditRow,
  type DayCount,
  type SettingsWithMeta,
  type UserRow,
} from "./types";

/** Maps database errors (SQLSTATE + the exception message used as a code) to RepoError. */
export function toRepoError(e: unknown): RepoError {
  if (e instanceof RepoError) return e;
  if (e instanceof ConfigError || e instanceof AppleUnavailableError) return new RepoError("not_configured", "unavailable");
  if (e instanceof DbError) {
    const code = (e.message || "").split(/\s/)[0] || "db_error";
    switch (e.code) {
      case "42501":
        return new RepoError(code, "forbidden");
      case "22023":
      case "22P02":
      case "23514":
      case "22007":
      case "22008":
      case "P0001":
        return new RepoError(code, "invalid");
      case "P0002":
        return new RepoError(code, "not_found");
      case "23505":
        return new RepoError(code === "duplicate" ? "duplicate" : code, "conflict");
      case "23503":
        return new RepoError("in_use", "conflict");
    }
    return new RepoError(code, "unknown");
  }
  return new RepoError("unknown", "unknown");
}

async function call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  try {
    return await rpc<T>(fn, args);
  } catch (e) {
    throw toRepoError(e);
  }
}

const ctx = (a: Actor) => a.ctx;
const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0));

async function log(a: Actor, perm: string, action: string, targetType: string, targetId: string | null, after: unknown) {
  await call("admin_log_action", {
    p_actor: a.id,
    p_perm: perm,
    p_action: action,
    p_target_type: targetType,
    p_target_id: targetId,
    p_after: after ?? null,
    p_ctx: ctx(a),
  });
}

async function removeUserPhotos(userId: string) {
  const bucket = serviceDb().storage.from("progress-photos");
  for (let i = 0; i < 50; i++) {
    const { data, error } = await bucket.list(userId, { limit: 1000 });
    if (error) throw new RepoError("storage_failed", "unknown");
    if (!data || data.length === 0) return;
    const { error: rmError } = await bucket.remove(data.map((f) => `${userId}/${f.name}`));
    if (rmError) throw new RepoError("storage_failed", "unknown");
    if (data.length < 1000) return;
  }
}

export const supabaseRepo: AdminRepo = {
  demo: false,

  async kpis(a, env) {
    return call("admin_kpis", { p_actor: a.id, p_env: env });
  },

  async searchUsers(a, f) {
    const limit = Math.min(Math.max(f.limit ?? 50, 1), 100);
    const rows = await call<UserRow[]>("admin_search_users", {
      p_actor: a.id,
      p_q: f.q ?? null,
      p_state: f.state ?? null,
      p_pro: f.pro ?? null,
      p_trial: f.trial ?? null,
      p_from: f.from ?? null,
      p_to: f.to ?? null,
      p_cursor_created: f.cursor?.created_at ?? null,
      p_cursor_id: f.cursor?.id ?? null,
      p_limit: limit,
      p_ban_sync: f.banSync ?? null,
    });
    const list = (rows ?? []).map((r) => ({ ...r, ai_7d: num(r.ai_7d) }));
    const last = list[list.length - 1];
    return { rows: list, next: list.length === limit && last ? { created_at: last.created_at, id: last.id } : null };
  },

  async userDetail(a, userId) {
    return call("admin_user_detail", { p_actor: a.id, p_user: userId });
  },

  async userActivity(a, userId) {
    return call("admin_user_activity", { p_actor: a.id, p_user: userId });
  },

  async userAiUsage(a, userId, days) {
    const rows = await call<{ day: string; count: number }[]>("admin_user_ai_usage", {
      p_actor: a.id,
      p_user: userId,
      p_days: days,
    });
    return (rows ?? []).map((r): DayCount => ({ day: r.day, n: num(r.count) }));
  },

  async auditList(a, f, cursor, limit) {
    const filters = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== null && v !== undefined && v !== ""));
    return call<AuditRow[]>("admin_audit_list", { p_actor: a.id, p_filters: filters, p_cursor: cursor, p_limit: limit });
  },

  async listPromotions(a) {
    return call("admin_list_promotions", { p_actor: a.id });
  },
  async getPromotion(a, id) {
    return call("admin_get_promotion", { p_actor: a.id, p_id: id });
  },
  async listOfferBatches(a) {
    return call("admin_list_offer_batches", { p_actor: a.id });
  },
  async getOfferBatch(a, id, status) {
    return call("admin_get_offer_batch", { p_actor: a.id, p_batch: id, p_limit: 200, p_status: status ?? null });
  },
  async listPromoOffers(a) {
    return call("admin_list_promo_offers", { p_actor: a.id });
  },
  async getPromoOffer(a, id) {
    return call("admin_get_promo_offer", { p_actor: a.id, p_id: id });
  },
  async subscriptionsOverview(a, f) {
    return call("admin_subscriptions_overview", {
      p_actor: a.id,
      p_env: f.env,
      p_type: f.type,
      p_cursor: f.cursor,
      p_limit: 50,
    });
  },
  async listAdmins(a) {
    return call("admin_list_admins", { p_actor: a.id });
  },
  async getSettings(a) {
    const raw = await call<Record<string, { value: unknown; updated_at: string | null; updated_by: string | null }>>(
      "admin_get_settings",
      { p_actor: a.id },
    );
    const out = {} as Record<SettingKey, unknown>;
    for (const key of Object.keys(SETTING_SCHEMAS) as SettingKey[]) {
      const row = raw?.[key];
      out[key] = { value: parseSetting(key, row?.value), updated_at: row?.updated_at ?? null, updated_by: row?.updated_by ?? null };
    }
    return out as SettingsWithMeta;
  },
  async findUserByEmail(a, email) {
    return call<string | null>("admin_find_user_by_email", { p_actor: a.id, p_email: email });
  },
  appleStatus() {
    return {
      iapConfigured: iapConfigured(),
      appIdConfigured: Boolean(process.env.APPLE_APP_ID),
      acceptSandbox: process.env.APPLE_NOTIFICATIONS_ACCEPT_SANDBOX !== "0",
    };
  },

  async setAccountState(a, userId, state, until, reason, userMessage) {
    return call("admin_set_account_state", {
      p_actor: a.id,
      p_user: userId,
      p_state: state,
      p_until: until,
      p_reason: reason,
      p_user_message: userMessage,
      p_ctx: ctx(a),
    });
  },

  async syncBan(a, userId, change) {
    let ok = true;
    let error: string | null = null;
    try {
      const { error: e } = await serviceDb().auth.admin.updateUserById(userId, {
        ban_duration: change === "ban" ? "876000h" : "none",
      });
      if (e) {
        ok = false;
        error = e.message;
      }
    } catch (e) {
      ok = false;
      error = e instanceof Error ? e.message : "unknown";
    }
    await call("admin_record_ban_sync", { p_actor: a.id, p_user: userId, p_ok: ok, p_error: error, p_ctx: ctx(a), p_banned: change === "ban" });
    return ok;
  },

  async addNote(a, userId, body) {
    return call("admin_add_note", { p_actor: a.id, p_user: userId, p_body: body, p_ctx: ctx(a) });
  },

  async deleteUser(a, userId, reason) {
    await call("admin_prepare_user_deletion", { p_actor: a.id, p_user: userId, p_reason: reason, p_ctx: ctx(a) });
    await removeUserPhotos(userId);
    const { error } = await serviceDb().auth.admin.deleteUser(userId);
    if (error) throw new RepoError("delete_failed", "unknown");
  },

  async resolveLinkConflict(a, env, otid, keepCurrent) {
    await call("admin_resolve_link_conflict", {
      p_actor: a.id,
      p_env: env,
      p_otid: otid,
      p_keep_current: keepCurrent,
      p_ctx: ctx(a),
    });
  },

  async syncSubscription(a, env, otid) {
    await log(a, "subs.sync", "subscription.sync", "subscription", `${env}:${otid}`, null);
    try {
      return await refreshFromApple(env, otid);
    } catch (e) {
      if (e instanceof AppleUnavailableError) throw new RepoError("not_configured", "unavailable");
      throw new RepoError("apple_failed", "unknown");
    }
  },

  async replayNotifications(a, env, days) {
    await log(a, "subs.sync", "subscription.replay", "subscription", env, { days });
    try {
      return await replayNotificationHistory(env, days);
    } catch (e) {
      if (e instanceof AppleUnavailableError) throw new RepoError("not_configured", "unavailable");
      throw new RepoError("apple_failed", "unknown");
    }
  },

  async sendTestNotification(a, env) {
    await log(a, "settings.manage", "apple.test_notification", "setting", env, null);
    if (!appStoreApi(env)) throw new RepoError("not_configured", "unavailable");
    try {
      const token = await requestTestNotification(env);
      if (!token) return { delivered: false };
      for (let i = 0; i < 4; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        if (await testNotificationDelivered(env, token)) return { delivered: true };
      }
      return { delivered: false };
    } catch {
      throw new RepoError("apple_failed", "unknown");
    }
  },

  async importOfferCodes(a, batch, codes) {
    return call("admin_import_offer_codes", { p_actor: a.id, p_batch: batch, p_codes: codes, p_ctx: ctx(a) });
  },
  async addOfferCodes(a, batchId, codes) {
    return call("admin_add_offer_codes", { p_actor: a.id, p_batch: batchId, p_codes: codes, p_ctx: ctx(a) });
  },
  async assignOfferCode(a, userId, batchId, note) {
    return call("admin_assign_offer_code", { p_actor: a.id, p_user: userId, p_batch: batchId, p_note: note, p_ctx: ctx(a) });
  },
  async revokeOfferAssignment(a, assignmentId, reason) {
    await call("admin_revoke_offer_assignment", { p_actor: a.id, p_assignment: assignmentId, p_reason: reason, p_ctx: ctx(a) });
  },
  async revealOfferCode(a, codeId) {
    return call("admin_reveal_offer_code", { p_actor: a.id, p_code: codeId, p_ctx: ctx(a) });
  },
  async exportOfferCodes(a, batchId, count) {
    const rows = await call<{ code: string }[]>("admin_export_offer_codes", {
      p_actor: a.id,
      p_batch: batchId,
      p_count: count,
      p_ctx: ctx(a),
    });
    return (rows ?? []).map((r) => r.code);
  },
  async exportedOfferCodes(a, batchId) {
    const rows = await call<{ code: string }[]>("admin_exported_offer_codes", { p_actor: a.id, p_batch: batchId, p_ctx: ctx(a) });
    return (rows ?? []).map((r) => r.code);
  },
  async voidOfferCodes(a, batchId, reason) {
    return call("admin_void_offer_codes", { p_actor: a.id, p_batch: batchId, p_reason: reason, p_ctx: ctx(a) });
  },
  async archiveOfferBatch(a, batchId) {
    await call("admin_archive_offer_batch", { p_actor: a.id, p_batch: batchId, p_ctx: ctx(a) });
  },

  async upsertPromoOffer(a, id, data) {
    return call("admin_upsert_promo_offer", { p_actor: a.id, p_id: id, p_data: data, p_ctx: ctx(a) });
  },
  async grantPromoOffer(a, g) {
    return call("admin_grant_promo_offer", {
      p_actor: a.id,
      p_offer: g.offerId,
      p_user: g.userId,
      p_segment: g.segment,
      p_starts: g.startsAt,
      p_expires: g.expiresAt,
      p_max: g.max,
      p_note: g.note,
      p_ctx: ctx(a),
    });
  },
  async revokePromoGrant(a, grantId) {
    await call("admin_revoke_promo_grant", { p_actor: a.id, p_grant: grantId, p_ctx: ctx(a) });
  },

  async upsertPromotion(a, id, data, targets) {
    return call("admin_upsert_promotion", { p_actor: a.id, p_id: id, p_data: data, p_targets: targets, p_ctx: ctx(a) });
  },
  async setPromotionActive(a, id, active) {
    await call("admin_set_promotion_active", { p_actor: a.id, p_id: id, p_active: active, p_ctx: ctx(a) });
  },
  async archivePromotion(a, id) {
    await call("admin_archive_promotion", { p_actor: a.id, p_id: id, p_ctx: ctx(a) });
  },

  async setSetting(a, key, value) {
    await call("admin_set_setting", { p_actor: a.id, p_key: key, p_value: value, p_ctx: ctx(a) });
    invalidateSettings();
  },

  /*
   * New admins are created as invited accounts and get a one-time sign-in link that lands on
   * /admin/confirm (the route that sets the session cookies). No email template is involved: the
   * owner passes the link on. An address that already has an app account is refused by
   * admin_upsert_admin ('account_exists'): sign-up is open, so that account's password, sessions
   * and MFA factors may belong to somebody else.
   */
  async upsertAdminByEmail(a, email, role, displayName) {
    const admin = serviceDb().auth.admin;
    let userId = await this.findUserByEmail(a, email);
    let tokenHash: string | null = null;
    let type: "invite" | "magiclink" = "invite";
    if (!userId) {
      const { data, error } = await admin.generateLink({ type: "invite", email });
      if (error || !data.user || !data.properties?.hashed_token) throw new RepoError("invite_failed", "unknown");
      userId = data.user.id;
      tokenHash = data.properties.hashed_token;
    }
    await this.upsertAdmin(a, userId, role, displayName);
    if (!tokenHash) {
      // Already invited but never signed in: issue a fresh link (the earlier one stops working).
      const row = (await this.listAdmins(a)).find((x) => x.user_id === userId);
      if (row && !row.last_sign_in_at) {
        const { data, error } = await admin.generateLink({ type: "magiclink", email });
        if (error || !data.properties?.hashed_token) throw new RepoError("invite_failed", "unknown");
        tokenHash = data.properties.hashed_token;
        type = "magiclink";
      }
    }
    if (tokenHash) await log(a, "admins.manage", "admin.invite_link", "admin", userId, { type });
    return { userId, invitePath: tokenHash ? `/admin/confirm?token_hash=${encodeURIComponent(tokenHash)}&type=${type}` : null };
  },
  async upsertAdmin(a, userId, role, displayName) {
    await call("admin_upsert_admin", { p_actor: a.id, p_user: userId, p_role: role, p_display_name: displayName, p_ctx: ctx(a) });
  },
  async disableAdmin(a, userId) {
    await call("admin_disable_admin", { p_actor: a.id, p_user: userId, p_ctx: ctx(a) });
  },
};
