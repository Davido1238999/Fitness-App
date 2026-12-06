import type { Metadata } from "next";
import { card } from "../../_ui/styles";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "בחירת סיסמה" };

/* First sign-in of an invited admin (after two-step verification), and reachable later to change the password. */
export default function PasswordPage() {
  return (
    <div className={`${card} p-6 sm:p-8`}>
      <h1 className="text-[22px] font-semibold">בחירת סיסמה</h1>
      <p className="mt-1.5 text-[14px] text-a-fg2">מהכניסה הבאה נכנסים עם האימייל והסיסמה הזו, ואחר כך הקוד מאפליקציית האימות.</p>
      <PasswordForm />
    </div>
  );
}
