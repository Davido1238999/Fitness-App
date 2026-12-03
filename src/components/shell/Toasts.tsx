"use client";

import { AnimatePresence, motion } from "motion/react";
import { CircleCheck, Info, TriangleAlert } from "lucide-react";
import { useApp } from "@/lib/store";

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismiss);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-8" role="status" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl bg-s3 px-4 py-3 text-sm shadow-2xl shadow-black/60"
          >
            {t.kind === "success" ? <CircleCheck size={18} className="shrink-0 text-lime" /> : t.kind === "error" ? <TriangleAlert size={18} className="shrink-0 text-danger" /> : <Info size={18} className="shrink-0 text-fg2" />}
            <span className="flex-1">{t.text}</span>
            {t.action ? (
              <button
                className="font-semibold text-lime"
                onClick={() => {
                  t.action!.run();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            ) : null}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
