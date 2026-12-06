import Link from "next/link";
import type { ReactNode } from "react";
import { ACCOUNT_STATE_LABELS, formatDate, PRODUCT_LABELS } from "@/lib/admin/format";
import type { AccountState } from "@/lib/admin/repo/types";
import { btn, card, smallBtn } from "./styles";

/* Presentational building blocks for the admin console. No hooks: usable from server and client. */

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function PageHeader({ title, description, actions, back }: { title: string; description?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back && (
          <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-[13px] text-a-fg2 hover:text-white">
            <span aria-hidden>→</span> {back.label}
          </Link>
        )}
        <h1 className="text-[26px] font-semibold leading-tight tracking-tight sm:text-[30px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-[14px] leading-6 text-a-fg2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Card({
  title,
  description,
  actions,
  children,
  className,
  id,
  tone,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
  id?: string;
  tone?: "danger";
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section
      id={id}
      aria-labelledby={title ? headingId : undefined}
      className={cx(card, tone === "danger" && "border-crimson-deep/80 bg-[#1a0f11]", className)}
    >
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h2 id={headingId} className="text-[16px] font-semibold">
                {title}
              </h2>
            )}
            {description && <p className="mt-1 text-[13px] leading-5 text-a-fg2">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

const TONES = {
  neutral: "bg-a-raised text-a-fg2 border-a-line",
  ok: "bg-a-ok/10 text-[#5fdc7f] border-a-ok/25",
  warn: "bg-a-warn/10 text-a-warn border-a-warn/25",
  danger: "bg-crimson/12 text-crimson-soft border-crimson/35",
  solid: "bg-crimson text-white border-crimson",
  info: "bg-white/8 text-white border-white/15",
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[12px] font-medium", TONES[tone], className)}>
      {children}
    </span>
  );
}

export function AccountBadge({ state, until }: { state: AccountState; until?: string | null }) {
  if (state === "suspended") return <Badge tone="warn">{until ? `מושעה עד ${formatDate(until)}` : "מושעה"}</Badge>;
  if (state === "blocked") return <Badge tone="danger">חסום</Badge>;
  return <Badge tone="ok">{ACCOUNT_STATE_LABELS.active}</Badge>;
}

export function SubBadge({ isPro, inTrial, billingIssue, productId }: { isPro: boolean; inTrial?: boolean; billingIssue?: boolean; productId?: string | null }) {
  if (billingIssue) return <Badge tone="warn">בעיית חיוב</Badge>;
  if (isPro && inTrial) return <Badge tone="info">תקופת ניסיון</Badge>;
  if (isPro) return <Badge tone="info">{(productId && PRODUCT_LABELS[productId]) || "Pro"}</Badge>;
  return <Badge>ללא מנוי</Badge>;
}

export function Ltr({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span dir="ltr" className={cx("[unicode-bidi:isolate]", className)}>
      {children}
    </span>
  );
}

