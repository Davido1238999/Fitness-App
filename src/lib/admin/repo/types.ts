import type { RequestCtx } from "@/lib/server/request-ctx";
import type { Settings, SettingKey } from "@/lib/settings-schema";
import type { Role } from "../permissions";

/*
 * The admin data seam. One method per database RPC or side effect, implemented by
 * repo/supabase.ts (real) and repo/demo.ts (in-memory fixtures, development only).
 * Every method takes the acting admin; the real implementation passes actor id + request
 * context to SQL, which re-checks the role and writes the audit row in the same transaction.
 */

export type Actor = { id: string; ctx: RequestCtx };

export type AccountState = "active" | "suspended" | "blocked";
export type SubState = "active" | "grace" | "billing_retry" | "expired" | "revoked" | "refunded";
export type Audience = "all" | "non_pro" | "pro" | "trial" | "lapsed" | "billing_issue" | "users";
export type CtaKind = "none" | "paywall" | "promo_offer" | "offer_code" | "url";
export type Placement = "home_banner" | "sheet" | "paywall_banner";
export type CodeKind = "one_time" | "custom";
export type CodeStatus = "available" | "assigned" | "exported" | "redeemed" | "void";
export type AssignmentStatus = "assigned" | "revealed" | "redeemed" | "revoked";
export type BanSync = "none" | "pending" | "applied" | "failed";
export type StoreEnv = "Production" | "Sandbox";
export type Benefit = "free" | "pay_as_you_go" | "pay_up_front";

export type DayCount = { day: string; n: number };

export type Kpis = {
  users_total: number;
  users_new_7d: number;
  users_new_30d: number;
  suspended: number;
  blocked: number;
  pro_active: number;
  pro_by_product: Record<string, number>;
  trials_active: number;
  free_offer_active: number;
  billing_issues: number;
  auto_renew_off: number;
  churn_30d: number;
  churn_rate_30d: number | null;
  mrr_gross: number;
  mrr_net: number;
  currency: string | null;
  ai_today: number;
  ai_7d: number;
  signups_by_day: DayCount[];
  ai_by_day: DayCount[];
  top_ai_users: { user_id: string | null; original_transaction_id?: string | null; n: number }[];
  attention: {
    ban_sync: number;
    link_conflicts: number;
    unmatched_redemptions_30d: number;
    failed_notifications_24h: number;
    last_notification_at: string | null;
    suspensions_ending_7d: number;
    promotions_ending_48h: { id: string; name: string; ends_at: string }[];
    low_batches: { id: string; label: string; available: number }[];
  };
};

export type UserFilters = {
  q?: string | null;
  state?: AccountState | null;
  pro?: boolean | null;
  trial?: boolean | null;
  from?: string | null; // ISO instant, inclusive (start of the Israel day)
  to?: string | null; // ISO instant, exclusive (start of the next Israel day)
  banSync?: "problem" | null;
  cursor?: { created_at: string; id: string } | null;
  limit?: number;
};

export type UserRow = {
  id: string;
  email: string | null;
  display_name: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  state: AccountState;
  suspended_until: string | null;
  is_pro: boolean;
  in_trial: boolean;
  product_id: string | null;
  is_admin: boolean;
  ai_7d: number;
};

export type UserPage = { rows: UserRow[]; next: { created_at: string; id: string } | null };

export type SubFlags = {
  is_pro: boolean;
  in_trial: boolean;
  ever_subscribed: boolean;
  billing_issue: boolean;
  product_id: string | null;
  expires_at: string | null;
  auto_renew: boolean | null;
};

export type SubscriptionRow = {
  environment: StoreEnv;
  original_transaction_id: string;
  user_id: string | null;
  link_conflict_user_id: string | null;
  product_id: string;
  state: SubState;
  auto_renew: boolean | null;
  auto_renew_product_id: string | null;
  expires_at: string | null;
  grace_expires_at: string | null;
  purchased_at: string | null;
  original_purchased_at: string | null;
  offer_type: number | null;
  offer_identifier: string | null;
  offer_discount_type: string | null;
  price_milli: number | null;
  currency: string | null;
  storefront: string | null;
  ownership: string | null;
  revoked_at: string | null;
  last_notification_type: string | null;
  last_subtype: string | null;
  updated_at: string;
};

