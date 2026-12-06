import Link from "next/link";

/* 403 (forbidden() needs experimental.authInterrupts, which is on). */
export default function Forbidden() {
  return (
    <main className="admin flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-md rounded-[20px] border border-a-line bg-a-card p-8 text-center">
        <p className="num text-[56px] text-crimson">403</p>
        <h1 className="mt-2 text-[20px] font-semibold">אין הרשאה לפעולה הזו.</h1>
        <p className="mt-2 text-[14px] text-a-fg2">אם צריך גישה, אפשר לפנות לבעלים של החשבון.</p>
        <Link href="/admin" className="mt-6 inline-flex rounded-xl border border-a-line bg-a-raised px-4 py-2 text-[14px] font-semibold hover:bg-[#24242a]">
          חזרה לסקירה
        </Link>
      </div>
    </main>
  );
}
