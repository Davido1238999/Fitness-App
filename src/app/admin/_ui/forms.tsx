"use client";

import {
  createContext,
  startTransition,
  useActionState,
  useContext,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { isoToLocal, localToIso } from "./time";
import { btn, errorText, smallBtn, hint as hintCls, input, label as labelCls, type BtnVariant } from "./styles";
import { useToast } from "./toast";
import { DEMO_NOTE, GENERIC_ERROR, type ActionState, type FormAction } from "./types";
import { cx } from "./ui";

/*
 * Forms that post to admin Server Actions. The form is submitted from onSubmit (not the
 * `action` prop) so React does not clear what the admin typed when validation fails.
 * Field errors from the server appear under each field and in a summary (role="alert").
 */

type FormCtxValue = { pending: boolean; errors: Record<string, string[]> };
const FormCtx = createContext<FormCtxValue>({ pending: false, errors: {} });
export const useFormCtx = () => useContext(FormCtx);

function isFrameworkSignal(e: unknown) {
  return typeof e === "object" && e !== null && "digest" in e;
}

export function ActionForm<R = unknown>({
  action,
  children,
  onDone,
  className,
  resetOnSuccess,
  toastOnSuccess = true,
  successMessage,
  id,
  beforeSubmit,
  errorsAs = "inline",
  "aria-label": ariaLabel,
}: {
  action: FormAction<R>;
  children: ReactNode | ((state: ActionState<R>, pending: boolean) => ReactNode);
  onDone?: (state: ActionState<R>) => void;
  className?: string;
  resetOnSuccess?: boolean;
  toastOnSuccess?: boolean;
  successMessage?: string;
  id?: string;
  /** Last chance to adjust the posted fields (e.g. compute a time at submit). */
  beforeSubmit?: (fd: FormData) => void;
  /** "toast" for compact inline buttons: failures appear as a toast instead of under the form. */
  errorsAs?: "inline" | "toast";
  "aria-label"?: string;
}) {
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState<ActionState<R>, FormData>(async (prev, fd) => {
    let r: ActionState<R>;
    try {
      r = (await action(prev, fd)) ?? { ok: false, message: GENERIC_ERROR };
    } catch (e) {
      if (isFrameworkSignal(e)) throw e;
      r = { ok: false, code: "network", message: "אין חיבור לשרת. הפעולה לא בוצעה." };
    }
    if (r.ok) {
      if (resetOnSuccess) formRef.current?.reset();
      if (toastOnSuccess && (successMessage ?? r.message)) toast(successMessage ?? r.message ?? "נשמר.", "ok", r.demo ? DEMO_NOTE : undefined);
    } else if (errorsAs === "toast") {
      toast(r.message ?? GENERIC_ERROR, "error");
    }
    onDone?.(r);
    return r;
  }, {});

  return (
    <FormCtx value={{ pending, errors: state.ok ? {} : (state.fieldErrors ?? {}) }}>
      <form
        id={id}
        ref={formRef}
        aria-label={ariaLabel}
        aria-busy={pending || undefined}
        noValidate={false}
        className={className}
        onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
          startTransition(() => {
            beforeSubmit?.(fd);
            formAction(fd);
          });
        }}
      >
        {typeof children === "function" ? children(state, pending) : children}
        {errorsAs === "inline" && (!toastOnSuccess || !state.ok) ? <FormMessage state={state} /> : null}
      </form>
    </FormCtx>
  );
}

