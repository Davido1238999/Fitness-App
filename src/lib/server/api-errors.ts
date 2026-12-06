/*
 * Machine codes and Hebrew messages for every app-facing API (the AI routes and
 * /api/app/v1/*). Bodies are always { error: <Hebrew message to show>, code, ...extra }:
 * shipped iOS builds read `error` as the message, newer ones switch on `code`.
 */

export const API_ERRORS = {
  bad_request: { status: 400, he: "הבקשה לא תקינה." },
  unauthenticated: { status: 401, he: "צריך להתחבר מחדש." },
  account_required: { status: 401, he: "צריך להתחבר לחשבון FITFLOW כדי להשתמש בפיצ'ר הזה." },
  entitlement_unverified: { status: 401, he: "לא הצלחנו לאמת את המנוי. פתחו את האפליקציה ונסו שוב." },
  pro_required: { status: 402, he: "הפיצ'ר הזה זמין למנויי FITFLOW Pro באפליקציית האייפון." },
  account_blocked: { status: 403, he: "החשבון חסום. לפרטים אפשר לפנות לתמיכה." },
  account_suspended: { status: 403, he: "החשבון מושעה זמנית. בזמן ההשעיה אי אפשר לבצע את הפעולה הזו." },
  not_eligible: { status: 403, he: "ההטבה הזו לא זמינה לחשבון הזה." },
  subscription_linked_to_other_account: { status: 403, he: "המנוי הזה משויך לחשבון FITFLOW אחר." },
  not_found: { status: 404, he: "לא נמצא." },
  payload_too_large: { status: 413, he: "הבקשה גדולה מדי." },
  update_required: { status: 426, he: "יש גרסה חדשה של FITFLOW. כדי להמשיך צריך לעדכן." },
  rate_limited: { status: 429, he: "יותר מדי בקשות. אפשר לנסות שוב בעוד כמה דקות." },
  server_error: { status: 500, he: "משהו השתבש. אפשר לנסות שוב." },
  not_configured: { status: 501, he: "השירות הזה עוד לא זמין." },
  maintenance: { status: 503, he: "FITFLOW בתחזוקה קצרה. נחזור בקרוב." },
} as const;

export type ApiErrorCode = keyof typeof API_ERRORS;

export class AppApiError extends Error {
  status: number;
  constructor(
    public code: ApiErrorCode,
    opts: { status?: number; message?: string; extra?: Record<string, unknown> } = {},
  ) {
    super(opts.message ?? API_ERRORS[code].he);
    this.status = opts.status ?? API_ERRORS[code].status;
    this.extra = opts.extra;
  }
  extra?: Record<string, unknown>;
}

export const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export function apiErrorResponse(e: AppApiError): Response {
  return Response.json({ error: e.message, code: e.code, ...e.extra }, { status: e.status, headers: NO_STORE });
}
