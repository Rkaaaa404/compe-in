export default function MyCompetitionsLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6 animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-8 w-64 rounded-xl bg-surface" />
          <div className="h-4 w-96 rounded-lg bg-surface/70" />
        </div>
        <div className="h-10 w-48 rounded-xl bg-surface border border-border" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-28 rounded-2xl bg-surface border border-border p-4 space-y-2">
            <div className="h-4 w-24 rounded bg-surface-hover" />
            <div className="h-8 w-16 rounded bg-surface-hover/80" />
          </div>
        ))}
      </div>

      <div className="h-96 rounded-2xl bg-surface border border-border p-6" />
    </div>
  );
}
