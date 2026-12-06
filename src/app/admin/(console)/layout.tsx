import { Suspense } from "react";
import { AdminFrame } from "./_frame/frame";
import { FrameSkeleton } from "./_frame/skeleton";

/* The console shell. The session is read inside the boundary (Cache Components). */
export const instant = false;

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<FrameSkeleton />}>
      <AdminFrame>{children}</AdminFrame>
    </Suspense>
  );
}