export type SubscriptionEvent = {
  id: number;
  notification_uuid: string | null;
  environment: StoreEnv;
  original_transaction_id: string;
  transaction_id: string | null;
  user_id: string | null;
  email?: string | null;
  type: string;
  subtype: string | null;
  product_id: string | null;
  state_after: SubState | null;
  offer_type: number | null;
  offer_identifier: string | null;
  price_milli: number | null;
  currency: string | null;
  expires_at: string | null;
  signed_at: string;
  received_at: string;
};

export type AuditRow = {
  id: number;
  at: string;
  actor_id: string | null;
  actor_email: string | null;
  actor_role: Role | null;
  action: string;
  target_type: string;
  target_id: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  ip?: string | null;
  user_agent?: string | null;
  request_id?: string | null;
};

export type AccountStatusRow = {
  user_id: string;
  state: AccountState;
  effective: AccountState;
  suspended_until: string | null;
  reason: string | null;
  user_message: string | null;
  ban_sync: BanSync;
  ban_error: string | null;
  changed_at: string;
};

export type UserDetail = {
  id: string;
  email: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  confirmed_at: string | null;
  banned_until: string | null;
  profile: { display_name: string; goal: string | null; experience: string | null; units: string; timezone: string } | null;
  status: AccountStatusRow | null;
  is_admin: boolean;
  flags: SubFlags;
  subscriptions: SubscriptionRow[];
  events: SubscriptionEvent[];
  assignments: {
    id: string;
    batch: string;
    batch_id: string;
    is_free: boolean;
    status: AssignmentStatus;
    assigned_at: string;
    revealed_at: string | null;
    redeemed_at: string | null;
    code_masked: string;
  }[];
  grants: { id: string; offer: string; offer_id: string; expires_at: string; max: number; revoked_at: string | null }[];
  signatures: { offer: string; created_at: string; redeemed_at: string | null }[];
  notes: { id: string; body: string; created_at: string; author: string | null }[];
  audit: AuditRow[];
};

export type UserActivity = {
  workouts_completed_total: number;
  workouts_30d: number;
  last_workout_date: string | null;
  sets_30d: number;
  nutrition_days_30d: number;
  water_days_30d: number;
  habit_days_30d: number;
  measurements_total: number;
  photos_total: number;
  plans_total: number;
  last_activity_date: string | null;
};

export type AuditFilters = {
  actor_id?: string | null;
  action?: string | null;
  target_type?: string | null;
  target_id?: string | null;
  from?: string | null;
  to?: string | null;
};

export type Promotion = {
  id: string;
  internal_name: string;
  title: string;
  body: string;
  cta_kind: CtaKind;
  cta_label: string | null;
  cta_url: string | null;
  promo_offer_id: string | null;
  offer_batch_id: string | null;
  audience: Audience;
  placement: Placement;
  starts_at: string;
  ends_at: string | null;
  priority: number;
  active: boolean;
  dismissible: boolean;
  min_app_version: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};
export type PromotionRow = Promotion & { impressions: number; clicks: number; dismissals: number; target_count: number };
export type PromotionDetail = Promotion & { targets: { id: string; email: string | null }[] };

export type PromotionInput = {
  internal_name: string;
  title: string;
  body: string;
  cta_kind: CtaKind;
  cta_label: string | null;
  cta_url: string | null;
  promo_offer_id: string | null;
  offer_batch_id: string | null;
  audience: Audience;
  placement: Placement;
  starts_at: string | null;
  ends_at: string | null;
  priority: number;
  dismissible: boolean;
  min_app_version: string | null;
};

