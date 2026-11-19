import { Skeleton } from '@/components/ui/Skeleton';

export default function DashboardLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8 animate-fade-in">
      {/* Hero Skeleton */}
      <div className="text-center max-w-2xl mx-auto space-y-3 pt-1">
        <Skeleton className="h-10 sm:h-12 w-3/4 mx-auto rounded-2xl" />
        <Skeleton className="h-4 w-5/6 mx-auto rounded-lg" />
      </div>

      {/* Upcoming Deadlines Bar Skeleton */}
      <div className="celestial-card-ornate rounded-2xl p-5 sm:p-6 space-y-3.5">
        <div className="flex items-center justify-between">
          <Skeleton className="h-4 w-44 rounded-lg" />
          <Skeleton className="h-3.5 w-52 rounded-lg hidden sm:block" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div
              key={i}
              className="flex items-center justify-between p-3.5 rounded-xl bg-parchment/50 dark:bg-background/50 border border-border"
            >
              <div className="space-y-2 flex-1 mr-3">
                <Skeleton className="h-3.5 w-3/4 rounded-md" />
                <Skeleton className="h-3 w-1/2 rounded-md" />
              </div>
              <Skeleton className="h-6 w-20 rounded-full shrink-0" />
            </div>
          ))}
        </div>
      </div>

      {/* Filter Console Skeleton */}
      <div className="celestial-card rounded-2xl p-4 sm:p-5 space-y-4">
        <Skeleton className="h-11 max-w-3xl mx-auto rounded-full" />
        <div className="flex items-center justify-start sm:justify-center gap-2 overflow-hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-24 rounded-full shrink-0" />
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border/70">
          <div className="flex gap-2">
            <Skeleton className="h-8 w-32 rounded-xl" />
            <Skeleton className="h-8 w-28 rounded-xl" />
            <Skeleton className="h-8 w-28 rounded-xl" />
          </div>
          <Skeleton className="h-8 w-36 rounded-xl hidden sm:block" />
        </div>
      </div>

      {/* Competition Cards Grid Skeleton */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="celestial-card rounded-2xl overflow-hidden flex flex-col justify-between"
          >
            <div>
              <Skeleton className="h-36 sm:h-40 w-full rounded-none rounded-br-[28px]" />
              <div className="p-4 sm:p-5 space-y-3">
                <Skeleton className="h-5 w-4/5 rounded-lg" />
                <Skeleton className="h-3.5 w-1/2 rounded-md" />
                <Skeleton className="h-3.5 w-2/3 rounded-md" />
              </div>
            </div>
            <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-border/60 flex items-center justify-between">
              <Skeleton className="h-4 w-28 rounded-md" />
              <Skeleton className="h-4 w-16 rounded-md" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
