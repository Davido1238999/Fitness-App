"use client";

import { ActionDialog } from "../../_ui/dialog";
import { Field, Select } from "../../_ui/forms";
import { useToast } from "../../_ui/toast";
import { replayNotifications, sendTestNotification } from "./actions";

const ENV_OPTIONS = [
  { value: "Production", label: "ייצור" },
  { value: "Sandbox", label: "Sandbox" },
];

export function TestNotificationButton() {
  const toast = useToast();
  return (
    <ActionDialog<{ delivered: boolean }>
      trigger="שליחת התראת בדיקה"
      title="שליחת התראת בדיקה"
      description="Apple שולחת התראת TEST לכתובת שהוגדרה ב-App Store Connect. כך בודקים שהחיבור עובד."
      action={sendTestNotification}
      submitLabel="שליחה"
      toastOnSuccess={false}
      onDone={(s) => {
        if (!s.ok) return;
        if (s.data?.delivered) toast("התראת הבדיקה התקבלה.", "ok");
        else toast("הבקשה נשלחה ל-Apple, אבל ההתראה עוד לא התקבלה. כדאי לבדוק את הכתובת ב-App Store Connect.", "warn");
      }}
    >
      <Select name="environment" label="סביבה" options={ENV_OPTIONS} defaultValue="Production" />
    </ActionDialog>
  );
}

export function ReplayButton() {
  const toast = useToast();
  return (
    <ActionDialog<Record<string, number>>
      trigger="השלמת התראות חסרות"
      title="השלמת התראות חסרות"
      description="מבקשים מ-Apple את היסטוריית ההתראות ומעבדים מחדש את מה שלא התקבל. התראות שכבר עובדו מדולגות."
      action={replayNotifications}
      submitLabel="השלמה"
      toastOnSuccess={false}
      onDone={(s) => {
        if (!s.ok) return;
        const d = s.data ?? {};
        const { truncated = 0, ...counts } = d;
        const total = Object.values(counts).reduce((a, b) => a + b, 0);
        const applied = d.applied ?? 0;
        if (truncated) toast(`עובדו ${total} התראות, ${applied} מהן עדכנו מנויים. נשארו עוד התראות: כדאי להריץ שוב.`, "warn");
        else toast(total ? `עובדו ${total} התראות, ${applied} מהן עדכנו מנויים.` : "לא נמצאו התראות חסרות.", "ok");
      }}
    >
      <Select name="environment" label="סביבה" options={ENV_OPTIONS} defaultValue="Production" />
      <Field name="days" label="כמה ימים אחורה" type="number" min={1} max={30} defaultValue={7} required ltr />
    </ActionDialog>
  );
}
