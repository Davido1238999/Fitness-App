export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-crimson-deep/35 blur-[120px]"
      />
      <div className="relative w-full max-w-[420px]">
        <p className="mb-6 text-center">
          <span className="num text-[34px] tracking-wide text-white">FITFLOW</span>
          <span className="ms-2 rounded-full border border-crimson/40 bg-crimson/10 px-2.5 py-0.5 align-middle text-[12px] font-medium text-crimson-soft">ניהול</span>
        </p>
        {children}
      </div>
    </main>
  );
}
