"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { CopyButton } from "../../_ui/client-bits";
import { ActionForm, Field, SubmitButton } from "../../_ui/forms";
import { btn, card } from "../../_ui/styles";
import { Skeleton, cx } from "../../_ui/ui";
import { beginMfa, verifyMfa } from "./actions";

/* Mirror of MfaState in src/lib/admin/session.ts (server-only). */
type MfaState =
  | { kind: "verify"; factorId: string }
  | { kind: "enroll"; factorId: string; qrCode: string; secret: string; uri: string };

/* TOTP step. Enrolls a new authenticator the first time, then asks for the 6-digit code. */
export function MfaFlow() {
  const [mfa, setMfa] = useState<MfaState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, start] = useTransition();

  function load() {
    start(async () => {
      const r = await beginMfa().catch(() => null);
      if (r?.ok && r.data) {
        setMfa(r.data);
        setError(null);
      } else setError(r?.message ?? "משהו השתבש. אפשר לנסות שוב.");
    });
  }

  useEffect(load, []);

  return (
    <div className={cx(card, "p-6 sm:p-8")}>
      <h1 className="text-[22px] font-semibold">אימות דו-שלבי</h1>
      {mfa?.kind === "enroll" ? (
        <>
          <p className="mt-1.5 text-[14px] leading-6 text-a-fg2">יש לסרוק את הקוד באפליקציית אימות ולהקליד את הקוד בן 6 הספרות.</p>
          <div className="mt-5 flex justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- data: URL from Supabase, not optimizable */}
            <img src={mfa.qrCode} alt="קוד QR לאפליקציית האימות" width={184} height={184} className="rounded-2xl bg-white p-3" />
          </div>
          <div className="mt-4 rounded-xl border border-a-line bg-a-raised p-3">
            <p className="text-[12.5px] text-a-fg3">אי אפשר לסרוק? אפשר להקליד את המפתח:</p>
            <div className="mt-1 flex items-center justify-between gap-2">
              <code dir="ltr" className="break-all font-mono text-[13px] tracking-wider">
                {mfa.secret}
              </code>
              <CopyButton value={mfa.secret} />
            </div>
          </div>
        </>
      ) : mfa ? (
        <p className="mt-1.5 text-[14px] text-a-fg2">יש להקליד את הקוד בן 6 הספרות מאפליקציית האימות.</p>
      ) : null}

      {mfa ? (
        <ActionForm action={verifyMfa} toastOnSuccess={false} className="mt-6 space-y-4" aria-label="אימות קוד">
          <input type="hidden" name="factorId" value={mfa.factorId} />
          <Field
            name="code"
            label="קוד אימות"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            required
            ltr
            autoFocus
            className="[&_input]:text-center [&_input]:font-mono [&_input]:text-[22px] [&_input]:tracking-[0.4em]"
          />
          <SubmitButton className="w-full" pendingLabel="בודקים…">
            אימות
          </SubmitButton>
        </ActionForm>
      ) : error ? (
        <div className="mt-5">
          <p role="alert" className="text-[14px] text-crimson-soft">
            {error}
          </p>
          <div className="mt-4 flex gap-2">
            <button type="button" className={btn.secondary} onClick={load} disabled={loading}>
              לנסות שוב
            </button>
            <Link href="/admin/login" className={btn.ghost}>
              חזרה לכניסה
            </Link>
          </div>
        </div>
      ) : (
        <div role="status" className="mt-6 space-y-3">
          <span className="sr-only">טוען…</span>
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      )}
    </div>
  );
}
