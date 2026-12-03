"use client";

import { useState } from "react";
import { supabase } from "@/lib/db/supabase";
import { Button, Field, Segmented } from "../ui";

export function AuthScreen() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const sb = supabase();
    const { error } = mode === "in" ? await sb.auth.signInWithPassword({ email, password }) : await sb.auth.signUp({ email, password });
    setBusy(false);
    if (error) setMsg({ ok: false, text: error.message === "Invalid login credentials" ? "אימייל או סיסמה שגויים" : error.message });
    else if (mode === "up") setMsg({ ok: true, text: "נשלח אליך מייל לאימות החשבון. אחרי האימות אפשר להתחבר." });
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <h1 className="text-[40px] font-bold tracking-tight">
        FIT<span className="text-lime">FLOW</span>
      </h1>
      <p className="mb-8 mt-1 text-fg2">התזונה, האימונים וההתקדמות שלך במקום אחד.</p>
      <Segmented value={mode} onChange={setMode} options={[{ value: "in", label: "התחברות" }, { value: "up", label: "חשבון חדש" }]} className="mb-5" />
      <form onSubmit={submit} className="space-y-4">
        <Field label="אימייל" type="email" required autoComplete="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label="סיסמה" type="password" required minLength={8} autoComplete={mode === "in" ? "current-password" : "new-password"} dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} hint={mode === "up" ? "לפחות 8 תווים" : undefined} />
        {msg ? <p className={msg.ok ? "text-sm text-lime" : "text-sm text-danger"}>{msg.text}</p> : null}
        <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>
          {mode === "in" ? "התחבר" : "צור חשבון"}
        </Button>
      </form>
    </div>
  );
}
