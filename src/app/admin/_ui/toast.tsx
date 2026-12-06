"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { cx } from "./ui";

/* Small toast queue for action results. Announced politely to screen readers. */

type Toast = { id: number; message: string; tone: "ok" | "error" | "warn"; note?: string };
type Push = (message: string, tone?: Toast["tone"], note?: string) => void;

const Ctx = createContext<Push>(() => {});
export const useToast = () => useContext(Ctx);

let seq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback<Push>(
    (message, tone = "ok", note) => {
      const id = ++seq;
      setToasts((t) => [...t.slice(-3), { id, message, tone, note }]);
      setTimeout(() => dismiss(id), tone === "ok" ? 5000 : 9000);
    },
    [dismiss],
  );
  return (
    <Ctx value={push}>
      {children}
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-3 pb-safe">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cx(
              "pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl border px-4 py-3 text-[14px] shadow-2xl shadow-black/60",
              t.tone === "ok" && "border-a-line bg-[#1f1f25]",
              t.tone === "error" && "border-crimson/60 bg-[#2a1014]",
              t.tone === "warn" && "border-a-warn/50 bg-[#2a2210]",
            )}
          >
            <span
              aria-hidden
              className={cx("mt-1.5 size-2 shrink-0 rounded-full", t.tone === "ok" ? "bg-a-ok" : t.tone === "error" ? "bg-crimson" : "bg-a-warn")}
            />
            <div className="min-w-0 flex-1">
              <p>{t.message}</p>
              {t.note && <p className="mt-0.5 text-[12.5px] text-a-fg2">{t.note}</p>}
            </div>
            <button type="button" onClick={() => dismiss(t.id)} className="-m-1 rounded-lg p-1 text-a-fg3 hover:text-white" aria-label="סגירת ההודעה">
              ✕
            </button>
          </div>
        ))}
      </div>
    </Ctx>
  );
}
