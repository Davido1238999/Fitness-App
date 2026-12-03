"use client";

import { useEffect, useState, type ReactNode } from "react";
import { LocalAdapter } from "@/lib/db/local";
import { SupabaseAdapter, supabase, supabaseConfigured } from "@/lib/db/supabase";
import { computeDue, fire } from "@/lib/reminders";
import { useApp } from "@/lib/store";
import type { Snapshot } from "@/lib/types";
import { Button, Skeleton } from "../ui";
import { AuthScreen } from "./AuthScreen";
import { Nav } from "./Nav";
import { Onboarding } from "./Onboarding";
import { ReminderCards } from "./ReminderCards";
import { Toasts } from "./Toasts";

export function AppShell({ children }: { children: ReactNode }) {
  const status = useApp((s) => s.status);
  const error = useApp((s) => s.error);
  const profile = useApp((s) => s.profile);
  const [auth, setAuth] = useState<"checking" | "signed_out" | "signed_in">("checking");

  // Choose the storage backend once on the client.
  useEffect(() => {
    if (!supabaseConfigured) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from the URL/browser on mount
      setAuth("signed_in");
      if (useApp.getState().status === "idle") void useApp.getState().init(new LocalAdapter());
      return;
    }
    const sb = supabase();
    const start = (uid: string | null) => {
      if (!uid) {
        useApp.getState().reset();
        setAuth("signed_out");
        return;
      }
      setAuth("signed_in");
      const st = useApp.getState();
      if (st.status === "idle" || st.profile?.id !== uid) void st.init(new SupabaseAdapter(uid));
    };
    void sb.auth.getSession().then(({ data }) => start(data.session?.user.id ?? null));
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => start(session?.user.id ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);

  // Service worker for offline shell and system notifications.
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  // Reminder loop.
  useEffect(() => {
    if (status !== "ready" || !profile) return;
    const tick = () => {
      for (const r of computeDue(useApp.getState() as unknown as Snapshot)) fire(r);
    };
    tick();
    const id = setInterval(tick, 30_000);
    const onVis = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [status, profile]);

  if (auth === "signed_out") return <AuthScreen />;

  if (status === "error") {
    return (
      <div className="mx-auto grid min-h-dvh max-w-md place-items-center p-6 text-center">
        <div>
          <p className="text-lg font-semibold">הנתונים לא נטענו</p>
          <p className="mt-2 text-sm text-fg2">{error}</p>
          <Button className="mt-5" variant="primary" onClick={() => location.reload()}>
            נסה שוב
          </Button>
        </div>
      </div>
    );
  }

  if (status !== "ready") {
    return (
      <div className="mx-auto max-w-2xl space-y-4 p-5 pt-10" aria-busy="true" aria-label="טוען">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-44" />
        <div className="grid grid-cols-2 gap-4">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (!profile) return <Onboarding />;

  return (
    <div className="md:flex">
      <Nav />
      <main className="min-h-dvh flex-1 px-4 pb-28 pt-safe md:px-10 md:pb-12">
        <div className="mx-auto w-full max-w-3xl pt-4 md:pt-8">{children}</div>
      </main>
      <ReminderCards />
      <Toasts />
    </div>
  );
}
