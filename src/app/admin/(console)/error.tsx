"use client";

import { btn } from "../_ui/styles";

export default function ConsoleError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto mt-16 max-w-md text-center">
      <h1 className="text-[20px] font-semibold">משהו השתבש בטעינת העמוד.</h1>
      <p className="mt-2 text-[14px] text-a-fg2">ייתכן שהשרת לא זמין כרגע. הנתונים לא השתנו.</p>
      <button type="button" onClick={reset} className={`${btn.secondary} mt-6`}>
        לנסות שוב
      </button>
    </div>
  );
}
