import { z } from "zod";
import { MAX_CSV_BYTES } from "./csv";
import { ROLES } from "./permissions";
import { PRO_PRODUCTS, SETTING_SCHEMAS } from "@/lib/settings-schema";
import { VERSION_RE } from "@/lib/versions";

/*
 * Input schemas for every admin Server Action (zod v4). Inputs arrive as FormData, so
 * empty strings mean "not set", checkboxes arrive as "on", and numbers as strings.
 * Error messages are Hebrew and gender-neutral. Pure; usable in client components for
 * inline validation, but the server always re-validates.
 */

const MAX_FUTURE_MS = 366 * 86_400_000;

/** "" / null / undefined → undefined, so optional fields can be left blank in forms. */
const blank = (v: unknown) => (v === "" || v === null ? undefined : v);
export const opt = <S extends z.ZodType>(s: S) => z.preprocess(blank, s.optional());

export const bool = z.preprocess((v) => {
  if (v === true || v === "on" || v === "true" || v === "1") return true;
  if (v === false || v === undefined || v === null || v === "" || v === "false" || v === "0" || v === "off") return false;
  return v;
}, z.boolean());

export const uuid = z.uuid({ message: "מזהה לא תקין" });
export const isoDateTime = z.iso.datetime({ offset: true, message: "תאריך ושעה לא תקינים" });
export const isoFuture = isoDateTime.refine((v) => Date.parse(v) > Date.now(), "התאריך צריך להיות בעתיד");
export const isoFutureYear = isoFuture.refine((v) => Date.parse(v) <= Date.now() + MAX_FUTURE_MS, "אפשר לבחור עד שנה קדימה");
export const reason = z.string().trim().min(3, "צריך לכתוב סיבה (לפחות 3 תווים)").max(1000, "הסיבה ארוכה מדי");
export const email = z.string().trim().toLowerCase().pipe(z.email({ message: "כתובת אימייל לא תקינה" }));
export const productId = z.enum(PRO_PRODUCTS, { message: "מוצר לא מוכר" });
export const storeEnv = z.enum(["Production", "Sandbox"]);
export const otid = z.string().trim().regex(/^\d{1,32}$/, "מזהה עסקה לא תקין");
export const int = (min: number, max: number) => z.coerce.number().int().min(min).max(max);
const note = opt(z.string().trim().max(300, "ההערה ארוכה מדי"));

export const segment = z.enum(["all", "non_pro", "pro", "trial", "lapsed", "billing_issue"]);
export const audience = z.enum(["all", "non_pro", "pro", "trial", "lapsed", "billing_issue", "users"]);
export const ctaKind = z.enum(["none", "paywall", "promo_offer", "offer_code", "url"]);
export const placement = z.enum(["home_banner", "sheet", "paywall_banner"]);

// ── users/actions.ts
export const SuspendUser = z.object({
  userId: uuid,
  until: isoFutureYear,
  reason,
  userMessage: opt(z.string().trim().max(500, "ההודעה ארוכה מדי")),
});
export const ReinstateUser = z.object({ userId: uuid, reason });
export const BlockUser = z.object({
  userId: uuid,
  reason,
  userMessage: opt(z.string().trim().max(500, "ההודעה ארוכה מדי")),
  confirmEmail: email,
});
export const UserIdOnly = z.object({ userId: uuid });
export const AddNote = z.object({ userId: uuid, body: z.string().trim().min(1, "ההערה ריקה").max(2000, "ההערה ארוכה מדי") });
export const AssignOfferCode = z.object({ userId: uuid, batchId: uuid, note });
export const RevokeAssignment = z.object({ assignmentId: uuid, reason });
export const GrantPromoOffer = z
  .object({
    offerId: uuid,
    target: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("user"), userId: uuid }),
      z.object({ kind: z.literal("segment"), segment }),
    ]),
    startsAt: opt(isoDateTime),
    expiresAt: isoFutureYear,
    maxRedemptions: int(1, 12),
    note,
  })
  .refine((v) => !v.startsAt || Date.parse(v.startsAt) < Date.parse(v.expiresAt), {
    message: "תאריך הסיום צריך להיות אחרי ההתחלה",
    path: ["expiresAt"],
  });
