"use client";

import { AnimatePresence, motion } from "motion/react";
import { Minus, Plus, SkipForward } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatDuration } from "@/lib/dates";

const KEY = "fitflow:rest";

export function startRest(seconds: number) {
  localStorage.setItem(KEY, JSON.stringify({ end: Date.now() + seconds * 1000, total: seconds }));
  window.dispatchEvent(new Event("fitflow:rest"));
}

function beep() {
  try {
    const ctx = new AudioContext();
    [0, 0.22, 0.44].forEach((t, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = i === 2 ? 1320 : 880;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.18);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.2);
    });
    setTimeout(() => ctx.close(), 1000);
  } catch {
    /* audio blocked */
  }
}

/** Floating rest countdown. State lives in localStorage so a reload keeps it. */
export function RestTimer() {
  const [st, setSt] = useState<{ end: number; total: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const alerted = useRef<number | null>(null);

  useEffect(() => {
    const load = () => {
      try {
        setSt(JSON.parse(localStorage.getItem(KEY) ?? "null"));
      } catch {
        setSt(null);
      }
    };
    load();
    window.addEventListener("fitflow:rest", load);
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => {
      window.removeEventListener("fitflow:rest", load);
      clearInterval(id);
    };
  }, []);

  const left = st ? Math.ceil((st.end - now) / 1000) : 0;

  useEffect(() => {
    if (!st || left > 0 || alerted.current === st.end) return;
    alerted.current = st.end;
    beep();
    navigator.vibrate?.([200, 100, 200]);
    if (document.visibilityState !== "visible" && typeof Notification !== "undefined" && Notification.permission === "granted") {
      void navigator.serviceWorker?.getRegistration().then((r) => r?.showNotification("המנוחה נגמרה", { body: "הסט הבא מחכה", tag: "rest" }));
    }
    const t = setTimeout(() => clear(), 2500);
    return () => clearTimeout(t);
  }, [left, st]);

  function clear() {
    localStorage.removeItem(KEY);
    setSt(null);
  }
  function adjust(sec: number) {
    if (!st) return;
    const next = { end: Math.max(Date.now() + 1000, st.end + sec * 1000), total: Math.max(5, st.total + sec) };
    localStorage.setItem(KEY, JSON.stringify(next));
    setSt(next);
  }

  const pct = st ? Math.max(0, Math.min(1, left / st.total)) : 0;
  return (
    <AnimatePresence>
      {st ? (
        <motion.div
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          className="fixed inset-x-3 bottom-[88px] z-50 mx-auto max-w-md overflow-hidden rounded-[22px] bg-s3 shadow-2xl shadow-black md:bottom-6"
          role="timer"
          aria-live="polite"
        >
          <div className="absolute inset-y-0 start-0 bg-lime/15 transition-[width] duration-300" style={{ width: `${pct * 100}%` }} />
          <div className="relative flex items-center gap-3 p-3">
            <div className="flex-1">
              <p className="text-xs text-fg2">{left > 0 ? "מנוחה" : "ממשיכים!"}</p>
              <p className="num text-[40px] text-lime">{left > 0 ? formatDuration(left) : "0:00"}</p>
            </div>
            <button aria-label="הפחת 15 שניות" onClick={() => adjust(-15)} className="grid size-11 place-items-center rounded-full bg-s2"><Minus size={18} /></button>
            <button aria-label="הוסף 15 שניות" onClick={() => adjust(15)} className="grid size-11 place-items-center rounded-full bg-s2"><Plus size={18} /></button>
            <button aria-label="דלג על המנוחה" onClick={clear} className="grid size-11 place-items-center rounded-full bg-lime text-lime-ink"><SkipForward size={18} /></button>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
