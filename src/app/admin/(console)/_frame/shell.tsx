"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Permission, Role } from "@/lib/admin/permissions";
import { signOut } from "../../(auth)/login/actions";
import { cx } from "../../_ui/ui";

type NavItem = { href: string; label: string; perm: Permission; icon: ReactNode };

const I = (d: string) => (
  <svg viewBox="0 0 24 24" className="size-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);

const NAV: NavItem[] = [
  { href: "/admin", label: "סקירה", perm: "users.view", icon: I("M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-4H4zM14 7h6V4h-6z") },
  { href: "/admin/users", label: "משתמשים", perm: "users.view", icon: I("M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM21 19v-1a4 4 0 0 0-3-3.87M16 4.13a3 3 0 0 1 0 5.75") },
  { href: "/admin/subscriptions", label: "מנויים", perm: "users.view", icon: I("M3 7h18v10H3zM3 11h18M7 15h3") },
  { href: "/admin/promotions", label: "מבצעים", perm: "promotions.view", icon: I("M4 10v4a1 1 0 0 0 1 1h2l5 4V5L7 9H5a1 1 0 0 0-1 1zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12") },
  { href: "/admin/offer-codes", label: "קודי הטבה", perm: "codes.view", icon: I("M4 8a2 2 0 0 0 0 4v4h16v-4a2 2 0 0 1 0-4V4H4zM10 4v16") },
  { href: "/admin/promo-offers", label: "הצעות מנוי", perm: "promo_offers.view", icon: I("M20 12l-8 8-9-9V3h8zM7.5 7.5h.01") },
  { href: "/admin/audit", label: "יומן פעולות", perm: "audit.view_user", icon: I("M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01") },
  { href: "/admin/admins", label: "מנהלים", perm: "admins.manage", icon: I("M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z") },
  { href: "/admin/settings", label: "הגדרות", perm: "settings.view", icon: I("M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z") },
];

function isActive(path: string, href: string) {
  return href === "/admin" ? path === "/admin" : path === href || path.startsWith(href + "/");
}

function Brand() {
  return (
    <Link href="/admin" className="flex items-center gap-2 rounded-lg">
      <span className="num text-[26px] tracking-wide text-white">FITFLOW</span>
      <span className="rounded-full border border-crimson/40 bg-crimson/10 px-2 py-0.5 text-[11.5px] font-medium text-crimson-soft">ניהול</span>
    </Link>
  );
}

function NavList({ items, path, onNavigate }: { items: NavItem[]; path: string; onNavigate?: () => void }) {
  return (
    <ul className="space-y-1">
      {items.map((it) => {
        const active = isActive(path, it.href);
        return (
          <li key={it.href}>
            <Link
              href={it.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cx(
                "relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14.5px] transition-colors",
                active ? "bg-crimson/14 font-semibold text-white" : "text-a-fg2 hover:bg-a-raised hover:text-white",
              )}
            >
              {active && <span aria-hidden className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-crimson" />}
              <span className={active ? "text-crimson-soft" : undefined}>{it.icon}</span>
              {it.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Account({ admin }: { admin: { name: string; email: string; roleLabel: string } }) {
  return (
    <div className="rounded-2xl border border-a-line bg-a-card p-3">
      <div className="flex items-center gap-3">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-crimson-deep text-[14px] font-semibold">
          {admin.name.trim().slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[14px] font-medium">{admin.name}</p>
          <p className="truncate text-[12px] text-a-fg3" dir="ltr">
            {admin.email}
          </p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <span className="rounded-full border border-a-line bg-a-raised px-2.5 py-0.5 text-[12px] text-a-fg2">{admin.roleLabel}</span>
        <form action={signOut}>
          <button type="submit" className="rounded-lg px-2 py-1 text-[13px] text-a-fg2 hover:bg-a-raised hover:text-white">
            יציאה
          </button>
        </form>
      </div>
    </div>
  );
}

export function Shell({
  admin,
  perms,
  demo,
  children,
}: {
  admin: { name: string; email: string; roleLabel: string; role: Role };
  perms: Permission[];
  demo: boolean;
  children: ReactNode;
}) {
  const path = usePathname();
  const items = NAV.filter((n) => perms.includes(n.perm));
  const [open, setOpen] = useState(false);
  const sheet = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = sheet.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <div className="min-[900px]:grid min-[900px]:grid-cols-[248px_minmax(0,1fr)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-crimson focus:px-3 focus:py-2">
        דילוג לתוכן
      </a>

      <aside className="sticky top-0 hidden h-dvh flex-col border-e border-a-line bg-[#0e0e11] px-4 py-5 min-[900px]:flex">
        <div className="mb-7 px-2">
          <Brand />
        </div>
        <nav aria-label="ניווט ראשי" className="flex-1 overflow-y-auto">
          <NavList items={items} path={path} />
        </nav>
        <Account admin={admin} />
      </aside>

      <dialog
        ref={sheet}
        aria-label="תפריט"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(false);
        }}
        className="ms-0 me-auto mt-0 h-dvh max-h-dvh w-[290px] max-w-[85vw] border-e border-a-line bg-[#0e0e11] p-0 min-[900px]:hidden"
      >
        {open && (
          <div className="flex h-full flex-col px-4 py-5">
            <div className="mb-6 flex items-center justify-between px-2">
              <Brand />
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-2 text-a-fg2 hover:bg-a-raised hover:text-white" aria-label="סגירת התפריט">
                ✕
              </button>
            </div>
            <nav aria-label="ניווט ראשי" className="flex-1 overflow-y-auto">
              <NavList items={items} path={path} onNavigate={() => setOpen(false)} />
            </nav>
            <Account admin={admin} />
          </div>
        )}
      </dialog>

      <div className="min-w-0">
        {demo && (
          <div role="note" className="bg-crimson-deep px-4 py-2 text-center text-[13px] font-medium text-white">
            מצב הדגמה: הנתונים מדומים ושינויים לא נשמרים
          </div>
        )}
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-a-line bg-a-bg/85 px-4 py-3 backdrop-blur-md sm:px-8">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="grid size-10 shrink-0 place-items-center rounded-xl border border-a-line bg-a-raised text-white min-[900px]:hidden"
            aria-label="פתיחת התפריט"
            aria-haspopup="dialog"
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
            </svg>
          </button>
          <form action="/admin/users" method="get" role="search" className="relative flex-1 sm:max-w-md">
            <label htmlFor="global-search" className="sr-only">
              חיפוש משתמשים
            </label>
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-a-fg3" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
            </svg>
            <input
              id="global-search"
              name="q"
              type="search"
              placeholder="חיפוש לפי אימייל, שם או מזהה"
              className="w-full rounded-xl border border-a-line bg-a-card py-2.5 pe-3 ps-9 text-[14px] text-white outline-none placeholder:text-a-fg3 focus-visible:border-crimson focus-visible:ring-2 focus-visible:ring-crimson/35"
            />
          </form>
          <div className="ms-auto hidden items-center gap-2 text-[13px] text-a-fg2 sm:flex min-[900px]:hidden">
            <span className="rounded-full border border-a-line bg-a-raised px-2.5 py-0.5">{admin.roleLabel}</span>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1280px] px-4 pb-24 pt-6 outline-none sm:px-8 sm:pt-8">
          {children}
        </main>
      </div>
    </div>
  );
}
