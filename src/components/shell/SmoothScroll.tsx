"use client";

import "lenis/dist/lenis.css";
import { ReactLenis, useLenis } from "lenis/react";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

/*
 * Smooth page scrolling with Lenis. Off for people who ask the system for
 * reduced motion. Touch keeps native scrolling (syncTouch off), so mobile
 * momentum and drag-and-drop behave as the platform does.
 */
export function SmoothScroll({ children }: { children: ReactNode }) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setEnabled(!mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  if (!enabled) return <>{children}</>;
  return (
    <>
      <ReactLenis root options={{ autoRaf: true, lerp: 0.12, wheelMultiplier: 1, anchors: true, stopInertiaOnNavigate: true }} />
      <ScrollReset />
      {children}
    </>
  );
}

/** A new page starts at the top instead of easing there from the old position. */
function ScrollReset() {
  const lenis = useLenis();
  const path = usePathname();
  useEffect(() => {
    lenis?.scrollTo(0, { immediate: true, force: true });
  }, [path, lenis]);
  return null;
}

/** Pause page scrolling while a modal is open; nested modals share one count. */
let locks = 0;
export function usePauseSmoothScroll(active: boolean) {
  const lenis = useLenis();
  useEffect(() => {
    if (!active || !lenis) return;
    locks++;
    lenis.stop();
    return () => {
      locks = Math.max(0, locks - 1);
      if (!locks) lenis.start();
    };
  }, [active, lenis]);
}
