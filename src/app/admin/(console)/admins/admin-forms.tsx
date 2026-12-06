"use client";

import { ROLE_LABELS, ROLES } from "@/lib/admin/permissions";
import { CopyButton } from "../../_ui/client-bits";
import { ActionDialog } from "../../_ui/dialog";
import { Field, Select } from "../../_ui/forms";
import { Callout } from "../../_ui/ui";
import { addAdmin, changeRole, disableAdmin } from "./actions";

const ROLE_OPTIONS = [...ROLES].reverse().map((r) => ({ value: r, label: ROLE_LABELS[r] }));
const ROLE_HELP = "תמיכה: צפייה, הערות והשעיה. מנהל: גם חסימה, מחיקה, קודים, מבצעים והגדרות. בעלים: גם מחירים וניהול מנהלים.";

export function AddAdminButton() {
  return (
    <ActionDialog<{ userId: string; invitePath: string | null }>
      trigger="הוספת הרשאת ניהול"
      triggerVariant="primary"
      title="הוספת הרשאת ניהול"
      description="נוצר חשבון ניהול חדש לכתובת, ומתקבל קישור כניסה חד-פעמי שמעבירים לבעל הכתובת. בכניסה הראשונה מגדירים אימות דו-שלבי ובוחרים סיסמה. כתובת שכבר רשומה באפליקציה לא יכולה לקבל הרשאת ניהול."
      action={addAdmin}
      submitLabel="הוספה"
      keepOpen
    >
      {(state) =>
        state.ok && state.data ? (
          state.data.invitePath ? (
            <InviteLink path={state.data.invitePath} />
          ) : (
            <Callout>ההרשאה עודכנה. החשבון כבר נכנס בעבר, ולכן לא נוצר קישור חדש.</Callout>
          )
        ) : (
          <>
            <Field name="email" label="אימייל" type="email" required ltr autoComplete="off" />
            <Field name="displayName" label="שם לתצוגה" maxLength={60} optional />
            <Select name="role" label="תפקיד" options={ROLE_OPTIONS} defaultValue="support" hint={ROLE_HELP} />
            <p className="text-[12.5px] leading-5 text-a-fg3">הוספה חוזרת של כתובת שעוד לא נכנסה יוצרת קישור חדש ומבטלת את הקודם.</p>
          </>
        )
      }
    </ActionDialog>
  );
}

function InviteLink({ path }: { path: string }) {
  const url = typeof window === "undefined" ? path : `${window.location.origin}${path}`;
  return (
    <div className="space-y-3">
      <Callout title="ההרשאה נוספה">
        זה קישור כניסה חד-פעמי. הוא מוצג רק עכשיו ותקף לזמן קצר, ולכן כדאי להעביר אותו מיד ובערוץ פרטי. מי שמחזיק בקישור נכנס לחשבון הניהול.
      </Callout>
      <div className="flex items-center justify-between gap-3 rounded-xl border border-a-line bg-a-raised px-4 py-3">
        <code dir="ltr" className="min-w-0 break-all font-mono text-[12.5px]">
          {url}
        </code>
        <CopyButton value={url} />
      </div>
    </div>
  );
}

export function ChangeRoleButton({ userId, role, name }: { userId: string; role: string; name: string }) {
  return (
    <ActionDialog
      trigger="שינוי תפקיד"
      triggerSmall
      triggerVariant="ghost"
      title={`שינוי תפקיד: ${name}`}
      action={changeRole}
      submitLabel="שמירה"
      successMessage="התפקיד עודכן."
      hidden={{ userId }}
    >
      <Select name="role" label="תפקיד" options={ROLE_OPTIONS} defaultValue={role} hint={ROLE_HELP} />
    </ActionDialog>
  );
}

export function DisableAdminButton({ userId, name }: { userId: string; name: string }) {
  return (
    <ActionDialog
      trigger="השבתה"
      triggerSmall
      triggerVariant="danger"
      title="השבתת הרשאת ניהול"
      description={`הגישה של ${name} לניהול תיחסם מהבקשה הבאה. החשבון באפליקציה לא מושפע.`}
      action={disableAdmin}
      submitLabel="השבתה"
      submitVariant="danger"
      successMessage="ההרשאה הושבתה."
      hidden={{ userId }}
    />
  );
}
