import Link from "next/link";
import { btn } from "../_ui/styles";

export default function ConsoleNotFound() {
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <p className="num text-[56px] text-a-fg3">404</p>
      <h1 className="mt-2 text-[20px] font-semibold">הפריט לא נמצא.</h1>
      <p className="mt-2 text-[14px] text-a-fg2">ייתכן שהוא נמחק או שהקישור שגוי.</p>
      <Link href="/admin" className={`${btn.secondary} mt-6`}>
        חזרה לסקירה
      </Link>
    </div>
  );
}
