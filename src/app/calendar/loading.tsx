import { Skeleton } from '@/components/ui/Skeleton';

export default function CalendarLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-9 w-56 rounded-xl" />
          <Skeleton className="h-4 w-80 max-w-full rounded-lg" />
        </div>
        <Skeleton className="h-10 w-48 rounded-full" />
      </div>

      <div className="celestial-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-7 rounded-lg" />
          ))}
        </div>
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: 35 }).map((_, i) => (
            <div
              key={i}
              className="h-20 sm:h-24 rounded-xl border border-border/50 bg-parchment/30 dark:bg-background/40 p-2 space-y-1.5"
            >
              <Skeleton className="h-3.5 w-5 rounded" />
              {i % 4 === 1 && <Skeleton className="h-4 w-full rounded-md" />}
              {i % 7 === 3 && <Skeleton className="h-4 w-4/5 rounded-md" />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
