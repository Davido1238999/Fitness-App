"use client";

import { ActionForm, Field, SubmitButton } from "../../_ui/forms";
import { setPassword } from "./actions";

export function PasswordForm() {
  return (
    <ActionForm action={setPassword} toastOnSuccess={false} className="mt-6 space-y-4" aria-label="בחירת סיסמה">
      <Field name="password" label="סיסמה חדשה" type="password" autoComplete="new-password" minLength={12} maxLength={200} required ltr autoFocus hint="לפחות 12 תווים." />
      <Field name="confirm" label="אותה סיסמה שוב" type="password" autoComplete="new-password" maxLength={200} required ltr />
      <SubmitButton className="w-full" pendingLabel="שומרים…">
        שמירת הסיסמה
      </SubmitButton>
    </ActionForm>
  );
}
