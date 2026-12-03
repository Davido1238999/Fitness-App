"use client";

import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { useEffect, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { usePauseSmoothScroll } from "./shell/SmoothScroll";

// ───────────── Buttons

type BtnVariant = "primary" | "secondary" | "ghost" | "danger";
export function Button({
  variant = "secondary",
  size = "md",
  className,
  children,
  loading,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md" | "lg"; loading?: boolean }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={clsx(
        "inline-flex select-none items-center justify-center gap-2 rounded-[var(--radius-ctl)] font-medium transition-[transform,background-color,opacity] duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40",
        size === "sm" && "h-9 px-3 text-sm",
        size === "md" && "h-11 px-4 text-[15px]",
        size === "lg" && "h-14 px-6 text-base",
        variant === "primary" && "bg-lime text-lime-ink hover:bg-[#d4fa62]",
        variant === "secondary" && "bg-s2 text-fg hover:bg-s3",
        variant === "ghost" && "text-fg2 hover:bg-s2 hover:text-fg",
        variant === "danger" && "bg-danger/15 text-danger hover:bg-danger/25",
        className,
      )}
    >
      {loading ? <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={clsx("grid size-10 place-items-center rounded-full text-fg2 transition hover:bg-s2 hover:text-fg active:scale-95 disabled:opacity-40", className)}
    >
      {children}
    </button>
  );
}

// ───────────── Surfaces

export function Card({ className, children, as: As = "section" }: { className?: string; children: ReactNode; as?: "section" | "div" | "article" | "li" }) {
  return <As className={clsx("rounded-[var(--radius-card)] bg-s1 p-4", className)}>{children}</As>;
}

export function SectionTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={clsx("mb-3 flex items-end justify-between gap-3", className)}>
      <h2 className="text-[17px] font-semibold tracking-tight">{children}</h2>
      {action}
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-5 flex items-start justify-between gap-4 pt-2">
      <div>
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-fg2">{subtitle}</p> : null}
      </div>
      {action}
    </header>
  );
}

