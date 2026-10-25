export default function DashboardLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8 animate-pulse">
      {/* Top Banner Skeleton */}
      <div className="h-44 rounded-3xl bg-surface border border-border/60" />

      {/* Filter Bar Skeleton */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="h-10 flex-1 rounded-xl bg-surface border border-border" />
        <div className="h-10 w-36 rounded-xl bg-surface border border-border" />
        <div className="h-10 w-36 rounded-xl bg-surface border border-border" />
      </div>

      {/* Cards Grid Skeleton */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="h-80 rounded-2xl bg-surface border border-border/80 p-5 space-y-4"
          >
            <div className="h-6 w-3/4 rounded-lg bg-surface-hover" />
            <div className="h-4 w-1/2 rounded-md bg-surface-hover/70" />
            <div className="h-24 rounded-xl bg-surface-hover/50" />
            <div className="h-8 w-full rounded-xl bg-surface-hover" />
          </div>
        ))}
      </div>
    </div>
  );
}
