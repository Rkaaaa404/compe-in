export default function CalendarLoading() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6 animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-8 w-64 rounded-xl bg-surface" />
          <div className="h-4 w-96 rounded-lg bg-surface/70" />
        </div>
        <div className="h-10 w-48 rounded-xl bg-surface border border-border" />
      </div>

      <div className="h-[600px] rounded-3xl bg-surface border border-border/80 p-6 flex flex-col justify-between">
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="h-8 rounded-lg bg-surface-hover/70" />
          ))}
        </div>
        <div className="grid grid-cols-7 gap-2 flex-1 pt-4">
          {Array.from({ length: 35 }).map((_, i) => (
            <div key={i} className="h-20 rounded-xl bg-surface-hover/30 border border-border/30" />
          ))}
        </div>
      </div>
    </div>
  );
}
