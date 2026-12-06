"use client";

import Link from "next/link";
import { ActionForm, SubmitButton } from "../../_ui/forms";
import { btn } from "../../_ui/styles";
import { verifyMagicLink } from "../login/actions";

export function ConfirmForm({ token, type }: { token: string | null; type: "email" | "invite" | "magiclink" }) {
  if (!token)
    return (
      <>
        <p role="alert" className="mt-3 text-[14px] text-a-fg2">
          הקישור לא תקין או שפג תוקפו. אפשר לבקש קישור חדש.
        </p>
        <Link href="/admin/login" className={`${btn.secondary} mt-6 w-full`}>
          חזרה לכניסה
        </Link>
      </>
    );
  return (
    <ActionForm action={verifyMagicLink} toastOnSuccess={false} className="mt-6">
      <p className="mb-5 text-[14px] text-a-fg2">כדי להשלים את הכניסה יש ללחוץ על הכפתור.</p>
      <input type="hidden" name="token_hash" value={token} />
      <input type="hidden" name="type" value={type} />
      <SubmitButton className="w-full" pendingLabel="נכנסים…">
        המשך לכניסה
      </SubmitButton>
    </ActionForm>
  );
}
