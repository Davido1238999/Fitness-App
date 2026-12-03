"use client";

import { ArrowUp, Database, Lightbulb, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, PageHeader } from "@/components/ui";
import { buildContext, localAnswer, type AssistantAnswer } from "@/lib/assistant";
import { useApp } from "@/lib/store";
import type { Snapshot } from "@/lib/types";

type Turn = { role: "user"; text: string } | { role: "assistant"; answer: AssistantAnswer; via: "ai" | "local"; decided?: "yes" | "no" };

const SUGGESTIONS = ["כמה חלבון חסר לי היום?", "אילו תרגילים תקועים אצלי?", "איך היה השבוע שלי?", "האם אני בקצב טוב לירידה במשקל?"];

export default function AssistantPage() {
  const s = useApp();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useState<boolean | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/assistant").then((r) => r.json()).then((j) => setAi(!!j.ai)).catch(() => setAi(false));
  }, []);
  useEffect(() => end.current?.scrollIntoView({ behavior: "smooth", block: "end" }), [turns]);

  async function ask(text: string) {
    if (!text.trim() || busy) return;
    const snap = useApp.getState() as unknown as Snapshot;
    setTurns((t) => [...t, { role: "user", text }]);
    setQ("");
    setBusy(true);
    try {
      if (!ai) throw Object.assign(new Error("no-ai"), { local: true });
      const history = turns.slice(-8).map((t) => (t.role === "user" ? { role: "user" as const, text: t.text } : { role: "assistant" as const, text: [...t.answer.facts, ...t.answer.advice].join(" ") }));
      const res = await fetch("/api/assistant", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: text, context: buildContext(snap), history }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "שגיאה");
      setTurns((t) => [...t, { role: "assistant", answer: j, via: "ai" }]);
    } catch (e) {
      if ((e as { local?: boolean }).local) setTurns((t) => [...t, { role: "assistant", answer: localAnswer(text, snap), via: "local" }]);
      else setTurns((t) => [...t, { role: "assistant", answer: { facts: [], advice: [], missing: [`לא התקבלה תשובה: ${e instanceof Error ? e.message : "שגיאה"}`], proposal: null }, via: "ai" }]);
    } finally {
      setBusy(false);
    }
  }

  async function decide(i: number, yes: boolean) {
    const t = turns[i];
    if (t.role !== "assistant" || !t.answer.proposal) return;
    if (yes) {
      const pr = t.answer.proposal;
      const p = s.profile!;
      await s.saveProfile({ ...p, calorie_target: pr.calorie_target ?? p.calorie_target, protein_target_g: pr.protein_target_g ?? p.protein_target_g, carbs_target_g: pr.carbs_target_g ?? p.carbs_target_g, fat_target_g: pr.fat_target_g ?? p.fat_target_g });
      s.toast({ kind: "success", text: "היעדים עודכנו" });
    }
    setTurns(turns.map((x, j) => (j === i && x.role === "assistant" ? { ...x, decided: yes ? "yes" : "no" } : x)));
  }

  return (
    <div className="flex min-h-[calc(100dvh-10rem)] flex-col">
      <PageHeader title="עוזר אישי" subtitle={ai === false ? "מצב בסיסי: עונה משאלות על הנתונים שלך, בלי AI" : "שואל, מסביר ומציע. לא משנה דבר בלי אישור שלך."} />
      <div className="flex-1 space-y-4">
        {!turns.length ? (
          <div className="pt-6 text-center">
            <Sparkles className="mx-auto text-lime" size={28} />
            <p className="mt-3 text-fg2">התשובות מבוססות על הנתונים שרשמת. עובדות מהנתונים ועצות כלליות מוצגות בנפרד.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((x) => <Button key={x} size="sm" onClick={() => ask(x)}>{x}</Button>)}
            </div>
          </div>
        ) : null}
        {turns.map((t, i) =>
          t.role === "user" ? (
            <div key={i} className="ms-auto w-fit max-w-[85%] rounded-[20px] rounded-ee-md bg-s2 px-4 py-2.5">{t.text}</div>
          ) : (
            <div key={i} className="max-w-[92%] space-y-3 rounded-[20px] rounded-es-md bg-s1 p-4">
              {t.answer.facts.length ? (
                <div>
                  <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-protein"><Database size={13} /> מהנתונים שלך</p>
                  <ul className="space-y-1 text-[15px]">{t.answer.facts.map((f, k) => <li key={k}>{f}</li>)}</ul>
                </div>
              ) : null}
              {t.answer.advice.length ? (
                <div>
                  <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-carbs"><Lightbulb size={13} /> המלצה כללית</p>
                  <ul className="space-y-1 text-[15px] text-fg/90">{t.answer.advice.map((f, k) => <li key={k}>{f}</li>)}</ul>
                </div>
              ) : null}
              {t.answer.missing.length ? <ul className="space-y-1 text-sm text-fg3">{t.answer.missing.map((f, k) => <li key={k}>{f}</li>)}</ul> : null}
              {t.answer.proposal ? (
                <div className="rounded-xl border border-lime/30 p-3">
                  <p className="text-sm font-semibold">הצעה לשינוי יעדים</p>
                  <p className="mt-1 text-sm text-fg2">{t.answer.proposal.summary}</p>
                  <p className="mt-1 text-sm tabular-nums">
                    {[t.answer.proposal.calorie_target && `${t.answer.proposal.calorie_target} קק״ל`, t.answer.proposal.protein_target_g && `${t.answer.proposal.protein_target_g} ג׳ חלבון`, t.answer.proposal.carbs_target_g && `${t.answer.proposal.carbs_target_g} ג׳ פחמימות`, t.answer.proposal.fat_target_g && `${t.answer.proposal.fat_target_g} ג׳ שומן`].filter(Boolean).join(", ")}
                  </p>
                  {t.decided ? <p className="mt-2 text-sm text-fg3">{t.decided === "yes" ? "אושר ועודכן." : "לא אושר. שום דבר לא השתנה."}</p> : (
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" variant="primary" onClick={() => decide(i, true)}>אשר ועדכן יעדים</Button>
                      <Button size="sm" variant="ghost" onClick={() => decide(i, false)}>לא עכשיו</Button>
                    </div>
                  )}
                </div>
              ) : null}
              {t.via === "local" ? <p className="text-[11px] text-fg3">תשובה בסיסית ללא AI</p> : null}
            </div>
          ),
        )}
        {busy ? <div className="w-24 animate-pulse rounded-[20px] bg-s1 p-4 text-sm text-fg3">חושב…</div> : null}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void ask(q); }} className="sticky bottom-20 mt-4 flex items-center gap-2 rounded-full bg-s2 p-1.5 ps-4 md:bottom-4">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="שאל על התזונה, האימונים או ההתקדמות" aria-label="שאלה" className="h-10 flex-1 bg-transparent outline-none placeholder:text-fg3" />
        <button type="submit" aria-label="שלח" disabled={!q.trim() || busy} className="grid size-10 place-items-center rounded-full bg-lime text-lime-ink disabled:opacity-40"><ArrowUp size={18} /></button>
      </form>
    </div>
  );
}
