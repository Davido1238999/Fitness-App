"use client";

import { useId, useRef, useState, useTransition } from "react";
import { findUsers, type PickedUser } from "../(console)/users/actions";
import { useFormCtx } from "./forms";
import { errorText, hint as hintCls, input, label as labelCls, smallBtn } from "./styles";
import { cx } from "./ui";

/*
 * Pick users by email, name or id. Posts the chosen id(s) as hidden inputs under `name`.
 * `multiple` posts repeated fields (for promotion targets).
 */
export function UserPicker({
  name,
  label,
  hint,
  multiple,
  initial = [],
  errorKey,
}: {
  name: string;
  label: string;
  hint?: string;
  multiple?: boolean;
  initial?: { id: string; email: string | null }[];
  errorKey?: string;
}) {
  const id = useId();
  const { errors } = useFormCtx();
  const err = errors[errorKey ?? name]?.[0];
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PickedUser[]>([]);
  const [status, setStatus] = useState<"idle" | "empty" | "error">("idle");
  const [picked, setPicked] = useState<{ id: string; email: string | null }[]>(initial);
  const [searching, startSearch] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function search(value: string) {
    if (timer.current) clearTimeout(timer.current);
    if (value.trim().length < 2) {
      setResults([]);
      setStatus("idle");
      return;
    }
    timer.current = setTimeout(() => {
      startSearch(async () => {
        const fd = new FormData();
        fd.set("q", value.trim());
        const r = await findUsers({}, fd).catch(() => null);
        if (!r?.ok) {
          setResults([]);
          setStatus("error");
          return;
        }
        setResults(r.data ?? []);
        setStatus((r.data ?? []).length ? "idle" : "empty");
      });
    }, 300);
  }

  function choose(u: PickedUser) {
    setPicked((p) => (multiple ? (p.some((x) => x.id === u.id) ? p : [...p, { id: u.id, email: u.email }]) : [{ id: u.id, email: u.email }]));
    setQ("");
    setResults([]);
  }

  const showList = results.length > 0;
  return (
    <div>
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      {picked.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="נבחרו">
          {picked.map((p) => (
            <li key={p.id} className="inline-flex items-center gap-1.5 rounded-full border border-a-line bg-a-raised py-1 pe-1.5 ps-3 text-[13px]">
              <span dir="ltr">{p.email ?? p.id.slice(-8)}</span>
              <button
                type="button"
                className="grid size-5 place-items-center rounded-full text-a-fg3 hover:bg-white/10 hover:text-white"
                aria-label={`הסרה: ${p.email ?? p.id}`}
                onClick={() => setPicked((x) => x.filter((y) => y.id !== p.id))}
              >
                ✕
              </button>
              <input type="hidden" name={name} value={p.id} />
            </li>
          ))}
        </ul>
      )}
      {(multiple || picked.length === 0) && (
        <div className="relative">
          <input
            id={id}
            type="search"
            value={q}
            autoComplete="off"
            placeholder="אימייל, שם או מזהה"
            role="combobox"
            aria-expanded={showList}
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-invalid={err ? true : undefined}
            aria-describedby={err ? `${id}-err` : hint ? `${id}-hint` : undefined}
            className={input}
            onChange={(e) => {
              setQ(e.target.value);
              search(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (results[0]) choose(results[0]);
              }
            }}
          />
          {searching && <span aria-hidden className="absolute end-3 top-1/2 size-3.5 -translate-y-1/2 animate-spin rounded-full border-2 border-a-fg3 border-t-transparent" />}
          <ul
            id={`${id}-list`}
            role="listbox"
            aria-label="תוצאות"
            className={cx("absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-xl border border-a-line bg-[#202026] p-1 shadow-xl", !showList && "hidden")}
          >
            {results.map((u) => (
              <li key={u.id} role="option" aria-selected={false}>
                <button type="button" onClick={() => choose(u)} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-start text-[14px] hover:bg-a-raised focus-visible:bg-a-raised">
                  <span className="min-w-0">
                    <span className="block truncate">{u.name || "ללא שם"}</span>
                    <span dir="ltr" className="block truncate text-[12.5px] text-a-fg2">
                      {u.email}
                    </span>
                  </span>
                  {u.state !== "active" && <span className="text-[12px] text-a-warn">{u.state === "blocked" ? "חסום" : "מושעה"}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p aria-live="polite" className="sr-only">
        {showList ? `${results.length} תוצאות` : status === "empty" ? "לא נמצאו משתמשים" : ""}
      </p>
      {status === "empty" && <p className={hintCls}>לא נמצאו משתמשים.</p>}
      {status === "error" && <p className={errorText}>החיפוש נכשל. אפשר לנסות שוב.</p>}
      {hint && !err && (
        <p id={`${id}-hint`} className={hintCls}>
          {hint}
        </p>
      )}
      {err && (
        <p id={`${id}-err`} className={errorText}>
          {err}
        </p>
      )}
      {multiple && picked.length > 1 && (
        <button type="button" className={cx(smallBtn("ghost"), "mt-1")} onClick={() => setPicked([])}>
          ניקוי הבחירה
        </button>
      )}
    </div>
  );
}