export type OfferBatch = {
  id: string;
  label: string;
  description: string | null;
  kind: CodeKind;
  product_id: string;
  offer_reference: string;
  benefit: Benefit;
  is_free: boolean;
  offer_period: string | null;
  environment: StoreEnv;
  codes_expire_at: string | null;
  created_at: string;
  archived_at: string | null;
};
export type OfferBatchRow = OfferBatch & {
  total: number;
  available: number;
  assigned: number;
  exported: number;
  redeemed: number;
  void: number;
  open_assignments: number;
};
export type OfferBatchDetail = OfferBatch & {
  /** Whole-batch totals (the codes list below is only a page). */
  counts: Record<CodeStatus, number> & { total: number };
  codes: {
    id: string;
    status: CodeStatus;
    imported_at: string;
    exported_at: string | null;
    redeemed_at: string | null;
    code_masked: string;
  }[];
  assignments: {
    id: string;
    user_id: string | null;
    email: string | null;
    status: AssignmentStatus;
    assigned_at: string;
    revealed_at: string | null;
    redeemed_at: string | null;
    revoked_at: string | null;
    note: string | null;
    code_id: string;
  }[];
};
export type BatchInput = {
  label: string;
  description: string | null;
  kind: CodeKind;
  product_id: string;
  offer_reference: string;
  benefit: Benefit;
  offer_period: string | null;
  environment: StoreEnv;
  codes_expire_at: string | null;
};

export type PromoOffer = {
  id: string;
  product_id: string;
  apple_offer_id: string;
  label: string;
  description: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
};
export type PromoOfferRow = PromoOffer & { grants_active: number; signatures: number; redeemed: number };
export type PromoGrant = {
  id: string;
  promo_offer_id: string;
  user_id: string | null;
  email: string | null;
  segment: Audience | null;
  starts_at: string;
  expires_at: string;
  max_redemptions: number;
  note: string | null;
  created_at: string;
  revoked_at: string | null;
  redeemed: number;
};
export type PromoOfferDetail = PromoOffer & { grants: PromoGrant[] };
export type PromoOfferInput = {
  product_id: string;
  apple_offer_id: string;
  label: string;
  description: string | null;
  active: boolean;
};
export type GrantInput = {
  offerId: string;
  userId: string | null;
  segment: Exclude<Audience, "users"> | null;
  startsAt: string | null;
  expiresAt: string;
  max: number;
  note: string | null;
};

export type AppleNotificationRow = {
  notification_uuid: string;
  notification_type: string;
  subtype: string | null;
  environment: string;
  signed_at: string;
  original_transaction_id: string | null;
  received_at: string;
  attempts: number;
  processed_at: string | null;
  outcome: string | null;
  last_error: string | null;
};

export type SubscriptionsOverview = {
  health: {
    last_notification_at: string | null;
    last_test_at: string | null;
    failed_24h: number;
    received_24h: number;
    recent_failures: AppleNotificationRow[];
  };
  events: SubscriptionEvent[];
  conflicts: {
    environment: StoreEnv;
    original_transaction_id: string;
    product_id: string;
    state: SubState;
    user_id: string | null;
    user_email: string | null;
    conflict_user_id: string;
    conflict_email: string | null;
    updated_at: string;
  }[];
  unmatched: {
    id: number;
    environment: string | null;
    original_transaction_id: string | null;
    transaction_id: string | null;
    user_id: string | null;
    email: string | null;
    offer_identifier: string | null;
    received_at: string;
  }[];
};

export type AdminRow = {
  user_id: string;
  email: string | null;
  role: Role;
  display_name: string;
  created_at: string;
  disabled_at: string | null;
  last_sign_in_at: string | null;
  /** false = invited, has not opened the one-time sign-in link yet. */
  confirmed?: boolean;
};

export type SettingsWithMeta = { [K in SettingKey]: { value: Settings[K]; updated_at: string | null; updated_by: string | null } };

export type AppleStatus = { iapConfigured: boolean; appIdConfigured: boolean; acceptSandbox: boolean };

export type BanChange = "ban" | "unban" | null;

export interface AdminRepo {
  readonly demo: boolean;

  // Reads
  kpis(a: Actor, env: StoreEnv): Promise<Kpis>;
  searchUsers(a: Actor, f: UserFilters): Promise<UserPage>;
  userDetail(a: Actor, userId: string): Promise<UserDetail>;
  userActivity(a: Actor, userId: string): Promise<UserActivity>;
  userAiUsage(a: Actor, userId: string, days: number): Promise<DayCount[]>;
  auditList(a: Actor, f: AuditFilters, cursor: number | null, limit: number): Promise<AuditRow[]>;
  listPromotions(a: Actor): Promise<PromotionRow[]>;
  getPromotion(a: Actor, id: string): Promise<PromotionDetail>;
  listOfferBatches(a: Actor): Promise<OfferBatchRow[]>;
  getOfferBatch(a: Actor, id: string, status?: CodeStatus | null): Promise<OfferBatchDetail>;
  listPromoOffers(a: Actor): Promise<PromoOfferRow[]>;
  getPromoOffer(a: Actor, id: string): Promise<PromoOfferDetail>;
  subscriptionsOverview(a: Actor, f: { env: StoreEnv | null; type: string | null; cursor: number | null }): Promise<SubscriptionsOverview>;
  listAdmins(a: Actor): Promise<AdminRow[]>;
  getSettings(a: Actor): Promise<SettingsWithMeta>;
  findUserByEmail(a: Actor, email: string): Promise<string | null>;
  appleStatus(): AppleStatus;

