/*
 * Client-side mirror of ActionState from src/lib/admin/action.ts (that module is
 * server-only, so client components cannot import it). Keep the two in sync.
 */
export type ActionState<R = unknown> = {
  ok?: boolean;
  message?: string;
  code?: string;
  fieldErrors?: Record<string, string[]>;
  data?: R;
  demo?: boolean;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type FormAction<R = any> = (prev: ActionState<R>, fd: FormData) => Promise<ActionState<R>>;

export const GENERIC_ERROR = "משהו השתבש. הפעולה לא בוצעה.";
export const DEMO_NOTE = "מצב הדגמה: השינוי נשמר רק בזיכרון של שרת הפיתוח.";
