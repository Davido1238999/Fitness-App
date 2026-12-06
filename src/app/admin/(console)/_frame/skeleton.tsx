import { PageSkeleton, Skeleton } from "../../_ui/ui";

export function FrameSkeleton() {
  return (
    <div className="min-[900px]:grid min-[900px]:grid-cols-[248px_minmax(0,1fr)]">
      <aside className="hidden h-dvh border-e border-a-line bg-[#0e0e11] p-5 min-[900px]:block" aria-hidden>
        <Skeleton className="mb-8 h-7 w-32" />
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="mb-2 h-9 w-full" />
        ))}
      </aside>
      <div className="px-4 py-6 sm:px-8 sm:py-8">
        <Skeleton className="mb-8 h-11 w-full max-w-md" />
        <PageSkeleton />
      </div>
    </div>
  );
}