  // Accounts
  setAccountState(
    a: Actor,
    userId: string,
    state: AccountState,
    until: string | null,
    reason: string,
    userMessage: string | null,
  ): Promise<{ state: AccountState; until: string | null; ban_change: BanChange }>;
  /** Mirrors a block/unblock to GoTrue, then records the outcome. Returns false when it failed. */
  syncBan(a: Actor, userId: string, change: Exclude<BanChange, null>): Promise<boolean>;
  addNote(a: Actor, userId: string, body: string): Promise<string>;
  /** Audits, removes progress photos and deletes the auth user (cascade). */
  deleteUser(a: Actor, userId: string, reason: string): Promise<void>;

  // Subscriptions
  resolveLinkConflict(a: Actor, env: StoreEnv, otid: string, keepCurrent: boolean): Promise<void>;
  syncSubscription(a: Actor, env: StoreEnv, otid: string): Promise<string[]>;
  replayNotifications(a: Actor, env: StoreEnv, days: number): Promise<Record<string, number>>; // includes truncated: 0 | 1
  sendTestNotification(a: Actor, env: StoreEnv): Promise<{ delivered: boolean }>;

  // Offer codes
  importOfferCodes(a: Actor, batch: BatchInput, codes: string[]): Promise<{ batch_id: string; inserted: number; duplicates: number }>;
  addOfferCodes(a: Actor, batchId: string, codes: string[]): Promise<{ inserted: number; duplicates: number }>;
  assignOfferCode(a: Actor, userId: string, batchId: string, note: string | null): Promise<{ assignment_id: string; code_masked: string }>;
  revokeOfferAssignment(a: Actor, assignmentId: string, reason: string): Promise<void>;
  revealOfferCode(a: Actor, codeId: string): Promise<string>;
  exportOfferCodes(a: Actor, batchId: string, count: number): Promise<string[]>;
  /** Every code of the batch already marked exported (download the file again; audited). */
  exportedOfferCodes(a: Actor, batchId: string): Promise<string[]>;
  voidOfferCodes(a: Actor, batchId: string, reason: string): Promise<number>;
  archiveOfferBatch(a: Actor, batchId: string): Promise<void>;

  // Promotional offers
  upsertPromoOffer(a: Actor, id: string | null, data: PromoOfferInput): Promise<string>;
  grantPromoOffer(a: Actor, g: GrantInput): Promise<string>;
  revokePromoGrant(a: Actor, grantId: string): Promise<void>;

  // Promotions
  upsertPromotion(a: Actor, id: string | null, data: PromotionInput, targets: string[]): Promise<string>;
  setPromotionActive(a: Actor, id: string, active: boolean): Promise<void>;
  archivePromotion(a: Actor, id: string): Promise<void>;

  // Settings and admins
  setSetting<K extends SettingKey>(a: Actor, key: K, value: Settings[K]): Promise<void>;
  /** Invites the email first when no auth user exists. */
  /** Returns a one-time sign-in path (/admin/confirm?...) while the admin has not signed in yet. */
  upsertAdminByEmail(a: Actor, email: string, role: Role, displayName: string): Promise<{ userId: string; invitePath: string | null }>;
  upsertAdmin(a: Actor, userId: string, role: Role, displayName: string): Promise<void>;
  disableAdmin(a: Actor, userId: string): Promise<void>;
}

/** A failure the UI can explain. `code` is the SQL exception message or a TS code. */
export class RepoError extends Error {
  constructor(
    public code: string,
    public kind: "forbidden" | "invalid" | "not_found" | "conflict" | "unavailable" | "unknown",
  ) {
    super(code);
  }
}
