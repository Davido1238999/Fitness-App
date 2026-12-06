import type { Metadata } from "next";
import { Suspense } from "react";
import { card } from "../../_ui/styles";
import { Skeleton } from "../../_ui/ui";
import { ConfirmForm } from "./confirm-form";

export const metadata: Metadata = { title: "אישור כניסה" };

/*
 * Magic-link landing. Never signs in on GET (email scanners open links): the admin
 * presses the button, which posts the token to a Server Action.
 */
export default function ConfirmPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <div className={`${card} p-6 sm:p-8`}>
      <h1 className="text-[22px] font-semibold">כניסה לניהול FITFLOW</h1>
      <Suspense fallback={<Skeleton className="mt-6 h-11 w-full" />}>
        <Token searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Token({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const raw = sp.token_hash;
  const token = typeof raw === "string" && /^[A-Za-z0-9_-]{10,200}$/.test(raw) ? raw : null;
  const type = sp.type === "invite" || sp.type === "magiclink" ? sp.type : "email";
  return <ConfirmForm token={token} type={type} />;
}