export function EmptyState({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-[var(--radius-card)] border border-dashed border-line px-6 py-10 text-center">
      {icon ? <div className="mb-3 text-fg3">{icon}</div> : null}
      <p className="font-semibold">{title}</p>
      {text ? <p className="mt-1 max-w-sm text-sm text-fg2">{text}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("animate-pulse rounded-[var(--radius-card)] bg-s1", className)} />;
}

export function Chip({ active, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      aria-pressed={active}
      className={clsx(
        "h-8 shrink-0 rounded-full px-3 text-[13px] font-medium transition",
        active ? "bg-fg text-bg" : "bg-s2 text-fg2 hover:text-fg",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; className?: string }) {
  return (
    <div role="tablist" className={clsx("flex rounded-[14px] bg-s2 p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx("relative h-9 flex-1 rounded-[10px] text-sm font-medium transition", value === o.value ? "text-fg" : "text-fg3 hover:text-fg2")}
        >
          {value === o.value ? <motion.span layoutId={`seg-${options.map((x) => x.value).join()}`} className="absolute inset-0 rounded-[10px] bg-s3" transition={{ type: "spring", stiffness: 500, damping: 40 }} /> : null}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Badge({ tone = "neutral", children, className }: { tone?: "neutral" | "lime" | "warn" | "danger"; children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
        tone === "neutral" && "bg-s3 text-fg2",
        tone === "lime" && "bg-lime/15 text-lime",
        tone === "warn" && "bg-carbs/15 text-carbs",
        tone === "danger" && "bg-danger/15 text-danger",
        className,
      )}
    >
      {children}
    </span>
  );
}

// ───────────── Form fields

export function Field({ label, hint, className, suffix, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; suffix?: string }) {
  const id = useId();
  return (
    <label htmlFor={id} className={clsx("block", className)}>
      <span className="mb-1.5 block text-[13px] text-fg2">{label}</span>
      <span className="flex h-11 items-center rounded-[var(--radius-ctl)] bg-s2 px-3 ring-lime/60 focus-within:ring-2">
        <input id={id} {...rest} className="h-full w-full min-w-0 bg-transparent text-base md:text-[15px] outline-none placeholder:text-fg3" />
        {suffix ? <span className="ms-2 shrink-0 text-sm text-fg3">{suffix}</span> : null}
      </span>
      {hint ? <span className="mt-1 block text-xs text-fg3">{hint}</span> : null}
    </label>
  );
}

export function TextArea({ label, className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  const id = useId();
  return (
    <label htmlFor={id} className={clsx("block", className)}>
      <span className="mb-1.5 block text-[13px] text-fg2">{label}</span>
      <textarea id={id} {...rest} className="min-h-28 w-full rounded-[var(--radius-ctl)] bg-s2 p-3 text-base leading-relaxed md:text-[15px] outline-none ring-lime/60 placeholder:text-fg3 focus:ring-2" />
    </label>
  );
}

export function Select({ label, className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  const id = useId();
  return (
    <label htmlFor={id} className={clsx("block", className)}>
      <span className="mb-1.5 block text-[13px] text-fg2">{label}</span>
      <select id={id} {...rest} className="h-11 w-full rounded-[var(--radius-ctl)] bg-s2 px-3 text-base outline-none ring-lime/60 focus:ring-2 md:text-[15px]">
        {children}
      </select>
    </label>
  );
}

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-4 py-2.5 text-start">
      <span>
        <span className="block text-[15px]">{label}</span>
        {description ? <span className="block text-xs text-fg3">{description}</span> : null}
      </span>
      <span className={clsx("relative h-7 w-12 shrink-0 rounded-full transition", checked ? "bg-lime" : "bg-s3")}>
        <span className={clsx("absolute top-1 size-5 rounded-full bg-white shadow transition-all", checked ? "start-6 bg-lime-ink" : "start-1")} />
      </span>
    </button>
  );
}

// ───────────── Sheet (bottom sheet on mobile, centered dialog on desktop)

export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  usePauseSmoothScroll(open);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center" data-lenis-prevent role="dialog" aria-modal="true" aria-label={title}>
          <motion.div className="absolute inset-0 bg-black/70 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            className={clsx(
              "relative flex max-h-[92dvh] w-full flex-col rounded-t-[var(--radius-sheet)] bg-s1 md:rounded-[var(--radius-sheet)]",
              wide ? "md:max-w-2xl" : "md:max-w-lg",
            )}
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 38 }}
          >
            <div className="flex items-center justify-between px-5 pb-2 pt-4">
              <h2 className="text-lg font-semibold">{title}</h2>
              <IconButton label="סגור" onClick={onClose}>
                <X size={20} />
              </IconButton>
            </div>
            <div className="overflow-y-auto px-5 pb-[max(20px,env(safe-area-inset-bottom))]">{children}</div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}

// ───────────── Data display

export function Ring({ value, max, size = 120, stroke = 10, color = "var(--color-lime)", children, track = "var(--color-s3)" }: { value: number; max: number; size?: number; stroke?: number; color?: string; children?: ReactNode; track?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - pct) }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

export function MacroBar({ label, value, target, color, unit = "ג׳" }: { label: string; value: number; target: number | null; color: string; unit?: string }) {
  const pct = target ? Math.min(1, value / target) : 0;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-[13px]">
        <span className="text-fg2">{label}</span>
        <span>
          <span className="font-semibold tabular-nums">{Math.round(value)}</span>
          <span className="text-fg3">{target ? ` / ${Math.round(target)}` : ""} {unit}</span>
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-s3">
        <motion.div className="h-full rounded-full" style={{ background: color }} initial={{ width: 0 }} animate={{ width: `${pct * 100}%` }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
      </div>
    </div>
  );
}

export function Stat({ label, value, unit, className }: { label: string; value: ReactNode; unit?: string; className?: string }) {
  return (
    <div className={className}>
      <div className="text-xs text-fg3">{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="num text-[34px]">{value}</span>
        {unit ? <span className="text-xs text-fg2">{unit}</span> : null}
      </div>
    </div>
  );
}
