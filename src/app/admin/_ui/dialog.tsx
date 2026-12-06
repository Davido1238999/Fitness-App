"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ActionForm, Actions, SubmitButton } from "./forms";
import { btn, smallBtn, type BtnVariant } from "./styles";
import type { ActionState, FormAction } from "./types";
import { cx } from "./ui";

/*
 * Modal built on the native <dialog> element: focus moves in and is trapped, Escape and
 * the backdrop close it, and focus returns to the trigger on close.
 */

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={cx(
        "m-auto max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] overflow-y-auto rounded-[22px] border border-a-line bg-a-card p-0 shadow-2xl shadow-black",
        wide ? "max-w-[720px]" : "max-w-[540px]",
      )}
    >
      {open && (
        <div className="p-5 sm:p-7">
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <h2 id={titleId} className="text-[19px] font-semibold leading-snug">
                {title}
              </h2>
              {description && <div className="mt-2 text-[14px] leading-6 text-a-fg2">{description}</div>}
            </div>
            <button type="button" onClick={onClose} className="-m-1.5 rounded-lg p-1.5 text-a-fg3 hover:bg-a-raised hover:text-white" aria-label="סגירה">
              <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/**
 * A button that opens a dialog with a form posting to a Server Action.
 * Closes and shows a toast on success unless `keepOpen` (then children can render the result).
 */
export function ActionDialog<R = unknown>({
  trigger,
  triggerVariant = "secondary",
  triggerSmall,
  triggerClassName,
  title,
  description,
  action,
  submitLabel,
  submitVariant = "primary",
  hidden,
  children,
  onDone,
  keepOpen,
  wide,
  disabled,
  submitDisabled,
  toastOnSuccess = true,
  successMessage,
}: {
  trigger: ReactNode;
  triggerVariant?: BtnVariant;
  triggerSmall?: boolean;
  triggerClassName?: string;
  title: ReactNode;
  description?: ReactNode;
  action: FormAction<R>;
  submitLabel: ReactNode;
  submitVariant?: BtnVariant;
  hidden?: Record<string, string | number | boolean | null | undefined>;
  children?: ReactNode | ((state: ActionState<R>, pending: boolean) => ReactNode);
  onDone?: (s: ActionState<R>) => void;
  keepOpen?: boolean;
  wide?: boolean;
  disabled?: boolean;
  /** Keeps the submit button off until the form is ready (e.g. a typed confirmation matches). */
  submitDisabled?: boolean;
  toastOnSuccess?: boolean;
  successMessage?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={cx(triggerSmall ? smallBtn(triggerVariant) : btn[triggerVariant], triggerClassName)}
      >
        {trigger}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={title} description={description} wide={wide}>
        <ActionForm<R>
          action={action}
          toastOnSuccess={toastOnSuccess && !keepOpen}
          successMessage={successMessage}
          onDone={(s) => {
            onDone?.(s);
            if (s.ok && !keepOpen) setOpen(false);
          }}
        >
          {(state, pending) => (
            <>
              {hidden &&
                Object.entries(hidden).map(([k, v]) =>
                  v === null || v === undefined ? null : <input key={k} type="hidden" name={k} value={String(v)} />,
                )}
              <div className="space-y-4">{typeof children === "function" ? children(state, pending) : children}</div>
              <Actions>
                <button type="button" className={btn.ghost} onClick={() => setOpen(false)}>
                  {keepOpen && state.ok ? "סגירה" : "ביטול"}
                </button>
                {!(keepOpen && state.ok) && <SubmitButton variant={submitVariant} disabled={submitDisabled}>{submitLabel}</SubmitButton>}
              </Actions>
            </>
          )}
        </ActionForm>
      </Modal>
    </>
  );
}

/** One-click action without fields, still confirmed in a dialog (e.g. archive, toggle). */
export function ConfirmButton<R = unknown>(props: Omit<Parameters<typeof ActionDialog<R>>[0], "children"> & { body?: ReactNode }) {
  const { body, ...rest } = props;
  return <ActionDialog<R> {...rest}>{body ? <div className="text-[14px] leading-6 text-a-fg2">{body}</div> : null}</ActionDialog>;
}