export const GrantIdOnly = z.object({ grantId: uuid });
export const SyncSubscription = z.object({ environment: storeEnv, originalTransactionId: otid });
export const ResolveLinkConflict = z.object({ environment: storeEnv, originalTransactionId: otid, keepCurrent: bool });
export const DeleteUser = z.object({ userId: uuid, reason, confirmEmail: email });
/** User picker in dialogs (search by email, name, id or transaction id). */
export const FindUsers = z.object({ q: z.string().trim().min(2, "לפחות 2 תווים").max(200) });

// ── offer-codes/actions.ts
const csvFile = z
  .instanceof(File, { message: "צריך לבחור קובץ" })
  .refine((f) => f.size > 0, "הקובץ ריק")
  .refine((f) => f.size <= MAX_CSV_BYTES, "הקובץ גדול מ-3MB")
  .refine((f) => /\.(csv|txt)$/i.test(f.name), "אפשר להעלות רק קובץ csv או txt");

export const ImportBatch = z.object({
  label: z.string().trim().min(1, "צריך שם לאצווה").max(60),
  description: opt(z.string().trim().max(300)),
  kind: z.enum(["one_time", "custom"]),
  productId,
  offerReference: z.string().trim().min(1, "צריך את שם ההפניה מ-App Store Connect").max(64),
  benefit: z.enum(["free", "pay_as_you_go", "pay_up_front"]),
  offerPeriod: opt(z.string().trim().regex(/^P\d+[DWMY]$/, "משך בפורמט P3M")),
  environment: storeEnv.default("Production"),
  codesExpireAt: opt(isoDateTime),
  file: csvFile,
});
export const AddCodes = z.object({ batchId: uuid, file: csvFile });
export const ExportCodes = z.object({ batchId: uuid, count: int(1, 10000) });
export const RevealCode = z.object({ codeId: uuid });
export const VoidRemaining = z.object({ batchId: uuid, reason });
export const BatchIdOnly = z.object({ batchId: uuid });

// ── promo-offers/actions.ts
export const SaveOffer = z.object({
  id: opt(uuid),
  productId,
  appleOfferId: z.string().trim().regex(/^[A-Za-z0-9._-]{1,64}$/, "מזהה ההצעה כמו ב-App Store Connect"),
  label: z.string().trim().min(1, "צריך תווית").max(60),
  description: opt(z.string().trim().max(300)),
  active: bool,
});

// ── promotions/actions.ts
export const SavePromotion = z
  .object({
    id: opt(uuid),
    internalName: z.string().trim().min(1, "צריך שם פנימי").max(80),
    title: z.string().trim().min(1, "צריך כותרת").max(80),
    body: z.preprocess((v) => v ?? "", z.string().trim().max(400)),
    ctaKind: ctaKind,
    ctaLabel: opt(z.string().trim().max(30)),
    ctaUrl: opt(
      z
        .url({ message: "קישור לא תקין" })
        .refine((u) => u.startsWith("https://"), "רק קישורי https")
        .refine((u) => !/\s/.test(u), "קישור לא תקין"),
    ),
    promoOfferId: opt(uuid),
    offerBatchId: opt(uuid),
    audience,
    targetUserIds: z.preprocess(
      (v) => (v === undefined || v === "" ? [] : Array.isArray(v) ? v : String(v).split(/[\s,]+/).filter(Boolean)),
      z.array(uuid).max(500, "עד 500 משתמשים"),
    ),
    placement,
    startsAt: opt(isoDateTime),
    endsAt: opt(isoDateTime),
    priority: z.preprocess(blank, z.coerce.number().int().min(-100).max(100).default(0)),
    dismissible: bool,
    minAppVersion: opt(z.string().trim().regex(VERSION_RE, "גרסה בפורמט 1.6 או 1.6.0")),
  })
  .superRefine((v, ctx) => {
    const need = (ok: boolean, path: string, message: string) => {
      if (!ok) ctx.addIssue({ code: "custom", path: [path], message });
    };
    need(v.ctaKind === "url" ? !!v.ctaUrl : !v.ctaUrl, "ctaUrl", "קישור נדרש רק כשהכפתור הוא קישור");
    need(v.ctaKind === "promo_offer" ? !!v.promoOfferId : !v.promoOfferId, "promoOfferId", "צריך לבחור הצעת מנוי");
    need(v.ctaKind === "offer_code" ? !!v.offerBatchId : !v.offerBatchId, "offerBatchId", "צריך לבחור אצוות קודים");
    need(v.ctaKind === "none" || !!v.ctaLabel, "ctaLabel", "צריך טקסט לכפתור");
    need(!v.startsAt || !v.endsAt || Date.parse(v.endsAt) > Date.parse(v.startsAt), "endsAt", "הסיום צריך להיות אחרי ההתחלה");
    need(v.audience !== "users" || v.targetUserIds.length > 0, "targetUserIds", "צריך לבחור לפחות משתמש אחד");
  });