export function ShortId({ id }: { id: string | null | undefined }) {
  if (!id) return <span className="text-a-fg3">—</span>;
  return (
    <Ltr className="font-mono text-[12.5px] text-a-fg2" >
      <span title={id}>{id.slice(-8)}</span>
    </Ltr>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-a-line px-6 py-12 text-center">
      <span aria-hidden className="mb-3 grid size-10 place-items-center rounded-full bg-a-raised text-a-fg3">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M4 7h16M4 12h10M4 17h6" strokeLinecap="round" />
        </svg>
      </span>
      <p className="text-[15px] font-medium">{title}</p>
      {children && <div className="mt-1 max-w-md text-[13.5px] leading-6 text-a-fg2">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function DescList({ items, className }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={cx("grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2", className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="min-w-0">
          <dt className="text-[12.5px] text-a-fg3">{k}</dt>
          <dd className="mt-0.5 break-words text-[14.5px]">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function KpiCard({ label, value, sub, note, href }: { label: string; value: ReactNode; sub?: ReactNode; note?: string; href?: string }) {
  const body = (
    <>
      <p className="text-[13px] text-a-fg2">{label}</p>
      <p className="num mt-3 text-[44px] text-white">{value}</p>
      {sub && <p className="mt-2 text-[13px] text-a-fg2">{sub}</p>}
      {note && <p className="mt-2 text-[11.5px] leading-4 text-a-fg3">{note}</p>}
    </>
  );
  const cls = cx(card, "flex flex-col", href && "transition-colors hover:border-[#3a3a44]");
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function Callout({ tone = "neutral", title, children, action }: { tone?: "neutral" | "warn" | "danger"; title?: ReactNode; children?: ReactNode; action?: ReactNode }) {
  const t =
    tone === "danger"
      ? "border-crimson/40 bg-crimson-deep/20"
      : tone === "warn"
        ? "border-a-warn/30 bg-a-warn/[0.07]"
        : "border-a-line bg-a-raised/60";
  return (
    <div role={tone === "neutral" ? undefined : "status"} className={cx("flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3", t)}>
      <div className="min-w-0 text-[13.5px] leading-6">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-a-fg2">{children}</div>}
      </div>
      {action}
    </div>
  );
}

export function Pagination({ prevHref, nextHref, label = "דפדוף" }: { prevHref?: string | null; nextHref?: string | null; label?: string }) {
  if (!prevHref && !nextHref) return null;
  return (
    <nav aria-label={label} className="mt-4 flex items-center justify-between gap-3">
      {prevHref ? (
        <Link href={prevHref} className={smallBtn("secondary")} rel="prev">
          <span aria-hidden>→</span> הקודם
        </Link>
      ) : (
        <span />
      )}
      {nextHref ? (
        <Link href={nextHref} className={smallBtn("secondary")} rel="next">
          הבא <span aria-hidden>←</span>
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

export function Chips({ label, items }: { label: string; items: { label: string; href: string; active: boolean }[] }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="me-1 text-[12.5px] text-a-fg3">{label}</span>
      {items.map((it) => (
        <Link
          key={it.label}
          href={it.href}
          aria-current={it.active ? "true" : undefined}
          className={cx(
            "rounded-full border px-3 py-1 text-[13px] transition-colors",
            it.active ? "border-crimson bg-crimson/15 text-white" : "border-a-line bg-a-raised text-a-fg2 hover:text-white",
          )}
        >
          {it.label}
        </Link>
      ))}
    </div>
  );
}

export function Segmented({ label, items }: { label: string; items: { label: string; href: string; active: boolean }[] }) {
  return (
    <nav aria-label={label} className="inline-flex rounded-xl border border-a-line bg-a-raised p-1">
      {items.map((it) => (
        <Link
          key={it.label}
          href={it.href}
          aria-current={it.active ? "page" : undefined}
          className={cx("rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors", it.active ? "bg-crimson text-white" : "text-a-fg2 hover:text-white")}
        >
          {it.label}
        </Link>
      ))}
    </nav>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse rounded-xl bg-a-raised", className)} />;
}

export function PageSkeleton({ title }: { title?: string }) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">טוען{title ? ` ${title}` : ""}…</span>
      {title ? <h1 className="mb-6 text-[26px] font-semibold sm:text-[30px]">{title}</h1> : <Skeleton className="mb-6 h-9 w-56" />}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-36 rounded-[20px]" />
        ))}
      </div>
      <Skeleton className="mt-4 h-72 rounded-[20px]" />
    </div>
  );
}

export function LinkButton({ href, children, variant = "secondary", small }: { href: string; children: ReactNode; variant?: keyof typeof btn; small?: boolean }) {
  return (
    <Link href={href} className={small ? smallBtn(variant) : btn[variant]}>
      {children}
    </Link>
  );
}

/** A table that scrolls sideways on narrow screens. */
export function TableWrap({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="-mx-5 overflow-x-auto sm:-mx-6" role="region" aria-label={label} tabIndex={0}>
      <table className="w-full min-w-[640px] border-collapse text-start">{children}</table>
    </div>
  );
}
