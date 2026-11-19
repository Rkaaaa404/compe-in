import { Skeleton } from '@/components/ui/Skeleton';

export default function MyCompetitionsLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8 animate-fade-in">
      {/* Header + Tab Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-9 w-56 rounded-xl" />
          <Skeleton className="h-4 w-80 max-w-full rounded-lg" />
        </div>
        <Skeleton className="h-10 w-56 rounded-full" />
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="celestial-card-ornate rounded-2xl p-4 sm:p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <Skeleton className="h-3.5 w-24 rounded-md" />
              <Skeleton className="h-8 w-8 rounded-full" />
            </div>
            <Skeleton className="h-7 w-20 rounded-lg" />
            <Skeleton className="h-3 w-28 rounded-md" />
          </div>
        ))}
      </div>

      {/* Gantt Timeline Frame Skeleton */}
      <div className="celestial-card rounded-2xl overflow-hidden">
        <div className="border-b border-border bg-parchment/40 dark:bg-surface-hover/40 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-48 rounded-lg" />
            <Skeleton className="h-3.5 w-72 max-w-full rounded-md" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-9 w-44 rounded-full" />
            <Skeleton className="h-9 w-28 rounded-xl" />
          </div>
        </div>
        <div className="divide-y divide-border/60 p-4 space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 pt-3 first:pt-0">
              <div className="w-40 sm:w-64 shrink-0 space-y-2">
                <Skeleton className="h-4 w-4/5 rounded-md" />
                <Skeleton className="h-7 w-full rounded-lg" />
              </div>
              <div className="flex-1 flex items-center gap-3">
                <Skeleton
                  className="h-7 rounded-lg"
                  style={{ width: `${30 + (i % 3) * 14}%`, marginLeft: `${(i % 2) * 10}%` }}
                />
                <Skeleton className="h-7 w-24 rounded-lg hidden sm:block" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
