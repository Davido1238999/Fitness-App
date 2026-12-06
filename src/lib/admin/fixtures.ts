import { DEMO_ADMIN_ID } from "./demo";
import type {
  AccountState,
  AdminRow,
  AppleNotificationRow,
  AssignmentStatus,
  AuditRow,
  BanSync,
  CodeStatus,
  OfferBatch,
  PromoGrant,
  PromoOffer,
  Promotion,
  SubscriptionEvent,
  SubscriptionRow,
} from "./repo/types";
import { DEFAULT_SETTINGS, PRO_MONTHLY, PRO_YEARLY, type Settings } from "@/lib/settings-schema";

/*
 * __FITFLOW_DEMO_FIXTURES__
 * Seeded, deterministic demo data for ADMIN_DEMO=1 (development only). The marker above
 * lets the build check prove this file never ships: grep -r "__FITFLOW_DEMO_FIXTURES__" .next/
 */
export const FIXTURES_MARKER = "__FITFLOW_DEMO_FIXTURES__";

if (process.env.NODE_ENV === "production") {
  throw new Error("Demo fixtures must never load in production");
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DEMO_NOW = Date.parse("2026-12-06T10:00:00Z");
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const ymd = (ms: number) => iso(ms).slice(0, 10);
const hex = (n: number, len = 12) => n.toString(16).padStart(len, "0");
export const userId = (n: number) => `10000000-0000-4000-8000-${hex(n)}`;
const uid = (prefix: number, n: number) => `${hex(prefix, 8)}-0000-4000-8000-${hex(n)}`;

export type DemoUser = {
  id: string;
  email: string;
  display_name: string;
  created_at: string;
  last_sign_in_at: string | null;
  goal: string | null;
  experience: string | null;
  timezone: string;
};
export type DemoStatus = {
  state: AccountState;
  suspended_until: string | null;
  reason: string | null;
  user_message: string | null;
  ban_sync: BanSync;
  ban_error: string | null;
  changed_at: string;
};
export type DemoCode = {
  id: string;
  batch_id: string;
  code: string;
  status: CodeStatus;
  imported_at: string;
  exported_at: string | null;
  redeemed_at: string | null;
};
export type DemoAssignment = {
  id: string;
  code_id: string;
  batch_id: string;
  user_id: string | null;
  single_use: boolean;
  status: AssignmentStatus;
  note: string | null;
  assigned_at: string;
  revealed_at: string | null;
  redeemed_at: string | null;
  revoked_at: string | null;
};
export type DemoPromotion = Promotion & { targets: string[]; impressions: number; clicks: number; dismissals: number };
export type DemoStore = {
  users: DemoUser[];
  status: Map<string, DemoStatus>;
  subs: SubscriptionRow[];
  events: SubscriptionEvent[];
  ai: { user_id: string; day: string; n: number }[];
  admins: AdminRow[];
  promotions: DemoPromotion[];
  promoOffers: PromoOffer[];
  grants: PromoGrant[];
  signatures: { user_id: string; promo_offer_id: string; created_at: string; redeemed_at: string | null }[];
  batches: OfferBatch[];
  codes: DemoCode[];
  assignments: DemoAssignment[];
  audit: AuditRow[];
  notes: { id: string; user_id: string; body: string; created_at: string; author: string | null }[];
  notifications: AppleNotificationRow[];
  unmatched: {
    id: number;
    environment: string;
    original_transaction_id: string;
    transaction_id: string;
    user_id: string | null;
    offer_identifier: string;
    received_at: string;
  }[];
  settings: Settings;
  settingsMeta: Record<string, string | null>;
  seq: number;
};

const NAMES = ["נועם", "עומר", "יובל", "שירן", "טל", "עדי", "גל", "שחר", "רוני", "אור", "מאיה", "דניאל", "ליאור", "הדר", "עמית", "נועה", "אלון", "יעל", "רז", "שי"];
const LAST = ["כ.", "ל.", "מ.", "ש.", "ב.", "ר.", "א.", "ד."];
const GOALS = ["fat_loss", "muscle_gain", "recomp", "strength", "endurance"];
const LEVELS = ["beginner", "intermediate", "advanced"];

export function buildFixtures(): DemoStore {
  const rnd = mulberry32(20261206);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];

  const users: DemoUser[] = [];
  for (let i = 1; i <= 60; i++) {
    const created = DEMO_NOW - Math.floor(rnd() * 120 * DAY) - 3_600_000;
    users.push({
      id: userId(i),
      email: `user${String(i).padStart(2, "0")}@example.com`,
      display_name: `${pick(NAMES)} ${pick(LAST)}`,
      created_at: iso(created),
      last_sign_in_at: rnd() < 0.9 ? iso(Math.min(DEMO_NOW, created + Math.floor(rnd() * 60 * DAY))) : null,
      goal: pick(GOALS),
      experience: pick(LEVELS),
      timezone: "Asia/Jerusalem",
    });
  }
  // Admins are users 1-3.
  users[0].email = "owner@example.com";
  users[1].email = "admin@example.com";
  users[2].email = "support@example.com";

  const status = new Map<string, DemoStatus>();
  const base = (): DemoStatus => ({
    state: "active",
    suspended_until: null,
    reason: null,
    user_message: null,
    ban_sync: "none",
    ban_error: null,
    changed_at: iso(DEMO_NOW - 30 * DAY),
  });
  for (const u of users) status.set(u.id, base());
  const suspend = (n: number, untilMs: number, reason: string) =>
    status.set(userId(n), {
      ...base(),
      state: "suspended",
      suspended_until: iso(untilMs),
      reason,
      user_message: "החשבון מושעה זמנית. לשאלות: support@example.com",
      changed_at: iso(untilMs - 7 * DAY),
    });
  suspend(41, DEMO_NOW - 10 * DAY, "שימוש לרעה ב-AI"); // already elapsed: shows as active
  suspend(42, DEMO_NOW - 2 * DAY, "תלונה של משתמש");
  suspend(43, DEMO_NOW + 2 * DAY, "ניסיונות חוזרים לעקוף מכסה");
  suspend(44, DEMO_NOW + 5 * DAY, "בדיקת חיוב");
  suspend(45, DEMO_NOW + 30 * DAY, "הפרת תנאי שימוש");
  const block = (n: number, sync: BanSync, error: string | null = null) =>
    status.set(userId(n), {
      ...base(),
      state: "blocked",
      reason: "חשבון מזויף",
      user_message: "החשבון חסום. לפרטים: support@example.com",
      ban_sync: sync,
      ban_error: error,
      changed_at: iso(DEMO_NOW - 3 * DAY),
    });
  block(46, "applied");
  block(47, "applied");
  block(48, "failed", "network timeout");

  const subs: SubscriptionRow[] = [];
  const events: SubscriptionEvent[] = [];
  let otid = 2000000700000000;
  let evId = 1;
  const addSub = (n: number, product: string, state: SubscriptionRow["state"], extra: Partial<SubscriptionRow> = {}) => {
    const id = String(otid++);
    const yearly = product === PRO_YEARLY;
    const purchased = DEMO_NOW - Math.floor(rnd() * (yearly ? 200 : 25)) * DAY;
    const expires =
      state === "active" || state === "grace" || state === "billing_retry"
        ? purchased + (yearly ? 365 : 30) * DAY
        : DEMO_NOW - Math.floor(1 + rnd() * 40) * DAY;
    const row: SubscriptionRow = {
      environment: "Production",
      original_transaction_id: id,
      user_id: userId(n),
      link_conflict_user_id: null,
      product_id: product,
      state,
      auto_renew: state === "active",
      auto_renew_product_id: product,
      expires_at: iso(Math.max(expires, state === "active" ? DEMO_NOW + DAY : expires)),
      grace_expires_at: state === "grace" ? iso(DEMO_NOW + 5 * DAY) : null,
      purchased_at: iso(purchased),
      original_purchased_at: iso(purchased),
      offer_type: null,
      offer_identifier: null,
      offer_discount_type: null,
      price_milli: yearly ? 199900 : 29900,
      currency: "ILS",
      storefront: "ISR",
      ownership: "PURCHASED",
      revoked_at: state === "revoked" || state === "refunded" ? iso(DEMO_NOW - 4 * DAY) : null,
      last_notification_type: "SUBSCRIBED",
      last_subtype: null,
      updated_at: iso(purchased),
      ...extra,
    };
    subs.push(row);
    const type =
      state === "expired" ? "EXPIRED" : state === "refunded" ? "REFUND" : state === "revoked" ? "REVOKE" : state === "grace" || state === "billing_retry" ? "DID_FAIL_TO_RENEW" : "SUBSCRIBED";
    events.push({
      id: evId++,
      notification_uuid: uid(0x30000000, evId),
      environment: "Production",
      original_transaction_id: id,
      transaction_id: id,
      user_id: row.user_id,
      type,
      subtype: type === "SUBSCRIBED" ? "INITIAL_BUY" : type === "DID_FAIL_TO_RENEW" && state === "grace" ? "GRACE_PERIOD" : null,
      product_id: product,
      state_after: state,
      offer_type: row.offer_type,
      offer_identifier: row.offer_identifier,
      price_milli: row.price_milli,
      currency: "ILS",
      expires_at: row.expires_at,
      signed_at: row.updated_at,
      received_at: row.updated_at,
    });
    return row;
  };
  let n = 4;
  for (let i = 0; i < 18; i++) addSub(n++, PRO_YEARLY, "active");
  for (let i = 0; i < 11; i++) addSub(n++, PRO_MONTHLY, "active");
  // 6 of them are in a free trial, 4 turned auto-renew off.
  for (let i = 0; i < 6; i++) Object.assign(subs[i * 4], { offer_type: 1, offer_discount_type: "FREE_TRIAL", offer_period: "P1W" });
  for (const i of [3, 9, 15, 21]) subs[i].auto_renew = false;
  addSub(n++, PRO_MONTHLY, "grace");
  addSub(n++, PRO_YEARLY, "grace");
  for (let i = 0; i < 3; i++) addSub(n++, PRO_MONTHLY, "billing_retry");
  for (let i = 0; i < 9; i++) addSub(n++, i % 2 ? PRO_YEARLY : PRO_MONTHLY, "expired");
  addSub(n++, PRO_YEARLY, "refunded");
  addSub(n++, PRO_MONTHLY, "revoked");
  subs[5].link_conflict_user_id = userId(59);

  const ai: DemoStore["ai"] = [];
  for (const u of users.slice(3, 40)) {
    const heavy = rnd() < 0.15;
    for (let d = 0; d < 90; d++) {
      if (rnd() < (heavy ? 0.8 : 0.25)) ai.push({ user_id: u.id, day: ymd(DEMO_NOW - d * DAY), n: 1 + Math.floor(rnd() * (heavy ? 25 : 6)) });
    }
  }

  const admins: AdminRow[] = [
    { user_id: userId(1), email: "owner@example.com", role: "owner", display_name: "בעלים", created_at: iso(DEMO_NOW - 100 * DAY), disabled_at: null, last_sign_in_at: iso(DEMO_NOW - DAY) },
    { user_id: userId(2), email: "admin@example.com", role: "admin", display_name: "מנהל", created_at: iso(DEMO_NOW - 60 * DAY), disabled_at: null, last_sign_in_at: iso(DEMO_NOW - 2 * DAY) },
    { user_id: userId(3), email: "support@example.com", role: "support", display_name: "תמיכה", created_at: iso(DEMO_NOW - 20 * DAY), disabled_at: null, last_sign_in_at: iso(DEMO_NOW - 3 * DAY) },
  ];

  const promoOffers: PromoOffer[] = [
    { id: uid(0x40000000, 1), product_id: PRO_YEARLY, apple_offer_id: "yearly_50", label: "50% לשנה", description: "השנה הראשונה בחצי מחיר", active: true, created_at: iso(DEMO_NOW - 40 * DAY), updated_at: iso(DEMO_NOW - 40 * DAY) },
    { id: uid(0x40000000, 2), product_id: PRO_MONTHLY, apple_offer_id: "monthly_990", label: "חודש ב-₪9.90", description: null, active: true, created_at: iso(DEMO_NOW - 30 * DAY), updated_at: iso(DEMO_NOW - 30 * DAY) },
  ];
  const grants: PromoGrant[] = [];
  for (let i = 0; i < 6; i++) {
    const seg = i === 0;
    grants.push({
      id: uid(0x41000000, i + 1),
      promo_offer_id: promoOffers[i % 2].id,
      user_id: seg ? null : userId(30 + i),
      email: seg ? null : `user${30 + i}@example.com`,
      segment: seg ? "non_pro" : null,
      starts_at: iso(DEMO_NOW - 10 * DAY),
      expires_at: iso(DEMO_NOW + (20 + i) * DAY),
      max_redemptions: 1,
      note: null,
      created_at: iso(DEMO_NOW - 10 * DAY),
      revoked_at: i === 5 ? iso(DEMO_NOW - DAY) : null,
      redeemed: i === 2 ? 1 : 0,
    });
  }
  const signatures = [
    { user_id: userId(32), promo_offer_id: promoOffers[0].id, created_at: iso(DEMO_NOW - 5 * DAY), redeemed_at: iso(DEMO_NOW - 5 * DAY) },
    { user_id: userId(33), promo_offer_id: promoOffers[1].id, created_at: iso(DEMO_NOW - 2 * DAY), redeemed_at: null },
  ];

  const batches: OfferBatch[] = [
    { id: uid(0x50000000, 1), label: "3 חודשים חינם", description: "לשגרירים ולשיתופי פעולה", kind: "one_time", product_id: PRO_MONTHLY, offer_reference: "free3m", benefit: "free", is_free: true, offer_period: "P3M", environment: "Production", codes_expire_at: iso(DEMO_NOW + 120 * DAY), created_at: iso(DEMO_NOW - 50 * DAY), archived_at: null },
    { id: uid(0x50000000, 2), label: "50% לשנה", description: null, kind: "one_time", product_id: PRO_YEARLY, offer_reference: "half_year", benefit: "pay_up_front", is_free: false, offer_period: "P1Y", environment: "Production", codes_expire_at: null, created_at: iso(DEMO_NOW - 35 * DAY), archived_at: null },
    { id: uid(0x50000000, 3), label: "FIT50", description: "קוד קבוע לקמפיין", kind: "custom", product_id: PRO_YEARLY, offer_reference: "FIT50", benefit: "pay_up_front", is_free: false, offer_period: "P1Y", environment: "Production", codes_expire_at: iso(DEMO_NOW + 60 * DAY), created_at: iso(DEMO_NOW - 20 * DAY), archived_at: null },
  ];
  const codes: DemoCode[] = [];
  const assignments: DemoAssignment[] = [];
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const code = () => Array.from({ length: 12 }, () => letters[Math.floor(rnd() * letters.length)]).join("");
  let codeN = 1;
  let asgN = 1;
  for (const [bi, plan] of [
    [0, { available: 61, assigned: 30, redeemed: 6, void: 3 }],
    [1, { available: 88, assigned: 8, redeemed: 4, void: 0 }],
  ] as const) {
    const b = batches[bi];
    for (const [st, count] of Object.entries(plan) as [CodeStatus, number][]) {
      for (let i = 0; i < count; i++) {
        const c: DemoCode = { id: uid(0x51000000, codeN++), batch_id: b.id, code: code(), status: st, imported_at: b.created_at, exported_at: null, redeemed_at: st === "redeemed" ? iso(DEMO_NOW - 3 * DAY) : null };
        codes.push(c);
        if (st === "assigned" || st === "redeemed") {
          const u = userId(4 + ((asgN * 7) % 50));
          assignments.push({ id: uid(0x52000000, asgN++), code_id: c.id, batch_id: b.id, user_id: u, single_use: true, status: st === "redeemed" ? "redeemed" : rnd() < 0.3 ? "revealed" : "assigned", note: null, assigned_at: iso(DEMO_NOW - Math.floor(rnd() * 30) * DAY), revealed_at: null, redeemed_at: c.redeemed_at, revoked_at: null });
        }
      }
    }
  }
  codes.push({ id: uid(0x51000000, codeN++), batch_id: batches[2].id, code: "FIT50", status: "available", imported_at: batches[2].created_at, exported_at: null, redeemed_at: null });
  // Keep one open assignment per user per batch.
  const seen = new Set<string>();
  for (const a of assignments) {
    const k = `${a.batch_id}:${a.user_id}`;
    if ((a.status === "assigned" || a.status === "revealed") && seen.has(k)) a.user_id = userId(60 - (a.id.charCodeAt(a.id.length - 1) % 10));
    seen.add(`${a.batch_id}:${a.user_id}`);
  }

  const promoBase = { cta_url: null, offer_batch_id: null, promo_offer_id: null, min_app_version: null, dismissible: true, placement: "home_banner" as const, archived_at: null, targets: [] as string[] };
  const promotions: DemoPromotion[] = [
    { ...promoBase, id: uid(0x60000000, 1), internal_name: "שבוע האימון", title: "שבוע האימון: 50% על השנה הראשונה", body: "מצטרפים עכשיו ומקבלים שנה של FITFLOW Pro בחצי מחיר.", cta_kind: "promo_offer", cta_label: "לקבלת ההטבה", promo_offer_id: promoOffers[0].id, audience: "non_pro", starts_at: iso(DEMO_NOW - 3 * DAY), ends_at: iso(DEMO_NOW + 1 * DAY), priority: 50, active: true, created_at: iso(DEMO_NOW - 5 * DAY), updated_at: iso(DEMO_NOW - 3 * DAY), impressions: 812, clicks: 97, dismissals: 140 },
    { ...promoBase, id: uid(0x60000000, 2), internal_name: "חוזרים", title: "חודש חינם למי שחוזר", body: "התגעגענו. חודש של Pro עלינו.", cta_kind: "paywall", cta_label: "לחזור ל-Pro", audience: "lapsed", starts_at: iso(DEMO_NOW + 7 * DAY), ends_at: iso(DEMO_NOW + 21 * DAY), priority: 20, active: true, created_at: iso(DEMO_NOW - 2 * DAY), updated_at: iso(DEMO_NOW - 2 * DAY), impressions: 0, clicks: 0, dismissals: 0 },
    { ...promoBase, id: uid(0x60000000, 3), internal_name: "טיוטה: אתגר ינואר", title: "אתגר 30 הימים של ינואר", body: "", cta_kind: "none", cta_label: null, audience: "all", starts_at: iso(DEMO_NOW + 26 * DAY), ends_at: null, priority: 0, active: false, created_at: iso(DEMO_NOW - DAY), updated_at: iso(DEMO_NOW - DAY), impressions: 0, clicks: 0, dismissals: 0 },
    { ...promoBase, id: uid(0x60000000, 4), internal_name: "עדכון גרסה", title: "עדכון: תוכנית אימון גמישה", body: "אפשר עכשיו להתחיל כל יום אימון מתי שרוצים.", cta_kind: "none", cta_label: null, audience: "all", starts_at: iso(DEMO_NOW - 30 * DAY), ends_at: iso(DEMO_NOW - 16 * DAY), priority: 10, active: true, created_at: iso(DEMO_NOW - 31 * DAY), updated_at: iso(DEMO_NOW - 30 * DAY), impressions: 2210, clicks: 0, dismissals: 640 },
  ];

  const audit: AuditRow[] = [];
  const actions = [
    ["account.suspended", "user"],
    ["user.note", "user"],
    ["offer_code.assign", "user"],
    ["promotion.save", "promotion"],
    ["setting.update", "setting"],
    ["account.active", "user"],
    ["promo_offer.grant", "user"],
    ["offer_codes.import", "offer_batch"],
  ] as const;
  for (let i = 0; i < 80; i++) {
    const [action, target_type] = actions[Math.floor(rnd() * actions.length)];
    const admin = admins[Math.floor(rnd() * 3)];
    audit.push({
      id: i + 1,
      at: iso(DEMO_NOW - (80 - i) * 0.9 * DAY),
      actor_id: admin.user_id,
      actor_email: admin.email,
      actor_role: admin.role,
      action,
      target_type,
      target_id: target_type === "user" ? userId(4 + Math.floor(rnd() * 50)) : target_type === "setting" ? "maintenance" : uid(0x60000000, 1),
      before: null,
      after: action === "account.suspended" ? { state: "suspended" } : null,
      reason: action.startsWith("account.") ? "בדיקה שגרתית" : null,
      ip: "192.0.2.10",
      user_agent: "Mozilla/5.0",
      request_id: null,
    });
  }

  const notifications: AppleNotificationRow[] = [
    { notification_uuid: uid(0x70000000, 1), notification_type: "TEST", subtype: null, environment: "Production", signed_at: iso(DEMO_NOW - 3 * 3_600_000), original_transaction_id: null, received_at: iso(DEMO_NOW - 3 * 3_600_000), attempts: 1, processed_at: iso(DEMO_NOW - 3 * 3_600_000), outcome: "recorded", last_error: null },
    { notification_uuid: uid(0x70000000, 2), notification_type: "DID_RENEW", subtype: null, environment: "Production", signed_at: iso(DEMO_NOW - 5 * 3_600_000), original_transaction_id: subs[2].original_transaction_id, received_at: iso(DEMO_NOW - 5 * 3_600_000), attempts: 2, processed_at: null, outcome: null, last_error: "connection terminated" },
  ];

  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    pricing: { currency: "ILS", vat_rate: 0.18, commission_rate: 0.15, products: { [PRO_MONTHLY]: { price: 29.9, months: 1 }, [PRO_YEARLY]: { price: 199.9, months: 12 } } },
    app_version: { minimum: "1.5.0", latest: "1.6.0", message: "יש גרסה חדשה של FITFLOW. כדי להמשיך צריך לעדכן.", store_url: null },
    support: { email: "support@example.com" },
    promotions: { url_allowlist: ["fitflow.app"] },
  };

  return {
    users,
    status,
    subs,
    events,
    ai,
    admins,
    promotions,
    promoOffers,
    grants,
    signatures,
    batches,
    codes,
    assignments,
    audit,
    notes: [{ id: uid(0x80000000, 1), user_id: userId(43), body: "פנה לתמיכה לגבי החיוב. לבדוק שוב בשבוע הבא.", created_at: iso(DEMO_NOW - 2 * DAY), author: "support@example.com" }],
    notifications,
    unmatched: [{ id: 1, environment: "Production", original_transaction_id: "2000000799999999", transaction_id: "2000000799999999", user_id: null, offer_identifier: "SPRING24", received_at: iso(DEMO_NOW - 6 * DAY) }],
    settings,
    settingsMeta: {},
    seq: 1000,
  };
}

export { DEMO_ADMIN_ID };
