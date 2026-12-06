/*
 * Hebrew formatting and labels for the admin console. Pure; safe in client components.
 * Dates are shown in Asia/Jerusalem. Wrap emails, ids and numbers in dir="ltr" in the UI.
 */
import type { AccountState, AssignmentStatus, Audience, CodeStatus, CtaKind, Placement, SubState } from "./repo/types";

const TZ = "Asia/Jerusalem";

export function maskCode(code: string): string {
  return code.slice(0, 4) + "•".repeat(Math.max(code.length - 4, 0));
}

function toDate(v: string | number | Date | null | undefined): Date | null {
  if (v === null || v === undefined || v === "") return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 12.1.2027 */
export function formatDate(v: string | number | Date | null | undefined): string {
  const d = toDate(v);
  return d ? new Intl.DateTimeFormat("he-IL", { timeZone: TZ, day: "numeric", month: "numeric", year: "numeric" }).format(d) : "—";
}

/** 12.1.2027, 14:05 */
export function formatDateTime(v: string | number | Date | null | undefined): string {
  const d = toDate(v);
  return d
    ? new Intl.DateTimeFormat("he-IL", { timeZone: TZ, day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d)
    : "—";
}

/** "לפני 2 שעות", "בעוד 3 ימים" */
export function formatRelative(v: string | number | Date | null | undefined, now: number = Date.now()): string {
  const d = toDate(v);
  if (!d) return "—";
  const diff = d.getTime() - now;
  const rtf = new Intl.RelativeTimeFormat("he", { numeric: "auto" });
  const abs = Math.abs(diff);
  if (abs < 60_000) return rtf.format(Math.round(diff / 1000), "second");
  if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), "minute");
  if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), "hour");
  if (abs < 30 * 86_400_000) return rtf.format(Math.round(diff / 86_400_000), "day");
  if (abs < 365 * 86_400_000) return rtf.format(Math.round(diff / (30 * 86_400_000)), "month");
  return rtf.format(Math.round(diff / (365 * 86_400_000)), "year");
}

export function formatMoney(amount: number | null | undefined, currency: string | null | undefined = "ILS"): string {
  if (amount === null || amount === undefined) return "—";
  return new Intl.NumberFormat("he-IL", { style: "currency", currency: currency || "ILS", maximumFractionDigits: 2 }).format(amount);
}

export function formatNumber(n: number | null | undefined): string {
  return n === null || n === undefined ? "—" : new Intl.NumberFormat("he-IL").format(n);
}

export function formatPercent(r: number | null | undefined): string {
  return r === null || r === undefined ? "—" : new Intl.NumberFormat("he-IL", { style: "percent", maximumFractionDigits: 1 }).format(r);
}

export const ACCOUNT_STATE_LABELS: Record<AccountState, string> = { active: "פעיל", suspended: "מושעה", blocked: "חסום" };

export const SUB_STATE_LABELS: Record<SubState, string> = {
  active: "פעיל",
  grace: "תקופת חסד",
  billing_retry: "בעיית חיוב",
  expired: "פג תוקף",
  revoked: "בוטל",
  refunded: "הוחזר",
};

export const PRODUCT_LABELS: Record<string, string> = {
  "com.davidfit.fitflow.pro.monthly": "Pro חודשי",
  "com.davidfit.fitflow.pro.yearly": "Pro שנתי",
};

export const AUDIENCE_LABELS: Record<Audience, string> = {
  all: "כולם",
  non_pro: "ללא מנוי",
  pro: "מנויי Pro",
  trial: "בתקופת ניסיון",
  lapsed: "מנויים לשעבר",
  billing_issue: "בעיית חיוב",
  users: "משתמשים מסוימים",
};

export const CTA_LABELS: Record<CtaKind, string> = {
  none: "ללא",
  paywall: "פתיחת מסך המנוי",
  promo_offer: "הצעת מנוי",
  offer_code: "קוד הטבה",
  url: "קישור",
};

export const PLACEMENT_LABELS: Record<Placement, string> = { home_banner: "באנר בבית", sheet: "חלון", paywall_banner: "במסך המנוי" };

export const CODE_STATUS_LABELS: Record<CodeStatus, string> = {
  available: "זמין",
  assigned: "הוקצה",
  exported: "יוצא",
  redeemed: "מומש",
  void: "בוטל",
};

export const ASSIGNMENT_STATUS_LABELS: Record<AssignmentStatus, string> = {
  assigned: "הוקצה",
  revealed: "נחשף",
  redeemed: "מומש",
  revoked: "בוטל",
};

/** Hebrew names for App Store notification types in the subscription timeline. */
export const NOTIFICATION_LABELS: Record<string, string> = {
  SUBSCRIBED: "רכישה",
  DID_RENEW: "חידוש",
  DID_CHANGE_RENEWAL_STATUS: "שינוי בחידוש האוטומטי",
  DID_CHANGE_RENEWAL_PREF: "שינוי תוכנית",
  DID_FAIL_TO_RENEW: "בעיית חיוב",
  GRACE_PERIOD_EXPIRED: "תקופת החסד הסתיימה",
  EXPIRED: "פג תוקף",
  REFUND: "החזר כספי",
  REFUND_DECLINED: "החזר כספי נדחה",
  REFUND_REVERSED: "החזר כספי בוטל",
  REVOKE: "השיתוף המשפחתי בוטל",
  OFFER_REDEEMED: "מימוש הטבה",
  RENEWAL_EXTENDED: "הארכת מנוי",
  PRICE_INCREASE: "העלאת מחיר",
  TEST: "התראת בדיקה",
  APP_STORE_SYNC: "סנכרון מול Apple",
  APP_LINK: "שיוך מהאפליקציה",
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  "account.suspended": "השעיה",
  "account.blocked": "חסימה",
  "account.active": "החזרה לפעילות",
  "account.ban_synced": "סנכרון חסימה",
  "account.ban_sync_failed": "סנכרון חסימה נכשל",
  "user.note": "הערה",
  "user.delete": "מחיקת חשבון",
  "user.self_delete": "מחיקה עצמית",
  "subscription.link_resolved": "הכרעה בשיוך מנוי",
  "subscription.sync": "סנכרון מנוי",
  "subscription.replay": "השלמת התראות",
  "offer_codes.import": "ייבוא קודים",
  "offer_codes.add": "הוספת קודים",
  "offer_codes.export": "ייצוא קודים",
  "offer_codes.reexport": "הורדה חוזרת של קודים",
  "admin.invite_link": "קישור כניסה חד-פעמי",
  "admin.password_set": "בחירת סיסמה",
  "offer_codes.void": "ביטול קודים",
  "offer_codes.expire": "קודים שפג תוקפם",
  "offer_batch.archive": "העברת אצווה לארכיון",
  "offer_code.assign": "הקצאת קוד",
  "offer_code.revoke": "ביטול הקצאה",
  "offer_code.reveal": "הצגת קוד",
  "promo_offer.save": "שמירת הצעת מנוי",
  "promo_offer.grant": "הענקת זכאות",
  "promo_offer.revoke_grant": "ביטול זכאות",
  "promotion.save": "שמירת מבצע",
  "promotion.activate": "הפעלת מבצע",
  "promotion.deactivate": "השבתת מבצע",
  "promotion.archive": "העברת מבצע לארכיון",
  "setting.update": "עדכון הגדרה",
  "admin.upsert": "עדכון הרשאת ניהול",
  "admin.disable": "השבתת הרשאת ניהול",
  "apple.test_notification": "התראת בדיקה",
};
