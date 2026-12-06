"use client";

import { useState } from "react";
import { smallBtn } from "./styles";

export function CopyButton({ value, label = "העתקה" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={smallBtn("ghost")}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          setDone(false);
        }
      }}
      aria-label={`${label}: ${value}`}
    >
      <span aria-live="polite">{done ? "הועתק" : label}</span>
    </button>
  );
}

/** Saves text as a file in the browser (CSV exports come back from Server Actions as text). */
export function downloadText(filename: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
