import "server-only";
import { refresh } from "next/cache";
import { z } from "zod";
import { limit, RateLimitError } from "@/lib/server/rate-limit";
import { AdminAuthError, requireAdmin, type AdminCtx } from "./dal";
import { DEMO } from "./demo";
import { formToObject } from "./form";
import type { Permission } from "./permissions";
import { RepoError } from "./repo/types";

/*
 * The one way admin Server Actions run:
 *   requireAdmin(perm, { mutation: true })  → session, role and same-origin check
 *   schema.safeParse(form)                  → zod validation (Hebrew field errors)
 *   limit()                                 → per-admin rate limits
 *   fn()                                    → repo call (SQL re-checks the role and audits)
 *   refresh()                               → re-render the current route
 *
 * In a "use server" file every export must be an async function, so each action is
 *   export async function x(prev: ActionState, fd: FormData) { return run(perm, Schema, fd, fn) }
 */

export type ActionState<R = unknown> = {
  ok?: boolean;
  message?: string;
  code?: string;
  fieldErrors?: Record<string, string[]>;
  data?: R;
  demo?: boolean;
};

export { formToObject } from "./form";

export const initialActionState: ActionState = {};

export const MSG = {
  saved: "נשמר.",
  forbidden: "אין הרשאה לפעולה הזו.",
  failed: "משהו השתבש. הפעולה לא בוצעה.",
  demo: "מצב הדגמה: הנתונים מדומים ושינויים לא נשמרים מחוץ לתהליך הזה.",
  noSession: "פג תוקף הכניסה. צריך להיכנס מחדש.",
  mfa: "צריך להשלים אימות דו-שלבי.",
  badOrigin: "הבקשה נחסמה מטעמי אבטחה. כדאי לרענן את הדף ולנסות שוב.",
  rateLimited: "יותר מדי פעולות בזמן קצר. אפשר לנסות שוב בעוד כמה דקות.",
  invalid: "יש שדות שצריך לתקן.",
} as const;

/** Hebrew explanations for codes raised by the SQL functions and the repo. */
const CODE_MESSAGES: Record<string, string> = {
  not_admin: MSG.forbidden,
  cannot_target_self: "אי אפשר לבצע את הפעולה הזו על החשבון שלך.",
  target_is_admin: "לחשבון הזה יש הרשאת ניהול. לפעולה הזו נדרשת הרשאת בעלים.",
  user_not_found: "המשתמש לא נמצא.",
  reason_required: "צריך לכתוב סיבה (לפחות 3 תווים).",
  invalid_until: "תאריך הסיום צריך להיות בעתיד, ועד שנה קדימה.",
  invalid_expiry: "אפשר לתת זכאות לשנה לכל היותר.",
  user_blocked: "החשבון חסום, ולכן אי אפשר להקצות לו הטבה.",
  batch_unavailable: "האצווה לא זמינה (בארכיון או שפג תוקפה).",
  batch_exhausted: "לא נשארו קודים זמינים באצווה.",
  already_assigned: "כבר הוקצה למשתמש קוד מהאצווה הזו.",
  not_revocable: "אי אפשר לבטל את ההקצאה הזו.",
  not_found: "הפריט לא נמצא.",
  no_conflict: "אין כאן התנגשות לפתור.",
  invalid_code_count: "מספר הקודים לא תקין (1 עד 50,000).",
  custom_needs_one_code: "בקוד קבוע צריך בדיוק קוד אחד בקובץ.",
  invalid_count: "אפשר לייצא בין 1 ל-10,000 קודים.",
  url_not_allowed: "הקישור לא ברשימת הכתובות המותרות בהגדרות.",
  targets_required: "צריך לבחור בין 1 ל-500 משתמשים.",
  unknown_key: "הגדרה לא מוכרת.",
  invalid_value: "ערך לא תקין.",
  last_owner: "חייב להישאר לפחות בעלים אחד.",
  duplicate: "הפריט כבר קיים.",
  in_use: "הפריט בשימוש ולא ניתן לשנות אותו.",
  not_configured: "השירות לא מוגדר עדיין (חסרים משתני סביבה בשרת).",
  apple_failed: "הפנייה ל-Apple נכשלה. אפשר לנסות שוב.",
  invite_failed: "שליחת ההזמנה נכשלה.",
  delete_failed: "מחיקת החשבון לא הושלמה. אפשר לנסות שוב.",
  storage_failed: "מחיקת התמונות לא הושלמה. אפשר לנסות שוב.",
  email_mismatch: "כתובת האימייל לא תואמת לחשבון.",
  csv_invalid: "הקובץ לא תקין.",
  no_new_codes: "כל הקודים בקובץ כבר קיימים במערכת. לא נוצרה אצווה.",
  promotion_ended: "תאריך הסיום של המבצע כבר עבר. צריך לעדכן את התאריך לפני ההפעלה.",
  account_exists: "לכתובת הזו כבר יש חשבון באפליקציה, ולכן אי אפשר לתת לה הרשאת ניהול. אפשר להשתמש בכתובת אחרת, או למחוק קודם את החשבון הקיים.",
};