export const SetPromotionActive = z.object({ id: uuid, active: bool });
export const IdOnly = z.object({ id: uuid });

// ── subscriptions/actions.ts
export const ReplayNotifications = z.object({ environment: storeEnv.default("Production"), days: int(1, 30) });
export const SendTestNotification = z.object({ environment: storeEnv.default("Production") });

// ── settings/actions.ts  (the value arrives as a JSON string in a "value" field)
const jsonValue = <S extends z.ZodType>(s: S) =>
  z.preprocess((v) => {
    if (typeof v !== "string") return v;
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  }, s);
export const SaveSetting = z.discriminatedUnion("key", [
  z.object({ key: z.literal("pricing"), value: jsonValue(SETTING_SCHEMAS.pricing) }),
  z.object({ key: z.literal("maintenance"), value: jsonValue(SETTING_SCHEMAS.maintenance) }),
  z.object({ key: z.literal("app_version"), value: jsonValue(SETTING_SCHEMAS.app_version) }),
  z.object({ key: z.literal("support"), value: jsonValue(SETTING_SCHEMAS.support) }),
  z.object({ key: z.literal("promotions"), value: jsonValue(SETTING_SCHEMAS.promotions) }),
  z.object({ key: z.literal("ai"), value: jsonValue(SETTING_SCHEMAS.ai) }),
]);

// ── admins/actions.ts
export const role = z.enum(ROLES);
export const AddAdmin = z.object({ email, role, displayName: z.preprocess((v) => v ?? "", z.string().trim().max(60)) });
export const ChangeRole = z.object({ userId: uuid, role, displayName: opt(z.string().trim().max(60)) });

// ── audit/actions.ts
export const ExportAudit = z
  .object({ from: isoDateTime, to: isoDateTime })
  .refine((v) => Date.parse(v.to) > Date.parse(v.from), { message: "טווח תאריכים לא תקין", path: ["to"] });

// ── login / mfa
export const SignIn = z.object({ email, password: z.string().min(1).max(200) });
export const MagicLink = z.object({ email });
export const VerifyMagicLink = z.object({
  token_hash: z.string().min(10).max(200).regex(/^[A-Za-z0-9_-]+$/),
  // email = "Magic Link" email template; invite / magiclink = one-time links created for a new admin.
  type: z.preprocess((v) => v ?? "email", z.enum(["email", "invite", "magiclink"])),
});
export const SetPassword = z
  .object({ password: z.string().min(12, "לפחות 12 תווים").max(200), confirm: z.string().max(200) })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "הסיסמאות לא זהות" });
export const VerifyMfa = z.object({ factorId: uuid, code: z.string().trim().regex(/^\d{6}$/, "קוד בן 6 ספרות") });
