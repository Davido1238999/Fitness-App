import Link from "next/link";
import { btn } from "../_ui/styles";

export default function ConsoleForbidden() {
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <p className="num text-[56px] text-crimson">403</p>
      <h1 className="mt-2 text-[20px] font-semibold">אין הרשאה לפעולה הזו.</h1>
      <p className="mt-2 text-[14px] text-a-fg2">התפקיד שלך לא כולל גישה לעמוד הזה.</p>
      <Link href="/admin" className={`${btn.secondary} mt-6`}>
        חזרה לסקירה
      </Link>
    </div>
  );
}
