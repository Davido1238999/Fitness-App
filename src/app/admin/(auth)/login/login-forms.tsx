"use client";

import { useState } from "react";
import { ActionForm, Field, SubmitButton } from "../../_ui/forms";
import { btn, card } from "../../_ui/styles";
import { cx } from "../../_ui/ui";
import { sendMagicLink, signIn } from "./actions";

export function LoginForms() {
  const [mode, setMode] = useState<"password" | "link">("password");
  return (
    <div className={cx(card, "p-6 sm:p-8")}>
      <h1 className="text-[22px] font-semibold">כניסה לניהול FITFLOW</h1>
      {mode === "password" ? (
        <>
          <p className="mt-1.5 text-[14px] text-a-fg2">אימייל וסיסמה, ואחר כך קוד מאפליקציית האימות.</p>
          <ActionForm action={signIn} toastOnSuccess={false} className="mt-6 space-y-4" aria-label="כניסה עם סיסמה">
            <Field name="email" label="אימייל" type="email" autoComplete="username" required ltr autoFocus />
            <Field name="password" label="סיסמה" type="password" autoComplete="current-password" required ltr />
            <SubmitButton className="w-full" pendingLabel="נכנסים…">
              כניסה
            </SubmitButton>
          </ActionForm>
          <button type="button" onClick={() => setMode("link")} className={cx(btn.ghost, "mt-3 w-full")}>
            שליחת קישור כניסה למייל
          </button>
        </>
      ) : (
        <>
          <p className="mt-1.5 text-[14px] text-a-fg2">נשלח קישור חד-פעמי. אחרי הכניסה עדיין צריך את הקוד מאפליקציית האימות.</p>
          <ActionForm action={sendMagicLink} toastOnSuccess={false} className="mt-6 space-y-4" aria-label="שליחת קישור כניסה">
            {(state) => (
              <>
                <Field name="email" label="אימייל" type="email" autoComplete="username" required ltr autoFocus />
                {!state.ok && (
                  <SubmitButton className="w-full" pendingLabel="שולחים…">
                    שליחת הקישור
                  </SubmitButton>
                )}
              </>
            )}
          </ActionForm>
          <button type="button" onClick={() => setMode("password")} className={cx(btn.ghost, "mt-3 w-full")}>
            כניסה עם סיסמה
          </button>
        </>
      )}
    </div>
  );
}