export function FormMessage({ state }: { state: ActionState }) {
  if (!state.message) return null;
  if (state.ok)
    return (
      <p role="status" className="mt-3 text-[13px] text-[#5fdc7f]">
        {state.message}
      </p>
    );
  const details = state.fieldErrors ? Array.from(new Set(Object.values(state.fieldErrors).flat())) : [];
  return (
    <div role="alert" className="mt-4 rounded-xl border border-crimson/40 bg-crimson-deep/25 px-3.5 py-2.5 text-[13.5px]">
      <p className="font-medium text-white">{state.message}</p>
      {details.length > 0 && (
        <ul className="mt-1 list-disc ps-5 text-crimson-soft">
          {details.slice(0, 6).map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function SubmitButton({
  children,
  pendingLabel = "רגע…",
  variant = "primary",
  className,
  name,
  value,
  disabled,
  small,
}: {
  children: ReactNode;
  small?: boolean;
  pendingLabel?: string;
  variant?: BtnVariant;
  className?: string;
  name?: string;
  value?: string;
  disabled?: boolean;
}) {
  const { pending } = useFormCtx();
  return (
    <button type="submit" name={name} value={value} disabled={pending || disabled} aria-disabled={pending || disabled} className={cx(small ? smallBtn(variant) : btn[variant], className)}>
      {pending ? (
        <>
          <span aria-hidden className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </button>
  );
}

function useFieldA11y(name: string, hint?: ReactNode, errorKey?: string) {
  const id = useId();
  const { errors } = useFormCtx();
  const err = errors[errorKey ?? name]?.[0];
  const describedBy = [hint ? `${id}-hint` : null, err ? `${id}-err` : null].filter(Boolean).join(" ") || undefined;
  return { id, err, describedBy };
}

function FieldShell({ id, label, hint, err, children, className, optional }: { id: string; label: ReactNode; hint?: ReactNode; err?: string; children: ReactNode; className?: string; optional?: boolean }) {
  return (
    <div className={className}>
      <label htmlFor={id} className={labelCls}>
        {label}
        {optional && <span className="ms-1 text-a-fg3">(לא חובה)</span>}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className={hintCls}>
          {hint}
        </p>
      )}
      {err && (
        <p id={`${id}-err`} className={errorText}>
          {err}
        </p>
      )}
    </div>
  );
}

type Common = { name: string; label: ReactNode; hint?: ReactNode; errorKey?: string; className?: string; optional?: boolean; ltr?: boolean };

export function Field({ name, label, hint, errorKey, className, optional, ltr, ...rest }: Common & Omit<InputHTMLAttributes<HTMLInputElement>, "name">) {
  const { id, err, describedBy } = useFieldA11y(name, hint, errorKey);
  return (
    <FieldShell id={id} label={label} hint={hint} err={err} className={className} optional={optional}>
      <input id={id} name={name} aria-invalid={err ? true : undefined} aria-describedby={describedBy} dir={ltr ? "ltr" : undefined} className={cx(input, ltr && "text-left")} {...rest} />
    </FieldShell>
  );
}

export function TextArea({ name, label, hint, errorKey, className, optional, ...rest }: Common & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "name">) {
  const { id, err, describedBy } = useFieldA11y(name, hint, errorKey);
  return (
    <FieldShell id={id} label={label} hint={hint} err={err} className={className} optional={optional}>
      <textarea id={id} name={name} rows={3} aria-invalid={err ? true : undefined} aria-describedby={describedBy} className={cx(input, "min-h-20 resize-y leading-6")} {...rest} />
    </FieldShell>
  );
}

export function Select({
  name,
  label,
  hint,
  errorKey,
  className,
  optional,
  options,
  ...rest
}: Common & Omit<SelectHTMLAttributes<HTMLSelectElement>, "name"> & { options: { value: string; label: string; disabled?: boolean }[] }) {
  const { id, err, describedBy } = useFieldA11y(name, hint, errorKey);
  return (
    <FieldShell id={id} label={label} hint={hint} err={err} className={className} optional={optional}>
      <select id={id} name={name} aria-invalid={err ? true : undefined} aria-describedby={describedBy} className={input} {...rest}>
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}

export function Check({ name, label, hint, defaultChecked, checked, onChange, value, disabled }: { name: string; label: ReactNode; hint?: ReactNode; defaultChecked?: boolean; checked?: boolean; onChange?: (v: boolean) => void; value?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        type="checkbox"
        name={name}
        value={value ?? "on"}
        defaultChecked={defaultChecked}
        checked={checked}
        disabled={disabled}
        onChange={onChange ? (e) => onChange(e.target.checked) : undefined}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="mt-0.5 size-[18px] shrink-0 rounded"
      />
      <div>
        <label htmlFor={id} className="text-[14px]">
          {label}
        </label>
        {hint && (
          <p id={`${id}-hint`} className="mt-0.5 text-[12.5px] text-a-fg3">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}

/** Date + time in Israel time. Posts an ISO instant under `name`. */
export function DateTimeField({
  name,
  label,
  hint,
  defaultIso,
  optional,
  className,
  dateOnly,
  onChangeIso,
}: {
  name: string;
  label: ReactNode;
  hint?: ReactNode;
  defaultIso?: string | null;
  optional?: boolean;
  className?: string;
  dateOnly?: boolean;
  onChangeIso?: (iso: string) => void;
}) {
  const { id, err, describedBy } = useFieldA11y(name, hint);
  const [local, setLocal] = useState(() => (dateOnly ? isoToLocal(defaultIso).slice(0, 10) : isoToLocal(defaultIso)));
  const iso = localToIso(local);
  return (
    <FieldShell id={id} label={label} hint={hint ?? "שעון ישראל"} err={err} className={className} optional={optional}>
      <input
        id={id}
        type={dateOnly ? "date" : "datetime-local"}
        value={local}
        onChange={(e) => {
          setLocal(e.target.value);
          onChangeIso?.(localToIso(e.target.value));
        }}
        aria-invalid={err ? true : undefined}
        aria-describedby={describedBy ?? `${id}-hint`}
        dir="ltr"
        className={cx(input, "text-left [color-scheme:dark]")}
      />
      <input type="hidden" name={name} value={iso} />
    </FieldShell>
  );
}

export function Actions({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("mt-6 flex flex-wrap items-center justify-end gap-2", className)}>{children}</div>;
}

/** A single button that posts hidden fields to an action (sync, retry, toggle). Errors become toasts. */
export function InlineAction<R = unknown>({
  action,
  hidden,
  children,
  pendingLabel,
  variant = "secondary",
  small = true,
  successMessage,
  onDone,
  className,
}: {
  action: FormAction<R>;
  hidden: Record<string, string | number | boolean | null | undefined>;
  children: ReactNode;
  pendingLabel?: string;
  variant?: BtnVariant;
  small?: boolean;
  successMessage?: string;
  onDone?: (s: ActionState<R>) => void;
  className?: string;
}) {
  return (
    <ActionForm<R> action={action} errorsAs="toast" successMessage={successMessage} onDone={onDone} className={cx("inline-flex", className)}>
      {Object.entries(hidden).map(([k, v]) => (v === null || v === undefined ? null : <input key={k} type="hidden" name={k} value={String(v)} />))}
      <SubmitButton variant={variant} pendingLabel={pendingLabel} small={small}>
        {children}
      </SubmitButton>
    </ActionForm>
  );
}
