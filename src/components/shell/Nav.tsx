"use client";

import clsx from "clsx";
import { BookOpen, CalendarRange, ChartLine, Dumbbell, House, Sparkles, User, Utensils } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "@/lib/store";

const MAIN = [
  { href: "/", label: "בית", icon: House },
  { href: "/nutrition", label: "תזונה", icon: Utensils },
  { href: "/workouts", label: "אימונים", icon: Dumbbell },
  { href: "/progress", label: "התקדמות", icon: ChartLine },
  { href: "/profile", label: "פרופיל", icon: User },
];
const MORE = [
  { href: "/exercises", label: "ספריית תרגילים", icon: BookOpen },
  { href: "/assistant", label: "עוזר אישי", icon: Sparkles },
  { href: "/report", label: "דוח שבועי", icon: CalendarRange },
];

function active(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
}

export function Nav() {
  const path = usePathname();
  const live = useApp((s) => s.workout_sessions.some((w) => w.status === "in_progress"));
  return (
    <>
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-e border-line/60 px-4 py-8 md:flex">
        <Link href="/" className="mb-10 px-3 text-[26px] font-bold tracking-tight">
          FIT<span className="text-lime">FLOW</span>
        </Link>
        <nav className="flex flex-col gap-1" aria-label="ניווט ראשי">
          {[...MAIN, ...MORE].map((item, i) => (
            <div key={item.href}>
              {i === MAIN.length ? <div className="my-3 border-t border-line/60" /> : null}
              <Link
                href={item.href}
                className={clsx(
                  "flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] transition",
                  active(path, item.href) ? "bg-s2 font-semibold text-fg" : "text-fg2 hover:bg-s1 hover:text-fg",
                )}
              >
                <item.icon size={19} className={active(path, item.href) ? "text-lime" : ""} />
                {item.label}
              </Link>
            </div>
          ))}
        </nav>
        {live ? (
          <Link href="/workouts/live" className="pulse-lime mt-auto flex h-12 items-center justify-center gap-2 rounded-xl bg-lime font-semibold text-lime-ink">
            <Dumbbell size={18} /> חזרה לאימון הפעיל
          </Link>
        ) : null}
      </aside>

      {/* Mobile tab bar */}
      <nav aria-label="ניווט ראשי" className="fixed inset-x-0 bottom-0 z-40 border-t border-line/60 bg-black/85 pb-safe backdrop-blur-xl md:hidden">
        {live && path !== "/workouts/live" ? (
          <Link href="/workouts/live" className="flex h-9 items-center justify-center gap-2 bg-lime text-sm font-semibold text-lime-ink">
            <Dumbbell size={15} /> אימון פעיל, חזרה
          </Link>
        ) : null}
        <ul className="mx-auto flex max-w-lg">
          {MAIN.map((item) => {
            const on = active(path, item.href);
            return (
              <li key={item.href} className="flex-1">
                <Link href={item.href} className={clsx("relative flex h-16 flex-col items-center justify-center gap-1 text-[11px]", on ? "text-fg" : "text-fg3")}>
                  {on ? <motion.span layoutId="tab-dot" className="absolute top-1.5 h-1 w-6 rounded-full bg-lime" /> : null}
                  <item.icon size={22} strokeWidth={on ? 2.2 : 1.8} />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