export function messageFor(code: string): string {
  if (code.startsWith("forbidden")) return MSG.forbidden;
  return CODE_MESSAGES[code] ?? MSG.failed;
}

export function fromZod(error: z.ZodError): ActionState<never> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const k = issue.path.join(".") || "_";
    (fieldErrors[k] ??= []).push(issue.message);
  }
  return { ok: false, code: "invalid", message: MSG.invalid, fieldErrors };
}

export function fromAuthError(e: unknown): ActionState<never> {
  if (e instanceof AdminAuthError) {
    const message =
      e.reason === "no_session" ? MSG.noSession : e.reason === "mfa_required" ? MSG.mfa : e.reason === "bad_origin" ? MSG.badOrigin : MSG.forbidden;
    return { ok: false, code: e.reason, message };
  }
  throw e;
}

export function fromRepoError(e: unknown): ActionState<never> {
  if (e instanceof RateLimitError) return { ok: false, code: "rate_limited", message: MSG.rateLimited };
  if (e instanceof AdminAuthError) return fromAuthError(e);
  if (e instanceof RepoError) return { ok: false, code: e.code, message: messageFor(e.code) };
  if (e instanceof ActionFailure) return { ok: false, code: e.code, message: e.message, fieldErrors: e.fieldErrors };
  console.error("[admin action] unexpected error", e instanceof Error ? e.message : e);
  return { ok: false, code: "unknown", message: MSG.failed };
}

/** Throw inside an action body for a user-facing failure that is not a repo error. */
export class ActionFailure extends Error {
  constructor(
    public code: string,
    message?: string,
    public fieldErrors?: Record<string, string[]>,
  ) {
    super(message ?? messageFor(code));
  }
}

export type RunOptions = {
  /** Extra per-admin limits, e.g. [{ bucket: "assign", max: 30, windowSec: 3600 }]. */
  limits?: { bucket: string; max: number; windowSec: number }[];
  /** Skip refresh() (for actions that return a file and do not change the page). */
  noRefresh?: boolean;
  successMessage?: string;
};

export async function run<S extends z.ZodType, R>(
  perm: Permission,
  schema: S,
  fd: FormData,
  fn: (admin: AdminCtx, input: z.infer<S>) => Promise<R>,
  opts: RunOptions = {},
): Promise<ActionState<R>> {
  let admin: AdminCtx;
  try {
    admin = await requireAdmin(perm, { mutation: true });
  } catch (e) {
    return fromAuthError(e);
  }
  const parsed = schema.safeParse(formToObject(fd));
  if (!parsed.success) return fromZod(parsed.error);
  let data: R;
  try {
    await limit(`admin:${admin.id}:mut`, 120, 60);
    for (const l of opts.limits ?? []) await limit(`admin:${admin.id}:${l.bucket}`, l.max, l.windowSec);
    data = await fn(admin, parsed.data);
  } catch (e) {
    return fromRepoError(e);
  }
  if (!opts.noRefresh) refresh();
  return { ok: true, data, message: opts.successMessage ?? MSG.saved, demo: DEMO || undefined };
}
